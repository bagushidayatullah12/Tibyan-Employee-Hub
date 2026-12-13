import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
import { HeroHeader, type HeroQuickActionItem } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

const RECRUITER_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'recruitment',
    path: '/recruitment',
    labelId: 'Pipeline Pelamar',
    labelAr: 'مسار المتقدمين',
    requiredModule: 'recruitment',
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
    id: 'announcements',
    path: '/announcements',
    labelId: 'Pengumuman',
    labelAr: 'الإعلانات',
    requiredModule: 'announcements',
    icon: Megaphone,
  },
  {
    id: 'profile',
    path: '/profile',
    labelId: 'Profil Saya',
    labelAr: 'ملفي',
    requiredModule: 'profile',
    icon: Users,
  },
];

export function RecruiterDashboardView() {
  const navigate = useNavigate();
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const activeInstitutionName = useAuthStore((s) => s.activeInstitution?.name);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<RecruiterDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const hasLoadedOnceRef = useRef(false);

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const envelope = await recruiterMetricService.getMetrics(
        activeInstitutionId,
        isDemoSession
      );
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik rekrutmen.');
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeInstitutionId, isDemoSession]);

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
      : 0;

  const activeJobsCount = metrics?.activeJobsCount ?? 0;
  const totalApplicationsCount = metrics?.totalApplicationsCount ?? 0;
  const pendingScreeningCount = metrics?.pendingScreeningCount ?? 0;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          وظائف <strong className="font-semibold nx-tabular">{activeJobsCount} شاغر نشط</strong>
        </>
      ) : (
        <>
          Aktif <strong className="font-semibold nx-tabular">{activeJobsCount} lowongan</strong>
        </>
      ),
    [isAr, activeJobsCount]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `${totalApplicationsCount} متقدم • ${pendingScreeningCount} بانتظار الفرز`
        : `${totalApplicationsCount} pelamar • ${pendingScreeningCount} perlu screening`,
    [isAr, totalApplicationsCount, pendingScreeningCount]
  );

  const recruiterHeroNode = (
    <HeroHeader
      portalKind="recruiter"
      roleTitleId="Rekruter Hub"
      roleTitleAr="مركز التوظيف"
      branchLabel={activeInstitutionName}
      arcValue={recruitmentProgressScore}
      arcLabelId="Progres Screening"
      arcLabelAr="تقدم الفرز"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={RECRUITER_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="recruiter-dashboard">
        {recruiterHeroNode}
        <DashboardSkeleton count={3} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="recruiter-dashboard">
        {recruiterHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="recruiter-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {recruiterHeroNode}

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
      <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[var(--nx-ink)]">
        <div className="flex items-center gap-3">
          <UserPlus className="w-7 h-7 text-[var(--nx-ink)] shrink-0" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                Talent Acquisition
              </span>
              <span className="text-[var(--nx-ink)]">•</span>
              <span className="text-[11px] font-mono text-[var(--nx-ink)]">
                {activeInstitutionName || 'Yayasan Ponpes At Tibyan'}
              </span>
            </div>
            <h2 className="nx-section-title text-[var(--nx-ink)] mt-0.5">
              {isAr ? 'إدارة التوظيف والمتقدمين' : 'Pipeline Rekrutmen & Lowongan Aktif'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.open('/careers', '_blank', 'noopener,noreferrer')}
            className="h-9 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] active:scale-[0.98] transition-all text-xs sm:text-[13px] px-3.5 inline-flex items-center gap-1.5 rounded-full font-medium cursor-pointer"
            title="Buka portal karir publik"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Portal Karir</span>
          </button>
          <button
            onClick={() => navigate('/recruitment')}
            className="h-9 bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs sm:text-[13px] px-4 inline-flex items-center gap-1.5 rounded-full font-medium cursor-pointer"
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
          {/* Main KPI Grid (Monochrome Black & White) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Lowongan Terbuka */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] text-[var(--nx-ink)]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Lowongan Dibuka</span>
                <Briefcase className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.activeJobsCount} Posisi
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Ditayangkan di portal karir santri/asatidz
                </div>
              </div>
            </div>

            {/* Total Pelamar */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] text-[var(--nx-ink)]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Total Berkas Masuk</span>
                <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.totalApplicationsCount} Pelamar
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Seluruh cabang & posisi
                </div>
              </div>
            </div>

            {/* Diterima / Konversi */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] text-[var(--nx-ink)]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Kandidat Diterima</span>
                <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.hiredCount} Pegawai Baru
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Siap di-onboard ke data pegawai
                </div>
              </div>
            </div>
          </div>

          {/* 5-Stage Recruitment Funnel */}
          <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-5 space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between">
              <h3 className="nx-card-title text-[13px] font-bold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>Tahapan Corong Seleksi (Funnel)</span>
              </h3>
              <button
                onClick={() => navigate('/recruitment')}
                className="text-xs text-[var(--nx-ink)] font-semibold hover:underline cursor-pointer"
              >
                Buka Pipeline Lengkap
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[12px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)]">1. Masuk</span>
                <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {metrics.totalApplicationsCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)]">Pendaftar baru</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[12px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)]">
                  2. Screening
                </span>
                <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {metrics.pendingScreeningCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)]">Seleksi berkas</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[12px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)]">
                  3. Interview
                </span>
                <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {metrics.interviewStageCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)]">Wawancara & tes</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[12px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)]">
                  4. Offering
                </span>
                <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {metrics.offeredCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)]">Penawaran kerja</div>
              </div>

              <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-[12px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[11px] uppercase font-semibold text-[var(--nx-ink)]">
                  5. Diterima
                </span>
                <div className="text-xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {metrics.hiredCount}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)]">Lolos seleksi</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
