import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Clock,
  FileBadge,
  Award,
  Building,
} from 'lucide-react';
import { leaderMetricService } from '../../modules/dashboard/services/leaderMetricService';
import type { LeaderDashboardMetrics, BranchLeaderDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export function LeaderDashboardView() {
  const navigate = useNavigate();
  const { profile, roles, activeInstitution, isDemoSession } = useAuthStore();

  const isBranchLeader = roles.some(
    (r) => r.role_code === 'pimpinan_pesantren' || r.role_code === 'kepala_cabang'
  );

  const [leaderMetrics, setLeaderMetrics] = useState<LeaderDashboardMetrics | null>(null);
  const [branchMetrics, setBranchMetrics] = useState<BranchLeaderDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const mergedErrors: Record<string, string> = {};

      // 1. Leader metrics
      const leaderEnv = await leaderMetricService.getLeaderMetrics(
        profile?.id || '',
        undefined,
        isDemoSession
      );
      setLeaderMetrics(leaderEnv.data);
      setIsRealData(leaderEnv.isRealData);
      setLastUpdated(leaderEnv.lastUpdated);
      Object.assign(mergedErrors, leaderEnv.partialErrors);

      // 2. Branch metrics if branch head
      if (isBranchLeader && activeInstitution?.id) {
        const branchEnv = await leaderMetricService.getBranchLeaderMetrics(
          activeInstitution.id,
          isDemoSession
        );
        setBranchMetrics(branchEnv.data);
        Object.assign(mergedErrors, branchEnv.partialErrors);
      }

      setPartialErrors(mergedErrors);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik pimpinan.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id, isBranchLeader, activeInstitution?.id, isDemoSession]);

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
    <div className="space-y-6" data-testid="leader-dashboard">
      {/* Meta Header */}
      <DashboardMetaHeader
        lastUpdated={lastUpdated}
        isRealData={isRealData}
        onRefresh={handleRefresh}
        isRefreshing={refreshing}
      />

      {/* Partial Errors Banner */}
      <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

      {/* Scope Banner */}
      <div className="neu-surface p-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-primary">
              {isBranchLeader ? 'Pimpinan / Kepala Cabang' : 'Kepala Divisi'}
            </span>
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              {activeInstitution?.name || 'Cabang Ponpes At Tibyan'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/leave')}
            className="btn-primary text-xs px-3 py-1.5"
          >
            Review Antrean Cuti
          </button>
        </div>
      </div>

      {!leaderMetrics && !branchMetrics ? (
        <DashboardEmptyState
          title="Tidak Ada Data Tim"
          description="Belum ada penugasan bawahan pada lingkup Anda."
        />
      ) : (
        <>
          {/* Main KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Subordinates Count */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">
                  {isBranchLeader ? 'Total Pegawai Cabang' : 'Bawahan Divisi'}
                </span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {isBranchLeader && branchMetrics
                    ? `${branchMetrics.branchEmployeesCount} Pegawai`
                    : `${leaderMetrics?.subordinatesCount ?? 0} Pegawai`}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Dalam lingkup otorisasi Anda
                </div>
              </div>
            </div>

            {/* Pending Approvals */}
            <div
              onClick={() => navigate('/leave')}
              className="neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-amber-500/40 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-600">Approval Cuti Menunggu</span>
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-amber-600">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.pendingBranchApprovals
                    : leaderMetrics?.pendingTeamApprovals ?? 0}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Memerlukan peninjauan Anda</div>
              </div>
            </div>

            {/* Cuti Hari Ini */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Cuti Hari Ini</span>
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-blue-600">
                  {leaderMetrics?.onLeaveTodayCount ?? 0} Orang
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Anggota tim sedang izin/cuti</div>
              </div>
            </div>

            {/* Kontrak Mendekati Akhir */}
            <div
              onClick={() => navigate('/contracts')}
              className="neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-feedback-warning transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Kontrak Berakhir (≤ 30 hr)</span>
                <div className="p-2.5 rounded-xl bg-feedback-warning/10 text-feedback-warning">
                  <FileBadge className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-feedback-warning">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.expiringContractsCount
                    : leaderMetrics?.expiringTeamContractsCount ?? 0}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Segera jadwalkan evaluasi</div>
              </div>
            </div>
          </div>

          {/* Performance Evaluations Shortcut */}
          <div className="neu-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
                <Award className="w-4 h-4 text-primary" />
                <span>Penilaian Kinerja Rubrik Tim (KPI)</span>
              </h3>
              <button
                onClick={() => navigate('/performance')}
                className="text-xs text-primary font-semibold hover:underline"
              >
                Buka Evaluasi Kinerja
              </button>
            </div>
            <p className="text-xs text-appText-muted">
              Pantau pencapaian KPI berkala anggota tim Anda. Penilaian yang telah disetujui akan dipublikasikan ke profil pegawai.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
