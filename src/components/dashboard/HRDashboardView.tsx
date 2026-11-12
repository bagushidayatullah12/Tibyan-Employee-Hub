import { useState, useEffect, useCallback } from 'react';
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
import { HeroHeader } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';
import { Card } from '../ui';

export function HRDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, institutions, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<HRDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const currentInstId = activeInstitution?.id || institutions[0]?.id || '';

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
      : 100;

  const hrHeroNode = (
    <HeroHeader
      portalKind="hr"
      roleTitleId="Admin HR Hub"
      roleTitleAr="مركز الموارد البشرية"
      branchLabel={activeInstitution?.name}
      profileCompleteness={hrCompletenessRatio}
      arcLabelId="Kelengkapan SDM"
      arcLabelAr="اكتمال بيانات الموظفين"
      customStatusPrimary={
        isAr ? (
          <>
            نشط <strong className="font-semibold nx-tabular">{metrics?.totalEmployees ?? 0} موظف</strong>
          </>
        ) : (
          <>
            Aktif <strong className="font-semibold nx-tabular">{metrics?.totalEmployees ?? 0} pegawai</strong>
          </>
        )
      }
      customStatusSub={
        isAr
          ? `${metrics?.pendingLeaveApprovals ?? 0} إجازات • ${metrics?.pendingDocumentVerifications ?? 0} وثائق بانتظار التحقق`
          : `${metrics?.pendingLeaveApprovals ?? 0} cuti • ${metrics?.pendingDocumentVerifications ?? 0} dokumen menunggu verifikasi`
      }
      customQuickActions={[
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
          labelId: 'Dokumen',
          labelAr: 'الوثائق',
          icon: FileCheck,
        },
      ]}
    />
  );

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
          description={`Cabang ${activeInstitution?.name || 'ini'} belum memiliki pegawai aktif.`}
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

      {/* Main KPI Cards using UI Card (Calm Admin 16px) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Pegawai */}
        <Card className="p-4 flex flex-col justify-between rounded-[16px]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Total Pegawai Aktif</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
              {metrics.totalEmployees}
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
              Telah resign tahun ini: <span className="nx-tabular font-medium">{metrics.resignedThisYear}</span>
            </div>
          </div>
        </Card>

        {/* Incomplete Data Alert */}
        <Card
          onClick={() => navigate('/employees')}
          className={`p-4 flex flex-col justify-between rounded-[16px] cursor-pointer hover:bg-[var(--nx-field)]/50 hover:border-[var(--nx-hairline-strong)] transition-colors ${
            metrics.incompleteDataCount > 0 ? 'border-[var(--nx-warning)]/40' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-warning)]">Data Incomplete</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-semibold text-[var(--nx-warning)] nx-tabular">
              {metrics.incompleteDataCount} Pegawai
            </div>
            <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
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
          className="p-4 flex flex-col justify-between rounded-[16px] hover:bg-[var(--nx-field)]/50 hover:border-[var(--nx-hairline-strong)] transition-colors focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] cursor-pointer"
          aria-label="Verifikasi Dokumen Pegawai"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Verifikasi Dokumen</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center">
              <FileCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            {partialErrors.documents ? (
              <div className="text-xs text-[var(--nx-danger)]">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl font-semibold text-[var(--nx-info)] nx-tabular">
                  {metrics.pendingDocumentVerifications}
                </div>
                <div className="text-[11px] text-[var(--nx-danger)] font-medium mt-0.5">
                  <span className="nx-tabular">{metrics.expiredDocumentsCount}</span> dokumen kadaluarsa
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
          className="p-4 flex flex-col justify-between rounded-[16px] hover:bg-[var(--nx-field)]/50 hover:border-[var(--nx-hairline-strong)] transition-colors focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] cursor-pointer"
          aria-label="Antrean Cuti HR"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nx-text-2)]">Antrean Cuti HR</span>
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            {partialErrors.leaves ? (
              <div className="text-xs text-[var(--nx-danger)]">Gagal memuat</div>
            ) : (
              <>
                <div className="text-2xl font-semibold text-[var(--nx-warning)] nx-tabular">
                  {metrics.pendingLeaveApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Menunggu final approval dari HR
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Contract Expiration Radar (3, 2, 1 month buckets) */}
      <Card className="rounded-[20px] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
            <FileBadge className="w-4 h-4 text-[var(--nx-brand)]" />
            <span>Radar Jatuh Tempo Kontrak Kerja</span>
          </h3>
          <button
            onClick={() => navigate('/contracts')}
            className="text-xs font-semibold text-[var(--nx-brand)] hover:underline cursor-pointer"
          >
            Lihat Semua Kontrak
          </button>
        </div>

        {partialErrors.contracts ? (
          <div className="p-3 bg-[var(--nx-danger-bg)] border border-[var(--nx-danger)]/25 text-[var(--nx-danger)] rounded-[12px] text-xs">
            Gagal memuat radar kontrak kerja: {partialErrors.contracts}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 bg-[var(--nx-danger-bg)] border border-[var(--nx-danger)]/25 rounded-[16px]">
              <div className="text-[10px] uppercase font-semibold text-[var(--nx-danger)]">Dalam 1 Bulan</div>
              <div className="text-xl font-semibold text-[var(--nx-danger)] mt-1 nx-tabular">
                {metrics.expiringContracts1Month} Kontrak
              </div>
              <div className="text-[10px] text-[var(--nx-text-2)] mt-0.5">Prioritas tinggi perpanjangan</div>
            </div>

            <div className="p-3.5 bg-[var(--nx-warning-bg)] border border-[var(--nx-warning)]/25 rounded-[16px]">
              <div className="text-[10px] uppercase font-semibold text-[var(--nx-warning)]">Dalam 2 Bulan</div>
              <div className="text-xl font-semibold text-[var(--nx-warning)] mt-1 nx-tabular">
                {metrics.expiringContracts2Months} Kontrak
              </div>
              <div className="text-[10px] text-[var(--nx-text-2)] mt-0.5">Perlu evaluasi kinerja</div>
            </div>

            <div className="p-3.5 bg-[var(--nx-info-bg)] border border-[var(--nx-info)]/25 rounded-[16px]">
              <div className="text-[10px] uppercase font-semibold text-[var(--nx-info)]">Dalam 3 Bulan</div>
              <div className="text-xl font-semibold text-[var(--nx-info)] mt-1 nx-tabular">
                {metrics.expiringContracts3Months} Kontrak
              </div>
              <div className="text-[10px] text-[var(--nx-text-2)] mt-0.5">Monitoring persiapan</div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
