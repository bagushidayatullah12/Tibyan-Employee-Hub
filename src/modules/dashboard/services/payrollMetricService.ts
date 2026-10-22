import { supabase } from '../../../lib/supabase';
import type { PayrollDashboardMetrics } from '../../../types/dashboard';
import {
  executeDbQuery,
  executeCountQuery,
  type DashboardEnvelope,
} from '../dashboardResult';

export const payrollMetricService = {
  async getMetrics(
    institutionId: string,
    isDemoSession = false
  ): Promise<DashboardEnvelope<PayrollDashboardMetrics>> {
    const partialErrors: Record<string, string> = {};
    const lastUpdated = new Date().toISOString();

    if (!institutionId) {
      throw new Error('Institusi belum dipilih untuk metrik Admin Payroll.');
    }

    // 1. Fetch Latest Payroll Period for this institution
    let activePeriodName = 'Belum Ada Periode';
    let activePeriodCode = '-';
    let periodStatus = 'none';
    let activePeriodId: string | null = null;

    try {
      const periods = (await executeDbQuery(
        supabase
          .from('payroll_periods')
          .select('id, period_code, hijri_month_name, hijri_year, status')
          .eq('institution_id', institutionId)
          .order('hijri_year', { ascending: false })
          .order('hijri_month', { ascending: false })
          .limit(1),
        'payroll_periods'
      )) as Array<{
        id: string;
        period_code: string;
        hijri_month_name: string;
        hijri_year: number;
        status: string;
      }>;

      if (periods && periods.length > 0) {
        const p = periods[0];
        activePeriodId = p.id;
        activePeriodName = `${p.hijri_month_name} ${p.hijri_year} H`;
        activePeriodCode = p.period_code;
        periodStatus = p.status;
      }
    } catch (err) {
      partialErrors.period = err instanceof Error ? err.message : String(err);
    }

    // 2. Fetch Paychecks breakdown for active period
    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let paychecksCount = 0;
    let lockedCount = 0;
    let reissuedCount = 0;

    if (activePeriodId) {
      try {
        const paychecks = (await executeDbQuery(
          supabase
            .from('paychecks')
            .select('id, gross_amount, deductions_amount, take_home_pay, status')
            .eq('period_id', activePeriodId),
          'paychecks'
        )) as Array<{
          gross_amount: number;
          deductions_amount: number;
          take_home_pay: number;
          status: string;
        }>;

        paychecksCount = paychecks.length;
        totalGross = paychecks.reduce((sum, p) => sum + Number(p.gross_amount || 0), 0);
        totalDeductions = paychecks.reduce((sum, p) => sum + Number(p.deductions_amount || 0), 0);
        totalNet = paychecks.reduce((sum, p) => sum + Number(p.take_home_pay || 0), 0);

        lockedCount = paychecks.filter((p) => p.status === 'locked').length;
        reissuedCount = paychecks.filter((p) => p.status === 'reissued').length;
      } catch (err) {
        partialErrors.paychecks = err instanceof Error ? err.message : String(err);
      }
    }

    // 3. Staged Import Batches
    let stagingCount = 0;
    try {
      if (activePeriodId) {
        stagingCount = await executeCountQuery(
          supabase
            .from('payroll_imports')
            .select('*', { count: 'exact', head: true })
            .eq('period_id', activePeriodId),
          'payroll_imports'
        );
      }
    } catch (err) {
      partialErrors.stagingImports = err instanceof Error ? err.message : String(err);
    }

    if (partialErrors.period && partialErrors.paychecks) {
      throw new Error('Gagal memuat metrik Admin Payroll: ' + Object.values(partialErrors).join(', '));
    }

    const data: PayrollDashboardMetrics = {
      activePeriodName,
      activePeriodCode,
      periodStatus,
      totalGross,
      totalDeductions,
      totalNet,
      paychecksCount,
      lockedPaychecksCount: lockedCount,
      reissuedPaychecksCount: reissuedCount,
      stagedImportsCount: stagingCount,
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
