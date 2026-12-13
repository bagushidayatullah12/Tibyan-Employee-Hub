import { supabase, isSupabaseConfigured } from '../../../lib/supabase';
import type { PembinaDashboardMetrics } from '../../../types/dashboard';
import { getStoredEmployees } from '../../employees/initialEmployees';
import {
  executeDbQuery,
  executeCountQuery,
  createSuccessEnvelope,
  coalesceDashboardRequest,
  type DashboardEnvelope,
} from '../dashboardResult';

const inFlightPembinaMetrics = new Map<
  string,
  Promise<DashboardEnvelope<PembinaDashboardMetrics>>
>();

export const pembinaMetricService = {
  async getMetrics(
    institutionId?: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<PembinaDashboardMetrics>> {
    if (isDemoSession || !isSupabaseConfigured()) {
      const stored = getStoredEmployees().filter(
        (e) => !institutionId || e.institution_id === institutionId
      );
      const ikhwan = stored.filter(
        (e) => e.institution_id === '11111111-1111-1111-1111-111111111111'
      ).length;
      const akhwat = stored.filter(
        (e) => e.institution_id === '22222222-2222-2222-2222-222222222222'
      ).length;
      const skCount = stored.filter((e) => Boolean(e.sk_number)).length;
      return createSuccessEnvelope(
        {
          totalEmployees: stored.length,
          ikhwanCount: ikhwan,
          akhwatCount: akhwat,
          activeContractsCount: skCount,
          expiringContractsCount: 0,
          pendingLeaveApprovals: 0,
          verifiedDocumentsCount: 0,
          pendingDocumentsCount: 0,
          latestPayrollPeriod: 'Belum Ada',
          totalMonthlyPayrollNet: 0,
          recentAuditCount: 0,
        },
        false
      );
    }

    return coalesceDashboardRequest(
      inFlightPembinaMetrics,
      institutionId || '__all__',
      async () => {
        const partialErrors: Record<string, string> = {};
        const lastUpdated = new Date().toISOString();

        let totalEmployees = 0;
        let ikhwanCount = 0;
        let akhwatCount = 0;
        let activeContractsCount = 0;
        let expiringContractsCount = 0;
        let pendingLeaves = 0;
        let verifiedDocs = 0;
        let pendingDocs = 0;
        let latestPeriodName = 'Belum Ada';
        let totalMonthlyNet = 0;
        let recentAudits = 0;

        const fetchEmployeesBreakdown = async () => {
          try {
            let q = supabase
              .from('employees')
              .select('id, institution_id, employment_status')
              .neq('employment_status', 'resigned')
              .neq('employment_status', 'terminated');
            if (institutionId) {
              q = q.eq('institution_id', institutionId);
            }
            const [employees, instData] = await Promise.all([
              executeDbQuery(q, 'employees') as Promise<Array<{ id: string; institution_id: string }>>,
              executeDbQuery(
                supabase.from('institutions').select('id, slug'),
                'institutions'
              ) as Promise<Array<{ id: string; slug: string }>>,
            ]);

            totalEmployees = employees.length;
            const ikhwanInst = instData?.find((i) => i.slug.includes('ikhwan'))?.id;
            const akhwatInst = instData?.find((i) => i.slug.includes('akhwat'))?.id;

            ikhwanCount = employees.filter((e) => e.institution_id === ikhwanInst).length;
            akhwatCount = employees.filter((e) => e.institution_id === akhwatInst).length;
          } catch (err) {
            partialErrors.employees = err instanceof Error ? err.message : String(err);
          }
        };

        const fetchContracts = async () => {
          try {
            const today = new Date();
            const in60Days = new Date();
            in60Days.setDate(today.getDate() + 60);

            let cq = supabase
              .from('employment_contracts')
              .select('id, status, end_date, institution_id');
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
        };

        const fetchLeaves = async () => {
          try {
            let lq = supabase
              .from('leave_requests')
              .select('*', { count: 'exact', head: true })
              .in('status', ['submitted', 'in_review', 'pending']);
            if (institutionId) lq = lq.eq('institution_id', institutionId);
            pendingLeaves = await executeCountQuery(lq, 'leave_requests');
          } catch (err) {
            partialErrors.leaves = err instanceof Error ? err.message : String(err);
          }
        };

        const fetchDocuments = async () => {
          try {
            let dq = supabase
              .from('employee_documents')
              .select('id, verification_status, institution_id');
            if (institutionId) dq = dq.eq('institution_id', institutionId);
            const docs = (await executeDbQuery(dq, 'employee_documents')) as Array<{
              verification_status: string;
            }>;
            verifiedDocs = docs.filter((d) => d.verification_status === 'verified').length;
            pendingDocs = docs.filter((d) => d.verification_status === 'pending').length;
          } catch (err) {
            partialErrors.documents = err instanceof Error ? err.message : String(err);
          }
        };

        const fetchPayroll = async () => {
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
                  .select('net')
                  .eq('period_id', latestPeriod.id)
                  .in('status', ['published', 'locked']),
                'paychecks'
              )) as Array<{ net?: number; take_home_pay?: number }>;
              totalMonthlyNet = (paychecks || []).reduce(
                (sum, p) => sum + Number(p.net ?? p.take_home_pay ?? 0),
                0
              );
            }
          } catch (err) {
            partialErrors.payroll = err instanceof Error ? err.message : String(err);
          }
        };

        const fetchAuditLogs = async () => {
          try {
            const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
            recentAudits = await executeCountQuery(
              supabase
                .from('audit_logs')
                .select('*', { count: 'exact', head: true })
                .gte('created_at', sevenDaysAgo),
              'audit_logs'
            );
          } catch (err) {
            partialErrors.auditLogs = err instanceof Error ? err.message : String(err);
          }
        };

        await Promise.all([
          fetchEmployeesBreakdown(),
          fetchContracts(),
          fetchLeaves(),
          fetchDocuments(),
          fetchPayroll(),
          fetchAuditLogs(),
        ]);

        if (partialErrors.employees && partialErrors.contracts && partialErrors.payroll) {
          throw new Error(
            'Gagal memuat metrik konsolidasi Pembina Yayasan: ' + Object.values(partialErrors).join(', ')
          );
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
      }
    );
  },
};
