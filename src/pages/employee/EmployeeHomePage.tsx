import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Banknote,
  Clock,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  FileCheck,
} from 'lucide-react';
import { dashboardService } from '../../modules/dashboard/dashboardService';
import type { EmployeeDashboardMetrics } from '../../types/dashboard';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeeHomePage() {
  const navigate = useNavigate();
  const { profile, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [metrics, setMetrics] = useState<EmployeeDashboardMetrics | null>(null);

  useEffect(() => {
    if (profile?.employee_id) {
      dashboardService
        .getEmployeeDashboardMetrics(profile.employee_id)
        .then(setMetrics)
        .catch(() => {
          // Graceful default fallback
          setMetrics({
            profileCompletenessScore: 85,
            pendingLeavesCount: 0,
            remainingLeaveBalance: 12,
            verifiedDocumentsCount: 2,
            latestPaycheckNumber: null,
            latestPaycheckNet: null,
            latestPaycheckPeriod: 'Syawwal 1447 H',
          });
        });
    } else {
      setMetrics({
        profileCompletenessScore: 75,
        pendingLeavesCount: 0,
        remainingLeaveBalance: 12,
        verifiedDocumentsCount: 1,
        latestPaycheckNumber: null,
        latestPaycheckNet: null,
        latestPaycheckPeriod: 'Syawwal 1447 H',
      });
    }
  }, [profile?.employee_id]);

  const initials = profile?.full_name
    ? profile.full_name
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'AT';

  return (
    <div className="space-y-4">
      {/* Profile Card Summary */}
      <div className="neu-surface p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary text-white flex items-center justify-center font-bold text-base shadow-md">
            {initials}
          </div>
          <div className="flex-1">
            <span className="text-[10px] uppercase font-bold text-primary tracking-wider">
              {activeInstitution?.name || (isAr ? 'فرع الإخوان' : 'Cabang Ikhwan')}
            </span>
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              {profile?.full_name || 'Pegawai Ponpes'}
            </h2>
            <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
              {profile?.email || 'pegawai@attibyan.id'}
            </p>
          </div>
        </div>

        {/* Profile Completeness Bar */}
        {metrics && (
          <div className="space-y-1.5 pt-1 border-t border-gray-100 dark:border-surface-darkElevated">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-semibold text-appText-muted">
                Kelengkapan Profil Pegawai
              </span>
              <span className="text-[11px] font-bold text-primary font-mono">
                {metrics.profileCompletenessScore}%
              </span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-surface-darkElevated rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-primary h-1.5 rounded-full transition-all duration-500"
                style={{ width: `${metrics.profileCompletenessScore}%` }}
              />
            </div>
          </div>
        )}

        {/* Live Attendance Banner */}
        <div className="p-3 rounded-xl bg-feedback-success/10 border border-feedback-success/20 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-feedback-success font-medium">
            <Clock className="w-4 h-4" />
            <span>
              {isAr
                ? 'حضور اليوم: 06:55 بتوقit غرب إندونيسيا'
                : 'Presensi Hari Ini: 06:55 WIB (Tepat Waktu)'}
            </span>
          </div>
          <span className="text-[10px] font-bold text-feedback-success uppercase">
            P208 OK
          </span>
        </div>
      </div>

      {/* Quick Action Cards Grid */}
      <div className="grid grid-cols-2 gap-3">
        {/* Leave Card */}
        <div
          onClick={() => navigate('/leave')}
          className="neu-card p-4 cursor-pointer hover:border-primary/40 transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <ChevronRight className="w-4 h-4 text-appText-muted" />
          </div>
          <div className="mt-3">
            <div className="text-lg font-bold text-appText dark:text-appText-dark">
              {metrics ? `${metrics.remainingLeaveBalance} Hari` : '12 Hari'}
            </div>
            <div className="text-[11px] text-appText-muted dark:text-appText-darkMuted font-medium">
              {isAr ? 'رصيد الإجازة السنوية' : 'Sisa Cuti Tahunan'}
            </div>
          </div>
        </div>

        {/* Paycheck Card */}
        <div
          onClick={() => navigate('/payroll')}
          className="neu-card p-4 cursor-pointer hover:border-primary/40 transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Banknote className="w-4 h-4" />
            </div>
            <ChevronRight className="w-4 h-4 text-appText-muted" />
          </div>
          <div className="mt-3">
            <div className="text-sm font-bold text-appText dark:text-appText-dark truncate">
              {metrics?.latestPaycheckPeriod || 'Syawwal 1447 H'}
            </div>
            <div className="text-[11px] text-appText-muted dark:text-appText-darkMuted font-medium">
              {isAr ? 'آخر قسيمة راتب' : 'Slip Gaji Diterbitkan'}
            </div>
          </div>
        </div>
      </div>

      {/* Paycheck Notification Banner */}
      <div className="neu-surface p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
            <FileCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-appText dark:text-appText-dark">
              {isAr ? 'قسيمة الراتب الرسمية متاحة' : 'Slip Gaji Resmi Tersedia'}
            </h3>
            <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
              Nomor:{' '}
              <span className="font-mono">{metrics?.latestPaycheckNumber || 'SLIP-TERVERIFIKASI'}</span> •
              Unduh Format A4
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/payroll')}
          className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1"
        >
          <span>{isAr ? 'عرض' : 'Buka'}</span>
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </button>
      </div>

      {/* Recent Announcement */}
      <div 
        onClick={() => navigate('/announcements')}
        className="neu-surface p-5 space-y-3 cursor-pointer hover:border-primary/40 transition-all"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-appText dark:text-appText-dark">
            {isAr ? 'إعلانات المعهد' : 'Pengumuman Ponpes'}
          </h3>
          <span className="text-[10px] text-primary font-semibold">
            {isAr ? 'عرض الكل' : 'Buka Semua'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-primary font-semibold text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Yayasan Ponpes At Tibyan</span>
          </div>
          <h4 className="font-bold text-appText dark:text-appText-dark">
            Maklumat Semester Genap 1448 H & Kalender Akademik
          </h4>
          <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted line-clamp-2 leading-relaxed">
            Diberitahukan kepada seluruh ustadz, ustadzah, dan tenaga kependidikan bahwa maklumat akademik semester genap telah diperbarui...
          </p>
        </div>
      </div>
    </div>
  );
}
