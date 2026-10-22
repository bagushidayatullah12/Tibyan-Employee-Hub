import { useNavigate } from 'react-router-dom';
import { Calendar, Banknote, Clock, ArrowRight, ShieldCheck, ChevronRight, FileCheck } from 'lucide-react';
import { mockCurrentUser } from '../../data/mockData';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeeHomePage() {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="space-y-4">
      {/* Profile Card Summary */}
      <div className="neu-surface p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary text-white flex items-center justify-center font-bold text-base shadow-md">
            AF
          </div>
          <div className="flex-1">
            <span className="text-[10px] uppercase font-bold text-primary tracking-wider">
              {isAr ? 'فرع الإخوان' : 'Cabang Ikhwan'}
            </span>
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              {mockCurrentUser.fullName}
            </h2>
            <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
              {mockCurrentUser.positionTitle} • {mockCurrentUser.divisionName}
            </p>
          </div>
        </div>

        {/* Live Attendance Banner */}
        <div className="p-3 rounded-xl bg-feedback-success/10 border border-feedback-success/20 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-feedback-success font-medium">
            <Clock className="w-4 h-4" />
            <span>{isAr ? 'حضور اليوم: 06:55 بتوقيت غرب إندونيسيا' : 'Presensi Hari Ini: 06:55 WIB (Tepat Waktu)'}</span>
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
              12 Hari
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
            <div className="text-sm font-bold text-appText dark:text-appText-dark">
              Syawwal 1447 H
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
              Nomor: PAY-1447-10-0042 • Unduh PDF A4
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/payroll')}
          className="btn-primary text-xs px-3 py-1.5"
        >
          {isAr ? 'عرض' : 'Buka'}
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </button>
      </div>

      {/* Recent Announcement */}
      <div className="neu-surface p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-appText dark:text-appText-dark">
            {isAr ? 'إعلانات المعهد' : 'Pengumuman Ponpes'}
          </h3>
          <span className="text-[10px] text-primary font-semibold cursor-pointer">
            {isAr ? 'المزيد' : 'Arsip'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-primary font-semibold text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Yayasan Ponpes At Tibyan</span>
          </div>
          <h4 className="font-bold text-appText dark:text-appText-dark">
            Jadwal Libur Awal Semester & Jam Mengajar Baru
          </h4>
          <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted line-clamp-2 leading-relaxed">
            Diberitahukan kepada seluruh ustadz, ustadzah, dan tenaga kependidikan bahwa kalender akademik semester genap telah diperbarui...
          </p>
        </div>
      </div>
    </div>
  );
}
