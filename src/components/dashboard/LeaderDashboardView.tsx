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
import type { RoleCode } from '../../types/auth';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

export interface LeaderDashboardViewProps {
  roleOverride?: RoleCode;
}

export function LeaderDashboardView({ roleOverride }: LeaderDashboardViewProps = {}) {
  const navigate = useNavigate();
  const { profile, roles, activeInstitution, isDemoSession } = useAuthStore();

  const isBranchLeader = roleOverride
    ? roleOverride === 'pimpinan_pesantren'
    : roles.some((r) => r.role_code === 'pimpinan_pesantren');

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
      <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <Building className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-semibold text-[var(--nx-brand)] tracking-wider">
              {isBranchLeader ? 'Pimpinan Pesantren' : 'Kepala Divisi'}
            </span>
            <h2 className="text-sm sm:text-base font-bold text-[var(--nx-text)]">
              {activeInstitution?.name || 'Cabang Ponpes At Tibyan'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => navigate('/leave')}
            className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs px-4 py-2 rounded-full font-medium cursor-pointer"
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
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">
                  {isBranchLeader ? 'Total Pegawai Cabang' : 'Bawahan Divisi'}
                </span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {isBranchLeader && branchMetrics
                    ? `${branchMetrics.branchEmployeesCount} Pegawai`
                    : `${leaderMetrics?.subordinatesCount ?? 0} Pegawai`}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Dalam lingkup otorisasi Anda
                </div>
              </div>
            </div>

            {/* Pending Approvals */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate('/leave')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/leave'); } }}
              className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)]/50 p-4 flex flex-col justify-between transition-colors focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] cursor-pointer"
              aria-label="Approval Cuti Menunggu"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-warning)]">Approval Cuti Menunggu</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-warning)] nx-tabular">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.pendingBranchApprovals
                    : leaderMetrics?.pendingTeamApprovals ?? 0}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">Memerlukan peninjauan Anda</div>
              </div>
            </div>

            {/* Cuti Hari Ini */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Cuti Hari Ini</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-info)] nx-tabular">
                  {leaderMetrics?.onLeaveTodayCount ?? 0} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">Anggota tim sedang izin/cuti</div>
              </div>
            </div>

            {/* Kontrak Mendekati Akhir */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate('/contracts')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/contracts'); } }}
              className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)]/50 p-4 flex flex-col justify-between transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Kontrak Berakhir (≤ 30 hr)</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
                  <FileBadge className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-warning)] nx-tabular">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.expiringContractsCount
                    : leaderMetrics?.expiringTeamContractsCount ?? 0}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">Segera jadwalkan evaluasi</div>
              </div>
            </div>
          </div>

          {/* Performance Evaluations Shortcut */}
          <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[var(--nx-brand)]" />
                <span>Penilaian Kinerja Rubrik Tim (KPI)</span>
              </h3>
              <button
                onClick={() => navigate('/performance')}
                className="text-xs text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
              >
                Buka Evaluasi Kinerja
              </button>
            </div>
            <p className="text-xs text-[var(--nx-text-2)]">
              Pantau pencapaian KPI berkala anggota tim Anda. Penilaian yang telah disetujui akan dipublikasikan ke profil pegawai.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
