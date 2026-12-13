import { useState, useRef, useEffect } from 'react';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { payrollService, HIJRI_MONTHS } from '../../modules/payroll/payrollService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface PeriodCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (createdPeriodId?: string) => void;
  institutionId: string;
  institutionName?: string;
}

function getDefaultHijriAndGregorianPeriod(): {
  hijriMonth: number;
  hijriYear: number;
  gregorianStart: string;
  gregorianEnd: string;
} {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const firstDay = new Date(year, monthIdx, 1);
  const lastDay = new Date(year, monthIdx + 1, 0);

  const toIsoDate = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  let hijriMonth = 10;
  let hijriYear = 1447;

  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      month: 'numeric',
      year: 'numeric',
    }).formatToParts(now);

    const parsedMonth = Number(parts.find((p) => p.type === 'month')?.value || '');
    const parsedYear = Number(parts.find((p) => p.type === 'year')?.value || '');

    if (Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) {
      hijriMonth = parsedMonth;
    }
    if (Number.isInteger(parsedYear) && parsedYear >= 1440 && parsedYear <= 1500) {
      hijriYear = parsedYear;
    }
  } catch {
    // fallback defaults
  }

  return {
    hijriMonth,
    hijriYear,
    gregorianStart: toIsoDate(firstDay),
    gregorianEnd: toIsoDate(lastDay),
  };
}

export function PeriodCreateModal({
  isOpen,
  onClose,
  onSuccess,
  institutionId,
  institutionName,
}: PeriodCreateModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const defaults = getDefaultHijriAndGregorianPeriod();
  const [hijriMonth, setHijriMonth] = useState<number>(defaults.hijriMonth);
  const [hijriYear, setHijriYear] = useState<number>(defaults.hijriYear);
  const [gregorianStart, setGregorianStart] = useState<string>(defaults.gregorianStart);
  const [gregorianEnd, setGregorianEnd] = useState<string>(defaults.gregorianEnd);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  useEffect(() => {
    if (!isOpen) return;
    const fresh = getDefaultHijriAndGregorianPeriod();
    setHijriMonth(fresh.hijriMonth);
    setHijriYear(fresh.hijriYear);
    setGregorianStart(fresh.gregorianStart);
    setGregorianEnd(fresh.gregorianEnd);
    setErrorMsg(null);
  }, [isOpen, institutionId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!gregorianStart || !gregorianEnd) {
      setErrorMsg('Rentang tanggal Masehi awal dan akhir wajib diisi.');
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
      const created = await payrollService.createPayrollPeriod({
        institution_id: institutionId,
        hijri_month: hijriMonth,
        hijri_month_name: monthName,
        hijri_year: hijriYear,
        gregorian_start: gregorianStart,
        gregorian_end: gregorianEnd,
      });

      onSuccess(created.id);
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
        aria-label={isAr ? 'إنشاء فترة رواتب هجرية' : 'Buat Bulan Penggajian (Periode Hijriah)'}
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-scaleIn focus:outline-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)] shrink-0">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-[var(--nx-ink)]">
                  {isAr ? 'إنشاء فترة رواتب هجرية' : 'Buat Periode Penggajian Hijriah'}
                </h2>
                <p className="text-[11px] text-[var(--nx-ink)]">
                  {institutionName
                    ? `Cabang: ${institutionName}`
                    : isAr
                      ? 'تحديد الشهر الهجري وسنة الرواتب'
                      : 'Wadah bulanan untuk impor Excel & penerbitan slip gaji'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] rounded-full transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1">
            {errorMsg && (
              <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[var(--nx-ink)] mb-1">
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
                <label className="block font-semibold text-[var(--nx-ink)] mb-1">
                  Tahun Hijriah
                </label>
                <input
                  type="number"
                  min={1440}
                  max={1500}
                  value={hijriYear}
                  onChange={(e) => setHijriYear(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs font-mono nx-tabular font-medium"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[var(--nx-hairline)]">
              <div className="font-semibold text-[var(--nx-ink)] text-[11px] uppercase">
                Rentang Tanggal Masehi (Referensi Administrasi)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--nx-ink)] mb-1">
                    Mulai Masehi
                  </label>
                  <input
                    type="date"
                    required
                    value={gregorianStart}
                    onChange={(e) => setGregorianStart(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs nx-tabular font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[var(--nx-ink)] mb-1">
                    Selesai Masehi
                  </label>
                  <input
                    type="date"
                    required
                    value={gregorianEnd}
                    onChange={(e) => setGregorianEnd(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)] text-xs nx-tabular font-medium"
                  />
                </div>
              </div>
            </div>

            <div className="p-3 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl text-[11px] text-[var(--nx-ink)] space-y-1">
              <div>
                Kode periode:{' '}
                <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                  HP-{hijriYear}-{String(hijriMonth).padStart(2, '0')}
                </span>{' '}
                (status awal <span className="font-semibold">Draft</span>).
              </div>
              <div>
                Periode dapat dihapus kembali kapan saja selama belum ada slip gaji yang diterbitkan.
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold px-4 py-2 text-xs transition-colors cursor-pointer"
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
