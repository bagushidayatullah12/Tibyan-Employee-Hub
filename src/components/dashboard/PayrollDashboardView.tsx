import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { dashboardService } from '../../modules/dashboard/dashboardService';
import type { PayrollDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';

export function PayrollDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, institutions } = useAuthStore();


  const [metrics, setMetrics] = useState<PayrollDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentInstId = activeInstitution?.id || institutions[0]?.id || '';

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    dashboardService
      .getPayrollDashboardMetrics(currentInstId)
      .then((data) => {
        if (mounted) {
          setMetrics(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Admin Payroll.');
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [currentInstId]);

  if (loading) {
    return (
      <div className="neu-surface p-12 text-center text-xs text-appText-muted flex flex-col items-center gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span>Memuat data payroll & paycheck...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="payroll-dashboard">
      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {metrics && (
        <>
          {/* Active Period & Disbursement Cards */}
          <div className="neu-surface p-5 border border-primary/20 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-surface-darkElevated pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-primary">Periode Aktif Penggajian</span>
                <h2 className="text-lg font-bold text-appText dark:text-appText-dark">
                  {metrics.activePeriodName} ({metrics.activePeriodCode})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                  Status: {metrics.periodStatus.toUpperCase()}
                </span>
                <button
                  onClick={() => navigate('/payroll')}
                  className="btn-primary text-xs px-3 py-1.5"
                >
                  Buka Penggajian
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl">
                <span className="text-[10px] uppercase font-bold text-appText-muted">Total Bruto</span>
                <div className="text-xl font-bold font-mono text-appText dark:text-appText-dark">
                  Rp {metrics.totalGross.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl">
                <span className="text-[10px] uppercase font-bold text-feedback-danger">Total Potongan</span>
                <div className="text-xl font-bold font-mono text-feedback-danger">
                  - Rp {metrics.totalDeductions.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-primary">Total Net (Take Home)</span>
                <div className="text-xl font-bold font-mono text-primary dark:text-primary-light">
                  Rp {metrics.totalNet.toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          </div>

          {/* Paycheck Status Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-appText-muted">Paychecks Diterbitkan</span>
              <div className="text-xl font-bold mt-1 text-appText dark:text-appText-dark">
                {metrics.paychecksCount} Slip
              </div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-blue-600">Terkunci (Final)</span>
              <div className="text-xl font-bold text-blue-600 mt-1">{metrics.lockedPaychecksCount} Slip</div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-amber-600">Reissued (Koreksi)</span>
              <div className="text-xl font-bold text-amber-600 mt-1">{metrics.reissuedPaychecksCount} Slip</div>
            </div>
            <div className="neu-surface p-4">
              <span className="text-[10px] uppercase font-bold text-primary">Staged Imports</span>
              <div className="text-xl font-bold text-primary mt-1">{metrics.stagedImportsCount} Berkas</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
