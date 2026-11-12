import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banknote, Users, CalendarClock, FileText } from 'lucide-react';
import { payrollMetricService } from '../../modules/dashboard/services/payrollMetricService';
import type { PayrollDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { HeroHeader } from '../layout/HeroHeader';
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
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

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

  const payrollProgressRatio =
    metrics && metrics.paychecksCount > 0
      ? Math.min(100, Math.round((metrics.lockedPaychecksCount / metrics.paychecksCount) * 100))
      : 100;

  return (
    <div className="space-y-6" data-testid="payroll-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      <HeroHeader
        portalKind="payroll"
        roleTitleId="Admin Payroll Hub"
        roleTitleAr="مركز كشف الرواتب"
        branchLabel={activeInstitution?.name}
        profileCompleteness={payrollProgressRatio}
        arcLabelId="Finalisasi Slip"
        arcLabelAr="اعتماد القسائم"
        customStatusPrimary={
          isAr ? (
            <>
              قسائم <strong className="font-semibold nx-tabular">{metrics?.paychecksCount ?? 0} راتب</strong>
            </>
          ) : (
            <>
              Terbit <strong className="font-semibold nx-tabular">{metrics?.paychecksCount ?? 0} slip gaji</strong>
            </>
          )
        }
        customStatusSub={
          isAr
            ? `الفترة: ${metrics?.activePeriodName || 'غير محددة'} • ${metrics?.lockedPaychecksCount ?? 0} مقفلة`
            : `Periode: ${metrics?.activePeriodName || 'Belum Aktif'} • ${metrics?.lockedPaychecksCount ?? 0} terkunci`
        }
        customQuickActions={[
          {
            id: 'payroll',
            path: '/payroll',
            labelId: 'Periode Payroll',
            labelAr: 'فترات الرواتب',
            icon: Banknote,
          },
          {
            id: 'employees',
            path: '/employees',
            labelId: 'Data Pegawai',
            labelAr: 'بيانات الموظفين',
            icon: Users,
          },
          {
            id: 'attendance',
            path: '/attendance',
            labelId: 'Rekap Presensi',
            labelAr: 'سجل الحضور',
            icon: CalendarClock,
          },
          {
            id: 'reports',
            path: '/reports',
            labelId: 'Laporan Gaji',
            labelAr: 'تقارير الرواتب',
            icon: FileText,
          },
        ]}
      />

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
          {/* Active Period & Disbursement Cards (Financial Surface Solidity: no wash/gradient, hairline-strong borders) */}
          <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline-strong)] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--nx-hairline)] pb-3">
              <div>
                <span className="text-[10px] font-semibold uppercase text-[var(--nx-brand)] tracking-wider">Periode Aktif Penggajian</span>
                <h2 className="text-lg font-bold text-[var(--nx-text)]">
                  {metrics.activePeriodName} ({metrics.activePeriodCode})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                  <span>Status: {metrics.periodStatus.toUpperCase()}</span>
                </span>
                <button
                  onClick={() => navigate('/payroll')}
                  className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs px-4 py-1.5 rounded-full font-medium cursor-pointer"
                >
                  Buka Penggajian
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] rounded-[12px]">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-text-2)]">Total Bruto</span>
                <div className="text-xl font-semibold nx-tabular text-[var(--nx-text)] mt-0.5">
                  Rp {metrics.totalGross.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] rounded-[12px]">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-danger)]">Total Potongan</span>
                <div className="text-xl font-semibold nx-tabular text-[var(--nx-danger)] mt-0.5">
                  - Rp {metrics.totalDeductions.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-brand)]/40 rounded-[12px]">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-brand)]">Total Net (Take Home)</span>
                <div className="text-xl font-semibold nx-tabular text-[var(--nx-brand)] mt-0.5">
                  Rp {metrics.totalNet.toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          </div>

          {/* Paycheck Status Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[16px] p-4">
              <span className="text-[10px] uppercase font-semibold text-[var(--nx-text-2)]">Paychecks Diterbitkan</span>
              <div className="text-xl font-semibold nx-tabular mt-1 text-[var(--nx-text)]">
                {metrics.paychecksCount} Slip
              </div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[16px] p-4">
              <span className="text-[10px] uppercase font-semibold text-[var(--nx-info)]">Terkunci (Final)</span>
              <div className="text-xl font-semibold nx-tabular text-[var(--nx-info)] mt-1">{metrics.lockedPaychecksCount} Slip</div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[16px] p-4">
              <span className="text-[10px] uppercase font-semibold text-[var(--nx-warning)]">Reissued (Koreksi)</span>
              <div className="text-xl font-semibold nx-tabular text-[var(--nx-warning)] mt-1">{metrics.reissuedPaychecksCount} Slip</div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[16px] p-4">
              <span className="text-[10px] uppercase font-semibold text-[var(--nx-brand)]">Staged Imports</span>
              <div className="text-xl font-semibold nx-tabular text-[var(--nx-brand)] mt-1">{metrics.stagedImportsCount} Berkas</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
