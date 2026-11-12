import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Clock,
  CheckCircle2,
  Fingerprint,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { unitMetricService } from '../../modules/dashboard/services/unitMetricService';
import type { UnitDashboardMetrics } from '../../types/dashboard';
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

export function UnitLeaderDashboardView() {
  const navigate = useNavigate();
  const { profile, activeInstitution, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<UnitDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const envelope = await unitMetricService.getMetrics(
        profile?.id || '',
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
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id, isDemoSession]);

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

  const unitAttendanceScore = Math.round(metrics?.attendanceRateToday ?? 95);

  return (
    <div className="space-y-6" data-testid="unit-dashboard">
      {/* Unified Dashboard Hero Banner with Prayer & Hijriyah Widget */}
      <HeroHeader
        portalKind="unit"
        roleTitleId="Kepala Unit Hub"
        roleTitleAr="مركز رئيس الوحدة"
        branchLabel={metrics?.unitName || activeInstitution?.name}
        profileCompleteness={unitAttendanceScore}
        arcLabelId="Kehadiran Unit"
        arcLabelAr="حضور الوحدة"
        customStatusPrimary={
          isAr ? (
            <>
              وحدة <strong className="font-semibold nx-tabular">{metrics?.unitMembersCount ?? 0} عضو</strong>
            </>
          ) : (
            <>
              Unit <strong className="font-semibold nx-tabular">{metrics?.unitMembersCount ?? 0} anggota</strong>
            </>
          )
        }
        customStatusSub={
          isAr
            ? `${metrics?.presentTodayCount ?? 0} حاضر اليوم • ${metrics?.pendingUnitApprovals ?? 0} بانتظار الاعتماد`
            : `${metrics?.presentTodayCount ?? 0} hadir hari ini • ${metrics?.pendingUnitApprovals ?? 0} menunggu approval`
        }
        customQuickActions={[
          {
            id: 'leave',
            path: '/leave',
            labelId: 'Approval Cuti',
            labelAr: 'اعتماد الإجازات',
            icon: CalendarClock,
          },
          {
            id: 'permissions',
            path: '/permissions',
            labelId: 'Approval Izin',
            labelAr: 'اعتماد الاستئذان',
            icon: Clock,
          },
          {
            id: 'attendance',
            path: '/attendance',
            labelId: 'Presensi Unit',
            labelAr: 'حضور الوحدة',
            icon: Fingerprint,
          },
          {
            id: 'sop',
            path: '/sop',
            labelId: 'SOP Kerja',
            labelAr: 'إجراءات العمل',
            icon: BookOpen,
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

      {/* Scope Banner */}
      <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-semibold text-[var(--nx-brand)] tracking-wider">
              Kepala Unit Operasional
            </span>
            <h2 className="text-sm sm:text-base font-bold text-[var(--nx-text)]">
              {metrics?.unitName || 'Unit Ponpes At Tibyan'} — {activeInstitution?.name || 'Cabang'}
            </h2>
          </div>
        </div>

        <button
          onClick={() => navigate('/leave')}
          className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all text-xs px-4 py-2 rounded-full font-medium cursor-pointer shrink-0"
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
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Anggota Unit</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                  {metrics.unitMembersCount} Pegawai
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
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
              className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)]/50 p-4 flex flex-col justify-between transition-colors focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] cursor-pointer"
              aria-label="Approval Cuti Pending"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-warning)]">Approval Cuti Pending</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-warning)] nx-tabular">
                  {metrics.pendingUnitApprovals}
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">Menunggu respon Anda</div>
              </div>
            </div>

            {/* Hadir Hari Ini */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-success)]">Hadir Hari Ini</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-success)] nx-tabular">
                  {metrics.presentTodayCount} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">
                  Tingkat Kehadiran: <span className="nx-tabular font-medium">{metrics.attendanceRateToday}%</span>
                </div>
              </div>
            </div>

            {/* On Leave Today */}
            <div className="bg-[var(--nx-surface)] rounded-[16px] border border-[var(--nx-hairline)] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--nx-text-2)]">Izin/Cuti Hari Ini</span>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-semibold text-[var(--nx-info)] nx-tabular">
                  {metrics.onLeaveTodayCount} Orang
                </div>
                <div className="text-[11px] text-[var(--nx-text-2)] mt-0.5">Sedang izin dinas / cuti</div>
              </div>
            </div>
          </div>

          {/* Quick Attendance Check */}
          <div className="bg-[var(--nx-surface)] rounded-[20px] border border-[var(--nx-hairline)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text)] flex items-center gap-1.5">
                <Fingerprint className="w-4 h-4 text-[var(--nx-brand)]" />
                <span>Monitoring Presensi Harian Unit</span>
              </h3>
              <button
                onClick={() => navigate('/attendance')}
                className="text-xs text-[var(--nx-brand)] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Buka Jadwal & Presensi</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
            <p className="text-xs text-[var(--nx-text-2)]">
              Pastikan seluruh asatidz dan staf pada unit Anda telah melakukan check-in via mesin Solution P208 atau jadwal shift yang ditentukan.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
