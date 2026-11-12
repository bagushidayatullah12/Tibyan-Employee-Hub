import type { DisciplinaryRecord, DisciplinarySeverity } from '../types/disciplinary';

export interface PemutihanCalculation {
  isSp: boolean;
  severity: DisciplinarySeverity;
  issueDate: string; // YYYY-MM-DD
  pemutihanDate: string; // YYYY-MM-DD (6 bulan setelah issueDate)
  isExpunged: boolean;
  totalDurationDays: number;
  daysElapsed: number;
  daysRemaining: number;
  monthsRemaining: number;
  progressPercent: number;
  countdownTextId: string;
  countdownTextAr: string;
  statusBadge: {
    labelId: string;
    labelAr: string;
    bgClass: string;
    borderClass: string;
    textClass: string;
    isExpunged: boolean;
  };
}

/**
 * Memeriksa apakah sanksi merupakan SP 1 atau SP 2 yang berhak mendapat fasilitas pemutihan 6 bulan
 */
export function isSpEligibleForPemutihan(severity?: string): boolean {
  return severity === 'sp_1' || severity === 'sp_2';
}

/**
 * Menghitung tanggal 6 bulan setelah tanggal penerbitan SP (YYYY-MM-DD)
 * Menangani batas akhir bulan (misal 31 Agustus -> 28 Februari)
 */
export function calculatePemutihanDate(issueDateStr: string): string {
  if (!issueDateStr) return '';

  const clean = issueDateStr.trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return '';

  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10); // 1-12
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) return '';

  // Tambahkan 6 bulan
  let targetYear = year;
  let targetMonth = month + 6;
  if (targetMonth > 12) {
    targetYear += Math.floor((targetMonth - 1) / 12);
    targetMonth = ((targetMonth - 1) % 12) + 1;
  }

  // Cari hari maksimum pada bulan target
  const maxDayInTargetMonth = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(day, maxDayInTargetMonth);

  const yStr = String(targetYear).padStart(4, '0');
  const mStr = String(targetMonth).padStart(2, '0');
  const dStr = String(targetDay).padStart(2, '0');

  return `${yStr}-${mStr}-${dStr}`;
}

/**
 * Menghitung rincian waktu pemutihan, hari tersisa, dan progres kedaluwarsa SP 1 / SP 2
 */
export function getPemutihanDetails(
  record: Pick<
    DisciplinaryRecord,
    'severity' | 'valid_from' | 'valid_until' | 'violation_date' | 'status'
  >,
  referenceDate: Date = new Date()
): PemutihanCalculation {
  const isSp = isSpEligibleForPemutihan(record.severity);
  const issueDate = record.valid_from || record.violation_date || '';
  const calculatedDate = calculatePemutihanDate(issueDate);
  const pemutihanDate = record.valid_until || calculatedDate;

  if (!isSp || !issueDate || !pemutihanDate) {
    return {
      isSp: false,
      severity: record.severity,
      issueDate,
      pemutihanDate: pemutihanDate || '',
      isExpunged: record.status === 'resolved' || record.status === 'cancelled',
      totalDurationDays: 0,
      daysElapsed: 0,
      daysRemaining: 0,
      monthsRemaining: 0,
      progressPercent: 100,
      countdownTextId: '-',
      countdownTextAr: '-',
      statusBadge: {
        labelId: record.status === 'resolved' ? 'Selesai' : 'Aktif',
        labelAr: record.status === 'resolved' ? 'تمت التسوية' : 'سار',
        bgClass: 'bg-transparent',
        borderClass: 'border-slate-300 dark:border-slate-700',
        textClass: 'text-slate-700 dark:text-slate-300',
        isExpunged: record.status === 'resolved',
      },
    };
  }

  // Parse tanggal ke UTC timestamp untuk selisih hari presisi
  const startD = new Date(`${issueDate}T00:00:00Z`);
  const endD = new Date(`${pemutihanDate}T00:00:00Z`);
  const refD = new Date(
    Date.UTC(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    )
  );

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const totalDurationDays = Math.max(1, Math.round((endD.getTime() - startD.getTime()) / MS_PER_DAY));
  const diffFromRef = Math.round((endD.getTime() - refD.getTime()) / MS_PER_DAY);
  const daysElapsed = Math.max(0, Math.round((refD.getTime() - startD.getTime()) / MS_PER_DAY));

  const isExplicitlyResolved = record.status === 'resolved' || record.status === 'cancelled';
  const isExpired = diffFromRef <= 0;
  const isExpunged = isExplicitlyResolved || isExpired;

  const daysRemaining = isExpunged ? 0 : Math.max(0, diffFromRef);
  const monthsRemaining = Math.floor(daysRemaining / 30);
  const leftoverDays = daysRemaining % 30;

  let progressPercent: number;
  if (isExpunged) {
    progressPercent = 100;
  } else {
    progressPercent = Math.min(99, Math.max(1, Math.round((daysElapsed / totalDurationDays) * 100)));
  }

  let countdownTextId: string;
  let countdownTextAr: string;

  if (isExpunged) {
    countdownTextId = 'Telah Diputihkan (Masa SP 6 Bulan Selesai)';
    countdownTextAr = 'تمت التسوية والتبييض (انتهت مدة الـ 6 أشهر)';
  } else if (daysRemaining === 0) {
    countdownTextId = 'Hari ini hari pemutihan';
    countdownTextAr = 'اليوم موعد اكتمال التبييض';
  } else if (monthsRemaining > 0 && leftoverDays > 0) {
    countdownTextId = `${monthsRemaining} bulan ${leftoverDays} hari lagi`;
    countdownTextAr = `متبقي ${monthsRemaining} شهر و ${leftoverDays} يوم`;
  } else if (monthsRemaining > 0 && leftoverDays === 0) {
    countdownTextId = `${monthsRemaining} bulan lagi`;
    countdownTextAr = `متبقي ${monthsRemaining} شهر`;
  } else {
    countdownTextId = `${daysRemaining} hari lagi`;
    countdownTextAr = `متبقي ${daysRemaining} يوم`;
  }

  const statusBadge = isExpunged
    ? {
        labelId: 'Telah Diputihkan',
        labelAr: 'تم التبييض بنجاح',
        bgClass: 'bg-transparent',
        borderClass: 'border-emerald-500/30 dark:border-emerald-600/40',
        textClass: 'text-emerald-700 dark:text-emerald-300 font-bold',
        isExpunged: true,
      }
    : {
        labelId: `Masa Pembinaan (${daysRemaining} hari lagi)`,
        labelAr: `فترة التأهيل (متبقي ${daysRemaining} يوم)`,
        bgClass: 'bg-transparent',
        borderClass: 'border-amber-500/40 dark:border-amber-600/50',
        textClass: 'text-amber-800 dark:text-amber-300 font-semibold',
        isExpunged: false,
      };

  return {
    isSp,
    severity: record.severity,
    issueDate,
    pemutihanDate,
    isExpunged,
    totalDurationDays,
    daysElapsed,
    daysRemaining,
    monthsRemaining,
    progressPercent,
    countdownTextId,
    countdownTextAr,
    statusBadge,
  };
}
