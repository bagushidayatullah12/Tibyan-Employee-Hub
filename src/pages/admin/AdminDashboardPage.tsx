import { Users, UserCheck, CalendarClock, Banknote, ArrowUpRight, Plus, Upload, CheckCircle2 } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function AdminDashboardPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const stats = [
    {
      titleId: 'Total Pegawai Aktif',
      titleAr: 'إجمالي الموظفين النشطين',
      value: '142',
      detailId: 'Cabang Ikhwan (78) • Akhwat (64)',
      detailAr: 'فرع الإخوان (78) • الأخوات (64)',
      icon: Users,
      trend: '+4 bulan ini',
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
    {
      titleId: 'Presensi Hari Ini',
      titleAr: 'نسبة الحضور اليوم',
      value: '94.2%',
      detailId: '134 hadir • 5 izin/cuti • 3 tanpa ket.',
      detailAr: '134 حاضر • 5 إجازة • 3 غياب',
      icon: UserCheck,
      trend: 'Sinkron P208 (07:05 WIB)',
      color: 'text-feedback-success',
      bgColor: 'bg-feedback-success/10',
    },
    {
      titleId: 'Pengajuan Cuti Pending',
      titleAr: 'طلبات الإجازة المعلقة',
      value: '3',
      detailId: 'Memerlukan persetujuan HR / Atasan',
      detailAr: 'تحتاج إلى موافقة الموارد البشرية',
      icon: CalendarClock,
      trend: '2 mendesak',
      color: 'text-feedback-warning',
      bgColor: 'bg-feedback-warning/10',
    },
    {
      titleId: 'Status Payroll Terakhir',
      titleAr: 'حالة الرواتب الأخيرة',
      value: 'Syawwal 1447 H',
      detailId: '142 Paycheck diterbitkan & locked',
      detailAr: '142 قسيمة صادرة ومغلقة',
      icon: Banknote,
      trend: 'Lengkap & Terverifikasi',
      color: 'text-feedback-info',
      bgColor: 'bg-feedback-info/10',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
            {isAr ? 'لوحة القيادة والمتابعة' : 'Ringkasan Eksekutif HR'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'مؤسسة معهد التبيان الإسلامي — فرع الإخوان والأخوات'
              : 'Yayasan Ponpes At Tibyan — Konsolidasi Cabang Ikhwan & Akhwat'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button className="btn-secondary text-xs">
            <Upload className="w-3.5 h-3.5" />
            <span>{isAr ? 'استيراد إكسل' : 'Import Excel'}</span>
          </button>
          <button className="btn-primary text-xs">
            <Plus className="w-3.5 h-3.5" />
            <span>{isAr ? 'إضافة موظف جديد' : 'Tambah Pegawai'}</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <div key={idx} className="neu-card flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold text-appText-muted dark:text-appText-darkMuted">
                  {isAr ? stat.titleAr : stat.titleId}
                </span>
                <div className={`p-2.5 rounded-xl ${stat.bgColor} ${stat.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4 space-y-1">
                <div className="text-2xl font-bold text-appText dark:text-appText-dark">
                  {stat.value}
                </div>
                <div className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                  {isAr ? stat.detailAr : stat.detailId}
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-gray-100 dark:border-surface-darkElevated flex items-center justify-between text-[10px]">
                <span className="font-medium text-primary dark:text-primary-light">
                  {stat.trend}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-appText-muted" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Two Column Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Antrean Persetujuan / Task Queue */}
        <div className="lg:col-span-2 neu-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              {isAr ? 'أحدث الطلبات المعلقة' : 'Antrean Pengajuan Izin & Cuti'}
            </h2>
            <span className="text-xs font-semibold text-primary cursor-pointer hover:underline">
              {isAr ? 'عرض الكل' : 'Lihat Semua (3)'}
            </span>
          </div>

          <div className="space-y-3">
            {[
              {
                name: 'Ustadzah Siti Aminah, S.Pd.I',
                type: 'Cuti Sakit (Surat Dokter Terlampir)',
                branch: 'Akhwat',
                date: '24-25 Okt 2026 (2 hari)',
                status: 'Menunggu HR',
              },
              {
                name: 'Ustadz Muhammad Rizky',
                type: 'Dinas Luar (Pelatihan Kurikulum)',
                branch: 'Ikhwan',
                date: '27 Okt 2026 (1 hari)',
                status: 'Menunggu Kepala Unit',
              },
              {
                name: 'Bapak Hendra Gunawan',
                type: 'Cuti Tahunan (Keperluan Keluarga)',
                branch: 'Ikhwan',
                date: '30 Okt 2026 (1 hari)',
                status: 'Menunggu Kepala Divisi',
              },
            ].map((item, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-black/5 dark:bg-white/5 flex items-center justify-between text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-appText dark:text-appText-dark">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                    {item.type} • {item.date}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded-md text-[10px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    {item.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Status Perangkat & Keamanan */}
        <div className="neu-surface p-6 space-y-4">
          <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
            {isAr ? 'حالة البوابات والأجهزة' : 'Status Gateway Solution P208'}
          </h2>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-feedback-success/10 border border-feedback-success/20 space-y-1">
              <div className="flex items-center justify-between font-semibold text-feedback-success">
                <span>Cabang Ikhwan</span>
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                Gateway Online • Heartbeat 30s lalu • Outbox 0 pending
              </p>
            </div>

            <div className="p-3 rounded-xl bg-feedback-success/10 border border-feedback-success/20 space-y-1">
              <div className="flex items-center justify-between font-semibold text-feedback-success">
                <span>Cabang Akhwat</span>
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                Gateway Online • Heartbeat 45s lalu • Outbox 0 pending
              </p>
            </div>

            <div className="pt-2 text-[11px] text-appText-muted dark:text-appText-darkMuted leading-relaxed">
              * Mode simulasi Adapter-ready aktif (Fase 1A). Integrasi vendor fisik menunggu dokumentasi SDK Solution P208.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
