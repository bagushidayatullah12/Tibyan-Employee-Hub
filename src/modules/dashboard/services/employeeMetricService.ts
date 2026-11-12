import { supabase, isSupabaseConfigured } from '../../../lib/supabase';
import type { EmployeeDashboardMetrics } from '../../../types/dashboard';
import type { Employee } from '../../../types/employee';
import { getStoredEmployees } from '../../employees/initialEmployees';
import { calculateCompleteness } from '../../employees/employeeCompleteness';
import { resolveEmployeeForIdentity } from '../../../services/userManagementService';
import {
  executeDbQuery,
  createSuccessEnvelope,
  type DashboardEnvelope,
} from '../dashboardResult';
import { resolveLiveEmployeeUuid } from '../../../utils/uuid';
import { unitLeaveQuotaService } from '../../leave/unitLeaveQuotaService';

export const employeeMetricService = {
  async getMetrics(
    employeeId: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<EmployeeDashboardMetrics>> {
    const isLive = !isDemoSession && isSupabaseConfigured();
    const lastUpdated = new Date().toISOString();

    const getLocalScore = (empId: string): number => {
      const storedList = getStoredEmployees();
      const stored =
        resolveEmployeeForIdentity({ employee_id: empId }, storedList) ||
        storedList.find(
          (e) => e.id === empId || e.user_id === empId || e.employee_code === empId
        );
      if (stored) {
        return calculateCompleteness(stored).percentage;
      }
      return 0;
    };

    if (!employeeId) {
      return createSuccessEnvelope(
        {
          profileCompletenessScore: 0,
          pendingLeavesCount: 0,
          remainingLeaveBalance: 0,
          verifiedDocumentsCount: 0,
          latestPaycheckNumber: null,
          latestPaycheckNet: null,
          latestPaycheckPeriod: null,
        },
        isLive
      );
    }

    // Clean demo / mock fallback: NEVER query Supabase with mock credentials
    if (!isLive) {
      const score = getLocalScore(employeeId);
      const override = unitLeaveQuotaService.getEmployeeLeaveOverride(employeeId);
      const baseQuota = override ? override.annual_leave_quota : 12;
      const usedAdjustment = override?.used_leave_adjustment ?? 0;
      const remainingLeaveBalance = Math.max(0, baseQuota - usedAdjustment);
      return createSuccessEnvelope(
        {
          profileCompletenessScore: score,
          pendingLeavesCount: 0,
          remainingLeaveBalance,
          verifiedDocumentsCount: 0,
          latestPaycheckNumber: null,
          latestPaycheckNet: null,
          latestPaycheckPeriod: null,
        },
        false
      );
    }

    // Resolve string/mock employee ID (e.g. "emp-098") to a valid Supabase UUID
    // to prevent PostgreSQL 400 Bad Request (22P02: invalid input syntax for type uuid)
    const effectiveUuid = await resolveLiveEmployeeUuid(employeeId);

    // If ID cannot be resolved to a valid UUID, safely return local metrics without firing invalid DB queries
    if (!effectiveUuid) {
      const score = getLocalScore(employeeId);
      const override = unitLeaveQuotaService.getEmployeeLeaveOverride(employeeId);
      const baseQuota = override ? override.annual_leave_quota : 12;
      const usedAdjustment = override?.used_leave_adjustment ?? 0;
      const remainingLeaveBalance = Math.max(0, baseQuota - usedAdjustment);
      return createSuccessEnvelope(
        {
          profileCompletenessScore: score,
          pendingLeavesCount: 0,
          remainingLeaveBalance,
          verifiedDocumentsCount: 0,
          latestPaycheckNumber: null,
          latestPaycheckNet: null,
          latestPaycheckPeriod: null,
        },
        true
      );
    }

    const partialErrors: Record<string, string> = {};

    // 1. Employee Profile Completeness (Live & Canonical)
    let score: number;
    try {
      const storedList = getStoredEmployees();
      const stored =
        resolveEmployeeForIdentity({ employee_id: employeeId }, storedList) ||
        storedList.find(
          (e) =>
            e.id === employeeId ||
            e.id === effectiveUuid ||
            e.user_id === employeeId ||
            e.employee_code === employeeId
        );

      let empData: Partial<Employee> | null = null;
      try {
        empData = (await executeDbQuery(
          supabase
            .from('employees')
            .select(`
              *,
              employee_assignments (
                id, is_primary,
                units (id, name, divisions (id, name)),
                positions (id, name, code)
              )
            `)
            .eq('id', effectiveUuid)
            .maybeSingle(),
          'employee_profile'
        )) as Partial<Employee> | null;
      } catch {
        // Fallback to plain query if relationship query fails
        try {
          empData = (await executeDbQuery(
            supabase
              .from('employees')
              .select('*')
              .eq('id', effectiveUuid)
              .maybeSingle(),
            'employee_profile_plain'
          )) as Partial<Employee> | null;
        } catch {
          // Keep null and rely on stored
        }
      }

      const effectiveEmp: Partial<Employee> | null = stored
        ? { ...stored, ...(empData || {}) }
        : empData || null;

      if (effectiveEmp) {
        score = calculateCompleteness(effectiveEmp).percentage;
      } else {
        score = getLocalScore(employeeId);
      }
    } catch (err) {
      partialErrors.profile = err instanceof Error ? err.message : String(err);
      score = getLocalScore(employeeId);
    }

    // 2. Pending Leaves & Balance
    let pendingLeaves = 0;
    let remainingBalance = 12; // default yearly balance
    try {
      const leaves = (await executeDbQuery(
        supabase.from('leave_requests').select('id, status').eq('employee_id', effectiveUuid),
        'leave_requests'
      )) as Array<{ status: string }>;
      pendingLeaves = (leaves || []).filter((l) => l.status === 'submitted' || l.status === 'in_review').length;

      const currentYear = new Date().getFullYear();
      const balances = (await executeDbQuery(
        supabase
          .from('leave_balances')
          .select('entitlement, used')
          .eq('employee_id', effectiveUuid)
          .eq('year', currentYear),
        'leave_balances'
      )) as Array<{ entitlement: number; used: number }>;

      if (balances && balances.length > 0) {
        remainingBalance = balances.reduce((sum, b) => sum + (b.entitlement - b.used), 0);
      }
      const override =
        unitLeaveQuotaService.getEmployeeLeaveOverride(employeeId) ||
        (effectiveUuid ? unitLeaveQuotaService.getEmployeeLeaveOverride(effectiveUuid) : null);
      if (override?.used_leave_adjustment) {
        remainingBalance = Math.max(0, remainingBalance - override.used_leave_adjustment);
      }
    } catch (err) {
      partialErrors.leaves = err instanceof Error ? err.message : String(err);
    }

    // 3. Verified Documents
    let verifiedDocs = 0;
    try {
      const docs = (await executeDbQuery(
        supabase.from('employee_documents').select('verification_status').eq('employee_id', effectiveUuid),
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
            net,
            payroll_periods (hijri_month_name, hijri_year)
          `)
          .eq('employee_id', effectiveUuid)
          .in('status', ['published', 'locked'])
          .order('created_at', { ascending: false })
          .limit(1),
        'paychecks'
      )) as unknown as Array<{
        paycheck_no: string;
        net?: number;
        take_home_pay?: number;
        payroll_periods: { hijri_month_name: string; hijri_year: number } | null;
      }>;

      if (paychecks && paychecks.length > 0) {
        const pc = paychecks[0];
        latestPaycheckNumber = pc.paycheck_no;
        latestPaycheckNet = pc.net ?? pc.take_home_pay ?? null;
        if (pc.payroll_periods) {
          latestPaycheckPeriod = `${pc.payroll_periods.hijri_month_name} ${pc.payroll_periods.hijri_year} H`;
        }
      }
    } catch {
      // Keep null values when query fails or no paycheck exists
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
      isRealData: true,
      lastUpdated,
      hasPartialError: Object.keys(partialErrors).length > 0,
      partialErrors,
    };
  },
};
