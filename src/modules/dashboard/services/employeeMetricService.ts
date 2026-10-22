import { supabase } from '../../../lib/supabase';
import type { EmployeeDashboardMetrics } from '../../../types/dashboard';
import {
  executeDbQuery,
  type DashboardEnvelope,
} from '../dashboardResult';

interface RawEmployeeContacts {
  nik: string | null;
  bank_account: unknown;
  phone: string | null;
  email: string | null;
  emergency_contact: unknown;
}

export const employeeMetricService = {
  async getMetrics(
    employeeId: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<EmployeeDashboardMetrics>> {
    const partialErrors: Record<string, string> = {};
    const lastUpdated = new Date().toISOString();

    if (!employeeId) {
      return {
        data: {
          profileCompletenessScore: 40,
          pendingLeavesCount: 0,
          remainingLeaveBalance: 0,
          verifiedDocumentsCount: 0,
          latestPaycheckNumber: null,
          latestPaycheckNet: null,
          latestPaycheckPeriod: null,
        },
        isRealData: !isDemoSession,
        lastUpdated,
        hasPartialError: false,
        partialErrors: {},
      };
    }

    // 1. Employee Profile Completeness
    let score = 40; // Base score for account setup
    try {
      const empData = (await executeDbQuery(
        supabase
          .from('employees')
          .select('nik, bank_account, phone, email, emergency_contact')
          .eq('id', employeeId)
          .maybeSingle(),
        'employee_profile'
      )) as RawEmployeeContacts | null;

      if (empData) {
        if (empData.nik && empData.nik.trim().length >= 10) score += 15;
        if (empData.bank_account && typeof empData.bank_account === 'object' && Object.keys(empData.bank_account).length > 0) score += 15;
        if (empData.phone && empData.phone.trim().length >= 8) score += 15;
        if (empData.emergency_contact && typeof empData.emergency_contact === 'object' && Object.keys(empData.emergency_contact).length > 0) score += 15;
      }
    } catch (err) {
      partialErrors.profile = err instanceof Error ? err.message : String(err);
    }

    // 2. Pending Leaves & Balance
    let pendingLeaves = 0;
    let remainingBalance = 12; // default yearly balance
    try {
      const leaves = (await executeDbQuery(
        supabase.from('leave_requests').select('id, status').eq('employee_id', employeeId),
        'leave_requests'
      )) as Array<{ status: string }>;
      pendingLeaves = (leaves || []).filter((l) => l.status === 'submitted' || l.status === 'in_review').length;

      const currentYear = new Date().getFullYear();
      const balances = (await executeDbQuery(
        supabase
          .from('leave_balances')
          .select('entitlement, used')
          .eq('employee_id', employeeId)
          .eq('year', currentYear),
        'leave_balances'
      )) as Array<{ entitlement: number; used: number }>;

      if (balances && balances.length > 0) {
        remainingBalance = balances.reduce((sum, b) => sum + (b.entitlement - b.used), 0);
      }
    } catch (err) {
      partialErrors.leaves = err instanceof Error ? err.message : String(err);
    }

    // 3. Verified Documents
    let verifiedDocs = 0;
    try {
      const docs = (await executeDbQuery(
        supabase.from('employee_documents').select('verification_status').eq('employee_id', employeeId),
        'employee_documents'
      )) as Array<{ verification_status: string }>;
      verifiedDocs = (docs || []).filter((d) => d.verification_status === 'verified').length;
    } catch (err) {
      partialErrors.documents = err instanceof Error ? err.message : String(err);
    }

    // 4. Latest Published Paycheck
    let latestPaycheckNumber: string | null = null;
    let latestPaycheckNet: number | null = null;
    let latestPaycheckPeriod: string | null = null;
    try {
      const paychecks = (await executeDbQuery(
        supabase
          .from('paychecks')
          .select(`
            paycheck_no,
            take_home_pay,
            payroll_periods (hijri_month_name, hijri_year)
          `)
          .eq('employee_id', employeeId)
          .in('status', ['published', 'locked'])
          .order('created_at', { ascending: false })
          .limit(1),
        'paychecks'
      )) as unknown as Array<{
        paycheck_no: string;
        take_home_pay: number;
        payroll_periods: { hijri_month_name: string; hijri_year: number } | null;
      }>;

      if (paychecks && paychecks.length > 0) {
        const pc = paychecks[0];
        latestPaycheckNumber = pc.paycheck_no;
        latestPaycheckNet = pc.take_home_pay;
        if (pc.payroll_periods) {
          latestPaycheckPeriod = `${pc.payroll_periods.hijri_month_name} ${pc.payroll_periods.hijri_year} H`;
        }
      }
    } catch (err) {
      partialErrors.paycheck = err instanceof Error ? err.message : String(err);
    }

    const data: EmployeeDashboardMetrics = {
      profileCompletenessScore: Math.min(100, score),
      pendingLeavesCount: pendingLeaves,
      remainingLeaveBalance: remainingBalance,
      verifiedDocumentsCount: verifiedDocs,
      latestPaycheckNumber,
      latestPaycheckNet,
      latestPaycheckPeriod,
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
