import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { payrollMetricService } from '../../modules/dashboard/services/payrollMetricService';
import type { PayrollDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export function PayrollDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, institutions, isDemoSession } = useAuthStore();

  const [metrics, setMetrics] = useState<PayrollDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const currentInstId = activeInstitution?.id || institutions[0]?.id || '';

  const loadData = useCallback(async () => {
    if (!currentInstId) {
      setErrorMsg('Pilih cabang pesantren terlebih dahulu untuk melihat dashboard payroll.');
      setLoading(false);
      return;
    }

    setErrorMsg(null);
    try {
      const envelope = await payrollMetricService.getMetrics(currentInstId, isDemoSession);
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Admin Payroll.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentInstId, isDemoSession]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  if (loading) {
    return <DashboardSkeleton count={4} />;
  }

  if (errorMsg) {
    return <DashboardErrorState message={errorMsg} onRetry={loadData} />;
  }

  return (
    <div className="space-y-6" data-testid="payroll-dashboard">
      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

      {!metrics || metrics.periodStatus === 'none' ? (
        <DashboardEmptyState
          title="Belum Ada Periode Penggajian"
          description={`Cabang ${activeInstitution?.name || 'ini'} belum memiliki periode penggajian aktif.`}
          actionLabel="Buka Modul Payroll"
          onAction={() => navigate('/payroll')}
        />
      ) : (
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
