import type { LeaveRequest } from '../types/leave';

/**
 * Menghasilkan string tanggal lokal YYYY-MM-DD tanpa pergeseran zona waktu UTC (aman untuk WIB/WITA/WIT).
 */
export function formatLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Menormalkan tanggal string menjadi format YYYY-MM-DD.
 */
export function normalizeIsoDateOnly(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const directMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (directMatch) return directMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  return formatLocalIsoDate(parsed);
}

/**
 * Mengembalikan jumlah hari dalam suatu bulan kalender (memperhitungkan tahun kabisat).
 */
export function getCalendarDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Menentukan apakah pegawai pada pengajuan cuti ini sedang menjalani cuti pada tanggal target (default: hari ini).
 */
export function isRequestActiveOnDate(
  req: LeaveRequest,
  targetIsoDate: string = formatLocalIsoDate()
): boolean {
  if (req.status !== 'approved' || isLeaveRequestReturned(req)) return false;
  const startIso = normalizeIsoDateOnly(req.start_date);
  const endIso = normalizeIsoDateOnly(req.end_date || req.start_date);
  if (!startIso || !endIso || !targetIsoDate) return false;
  return startIso <= targetIsoDate && endIso >= targetIsoDate;
}

/**
 * Menghitung progres hari cuti pegawai yang sedang cuti hari ini beserta tanggal perkiraan kembali bekerja.
 */
export function computeOnLeaveDayProgress(
  req: LeaveRequest,
  todayIso: string = formatLocalIsoDate()
): {
  dayNumber: number;
  totalDays: number;
  remainingDays: number;
  isLastDay: boolean;
  returnDateIso: string;
} {
  const startIso = normalizeIsoDateOnly(req.start_date) || todayIso;
  const endIso = normalizeIsoDateOnly(req.end_date || req.start_date) || todayIso;

  const toUtcDayMs = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  };

  const MS_PER_DAY = 86_400_000;
  const startMs = toUtcDayMs(startIso);
  const endMs = Math.max(startMs, toUtcDayMs(endIso));
  const todayMs = toUtcDayMs(todayIso);

  const calendarSpan = Math.max(1, Math.round((endMs - startMs) / MS_PER_DAY) + 1);
  const totalDays = Math.max(1, req.duration_days || calendarSpan);
  const rawDayNumber = Math.round((todayMs - startMs) / MS_PER_DAY) + 1;
  const dayNumber = Math.min(totalDays, Math.max(1, rawDayNumber));
  const remainingDays = Math.max(0, Math.round((endMs - todayMs) / MS_PER_DAY));

  const nextDayDate = new Date(endMs + MS_PER_DAY);
  const returnDateIso = [
    nextDayDate.getUTCFullYear(),
    String(nextDayDate.getUTCMonth() + 1).padStart(2, '0'),
    String(nextDayDate.getUTCDate()).padStart(2, '0'),
  ].join('-');

  return {
    dayNumber,
    totalDays,
    remainingDays,
    isLastDay: remainingDays === 0,
    returnDateIso,
  };
}

const QUOTA_RETURNED_PREFIX_RE =
  /^\[QUOTA_RETURNED\|days=(\d+)\|mode=(full|half)\|by=([^\]]*)\]\s*(.*)$/s;

/**
 * Mengkodekan metadata pengembalian jatah cuti ke format audit terstruktur agar
 * tetap tersinkronisasi ke PostgreSQL bahkan sebelum Migration 060 diterapkan.
 */
export function encodeQuotaReturnedReason(
  reason: string,
  returnedDays: number,
  mode: 'full' | 'half' = 'full',
  actorName = 'Admin HR'
): string {
  const safeDays = Math.max(1, Math.round(returnedDays || 1));
  const safeMode = mode === 'half' ? 'half' : 'full';
  const safeActor = (actorName || 'Admin HR').replace(/[\]|]/g, ' ').trim();
  const cleanReason = (reason || 'Pengembalian jatah cuti oleh Admin HR').trim();
  return `[QUOTA_RETURNED|days=${safeDays}|mode=${safeMode}|by=${safeActor}] ${cleanReason}`;
}

/**
 * Mem-parsing marker [QUOTA_RETURNED|...] bila tersimpan di cancelled_reason (fallback pre-Migration 060).
 */
export function parseQuotaReturnedMarker(rawReason?: string | null): {
  returnedDays: number;
  mode: 'full' | 'half';
  actorName: string;
  reason: string;
} | null {
  if (!rawReason || typeof rawReason !== 'string') return null;
  const trimmed = rawReason.trim();
  const match = trimmed.match(QUOTA_RETURNED_PREFIX_RE);
  if (match) {
    return {
      returnedDays: Math.max(1, Number(match[1]) || 1),
      mode: match[2] === 'half' ? 'half' : 'full',
      actorName: (match[3] || 'Admin HR').trim() || 'Admin HR',
      reason: (match[4] || '').trim(),
    };
  }
  if (trimmed.startsWith('[QUOTA_RETURNED')) {
    return {
      returnedDays: 1,
      mode: 'full',
      actorName: 'Admin HR',
      reason: trimmed.replace(/^\[QUOTA_RETURNED[^\]]*\]\s*/, '').trim(),
    };
  }
  return null;
}

