import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  AlertTriangle,
  FileCheck,
  FileBadge,
} from 'lucide-react';
import { hrMetricService } from '../../modules/dashboard/services/hrMetricService';
import type { HRDashboardMetrics } from '../../types/dashboard';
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
import { Card } from '../ui';

const HR_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'employees',
    path: '/employees',
    labelId: 'Data Pegawai',
    labelAr: 'بيانات الموظفين',
    icon: Users,
  },
  {
    id: 'leave',
    path: '/leave',
    labelId: 'Approval Cuti',
    labelAr: 'اعتماد الإجازات',
    icon: CalendarClock,
  },
  {
    id: 'contracts',
    path: '/contracts',
    labelId: 'Kontrak & SK',
    labelAr: 'العقود والقرارات',
    icon: FileBadge,
  },
  {
    id: 'documents',
    path: '/documents',
    labelId: 'Dokumen Pegawai',
    labelAr: 'وثائق الموظفين',
    icon: FileCheck,
  },
];

export function HRDashboardView() {
  const navigate = useNavigate();
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const activeInstitutionName = useAuthStore((s) => s.activeInstitution?.name);
  const firstInstitutionId = useAuthStore((s) => s.institutions[0]?.id);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<HRDashboardMetrics | null>(null);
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
      setErrorMsg('Pilih cabang pesantren terlebih dahulu untuk melihat dashboard HR.');
      setLoading(false);
      return;
    }

    setErrorMsg(null);
    try {
      const envelope = await hrMetricService.getMetrics(currentInstId, isDemoSession);
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik Admin HR.');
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

  const hrCompletenessRatio =
    metrics && metrics.totalEmployees > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((metrics.totalEmployees - metrics.incompleteDataCount) /
                metrics.totalEmployees) *
                100
            )
          )
        )
      : 0;

  const totalEmployees = metrics?.totalEmployees ?? 0;
  const pendingLeaveApprovals = metrics?.pendingLeaveApprovals ?? 0;
  const pendingDocumentVerifications = metrics?.pendingDocumentVerifications ?? 0;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          نشط <strong className="font-semibold nx-tabular">{totalEmployees} موظف</strong>
        </>
      ) : (
        <>
          Aktif <strong className="font-semibold nx-tabular">{totalEmployees} pegawai</strong>
        </>
      ),
    [isAr, totalEmployees]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `${pendingLeaveApprovals} إجازات • ${pendingDocumentVerifications} وثائق بانتظار التحقق`
        : `${pendingLeaveApprovals} cuti • ${pendingDocumentVerifications} dokumen menunggu verifikasi`,
    [isAr, pendingLeaveApprovals, pendingDocumentVerifications]
  );

  const hrHeroNode = (
    <HeroHeader
      portalKind="hr"
      roleTitleId={null}
      roleTitleAr={null}
      branchLabel={null}
      pageSubtitleId={null}
      pageSubtitleAr={null}
      headerAction={null}
      arcValue={hrCompletenessRatio}
      arcLabelId="Kelengkapan SDM"
      arcLabelAr="اكتمال بيانات الموظفين"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={HR_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="hr-dashboard">
        {hrHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="hr-dashboard">
        {hrHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  if (!metrics || metrics.totalEmployees === 0) {
    return (
      <div className="space-y-4" data-testid="hr-dashboard">
        {hrHeroNode}
        <DashboardMetaHeader
          lastUpdated={lastUpdated}
          isRealData={isRealData}
          onRefresh={handleRefresh}
          isRefreshing={refreshing}
        />
        <DashboardEmptyState
          title="Belum Ada Pegawai Terdaftar"
          description={`Cabang ${activeInstitutionName || 'ini'} belum memiliki pegawai aktif.`}
          actionLabel="Tambah Pegawai Baru"
          onAction={() => navigate('/employees')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="hr-dashboard">
      {hrHeroNode}

      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner if any sub-query failed */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

      {/* Main KPI Cards using Hero Banner Card Design (Monochrome Black & White) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Pegawai */}
        <Card className="p-4 sm:p-5 flex flex-col justify-between rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">
              Total Pegawai Aktif
            </span>
            <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
              {metrics.totalEmployees}
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
              Telah resign tahun ini: <span className="nx-tabular font-medium text-[var(--nx-ink)]">{metrics.resignedThisYear}</span>
            </div>
          </div>
        </Card>

        {/* Incomplete Data Alert */}
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/employees')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/employees'); } }}
          className="p-4 sm:p-5 flex flex-col justify-between rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-none cursor-pointer transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
          aria-label="Data Incomplete"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">
              Data Incomplete
            </span>
            <AlertTriangle className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
              {metrics.incompleteDataCount} Pegawai
            </div>
            <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
              Belum melengkapi NIK / Rekening Bank
            </div>
          </div>
        </Card>

        {/* Pending Document Verifications */}
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/documents')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/documents'); } }}
          className="p-4 sm:p-5 flex flex-col justify-between rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-none hover:border-[var(--nx-hairline-strong)] transition-all active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
          aria-label="Verifikasi Dokumen Pegawai"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">
              Verifikasi Dokumen
            </span>
            <FileCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-3">
            {partialErrors.documents ? (
              <div className="text-xs text-[var(--nx-ink)]">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.pendingDocumentVerifications}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  <span className="nx-tabular font-medium text-[var(--nx-ink)]">{metrics.expiredDocumentsCount}</span> dokumen kadaluarsa
                </div>
              </>
            )}
          </div>
        </Card>

        {/* Pending Leave Approvals */}
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate('/leave')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/leave'); } }}
          className="p-4 sm:p-5 flex flex-col justify-between rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-none hover:border-[var(--nx-hairline-strong)] transition-all active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
          aria-label="Antrean Cuti HR"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--nx-ink)]">
              Antrean Cuti HR
            </span>
            <CalendarClock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          </div>
          <div className="mt-3">
            {partialErrors.leaves ? (
              <div className="text-xs text-[var(--nx-ink)]">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Menunggu final approval dari HR
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Contract Expiration Radar (3, 2, 1 month buckets) */}
      <Card className="rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-4 shadow-none">
        <div className="flex items-center justify-between">
          <h3 className="nx-card-title uppercase tracking-wider text-[13px] font-bold text-[var(--nx-ink)] flex items-center gap-2">
            <FileBadge className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <span>Radar Jatuh Tempo Kontrak Kerja</span>
          </h3>
          <button
            onClick={() => navigate('/contracts')}
            className="text-xs font-semibold text-[var(--nx-ink)] hover:underline cursor-pointer"
          >
            Lihat Semua Kontrak
          </button>
        </div>

        {partialErrors.contracts ? (
          <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl text-xs">
            Gagal memuat radar kontrak kerja: {partialErrors.contracts}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] transition-all hover:border-[var(--nx-hairline-strong)]">
              <span className="block text-[11px] font-bold text-[var(--nx-ink)] opacity-75 tracking-wider uppercase">
                Dalam 1 Bulan
              </span>
              <div className="text-xl sm:text-2xl font-bold text-[var(--nx-ink)] mt-2 nx-tabular tracking-tight">
                {metrics.expiringContracts1Month} Kontrak
              </div>
              <div className="text-[11px] text-[var(--nx-ink)] mt-1">
                Prioritas tinggi perpanjangan
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] transition-all hover:border-[var(--nx-hairline-strong)]">
              <span className="block text-[11px] font-bold text-[var(--nx-ink)] opacity-75 tracking-wider uppercase">
                Dalam 2 Bulan
              </span>
              <div className="text-xl sm:text-2xl font-bold text-[var(--nx-ink)] mt-2 nx-tabular tracking-tight">
                {metrics.expiringContracts2Months} Kontrak
              </div>
              <div className="text-[11px] text-[var(--nx-ink)] mt-1">
                Perlu evaluasi kinerja
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] transition-all hover:border-[var(--nx-hairline-strong)]">
              <span className="block text-[11px] font-bold text-[var(--nx-ink)] opacity-75 tracking-wider uppercase">
                Dalam 3 Bulan
              </span>
              <div className="text-xl sm:text-2xl font-bold text-[var(--nx-ink)] mt-2 nx-tabular tracking-tight">
                {metrics.expiringContracts3Months} Kontrak
              </div>
              <div className="text-[11px] text-[var(--nx-ink)] mt-1">
                Monitoring persiapan
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
