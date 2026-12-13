import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banknote, Megaphone, BookOpen, FileText } from 'lucide-react';
import { payrollMetricService } from '../../modules/dashboard/services/payrollMetricService';
import type { PayrollDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { HeroHeader, type HeroQuickActionItem } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

const PAYROLL_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'payroll',
    path: '/payroll',
    labelId: 'Periode Payroll',
    labelAr: 'فترات الرواتب',
    requiredModule: 'payroll_import',
    icon: Banknote,
  },
  {
    id: 'reports',
    path: '/reports',
    labelId: 'Laporan Gaji',
    labelAr: 'تقارير الرواتب',
    requiredModule: 'reports',
    icon: FileText,
  },
  {
    id: 'announcements',
    path: '/announcements',
    labelId: 'Pengumuman',
    labelAr: 'الإعلانات',
    requiredModule: 'announcements',
    icon: Megaphone,
  },
  {
    id: 'sop',
    path: '/sop',
    labelId: 'SOP Kerja',
    labelAr: 'إجراءات العمل',
    requiredModule: 'work_sop',
    icon: BookOpen,
  },
];

export function PayrollDashboardView() {
  const navigate = useNavigate();
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const activeInstitutionName = useAuthStore((s) => s.activeInstitution?.name);
  const firstInstitutionId = useAuthStore((s) => s.institutions[0]?.id);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<PayrollDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const hasLoadedOnceRef = useRef(false);

  const currentInstId = activeInstitutionId || firstInstitutionId || '';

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
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentInstId, isDemoSession]);

  useEffect(() => {
    if (hasLoadedOnceRef.current) {
      setLoading(true);
    }
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const payrollProgressRatio =
    metrics && metrics.paychecksCount > 0
      ? Math.min(100, Math.round((metrics.lockedPaychecksCount / metrics.paychecksCount) * 100))
      : 0;

  const paychecksCount = metrics?.paychecksCount ?? 0;
  const activePeriodName = metrics?.activePeriodName || '';
  const lockedPaychecksCount = metrics?.lockedPaychecksCount ?? 0;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          قسائم <strong className="font-semibold nx-tabular">{paychecksCount} راتب</strong>
        </>
      ) : (
        <>
          Terbit <strong className="font-semibold nx-tabular">{paychecksCount} slip gaji</strong>
        </>
      ),
    [isAr, paychecksCount]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `الفترة: ${activePeriodName || 'غير محددة'} • ${lockedPaychecksCount} مقفلة`
        : `Periode: ${activePeriodName || 'Belum Aktif'} • ${lockedPaychecksCount} terkunci`,
    [isAr, activePeriodName, lockedPaychecksCount]
  );

  const payrollHeroNode = (
    <HeroHeader
      portalKind="payroll"
      roleTitleId="Admin Payroll Hub"
      roleTitleAr="مركز كشف الرواتب"
      branchLabel={activeInstitutionName}
      arcValue={payrollProgressRatio}
      arcLabelId="Finalisasi Slip"
      arcLabelAr="اعتماد القسائم"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={PAYROLL_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="payroll-dashboard">
        {payrollHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="payroll-dashboard">
        {payrollHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="payroll-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {payrollHeroNode}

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
          description={`Cabang ${activeInstitutionName || 'ini'} belum memiliki periode penggajian aktif.`}
          actionLabel="Buka Modul Payroll"
          onAction={() => navigate('/payroll')}
        />
      ) : (
        <>
          {/* Active Period & Disbursement Cards (Financial Surface Solidity: no wash/gradient, hairline-strong borders) */}
          <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline-strong)] p-5 space-y-3 text-[var(--nx-ink)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--nx-hairline)] pb-3">
              <div>
                <span className="nx-eyebrow block uppercase">Periode Aktif Penggajian</span>
                <h2 className="nx-section-title text-[var(--nx-ink)]">
                  {metrics.activePeriodName} ({metrics.activePeriodCode})
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                  <span>Status: {metrics.periodStatus.toUpperCase()}</span>
                </span>
                <button
                  onClick={() => navigate('/payroll')}
                  className="h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs sm:text-[13px] font-semibold inline-flex items-center cursor-pointer"
                >
                  Buka Penggajian
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Total Bruto</span>
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">
                  Rp {metrics.totalGross.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Total Potongan</span>
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">
                  - Rp {metrics.totalDeductions.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="p-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Total Net (Take Home)</span>
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">
                  Rp {metrics.totalNet.toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          </div>

          {/* Paycheck Status Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[22px] p-4 shadow-none">
              <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Paychecks Diterbitkan</span>
              <div className="text-xl sm:text-2xl font-bold nx-tabular mt-1 text-[var(--nx-ink)]">
                {metrics.paychecksCount} Slip
              </div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[22px] p-4 shadow-none">
              <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Terkunci (Final)</span>
              <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">{metrics.lockedPaychecksCount} Slip</div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[22px] p-4 shadow-none">
              <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Reissued (Koreksi)</span>
              <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">{metrics.reissuedPaychecksCount} Slip</div>
            </div>
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[22px] p-4 shadow-none">
              <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)] opacity-75">Staged Imports</span>
              <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] mt-1">{metrics.stagedImportsCount} Berkas</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