/**
 * Mengecek apakah pengajuan cuti sudah dikembalikan jatahnya oleh Admin HR / Super Admin.
 */
export function isLeaveRequestReturned(req: Partial<LeaveRequest> | null | undefined): boolean {
  if (!req) return false;
  if (req.status === 'returned') return true;
  if (req.returned_at) return true;
  return Boolean(parseQuotaReturnedMarker(req.cancelled_reason));
}

/**
 * Menormalkan field status & metadata pengembalian jatah cuti dari baris lokal maupun Supabase.
 */
export function normalizeReturnedLeaveFields<T extends Partial<LeaveRequest>>(raw: T): T {
  const marker = parseQuotaReturnedMarker(raw.cancelled_reason);
  if (raw.status !== 'returned' && !raw.returned_at && !marker) {
    return raw;
  }

  const duration = Math.max(1, Math.round(raw.duration_days || marker?.returnedDays || 1));
  const rawReturnedDays =
    typeof raw.returned_days === 'number' && raw.returned_days > 0
      ? raw.returned_days
      : marker?.returnedDays ?? duration;
  const returnedDays = Math.max(1, Math.min(duration, Math.round(rawReturnedDays)));

  return {
    ...raw,
    status: 'returned' as const,
    returned_at: raw.returned_at || raw.cancelled_at || raw.updated_at || null,
    returned_reason:
      raw.returned_reason ||
      marker?.reason ||
      (raw.cancelled_reason && !raw.cancelled_reason.startsWith('[QUOTA_RETURNED')
        ? raw.cancelled_reason
        : 'Jatah cuti dikembalikan oleh Admin HR'),
    returned_days: returnedDays,
    returned_by: raw.returned_by || null,
    returned_by_name: raw.returned_by_name || marker?.actorName || 'Admin HR',
  };
}

/**
 * Menghitung jumlah hari cuti yang benar-benar terpakai dari sebuah pengajuan:
 * - approved: seluruh duration_days terpakai
 * - returned: hanya sisa (duration_days - returned_days) yang masih terpakai (0 bila dikembalikan penuh)
 * - status lain (submitted/in_review/rejected/cancelled): 0
 */
export function getEffectiveConsumedLeaveDays(req: Partial<LeaveRequest>): number {
  const normalized = normalizeReturnedLeaveFields(req);
  const duration = Math.max(0, Math.round(normalized.duration_days || 0));
  if (normalized.status === 'approved') {
    return duration;
  }
  if (normalized.status === 'returned') {
    const refunded =
      typeof normalized.returned_days === 'number' && normalized.returned_days > 0
        ? Math.min(duration, Math.round(normalized.returned_days))
        : duration;
    return Math.max(0, duration - refunded);
  }
  return 0;
}

/**
 * Menentukan apakah pengajuan cuti sudah selesai diproses sehingga masuk ke Riwayat Cuti.
 */
export function isHistoricalLeaveRequest(req: LeaveRequest): boolean {
  if (isLeaveRequestReturned(req)) return true;
  return req.status === 'approved' || req.status === 'rejected' || req.status === 'cancelled';
}

/**
 * Mengecek apakah rentang cuti pengajuan beririsan dengan bulan & tahun tertentu (atau satu tahun penuh jika month === 'all').
 */
export function isRequestInMonthlyPeriod(
  req: LeaveRequest,
  year: number,
  month: number | 'all'
): boolean {
  const startIso = normalizeIsoDateOnly(req.start_date || req.created_at);
  const endIso = normalizeIsoDateOnly(req.end_date || req.start_date || req.created_at);
  if (!startIso || !endIso) return false;

  if (month === 'all') {
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    return startIso <= yearEnd && endIso >= yearStart;
  }

  const mm = String(month).padStart(2, '0');
  const lastDay = String(getCalendarDaysInMonth(year, month)).padStart(2, '0');
  const monthStart = `${year}-${mm}-01`;
  const monthEnd = `${year}-${mm}-${lastDay}`;
  return startIso <= monthEnd && endIso >= monthStart;
}

/**
 * Menghasilkan daftar tahun riwayat unik terurut menurun untuk dropdown filter bulanan.
 */
export function getAvailableHistoryYears(
  requests: LeaveRequest[],
  currentYear: number = new Date().getFullYear()
): number[] {
  const years = new Set<number>([currentYear, currentYear - 1]);
  for (const req of requests) {
    const startIso = normalizeIsoDateOnly(req.start_date || req.created_at);
    const endIso = normalizeIsoDateOnly(req.end_date || req.start_date || req.created_at);
    if (startIso) {
      const sy = Number(startIso.slice(0, 4));
      if (!Number.isNaN(sy) && sy >= 2020 && sy <= 2099) years.add(sy);
    }
    if (endIso) {
      const ey = Number(endIso.slice(0, 4));
      if (!Number.isNaN(ey) && ey >= 2020 && ey <= 2099) years.add(ey);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}
