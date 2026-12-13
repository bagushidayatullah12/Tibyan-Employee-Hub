import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Clock,
  CheckCircle2,
  Fingerprint,
  ArrowRight,
  BookOpen,
  Target,
} from 'lucide-react';
import { unitMetricService } from '../../modules/dashboard/services/unitMetricService';
import type { UnitDashboardMetrics } from '../../types/dashboard';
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

const UNIT_LEADER_QUICK_ACTIONS: HeroQuickActionItem[] = [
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
    labelId: 'Presensi Unit',
    labelAr: 'حضور الوحدة',
    requiredModule: 'attendance',
    icon: Fingerprint,
  },
  {
    id: 'kpi',
    path: '/kpi',
    labelId: 'KPI Unit',
    labelAr: 'مؤشرات الأداء',
    requiredModule: 'kpi',
    icon: Target,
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

export function UnitLeaderDashboardView() {
  const navigate = useNavigate();
  const profileId = useAuthStore((s) => s.profile?.id);
  const activeInstitutionName = useAuthStore((s) => s.activeInstitution?.name);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<UnitDashboardMetrics | null>(null);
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
      const envelope = await unitMetricService.getMetrics(
        profileId || '',
        undefined,
        isDemoSession
      );
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik kepala unit.');
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [profileId, isDemoSession]);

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

  const unitAttendanceScore = Math.round(metrics?.attendanceRateToday ?? 0);
  const unitMembersCount = metrics?.unitMembersCount ?? 0;
  const presentTodayCount = metrics?.presentTodayCount ?? 0;
  const pendingUnitApprovals = metrics?.pendingUnitApprovals ?? 0;

  const heroStatusPrimary = useMemo(
    () =>
      isAr ? (
        <>
          وحدة <strong className="font-semibold nx-tabular">{unitMembersCount} عضو</strong>
        </>
      ) : (
        <>
          Unit <strong className="font-semibold nx-tabular">{unitMembersCount} anggota</strong>
        </>
      ),
    [isAr, unitMembersCount]
  );

  const heroStatusSub = useMemo(
    () =>
      isAr
        ? `${presentTodayCount} حاضر اليوم • ${pendingUnitApprovals} بانتظار الاعتماد`
        : `${presentTodayCount} hadir hari ini • ${pendingUnitApprovals} menunggu approval`,
    [isAr, presentTodayCount, pendingUnitApprovals]
  );

  const unitHeroNode = (
    <HeroHeader
      portalKind="unit"
      roleTitleId="Kepala Unit Hub"
      roleTitleAr="مركز رئيس الوحدة"
      branchLabel={metrics?.unitName || activeInstitutionName}
      arcValue={unitAttendanceScore}
      arcLabelId="Kehadiran Unit"
      arcLabelAr="حضور الوحدة"
      customStatusPrimary={heroStatusPrimary}
      customStatusSub={heroStatusSub}
      customQuickActions={UNIT_LEADER_QUICK_ACTIONS}
    />
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="unit-dashboard">
        {unitHeroNode}
        <DashboardSkeleton count={4} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="unit-dashboard">
        {unitHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="unit-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      {unitHeroNode}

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
          <Users className="w-6 h-6 text-[var(--nx-ink)] shrink-0" />
          <div>
            <span className="nx-eyebrow block uppercase">
              Kepala Unit Operasional
            </span>
            <h2 className="nx-section-title text-[var(--nx-ink)]">
              {metrics?.unitName || 'Unit Ponpes At Tibyan'} — {activeInstitutionName || 'Cabang'}
            </h2>
          </div>
        </div>

        <button
          onClick={() => navigate('/leave')}
          className="h-9 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs sm:text-[13px] font-semibold inline-flex items-center cursor-pointer shrink-0"
        >
          Approval Tingkat 1
        </button>
      </div>

      {!metrics || metrics.unitMembersCount === 0 ? (
        <DashboardEmptyState
          title="Unit Belum Memiliki Anggota"
          description="Belum ada pegawai atau asatidz yang ditugaskan ke unit kerja Anda."
        />
      ) : (
        <>
          {/* Main KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Unit Members */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Anggota Unit</span>
                <Users className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.unitMembersCount} Pegawai
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Bawahan langsung di unit ini
                </div>
              </div>
            </div>

            {/* Subordinate Approvals Pending */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate('/leave')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/leave'); } }}
              className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] p-4 sm:p-5 flex flex-col justify-between transition-all active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shadow-none"
              aria-label="Approval Cuti Pending"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Approval Cuti Pending</span>
                <CalendarClock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.pendingUnitApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">Menunggu respon Anda</div>
              </div>
            </div>

            {/* Hadir Hari Ini */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Hadir Hari Ini</span>
                <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.presentTodayCount} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">
                  Tingkat Kehadiran: <span className="nx-tabular font-medium text-[var(--nx-ink)]">{metrics.attendanceRateToday}%</span>
                </div>
              </div>
            </div>

            {/* On Leave Today */}
            <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between shadow-none transition-all hover:border-[var(--nx-hairline-strong)] active:scale-[0.98]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--nx-ink)]">Izin/Cuti Hari Ini</span>
                <Clock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-[26px] font-bold text-[var(--nx-ink)] nx-tabular tracking-tight leading-tight">
                  {metrics.onLeaveTodayCount} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-ink)] mt-1 leading-normal">Sedang izin dinas / cuti</div>
              </div>
            </div>
          </div>

          {/* Quick Attendance Check */}
          <div className="bg-[var(--nx-surface)] rounded-[22px] border border-[var(--nx-hairline)] p-5 space-y-3 shadow-none">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--nx-ink)] flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                <span>Monitoring Presensi Harian Unit</span>
              </h3>
              <button
                onClick={() => navigate('/attendance')}
                className="text-xs text-[var(--nx-ink)] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Buka Jadwal & Presensi</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
            <p className="text-xs text-[var(--nx-ink)]">
              Pastikan seluruh asatidz dan staf pada unit Anda telah melakukan check-in via mesin Solution P208 atau jadwal shift yang ditentukan.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
