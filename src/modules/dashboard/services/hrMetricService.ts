import { supabase, isSupabaseConfigured } from '../../../lib/supabase';
import type { HRDashboardMetrics } from '../../../types/dashboard';
import { getStoredEmployees } from '../../employees/initialEmployees';
import {
  executeDbQuery,
  executeCountQuery,
  createSuccessEnvelope,
  coalesceDashboardRequest,
  type DashboardEnvelope,
} from '../dashboardResult';

const inFlightHrMetrics = new Map<string, Promise<DashboardEnvelope<HRDashboardMetrics>>>();

export const hrMetricService = {
  async getMetrics(
    institutionId: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<HRDashboardMetrics>> {
    if (!institutionId) {
      throw new Error('Institusi belum dipilih untuk metrik Admin HR.');
    }

    if (isDemoSession || !isSupabaseConfigured()) {
      const branchEmps = getStoredEmployees().filter(
        (e) => e.institution_id === institutionId
      );
      const incomplete = branchEmps.filter((e) => !e.nik || !e.phone).length;
      const inactive = branchEmps.filter((e) => !e.active).length;
      return createSuccessEnvelope(
        {
          totalEmployees: branchEmps.length,
          incompleteDataCount: incomplete,
          pendingDocumentVerifications: 0,
          expiredDocumentsCount: 0,
          expiringContracts1Month: 0,
          expiringContracts2Months: 0,
          expiringContracts3Months: 0,
          pendingLeaveApprovals: 0,
          resignedThisYear: inactive,
        },
        false
      );
    }

    return coalesceDashboardRequest(inFlightHrMetrics, institutionId, async () => {
      const partialErrors: Record<string, string> = {};
      const lastUpdated = new Date().toISOString();
      const today = new Date();

      let totalEmployees = 0;
      let incompleteCount = 0;
      let resignedThisYear = 0;
      let pendingDocs = 0;
      let expiredDocs = 0;
      let count1M = 0;
      let count2M = 0;
      let count3M = 0;
      let pendingLeaves = 0;

      const fetchEmployeesTask = async () => {
        try {
          const emps = (await executeDbQuery(
            supabase
              .from('employees')
              .select('id, nik, bank_account, employment_status, resign_date')
              .eq('institution_id', institutionId),
            'employees'
          )) as Array<{
            id: string;
            nik: string | null;
            bank_account: unknown;
            employment_status: string;
            resign_date: string | null;
          }>;

          const active = emps.filter(
            (e) => e.employment_status !== 'resigned' && e.employment_status !== 'terminated'
          );
          totalEmployees = active.length;

          incompleteCount = active.filter((e) => {
            const hasNik = Boolean(e.nik && e.nik.trim().length >= 10);
            const hasBank = Boolean(
              e.bank_account &&
                typeof e.bank_account === 'object' &&
                Object.keys(e.bank_account).length > 0
            );
            return !hasNik || !hasBank;
          }).length;

          const currentYear = today.getFullYear();
          resignedThisYear = emps.filter((e) => {
            if (e.employment_status === 'resigned' && e.resign_date) {
              return new Date(e.resign_date).getFullYear() === currentYear;
            }
            return false;
          }).length;
        } catch (err) {
          partialErrors.employees = err instanceof Error ? err.message : String(err);
        }
      };

      const fetchDocumentsTask = async () => {
        try {
          const docs = (await executeDbQuery(
            supabase
              .from('employee_documents')
              .select('id, verification_status, expires_at')
              .eq('institution_id', institutionId),
            'employee_documents'
          )) as Array<{
            verification_status: string;
            expires_at: string | null;
          }>;

          pendingDocs = docs.filter((d) => d.verification_status === 'pending').length;
          expiredDocs = docs.filter((d) => {
            if (d.verification_status === 'expired') return true;
            if (!d.expires_at) return false;
            return new Date(d.expires_at) < today;
          }).length;
        } catch (err) {
          partialErrors.documents = err instanceof Error ? err.message : String(err);
        }
      };

      const fetchContractsTask = async () => {
        try {
          const date1M = new Date(today.getTime() + 30 * 86400000);
          const date2M = new Date(today.getTime() + 60 * 86400000);
          const date3M = new Date(today.getTime() + 90 * 86400000);

          const contracts = (await executeDbQuery(
            supabase
              .from('employment_contracts')
              .select('id, status, end_date')
              .eq('institution_id', institutionId)
              .eq('status', 'active'),
            'employment_contracts'
          )) as Array<{
            end_date: string | null;
          }>;

          contracts.forEach((c) => {
            if (!c.end_date) return;
            const end = new Date(c.end_date);
            if (end >= today && end <= date1M) count1M++;
            else if (end > date1M && end <= date2M) count2M++;
            else if (end > date2M && end <= date3M) count3M++;
          });
        } catch (err) {
          partialErrors.contracts = err instanceof Error ? err.message : String(err);
        }
      };

      const fetchLeavesTask = async () => {
        try {
          pendingLeaves = await executeCountQuery(
            supabase
              .from('leave_requests')
              .select('*', { count: 'exact', head: true })
              .eq('institution_id', institutionId)
              .in('status', ['submitted', 'in_review']),
            'leave_requests'
          );
        } catch (err) {
          partialErrors.leaves = err instanceof Error ? err.message : String(err);
        }
      };

      await Promise.all([
        fetchEmployeesTask(),
        fetchDocumentsTask(),
        fetchContractsTask(),
        fetchLeavesTask(),
      ]);

      if (partialErrors.employees && partialErrors.documents && partialErrors.contracts) {
        throw new Error('Gagal memuat metrik Admin HR: ' + Object.values(partialErrors).join(', '));
      }

      const data: HRDashboardMetrics = {
        totalEmployees,
        incompleteDataCount: incompleteCount,
        pendingDocumentVerifications: pendingDocs,
        expiredDocumentsCount: expiredDocs,
        expiringContracts1Month: count1M,
        expiringContracts2Months: count2M,
        expiringContracts3Months: count3M,
        pendingLeaveApprovals: pendingLeaves,
        resignedThisYear,
      };

      return {
        data,
        isRealData: !isDemoSession,
        lastUpdated,
        hasPartialError: Object.keys(partialErrors).length > 0,
        partialErrors,
      };
    });
  },
};
