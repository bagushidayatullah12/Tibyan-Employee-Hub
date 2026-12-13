import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Clock,
  FileBadge,
  Award,
  Building,
  Target,
  Fingerprint,
  BarChart3,
} from 'lucide-react';
import { leaderMetricService } from '../../modules/dashboard/services/leaderMetricService';
import type { LeaderDashboardMetrics, BranchLeaderDashboardMetrics } from '../../types/dashboard';
import type { RoleCode } from '../../types/auth';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { canAccessModule } from '../../modules/auth/scopeResolver';
import { HeroHeader, type HeroQuickActionItem } from '../layout/HeroHeader';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardEmptyState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from './common/DashboardStateWidgets';

const LEADER_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'leave',
    path: '/leave',
    labelId: 'Approval Cuti',
    labelAr: 'اعتماد الإجازات',
    requiredModule: 'leave_approval',
    icon: CalendarClock,
  },
  {
    id: 'permissions',
    path: '/permissions',
    labelId: 'Approval Izin',
    labelAr: 'اعتماد الاستئذان',
    requiredModule: 'permission_approval',
    icon: Clock,
  },
  {
    id: 'kpi',
    path: '/kpi',
    labelId: 'Penilaian KPI',
    labelAr: 'تقييم مؤشرات الأداء',
    requiredModule: 'kpi',
    icon: Target,
  },
  {
    id: 'performance',
    path: '/performance',
    labelId: 'Evaluasi Kinerja',
    labelAr: 'تقييم الأداء',
    requiredModule: 'performance',
    icon: Award,
  },
];

const BRANCH_LEADER_QUICK_ACTIONS: HeroQuickActionItem[] = [
  {
    id: 'leave',
    path: '/leave',
    labelId: 'Approval Cuti',
    labelAr: 'اعتماد الإجازات',
    requiredModule: 'leave_approval',
    icon: CalendarClock,
  },
  {
    id: 'attendance',
    path: '/attendance',
    labelId: 'Presensi Cabang',
    labelAr: 'حضور الفرع',
    requiredModule: 'attendance',
    icon: Fingerprint,
  },
  {
    id: 'reports',
    path: '/reports',
    labelId: 'Laporan Cabang',
    labelAr: 'تقارير الفرع',
    requiredModule: 'reports',
    icon: BarChart3,
  },
  {
    id: 'performance',
    path: '/performance',
    labelId: 'Evaluasi Kinerja',
    labelAr: 'تقييم الأداء',
    requiredModule: 'performance',
    icon: Award,
  },
];

export interface LeaderDashboardViewProps {
  roleOverride?: RoleCode;
}

