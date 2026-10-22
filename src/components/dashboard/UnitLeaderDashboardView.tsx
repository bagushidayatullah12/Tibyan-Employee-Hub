import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CalendarClock,
  Clock,
  CheckCircle2,
  Fingerprint,
  Loader2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { dashboardService } from '../../modules/dashboard/dashboardService';
import type { UnitDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';

export function UnitLeaderDashboardView() {
  const navigate = useNavigate();
  const { profile, activeInstitution } = useAuthStore();


  const [metrics, setMetrics] = useState<UnitDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    dashboardService
      .getUnitDashboardMetrics(profile?.id || '')
      .then((data) => {
        if (mounted) {
          setMetrics(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik kepala unit.');
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [profile?.id]);

  if (loading) {
    return (
      <div className="neu-surface p-12 text-center text-xs text-appText-muted flex flex-col items-center gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span>Memuat data dashboard unit...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="unit-dashboard">
      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Scope Banner */}
      <div className="neu-surface p-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-primary">
              Kepala Unit Operasional
            </span>
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              {metrics?.unitName || 'Unit Ponpes At Tibyan'} — {activeInstitution?.name || 'Cabang'}
            </h2>
          </div>
        </div>

        <button
          onClick={() => navigate('/leave')}
          className="btn-primary text-xs px-3 py-1.5"
        >
          Approval Tingkat 1
        </button>
      </div>

      {metrics && (
        <>
          {/* Main KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Unit Members */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Anggota Unit</span>
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {metrics.unitMembersCount} Pegawai
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Bawahan langsung di unit ini
                </div>
              </div>
            </div>

            {/* Subordinate Approvals Pending */}
            <div
              onClick={() => navigate('/leave')}
              className="neu-card p-4 flex flex-col justify-between cursor-pointer hover:border-amber-500/40 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-600">Approval Cuti Pending</span>
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <CalendarClock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-amber-600">
                  {metrics.pendingUnitApprovals}
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Menunggu respon Anda</div>
              </div>
            </div>

            {/* Hadir Hari Ini */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-feedback-success">Hadir Hari Ini</span>
                <div className="p-2.5 rounded-xl bg-feedback-success/10 text-feedback-success">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-feedback-success">
                  {metrics.presentTodayCount} Orang
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">
                  Tingkat Kehadiran: {metrics.attendanceRateToday}%
                </div>
              </div>
            </div>

            {/* On Leave Today */}
            <div className="neu-card p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-appText-muted">Izin/Cuti Hari Ini</span>
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-blue-600">
                  {metrics.onLeaveTodayCount} Orang
                </div>
                <div className="text-[11px] text-appText-muted mt-0.5">Sedang izin dinas / cuti</div>
              </div>
            </div>
          </div>

          {/* Quick Attendance Check */}
          <div className="neu-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-appText dark:text-appText-dark flex items-center gap-1.5">
                <Fingerprint className="w-4 h-4 text-primary" />
                <span>Monitoring Presensi Harian Unit</span>
              </h3>
              <button
                onClick={() => navigate('/attendance')}
                className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
              >
                <span>Buka Jadwal & Presensi</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-appText-muted">
              Pastikan seluruh asatidz dan staf pada unit Anda telah melakukan check-in via mesin Solution P208 atau jadwal shift yang ditentukan.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
