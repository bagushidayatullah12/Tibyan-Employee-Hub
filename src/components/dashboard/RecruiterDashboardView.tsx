import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserPlus,
  Users,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  TrendingUp,
  Megaphone,
} from 'lucide-react';
import { recruiterMetricService } from '../../modules/dashboard/services/recruiterMetricService';
import type { RecruiterDashboardMetrics } from '../../types/dashboard';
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

export function RecruiterDashboardView() {
  const navigate = useNavigate();
  const { activeInstitution, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<RecruiterDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const envelope = await recruiterMetricService.getMetrics(
        activeInstitution?.id,
        isDemoSession
      );
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik rekrutmen.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeInstitution?.id, isDemoSession]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  if (loading) {
    return <DashboardSkeleton count={3} />;
  }

  if (errorMsg) {
    return <DashboardErrorState message={errorMsg} onRetry={loadData} />;
  }

  const recruitmentProgressScore =
    metrics && metrics.totalApplicationsCount > 0
      ? Math.min(
          100,
          Math.round(
            ((metrics.totalApplicationsCount - metrics.pendingScreeningCount) /
              metrics.totalApplicationsCount) *
              100
          )
        )
      : 100;

  return (
    <div className="space-y-6" data-testid="recruiter-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      <HeroHeader
        portalKind="recruiter"
        roleTitleId="Rekruter Hub"
        roleTitleAr="مركز التوظيف"
        branchLabel={activeInstitution?.name}
        profileCompleteness={recruitmentProgressScore}
        arcLabelId="Progres Screening"
        arcLabelAr="تقدم الفرز"
        customStatusPrimary={
          isAr ? (
            <>
              وظائف <strong className="font-semibold nx-tabular">{metrics?.activeJobsCount ?? 0} شاغر نشط</strong>
            </>
          ) : (
            <>
              Aktif <strong className="font-semibold nx-tabular">{metrics?.activeJobsCount ?? 0} lowongan</strong>
            </>
          )
        }
        customStatusSub={
          isAr
            ? `${metrics?.totalApplicationsCount ?? 0} متقدم • ${metrics?.pendingScreeningCount ?? 0} بانتظار الفرز`
            : `${metrics?.totalApplicationsCount ?? 0} pelamar • ${metrics?.pendingScreeningCount ?? 0} perlu screening`
        }
        customQuickActions={[
          {
            id: 'recruitment',
            path: '/recruitment',
            labelId: 'Pipeline Pelamar',
            labelAr: 'مسار المتقدمين',
            icon: UserPlus,
          },
          {
            id: 'careers',
            path: '/careers',
            labelId: 'Portal Karir',
            labelAr: 'بوابة الوظائف',
            icon: Briefcase,
          },
          {
            id: 'employees',
            path: '/employees',
            labelId: 'Data Pegawai',
            labelAr: 'بيانات الموظفين',
            icon: Users,
          },
          {
            id: 'announcements',
            path: '/announcements',
            labelId: 'Pengumuman',
            labelAr: 'الإعلانات',
            icon: Megaphone,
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

      {/* Top Banner */}
      <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <UserPlus className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)] uppercase tracking-wider">
                Talent Acquisition
              </span>
              <span className="text-[10px] font-mono text-[var(--nx-text-3)]">
                {activeInstitution?.name || 'Yayasan Ponpes At Tibyan'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--nx-text)] mt-0.5">
              {isAr ? 'إدارة التوظيف والمتقدمين' : 'Pipeline Rekrutmen & Lowongan Aktif'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.open('/careers', '_blank', 'noopener,noreferrer')}
            className="bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 active:scale-[0.98] transition-all text-xs px-3.5 py-2 flex items-center gap-1.5 rounded-full font-medium cursor-pointer"
            title="Buka portal karir publik"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Portal Karir</span>
          </button>
          <button
            onClick={() => navigate('/recruitment')}
            className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs px-4 py-2 flex items-center gap-1.5 rounded-full font-medium cursor-pointer"
          >
            <span>Kelola Kandidat</span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>
      </div>

      {!metrics || (metrics.activeJobsCount === 0 && metrics.totalApplicationsCount === 0) ? (
        <DashboardEmptyState
          title="Belum Ada Lowongan Aktif"
          description="Saat ini belum ada lowongan kerja yang dibuka atau berkas pelamar masuk."
          actionLabel="Buka Lowongan Baru"
          onAction={() => navigate('/recruitment')}
        />
      ) : (
        <>
          {/* Main KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Lowongan Terbuka */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Lowongan Dibuka</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center">
                  <Briefcase className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.activeJobsCount} Posisi
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Ditayangkan di portal karir santri/asatidz
                </div>
              </div>
            </div>

            {/* Total Pelamar */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Total Berkas Masuk</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-info)] nx-tabular">
                  {metrics.totalApplicationsCount} Pelamar
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Seluruh cabang & posisi
                </div>
              </div>
            </div>

            {/* Diterima / Konversi */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-success)]">Kandidat Diterima</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-success)] nx-tabular">
                  {metrics.hiredCount} Pegawai Baru
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Siap di-onboard ke data pegawai
                </div>
              </div>
            </div>
          </div>

          {/* 5-Stage Recruitment Funnel */}
          <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[var(--nx-brand)]" />
                <span>Tahapan Corong Seleksi (Funnel)</span>
              </h3>
              <button
                onClick={() => navigate('/recruitment')}
                className="text-xs text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
              >
                Buka Pipeline Lengkap
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-[12px] space-y-1">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-text-2)]">1. Masuk</span>
                <div className="text-xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.totalApplicationsCount}
                </div>
                <div className="text-[10px] text-[var(--nx-text-3)]">Pendaftar baru</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-warning-bg)] border border-[var(--nx-warning)]/25 rounded-[12px] space-y-1">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-warning)]">
                  2. Screening
                </span>
                <div className="text-xl font-semibold text-[var(--nx-warning)] nx-tabular">
                  {metrics.pendingScreeningCount}
                </div>
                <div className="text-[10px] text-[var(--nx-text-2)]">Seleksi berkas</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-info-bg)] border border-[var(--nx-info)]/25 rounded-[12px] space-y-1">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-info)]">
                  3. Interview
                </span>
                <div className="text-xl font-semibold text-[var(--nx-info)] nx-tabular">
                  {metrics.interviewStageCount}
                </div>
                <div className="text-[10px] text-[var(--nx-text-2)]">Wawancara & tes</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-brand-soft)] border border-[var(--nx-brand)]/25 rounded-[12px] space-y-1">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-brand)]">
                  4. Offering
                </span>
                <div className="text-xl font-semibold text-[var(--nx-brand)] nx-tabular">
                  {metrics.offeredCount}
                </div>
                <div className="text-[10px] text-[var(--nx-text-2)]">Penawaran kerja</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-success-bg)] border border-[var(--nx-success)]/25 rounded-[12px] space-y-1">
                <span className="text-[10px] uppercase font-semibold text-[var(--nx-success)]">
                  5. Diterima
                </span>
                <div className="text-xl font-semibold text-[var(--nx-success)] nx-tabular">
                  {metrics.hiredCount}
                </div>
                <div className="text-[10px] text-[var(--nx-text-2)]">Lolos seleksi</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
