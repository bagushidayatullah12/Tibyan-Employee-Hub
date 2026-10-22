import { Download, Printer, QrCode, CheckCircle2 } from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';

export function EmployeePaycheckPage() {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-appText dark:text-appText-dark">
            {isAr ? 'قسائم الرواتب' : 'Paycheck & Slip Gaji'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr ? 'الرواتب المحسوبة حسب الشهور الهجرية' : 'Penerbitan slip resmi berbasis bulan Hijriah'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button className="btn-secondary text-xs px-2.5 py-1.5" title="Cetak Format A4">
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button className="btn-primary text-xs px-2.5 py-1.5">
            <Download className="w-3.5 h-3.5 mr-1" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Paycheck Preview Slip Card (Neumorphic) */}
      <div className="neu-surface p-5 space-y-4 border border-primary/20">
        {/* Header Slip */}
        <div className="flex items-start justify-between border-b border-gray-200/70 dark:border-surface-darkElevated/70 pb-3">
          <div>
            <span className="text-[10px] font-bold text-primary uppercase">Yayasan Ponpes At Tibyan</span>
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              Slip Gaji — Periode Syawwal 1447 H
            </h2>
            <p className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
              Nomor: PAY-1447-10-0042 • Cabang Ikhwan
            </p>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-semibold text-feedback-success bg-feedback-success/10 px-2 py-0.5 rounded-full">
            <CheckCircle2 className="w-3 h-3" />
            <span>Terkunci (Official)</span>
          </div>
        </div>

        {/* Components Table Breakdown */}
        <div className="space-y-2 text-xs">
          <div className="font-bold text-[11px] text-appText-muted dark:text-appText-darkMuted uppercase">
            Pendapatan (Earnings)
          </div>
          <div className="space-y-1">
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5">
              <span>Gaji Pokok</span>
              <span className="font-semibold">Rp 3.500.000</span>
            </div>
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5">
              <span>Tunjangan Jabatan & Struktural</span>
              <span className="font-semibold">Rp 750.000</span>
            </div>
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5">
              <span>Tunjangan Kehadiran & Transport</span>
              <span className="font-semibold">Rp 450.000</span>
            </div>
          </div>

          <div className="font-bold text-[11px] text-appText-muted dark:text-appText-darkMuted uppercase pt-2">
            Potongan (Deductions)
          </div>
          <div className="space-y-1">
            <div className="flex justify-between py-1 border-b border-black/5 dark:border-white/5 text-feedback-danger">
              <span>Iuran Sosial Ponpes</span>
              <span className="font-semibold">- Rp 50.000</span>
            </div>
          </div>

          {/* Net Pay Total */}
          <div className="pt-3 border-t-2 border-primary/20 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-appText-muted dark:text-appText-darkMuted">
                Total Diterima (Net Pay)
              </span>
              <div className="text-xl font-bold text-primary dark:text-primary-light">
                Rp 4.650.000
              </div>
            </div>
            <div className="p-2 bg-white dark:bg-black/30 rounded-xl border border-gray-200/80 dark:border-surface-darkElevated">
              <QrCode className="w-8 h-8 text-primary" />
            </div>
          </div>
        </div>
      </div>

      <div className="text-[11px] text-center text-appText-muted dark:text-appText-darkMuted">
        * Dokumen slip gaji ini dihasilkan otomatis secara digital dan sah tanpa tanda tangan basah.
      </div>
    </div>
  );
}
