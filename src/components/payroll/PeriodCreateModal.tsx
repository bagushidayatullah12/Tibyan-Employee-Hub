import { useState } from 'react';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { payrollService, HIJRI_MONTHS } from '../../modules/payroll/payrollService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';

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
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
      <div className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-md overflow-hidden animate-scaleIn">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--nx-text)]">
                {isAr ? 'إنشاء فترة رواتب هجرية' : 'Buka Periode Payroll Hijriah'}
              </h2>
              <p className="text-[11px] text-[var(--nx-text-2)]">
                {isAr ? 'تحديد الشهر الهجري وسنة الرواتب' : 'Tetapkan bulan Hijriah dan konversi Masehi'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] rounded-full transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] rounded-2xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[var(--nx-text)] mb-1">
                Bulan Hijriah
              </label>
              <NativeSelect
                value={hijriMonth}
                onChange={(e) => setHijriMonth(Number(e.target.value))}
                fullWidth
              >
                {HIJRI_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.value}. {m.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label className="block font-semibold text-[var(--nx-text)] mb-1">
                Tahun Hijriah
              </label>
              <input
                type="number"
                min={1440}
                max={1500}
                value={hijriYear}
                onChange={(e) => setHijriYear(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs font-mono nx-tabular font-medium"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-[var(--nx-hairline)]">
            <div className="font-semibold text-[var(--nx-text-2)] text-[11px] uppercase">
              Rentang Masehi (Konversi Administrasi)
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[var(--nx-text)] mb-1">
                  Mulai Masehi
                </label>
                <input
                  type="date"
                  required
                  value={gregorianStart}
                  onChange={(e) => setGregorianStart(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs nx-tabular font-medium"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--nx-text)] mb-1">
                  Selesai Masehi
                </label>
                <input
                  type="date"
                  required
                  value={gregorianEnd}
                  onChange={(e) => setGregorianEnd(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs nx-tabular font-medium"
                />
              </div>
            </div>
          </div>

          <div className="p-3 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl text-[11px] text-[var(--nx-text-2)]">
            Periode baru akan dibuat dengan kode unik{' '}
            <span className="font-mono font-bold text-[var(--nx-text)] nx-tabular">
              HP-{hijriYear}-{String(hijriMonth).padStart(2, '0')}
            </span>{' '}
            dan status <span className="font-semibold text-[var(--nx-text)]">Terbuka (Open)</span>.
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-4 py-2 text-xs transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !profile}
              className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Menyimpan...' : 'Buat Periode'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
