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
} from 'lucide-react';
import { recruiterMetricService } from '../../modules/dashboard/services/recruiterMetricService';
import type { RecruiterDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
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

  return (
    <div className="space-y-6" data-testid="recruiter-dashboard">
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
      <div className="neu-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-primary text-white shadow-md">
            <UserPlus className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                Talent Acquisition
              </span>
              <span className="text-[10px] font-mono text-appText-muted">
                {activeInstitution?.name || 'Yayasan Ponpes At Tibyan'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-appText dark:text-appText-dark mt-0.5">
              {isAr ? 'إدارة التوظيف والمتقدمين' : 'Pipeline Rekrutmen & Lowongan Aktif'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.open('/careers', '_blank')}
            className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
            title="Buka portal karir publik"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Portal Karir Publik</span>
          </button>
          <button
            onClick={() => navigate('/recruitment')}
            className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
          >
            <span>Kelola Kandidat</span>
            <ArrowRight className="w-3.5 h-3.5" />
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
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Lowongan Dibuka</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Briefcase className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {metrics.activeJobsCount} Posisi
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Ditayangkan di portal karir santri/asatidz
                </div>
              </div>
            </div>

            {/* Total Pelamar */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Total Berkas Masuk</span>
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-blue-600">
                  {metrics.totalApplicationsCount} Pelamar
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Seluruh cabang & posisi
                </div>
              </div>
            </div>

            {/* Diterima / Konversi */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-feedback-success">Kandidat Diterima</span>
                <div className="p-2.5 rounded-xl bg-feedback-success/10 text-feedback-success">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-feedback-success">
                  {metrics.hiredCount} Pegawai Baru
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Siap di-onboard ke data pegawai
                </div>
              </div>
            </div>
          </div>

          {/* 5-Stage Recruitment Funnel */}
          <div className="neu-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-primary" />
                <span>Tahapan Corong Seleksi (Funnel)</span>
              </h3>
              <button
                onClick={() => navigate('/recruitment')}
                className="text-xs text-primary font-semibold hover:underline"
              >
                Buka Pipeline Lengkap
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-appText-muted">1. Masuk</span>
                <div className="text-xl font-bold text-appText dark:text-appText-dark">
                  {metrics.totalApplicationsCount}
                </div>
                <div className="text-[10px] text-appText-muted">Pendaftar baru</div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">
                  2. Screening
                </span>
                <div className="text-xl font-bold text-amber-700 dark:text-amber-400">
                  {metrics.pendingScreeningCount}
                </div>
                <div className="text-[10px] text-amber-600/80">Seleksi berkas</div>
              </div>

              <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-blue-700 dark:text-blue-400">
                  3. Interview
                </span>
                <div className="text-xl font-bold text-blue-700 dark:text-blue-400">
                  {metrics.interviewStageCount}
                </div>
                <div className="text-[10px] text-blue-600/80">Wawancara & tes</div>
              </div>

              <div className="p-3 bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-purple-700 dark:text-purple-400">
                  4. Offering
                </span>
                <div className="text-xl font-bold text-purple-700 dark:text-purple-400">
                  {metrics.offeredCount}
                </div>
                <div className="text-[10px] text-purple-600/80">Penawaran kerja</div>
              </div>

              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded-xl space-y-1">
                <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">
                  5. Diterima
                </span>
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {metrics.hiredCount}
                </div>
                <div className="text-[10px] text-emerald-600/80">Lolos seleksi</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