export function LeaderDashboardView({ roleOverride }: LeaderDashboardViewProps = {}) {
  const navigate = useNavigate();
  const profileId = useAuthStore((s) => s.profile?.id);
  const roles = useAuthStore((s) => s.roles);
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const activeInstitutionName = useAuthStore((s) => s.activeInstitution?.name);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const isBranchLeader = roleOverride
    ? roleOverride === 'pimpinan_pesantren'
    : roles.some((r) => r.role_code === 'pimpinan_pesantren');
  const canViewContracts = canAccessModule(roles, 'contracts', activeInstitutionId);

  const [leaderMetrics, setLeaderMetrics] = useState<LeaderDashboardMetrics | null>(null);
  const [branchMetrics, setBranchMetrics] = useState<BranchLeaderDashboardMetrics | null>(null);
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
      const mergedErrors: Record<string, string> = {};

      // 1. Leader metrics
      const leaderEnv = await leaderMetricService.getLeaderMetrics(
        profileId || '',
        undefined,
        isDemoSession
      );
      setLeaderMetrics(leaderEnv.data);
      setIsRealData(leaderEnv.isRealData);
      setLastUpdated(leaderEnv.lastUpdated);
      Object.assign(mergedErrors, leaderEnv.partialErrors);

      // 2. Branch metrics if branch head
      if (isBranchLeader && activeInstitutionId) {
        const branchEnv = await leaderMetricService.getBranchLeaderMetrics(
          activeInstitutionId,
          isDemoSession
        );
        setBranchMetrics(branchEnv.data);
        Object.assign(mergedErrors, branchEnv.partialErrors);
      }

      setPartialErrors(mergedErrors);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik pimpinan.');
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [profileId, isBranchLeader, activeInstitutionId, isDemoSession]);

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

  const teamMembersCount = isBranchLeader
    ? branchMetrics?.branchEmployeesCount ?? leaderMetrics?.subordinatesCount ?? 0
    : leaderMetrics?.subordinatesCount ?? 0;
  const pendingApprovalTotal = isBranchLeader
    ? (branchMetrics?.pendingBranchApprovals ?? 0) + (leaderMetrics?.pendingTeamApprovals ?? 0)
    : leaderMetrics?.pendingTeamApprovals ?? 0;
  const attendanceScore = Math.round(branchMetrics?.attendanceRateToday ?? 0);
  const onLeaveTodayCount = leaderMetrics?.onLeaveTodayCount ?? 0;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          فريق <strong className="font-semibold nx-tabular">{teamMembersCount} عضو</strong>
        </>
      ) : (
        <>
          Tim <strong className="font-semibold nx-tabular">{teamMembersCount} anggota</strong>
        </>
      ),
    [isAr, teamMembersCount]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `${pendingApprovalTotal} طلبات بانتظار الاعتماد • ${onLeaveTodayCount} في إجازة اليوم`
        : `${pendingApprovalTotal} menunggu approval • ${onLeaveTodayCount} cuti hari ini`,
    [isAr, pendingApprovalTotal, onLeaveTodayCount]
  );

  const leaderHeroNode = (
    <HeroHeader
      portalKind="leader"
      roleTitleId={isBranchLeader ? 'Pimpinan Ponpes At Tibyan' : 'Kepala Divisi Hub'}
      roleTitleAr={isBranchLeader ? 'قيادة معهد التبيان' : 'مركز رئيس القسم'}
      branchLabel={isBranchLeader ? null : activeInstitutionName}
      pageSubtitleId={isBranchLeader ? null : undefined}
      pageSubtitleAr={isBranchLeader ? null : undefined}
      arcValue={attendanceScore}
      arcLabelId="Kehadiran Tim"
      arcLabelAr="حضور الفريق"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={isBranchLeader ? BRANCH_LEADER_QUICK_ACTIONS : LEADER_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="leader-dashboard">
        {leaderHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="leader-dashboard">
        {leaderHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="leader-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {leaderHeroNode}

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
      <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex items-center justify-between gap-3 shadow-none">
        <div className="flex items-center gap-3.5">
          <Building className="w-6 h-6 text-[var(--nx-ink)] shrink-0" />
          <div>
            <span className="nx-eyebrow block uppercase">
              {isBranchLeader ? 'Pimpinan Pesantren' : 'Kepala Divisi'}
            </span>
            <h2 className="nx-section-title text-[var(--nx-ink)]">
              {activeInstitutionName || 'Cabang Ponpes At Tibyan'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => navigate('/leave')}
            className="h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs sm:text-[13px] font-semibold inline-flex items-center cursor-pointer"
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
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">
                  {isBranchLeader ? 'Total Pegawai Cabang' : 'Bawahan Divisi'}
                </span>
                <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {isBranchLeader && branchMetrics
                    ? `${branchMetrics.branchEmployeesCount} Pegawai`
                    : `${leaderMetrics?.subordinatesCount ?? 0} Pegawai`}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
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
              className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] p-4 sm:p-5 flex flex-col justify-between transition-all active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shadow-none"
              aria-label="Approval Cuti Menunggu"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Approval Cuti Menunggu</span>
                <CalendarClock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.pendingBranchApprovals
                    : leaderMetrics?.pendingTeamApprovals ?? 0}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">Memerlukan peninjauan Anda</div>
              </div>
            </div>

            {/* Cuti Hari Ini */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Cuti Hari Ini</span>
                <Clock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {leaderMetrics?.onLeaveTodayCount ?? 0} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">Anggota tim sedang izin/cuti</div>
              </div>
            </div>

            {/* Kontrak Mendekati Akhir */}
            <div
              role={canViewContracts ? 'button' : undefined}
              tabIndex={canViewContracts ? 0 : undefined}
              onClick={canViewContracts ? () => navigate('/contracts') : undefined}
              onKeyDown={
                canViewContracts
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate('/contracts');
                      }
                    }
                  : undefined
              }
              className={`bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between transition-all shadow-none ${
                canViewContracts
                  ? 'hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] cursor-pointer'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Kontrak Berakhir (≤ 30 hr)</span>
                <FileBadge className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {isBranchLeader && branchMetrics
                    ? branchMetrics.expiringContractsCount
                    : leaderMetrics?.expiringTeamContractsCount ?? 0}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">Segera jadwalkan evaluasi</div>
              </div>
            </div>
          </div>

          {/* Performance Evaluations Shortcut */}
          <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-5 space-y-3 shadow-none">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <span>Penilaian Kinerja Rubrik Tim (KPI)</span>
              </h3>
              <button
                onClick={() => navigate('/performance')}
                className="text-xs text-[var(--nx-ink)] font-semibold hover:underline cursor-pointer"
              >
                Buka Evaluasi Kinerja
              </button>
            </div>
            <p className="text-xs text-[var(--nx-ink)]">
              Pantau pencapaian KPI berkala anggota tim Anda. Penilaian yang telah disetujui akan dipublikasikan ke profil pegawai.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
