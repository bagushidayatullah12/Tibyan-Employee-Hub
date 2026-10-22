import { useState } from 'react';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { payrollService, HIJRI_MONTHS } from '../../modules/payroll/payrollService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface PeriodCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  institutionId: string;
}

export function PeriodCreateModal({
  isOpen,
  onClose,
  onSuccess,
  institutionId,
}: PeriodCreateModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [hijriMonth, setHijriMonth] = useState<number>(10); // Syawwal default
  const [hijriYear, setHijriYear] = useState<number>(1447);
  const [gregorianStart, setGregorianStart] = useState<string>('2026-04-01');
  const [gregorianEnd, setGregorianEnd] = useState<string>('2026-04-30');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!gregorianStart || !gregorianEnd) {
      setErrorMsg('Rentang tanggal masehi awal dan akhir wajib diisi.');
      return;
    }

    if (new Date(gregorianStart) > new Date(gregorianEnd)) {
      setErrorMsg('Tanggal mulai tidak boleh melebihi tanggal akhir.');
      return;
    }

    const selectedMonth = HIJRI_MONTHS.find((m) => m.value === hijriMonth);
    const monthName = selectedMonth ? selectedMonth.name : `Bulan-${hijriMonth}`;

    try {
      setIsSubmitting(true);
      await payrollService.createPayrollPeriod({
        institution_id: institutionId,
        hijri_month: hijriMonth,
        hijri_month_name: monthName,
        hijri_year: hijriYear,
        gregorian_start: gregorianStart,
        gregorian_end: gregorianEnd,
      });

      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat periode payroll.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
                {isAr ? 'إنشاء فترة رواتب هجرية' : 'Buka Periode Payroll Hijriah'}
              </h2>
              <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                {isAr ? 'تحديد الشهر الهجري وسنة الرواتب' : 'Tetapkan bulan Hijriah dan konversi Masehi'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-appText-muted hover:text-appText rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-feedback-danger/10 text-feedback-danger rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-appText dark:text-appText-dark mb-1">
                Bulan Hijriah
              </label>
              <select
                value={hijriMonth}
                onChange={(e) => setHijriMonth(Number(e.target.value))}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary/20 text-xs"
              >
                {HIJRI_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.value}. {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-appText dark:text-appText-dark mb-1">
                Tahun Hijriah
              </label>
              <input
                type="number"
                min={1440}
                max={1500}
                value={hijriYear}
                onChange={(e) => setHijriYear(Number(e.target.value))}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary/20 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-3 pt-1 border-t border-gray-100 dark:border-surface-darkElevated">
            <div className="font-semibold text-appText-muted dark:text-appText-darkMuted text-[11px] uppercase">
              Rentang Masehi (Konversi Administrasi)
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-appText dark:text-appText-dark mb-1">
                  Mulai Masehi
                </label>
                <input
                  type="date"
                  required
                  value={gregorianStart}
                  onChange={(e) => setGregorianStart(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary/20 text-xs"
                />
              </div>

              <div>
                <label className="block font-medium text-appText dark:text-appText-dark mb-1">
                  Selesai Masehi
                </label>
                <input
                  type="date"
                  required
                  value={gregorianEnd}
                  onChange={(e) => setGregorianEnd(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary/20 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="p-3 bg-blue-50/70 dark:bg-blue-900/10 border border-blue-200/50 dark:border-blue-800/30 rounded-xl text-[11px] text-blue-700 dark:text-blue-300">
            Periode baru akan dibuat dengan kode unik{' '}
            <span className="font-mono font-bold">
              HP-{hijriYear}-{String(hijriMonth).padStart(2, '0')}
            </span>{' '}
            dan status <span className="font-semibold">Terbuka (Open)</span>.
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="btn-secondary px-3 py-2 text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !profile}
              className="btn-primary px-4 py-2 text-xs font-semibold"
            >
              {isSubmitting ? 'Menyimpan...' : 'Buat Periode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
