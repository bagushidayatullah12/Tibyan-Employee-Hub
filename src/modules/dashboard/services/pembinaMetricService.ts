import { supabase } from '../../../lib/supabase';
import type { PembinaDashboardMetrics } from '../../../types/dashboard';
import {
  executeDbQuery,
  executeCountQuery,
  createSuccessEnvelope,
  type DashboardEnvelope,
} from '../dashboardResult';

export const pembinaMetricService = {
  async getMetrics(
    institutionId?: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<PembinaDashboardMetrics>> {
    if (isDemoSession) {
      return createSuccessEnvelope(
        {
          totalEmployees: 140,
          ikhwanCount: 75,
          akhwatCount: 65,
          activeContractsCount: 138,
          expiringContractsCount: 12,
          pendingLeaveApprovals: 4,
          verifiedDocumentsCount: 420,
          pendingDocumentsCount: 15,
          latestPayrollPeriod: 'Syawwal 1447 H',
          totalMonthlyPayrollNet: 550000000,
          recentAuditCount: 24,
        },
        false
      );
    }

    const partialErrors: Record<string, string> = {};
    const lastUpdated = new Date().toISOString();

    // 1. Employees Breakdown
    let totalEmployees = 0;
    let ikhwanCount = 0;
    let akhwatCount = 0;
    try {
      let q = supabase
        .from('employees')
        .select('id, institution_id, employment_status')
        .neq('employment_status', 'resigned')
        .neq('employment_status', 'terminated');
      if (institutionId) {
        q = q.eq('institution_id', institutionId);
      }
      const employees = (await executeDbQuery(q, 'employees')) as Array<{
        id: string;
        institution_id: string;
      }>;

      totalEmployees = employees.length;

      // Identify Ikhwan vs Akhwat
      const instData = (await executeDbQuery(
        supabase.from('institutions').select('id, slug'),
        'institutions'
      )) as Array<{ id: string; slug: string }>;

      const ikhwanInst = instData?.find((i) => i.slug.includes('ikhwan'))?.id;
      const akhwatInst = instData?.find((i) => i.slug.includes('akhwat'))?.id;

      ikhwanCount = employees.filter((e) => e.institution_id === ikhwanInst).length;
      akhwatCount = employees.filter((e) => e.institution_id === akhwatInst).length;
    } catch (err) {
      partialErrors.employees = err instanceof Error ? err.message : String(err);
    }

    // 2. Active & Expiring Contracts
    let activeContractsCount = 0;
    let expiringContractsCount = 0;
    try {
      const today = new Date();
      const in60Days = new Date();
      in60Days.setDate(today.getDate() + 60);

      let cq = supabase.from('employment_contracts').select('id, status, end_date, institution_id');
      if (institutionId) cq = cq.eq('institution_id', institutionId);
      const contracts = (await executeDbQuery(cq, 'employment_contracts')) as Array<{
        id: string;
        status: string;
        end_date: string | null;
      }>;

      activeContractsCount = contracts.filter((c) => c.status === 'active').length;
      expiringContractsCount = contracts.filter((c) => {
        if (!c.end_date || c.status !== 'active') return false;
        const d = new Date(c.end_date);
        return d >= today && d <= in60Days;
      }).length;
    } catch (err) {
      partialErrors.contracts = err instanceof Error ? err.message : String(err);
    }

    // 3. Pending Leaves
    let pendingLeaves = 0;
    try {
      let lq = supabase.from('leave_requests').select('*', { count: 'exact', head: true }).in('status', ['submitted', 'in_review', 'pending']);
      if (institutionId) lq = lq.eq('institution_id', institutionId);
      pendingLeaves = await executeCountQuery(lq, 'leave_requests');
    } catch (err) {
      partialErrors.leaves = err instanceof Error ? err.message : String(err);
    }

    // 4. Documents
    let verifiedDocs = 0;
    let pendingDocs = 0;
    try {
      let dq = supabase.from('employee_documents').select('id, verification_status, institution_id');
      if (institutionId) dq = dq.eq('institution_id', institutionId);
      const docs = (await executeDbQuery(dq, 'employee_documents')) as Array<{
        verification_status: string;
      }>;
      verifiedDocs = docs.filter((d) => d.verification_status === 'verified').length;
      pendingDocs = docs.filter((d) => d.verification_status === 'pending').length;
    } catch (err) {
      partialErrors.documents = err instanceof Error ? err.message : String(err);
    }

    // 5. Payroll Summary
    let latestPeriodName = 'Belum Ada';
    let totalMonthlyNet = 0;
    try {
      let pq = supabase
        .from('payroll_periods')
        .select('*')
        .order('hijri_year', { ascending: false })
        .order('hijri_month', { ascending: false })
        .limit(1);
      if (institutionId) pq = pq.eq('institution_id', institutionId);
      const periods = (await executeDbQuery(pq, 'payroll_periods')) as Array<{
        id: string;
        hijri_month_name: string;
        hijri_year: number;
      }>;
      const latestPeriod = periods?.[0];

      if (latestPeriod) {
        latestPeriodName = `${latestPeriod.hijri_month_name} ${latestPeriod.hijri_year} H`;
        const paychecks = (await executeDbQuery(
          supabase
            .from('paychecks')
            .select('take_home_pay')
            .eq('period_id', latestPeriod.id)
            .in('status', ['published', 'locked']),
          'paychecks'
        )) as Array<{ take_home_pay: number }>;
        totalMonthlyNet = (paychecks || []).reduce((sum, p) => sum + Number(p.take_home_pay || 0), 0);
      }
    } catch (err) {
      partialErrors.payroll = err instanceof Error ? err.message : String(err);
    }

    // 6. Recent Audit Logs (7 days)
    let recentAudits = 0;
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
      recentAudits = await executeCountQuery(
        supabase.from('audit_logs').select('*', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo),
        'audit_logs'
      );
    } catch (err) {
      partialErrors.auditLogs = err instanceof Error ? err.message : String(err);
    }

    if (partialErrors.employees && partialErrors.contracts && partialErrors.payroll) {
      throw new Error('Gagal memuat metrik konsolidasi Pembina Yayasan: ' + Object.values(partialErrors).join(', '));
    }

    const data: PembinaDashboardMetrics = {
      totalEmployees,
      ikhwanCount,
      akhwatCount,
      activeContractsCount,
      expiringContractsCount,
      pendingLeaveApprovals: pendingLeaves,
      verifiedDocumentsCount: verifiedDocs,
      pendingDocumentsCount: pendingDocs,
      latestPayrollPeriod: latestPeriodName,
      totalMonthlyPayrollNet: totalMonthlyNet,
      recentAuditCount: recentAudits,
    };

    return {
      data,
      isRealData: !isDemoSession,
      lastUpdated,
      hasPartialError: Object.keys(partialErrors).length > 0,
      partialErrors,
    };
  },
};
