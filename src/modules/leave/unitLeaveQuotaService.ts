import type {
  UnitLeaveQuota,
  AnnualLeavePeriodConfig,
  EmployeeLeaveOverride,
  SetEmployeeLeaveOverridePayload,
} from '../../types/leave';
import { organizationService } from '../organization/organizationService';
import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isValidUuid } from '../../utils/uuid';
import { cloudSyncService } from '../../services/cloudSyncService';
import { isSameEmployeeIdentifier } from '../../utils/notificationEngine';
import { isDevProxyCircuitOpen } from '../../utils/devLocalNetworkGuard';
import { getStoredEmployeesReadonly } from '../employees/initialEmployees';

export const LEAVE_QUOTA_STORAGE_KEY = 'tibyan_unit_leave_quotas';
export const LEAVE_CUSTOM_QUOTA_STORAGE_KEY = 'tibyan_unit_custom_leave_quotas_v2';
export const LEAVE_PERIOD_STORAGE_KEY = 'tibyan_annual_leave_period';
export const EMPLOYEE_LEAVE_OVERRIDE_STORAGE_KEY = 'tibyan_employee_leave_overrides';

export const INDONESIAN_MONTHS: { value: number; labelId: string; labelAr: string; maxDays: number }[] = [
  { value: 1, labelId: 'Januari', labelAr: 'يناير', maxDays: 31 },
  { value: 2, labelId: 'Februari', labelAr: 'فبراير', maxDays: 29 },
  { value: 3, labelId: 'Maret', labelAr: 'مارس', maxDays: 31 },
  { value: 4, labelId: 'April', labelAr: 'أبريل', maxDays: 30 },
  { value: 5, labelId: 'Mei', labelAr: 'مايو', maxDays: 31 },
  { value: 6, labelId: 'Juni', labelAr: 'يونيو', maxDays: 30 },
  { value: 7, labelId: 'Juli', labelAr: 'يوليو', maxDays: 31 },
  { value: 8, labelId: 'Agustus', labelAr: 'أغسطس', maxDays: 31 },
  { value: 9, labelId: 'September', labelAr: 'سبتمبر', maxDays: 30 },
  { value: 10, labelId: 'Oktober', labelAr: 'أكتوبر', maxDays: 31 },
  { value: 11, labelId: 'November', labelAr: 'نوفمبر', maxDays: 30 },
  { value: 12, labelId: 'Desember', labelAr: 'ديسمبر', maxDays: 31 },
];

export const DEFAULT_ANNUAL_LEAVE_PERIOD: AnnualLeavePeriodConfig = {
  startDay: 1,
  startMonth: 1,
  endDay: 31,
  endMonth: 12,
};

export const DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS = 12;

export function getDaysInMonth(month: number): number {
  const found = INDONESIAN_MONTHS.find((m) => m.value === Number(month));
  return found ? found.maxDays : 31;
}

/**
 * Kuota unit awal bawaan bersifat kosong (empty array)
 * karena unit kerja baru ada setelah ditambahkan oleh Admin HR atau Super Admin
 * di modul Struktur Organisasi.
 */
export const DEFAULT_UNIT_LEAVE_QUOTAS: UnitLeaveQuota[] = [];

export interface CustomUnitQuotaRecord {
  annualLeaveQuota: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type LeaveQuotaRestoreMode = 'full' | 'half_used' | 'half_quota';

export interface LeaveQuotaRestorationResult {
  mode: LeaveQuotaRestoreMode;
  nextQuota: number;
  nextEffectiveUsedDays: number;
  nextUsedLeaveAdjustment: number;
  restoredDays: number;
  suggestedReason: string;
}

export const unitLeaveQuotaService = {
  /**
   * Mengambil peta penyesuaian kuota khusus unit yang disimpan Admin HR
   */
  getCustomQuotaMap(): Record<string, CustomUnitQuotaRecord> {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(LEAVE_CUSTOM_QUOTA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return {};
  },

  /**
   * Menyimpan peta penyesuaian kuota khusus unit ke localStorage & Supabase Cloud
   */
  saveCustomQuotaMap(map: Record<string, CustomUnitQuotaRecord>): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LEAVE_CUSTOM_QUOTA_STORAGE_KEY, JSON.stringify(map));
      window.dispatchEvent(new CustomEvent('tibyan:unit-quotas-updated', { detail: map }));
      cloudSyncService
        .setCloudConfig('unit_custom_leave_quotas', map, 'Penyesuaian kuota cuti tahunan per unit')
        .catch(() => {});
    } catch {
      // ignore
    }
  },

  /**
   * Mengambil seluruh konfigurasi kuota cuti unit/divisi secara dinamis
   * berdasarkan unit-unit kerja yang BENAR-BENAR telah dikonfigurasi dan ditambahkan
   * oleh Admin HR / Super Admin pada modul Struktur Organisasi.
   *
   * Jika belum ada unit yang ditambahkan di Struktur Organisasi, mengembalikan array kosong ([]).
   */
  getUnitLeaveQuotas(branchIdOrSlug?: string): UnitLeaveQuota[] {
    const customMap = this.getCustomQuotaMap();

    // Tentukan cabang yang akan diambil unitnya
    let branches: string[] = ['ikhwan', 'akhwat'];
    if (branchIdOrSlug && branchIdOrSlug !== 'all') {
      const isAkhwat =
        branchIdOrSlug.includes('2222') || branchIdOrSlug.toLowerCase().includes('akhwat');
      branches = [isAkhwat ? 'akhwat' : 'ikhwan'];
    }

    const seenUnitKeys = new Set<string>();
    const quotas: UnitLeaveQuota[] = [];

    for (const branch of branches) {
      const divisions = organizationService.getDivisions(branch);
      for (const div of divisions) {
        if (!div.units || !Array.isArray(div.units)) continue;
        for (const unit of div.units) {
          const dedupeKey = `${div.id}_${unit.id || unit.code}`;
          if (!seenUnitKeys.has(dedupeKey)) {
            seenUnitKeys.add(dedupeKey);
            const custom = customMap[unit.id] || customMap[unit.code];
            const annualLeaveQuota =
              custom?.annualLeaveQuota !== undefined
                ? custom.annualLeaveQuota
                : DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS;

            quotas.push({
              id: unit.id,
              divisionId: div.id,
              divisionName: div.name,
              unitId: unit.id,
              unitName: unit.name,
              unitCode: unit.code,
              annualLeaveQuota,
              description: unit.description || undefined,
              updatedAt: custom?.updatedAt,
              updatedBy: custom?.updatedBy,
            });
          }
        }
      }
    }

    return quotas;
  },

  /**
   * Menyimpan konfigurasi kuota cuti ke localStorage (kompatibilitas backwards)
   */
  saveUnitLeaveQuotas(quotas: UnitLeaveQuota[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LEAVE_QUOTA_STORAGE_KEY, JSON.stringify(quotas));
      const map = this.getCustomQuotaMap();
      quotas.forEach((q) => {
        if (q.unitId) {
          map[q.unitId] = {
            annualLeaveQuota: q.annualLeaveQuota,
            updatedAt: q.updatedAt || new Date().toISOString(),
            updatedBy: q.updatedBy,
          };
        }
        if (q.unitCode) {
          map[q.unitCode] = {
            annualLeaveQuota: q.annualLeaveQuota,
            updatedAt: q.updatedAt || new Date().toISOString(),
            updatedBy: q.updatedBy,
          };
        }
      });
      this.saveCustomQuotaMap(map);
    } catch {
      // ignore
    }
  },

  /**
   * Memperbarui kuota cuti tahunan untuk satu unit tertentu
   */
  updateUnitQuota(unitId: string, newQuota: number, updatedBy = 'Admin HR'): UnitLeaveQuota[] {
    const quotaNum = Math.max(1, Math.min(60, Number(newQuota) || DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS));
    const map = this.getCustomQuotaMap();
    map[unitId] = {
      annualLeaveQuota: quotaNum,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    this.saveCustomQuotaMap(map);
    return this.getUnitLeaveQuotas();
  },

  /**
   * Memperbarui kuota cuti tahunan untuk seluruh unit di dalam satu divisi
   */
  updateDivisionQuota(divisionId: string, newQuota: number, updatedBy = 'Admin HR'): UnitLeaveQuota[] {
    const quotaNum = Math.max(1, Math.min(60, Number(newQuota) || DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS));
    const current = this.getUnitLeaveQuotas();
    const map = this.getCustomQuotaMap();
    const now = new Date().toISOString();

    current.forEach((u) => {
      if (u.divisionId === divisionId) {
        map[u.unitId] = {
          annualLeaveQuota: quotaNum,
          updatedAt: now,
          updatedBy,
        };
        if (u.unitCode) {
          map[u.unitCode] = {
            annualLeaveQuota: quotaNum,
            updatedAt: now,
            updatedBy,
          };
        }
      }
    });

    this.saveCustomQuotaMap(map);
    return this.getUnitLeaveQuotas();
  },

  /**
   * Mengembalikan kuota cuti tahunan spesifik untuk unit / divisi pegawai.
   * Mencocokkan nama unit atau divisi pegawai secara cerdas.
   */
  getQuotaForUnit(unitNameOrCode?: string | null, divisionName?: string | null): number {
    const quotas = this.getUnitLeaveQuotas();
    const uQuery = (unitNameOrCode || '').toLowerCase().trim();
    const dQuery = (divisionName || '').toLowerCase().trim();

    // 1. Coba cocokkan dengan unitName atau unitCode dari unit terdaftar
    if (uQuery && quotas.length > 0) {
      const matchUnit = quotas.find(
        (q) =>
          q.unitName.toLowerCase().includes(uQuery) ||
          uQuery.includes(q.unitName.toLowerCase()) ||
          q.unitCode.toLowerCase() === uQuery
      );
      if (matchUnit) return matchUnit.annualLeaveQuota;
    }

    // 2. Coba cocokkan dengan divisionName
    if (dQuery && quotas.length > 0) {
      const matchDiv = quotas.find(
        (q) =>
          q.divisionName.toLowerCase().includes(dQuery) ||
          dQuery.includes(q.divisionName.toLowerCase())
      );
      if (matchDiv) return matchDiv.annualLeaveQuota;
    }

    // 3. Cek apakah ada di customQuotaMap langsung
    if (uQuery) {
      const customMap = this.getCustomQuotaMap();
      if (customMap[uQuery]?.annualLeaveQuota !== undefined) {
        return customMap[uQuery].annualLeaveQuota;
      }
    }

    // 4. Heuristik berdasarkan kata kunci umum unit kerja (fallback aman)
    if (uQuery.includes('asrama') || uQuery.includes('musyrif') || uQuery.includes('disiplin')) {
      return 14;
    }
    if (
      uQuery.includes('dapur') ||
      uQuery.includes('sarpras') ||
      uQuery.includes('keamanan') ||
      uQuery.includes('satpam') ||
      uQuery.includes('kebersihan') ||
      uQuery.includes('pemeliharaan')
    ) {
      return 15;
    }

    // Default standar yayasan
    return DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS;
  },

  /**
   * Mengambil konfigurasi rentang waktu cuti tahunan ("selama setahun")
   */
  getAnnualLeavePeriod(): AnnualLeavePeriodConfig {
    if (typeof window === 'undefined') return DEFAULT_ANNUAL_LEAVE_PERIOD;
    try {
      const raw = localStorage.getItem(LEAVE_PERIOD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AnnualLeavePeriodConfig>;
        const startMonth = Math.max(1, Math.min(12, Number(parsed.startMonth) || 1));
        const endMonth = Math.max(1, Math.min(12, Number(parsed.endMonth) || 12));
        const startDay = Math.max(1, Math.min(getDaysInMonth(startMonth), Number(parsed.startDay) || 1));
        const endDay = Math.max(1, Math.min(getDaysInMonth(endMonth), Number(parsed.endDay) || 31));
        return {
          startDay,
          startMonth,
          endDay,
          endMonth,
          updatedAt: parsed.updatedAt,
          updatedBy: parsed.updatedBy,
        };
      }
    } catch {
      // fallback
    }
    return DEFAULT_ANNUAL_LEAVE_PERIOD;
  },

  /**
   * Menyimpan konfigurasi rentang waktu cuti tahunan ("selama setahun")
   */
  saveAnnualLeavePeriod(
    config: Pick<AnnualLeavePeriodConfig, 'startDay' | 'startMonth' | 'endDay' | 'endMonth'>,
    updatedBy = 'Admin HR'
  ): AnnualLeavePeriodConfig {
    const startMonth = Math.max(1, Math.min(12, Number(config.startMonth) || 1));
    const endMonth = Math.max(1, Math.min(12, Number(config.endMonth) || 12));
    const startDay = Math.max(1, Math.min(getDaysInMonth(startMonth), Number(config.startDay) || 1));
    const endDay = Math.max(1, Math.min(getDaysInMonth(endMonth), Number(config.endDay) || 31));

    const normalized: AnnualLeavePeriodConfig = {
      startDay,
      startMonth,
      endDay,
      endMonth,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LEAVE_PERIOD_STORAGE_KEY, JSON.stringify(normalized));
        cloudSyncService
          .setCloudConfig('annual_leave_period', normalized, 'Periode cuti tahunan yayasan')
          .catch(() => {});
      } catch {
        // ignore
      }
    }
    return normalized;
  },

  /**
   * Memformat teks rentang waktu cuti tahunan (contoh: "1 Januari s.d. 31 Desember")
   */
  formatAnnualLeavePeriod(
    config?: AnnualLeavePeriodConfig,
    locale: 'id' | 'ar' = 'id'
  ): string {
    const period = config || this.getAnnualLeavePeriod();
    const startM = INDONESIAN_MONTHS.find((m) => m.value === period.startMonth) || INDONESIAN_MONTHS[0];
    const endM = INDONESIAN_MONTHS.find((m) => m.value === period.endMonth) || INDONESIAN_MONTHS[11];

    if (locale === 'ar') {
      return `${period.startDay} ${startM.labelAr} إلى ${period.endDay} ${endM.labelAr}`;
    }
    return `${period.startDay} ${startM.labelId} s.d. ${period.endDay} ${endM.labelId}`;
  },

  /**
   * Reset rentang waktu cuti tahunan ke default (1 Januari s.d. 31 Desember)
   */
  resetAnnualLeavePeriod(): AnnualLeavePeriodConfig {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(LEAVE_PERIOD_STORAGE_KEY, JSON.stringify(DEFAULT_ANNUAL_LEAVE_PERIOD));
      } catch {
        // ignore
      }
    }
    return DEFAULT_ANNUAL_LEAVE_PERIOD;
  },

  /**
   * Reset seluruh kuota unit dan periode cuti ke standar awal
   */
  resetToDefaults(): UnitLeaveQuota[] {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(LEAVE_CUSTOM_QUOTA_STORAGE_KEY);
        localStorage.removeItem(LEAVE_QUOTA_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    this.resetAnnualLeavePeriod();
    return this.getUnitLeaveQuotas();
  },

  /**
   * Mengambil seluruh daftar override kuota cuti pegawai
   */
  getEmployeeLeaveOverrides(): EmployeeLeaveOverride[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(EMPLOYEE_LEAVE_OVERRIDE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return [];
  },

  /**
   * Menyimpan daftar override kuota cuti pegawai ke storage lokal
   */
  saveEmployeeLeaveOverrides(overrides: EmployeeLeaveOverride[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(EMPLOYEE_LEAVE_OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
      window.dispatchEvent(
        new CustomEvent('tibyan:leave-overrides-updated', { detail: overrides })
      );
    } catch {
      // ignore
    }
  },

  /**
   * Menarik daftar override kuota cuti dari tabel `public.employee_leave_quota_overrides` di Supabase
   */
  async syncEmployeeLeaveOverridesFromRemote(): Promise<EmployeeLeaveOverride[]> {
    if (
      !isSupabaseConfigured() ||
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      isDevProxyCircuitOpen() ||
      !(await hasAuthenticatedSupabaseSession())
    ) {
      return this.getEmployeeLeaveOverrides();
    }
    try {
      const { data, error } = await supabase
        .from('employee_leave_quota_overrides')
        .select('*');

      if (!error && Array.isArray(data)) {
        const storedEmps = getStoredEmployeesReadonly();
        const mapped: EmployeeLeaveOverride[] = data.map((d) => {
          const matchedEmp = storedEmps.find(
            (e) =>
              e.id === d.employee_id ||
              isSameEmployeeIdentifier(e.id, String(d.employee_id || ''))
          );
          return {
            id: d.id,
            employee_id: d.employee_id,
            employee_code: matchedEmp?.employee_code,
            employee_name: matchedEmp?.full_name,
            institution_id: d.institution_id,
            year: d.year,
            annual_leave_quota: d.annual_leave_quota,
            used_leave_adjustment: d.used_leave_adjustment,
            returned_request_ids: Array.isArray(d.returned_request_ids)
              ? d.returned_request_ids.map(String)
              : undefined,
            reason: d.reason || d.notes || '',
            created_at: d.created_at,
            updated_at: d.updated_at,
          };
        });
        this.saveEmployeeLeaveOverrides(mapped);
        return mapped;
      }
    } catch {
      // ignore
    }
    return this.getEmployeeLeaveOverrides();
  },

  /**
   * Mengambil data override cuti spesifik untuk seorang pegawai pada tahun tertentu
   */
  getEmployeeLeaveOverride(
    employeeId: string,
    year = new Date().getFullYear()
  ): EmployeeLeaveOverride | null {
    if (!employeeId) return null;
    const overrides = this.getEmployeeLeaveOverrides();
    const cleanId = employeeId.trim().toLowerCase();
    return (
      overrides.find(
        (o) =>
          Number(o.year) === Number(year) &&
          (o.employee_id === employeeId ||
            o.id === employeeId ||
            isSameEmployeeIdentifier(o.employee_id, employeeId) ||
            (o.employee_id && o.employee_id.toLowerCase() === cleanId) ||
            (o.employee_code && o.employee_code.toLowerCase() === cleanId) ||
            (o.employee_name && o.employee_name.toLowerCase() === cleanId))
      ) || null
    );
  },

  /**
   * Mengambil penyesuaian hari cuti terpakai (used leave adjustment) yang diinput Admin HR
   */
  getUsedLeaveAdjustment(
    employeeId?: string | null,
    year = new Date().getFullYear()
  ): number {
    if (!employeeId) return 0;
    const override = this.getEmployeeLeaveOverride(employeeId, year);
    return override?.used_leave_adjustment ?? 0;
  },

  /**
   * Menghitung penyesuaian jatah kuota & hari terpakai untuk pengembalian penuh (100%),
   * pengembalian 1/2 jatah cuti terpakai/defisit (50%), atau penambahan 1/2 kuota standar.
   */
  calculateLeaveQuotaRestoration(params: {
    currentQuota: number;
    standardUnitQuota: number;
    currentEffectiveUsedDays: number;
    approvedSystemDays?: number;
    mode: LeaveQuotaRestoreMode;
  }): LeaveQuotaRestorationResult {
    const stdQuota =
      params.standardUnitQuota > 0
        ? Math.round(params.standardUnitQuota)
        : DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS;
    const currentQuota = Math.max(1, Math.min(90, Math.round(params.currentQuota || stdQuota)));
    const sysUsed = Math.max(0, Math.round(params.approvedSystemDays || 0));
    const curUsed = Math.max(0, Math.round(params.currentEffectiveUsedDays || 0));

    if (params.mode === 'full') {
      const nextQuota = Math.min(90, Math.max(currentQuota, stdQuota));
      const nextEffectiveUsedDays = 0;
      const nextUsedLeaveAdjustment = -sysUsed;
      const restoredDays = curUsed + Math.max(0, nextQuota - currentQuota);
      return {
        mode: 'full',
        nextQuota,
        nextEffectiveUsedDays,
        nextUsedLeaveAdjustment,
        restoredDays,
        suggestedReason: 'Pengembalian penuh (100%) jatah cuti tahunan pegawai oleh Admin HR',
      };
    }

    if (params.mode === 'half_used') {
      if (curUsed > 0) {
        const returnedFromUsed = Math.max(1, Math.ceil(curUsed / 2));
        const nextEffectiveUsedDays = Math.max(0, curUsed - returnedFromUsed);
        const nextQuota = Math.min(90, Math.max(currentQuota, stdQuota));
        const nextUsedLeaveAdjustment = nextEffectiveUsedDays - sysUsed;
        const restoredDays = returnedFromUsed + Math.max(0, nextQuota - currentQuota);
        return {
          mode: 'half_used',
          nextQuota,
          nextEffectiveUsedDays,
          nextUsedLeaveAdjustment,
          restoredDays,
          suggestedReason: 'Pengembalian 1/2 (50%) jatah cuti tahunan pegawai oleh Admin HR',
        };
      }
      if (currentQuota < stdQuota) {
        const deficit = stdQuota - currentQuota;
        const restoredFromDeficit = Math.max(1, Math.ceil(deficit / 2));
        const nextQuota = Math.min(90, currentQuota + restoredFromDeficit);
        return {
          mode: 'half_used',
          nextQuota,
          nextEffectiveUsedDays: 0,
          nextUsedLeaveAdjustment: -sysUsed,
          restoredDays: restoredFromDeficit,
          suggestedReason: 'Pengembalian 1/2 (50%) jatah cuti tahunan pegawai oleh Admin HR',
        };
      }
      const addedHalf = Math.max(1, Math.round(stdQuota / 2));
      const nextQuota = Math.min(90, currentQuota + addedHalf);
      return {
        mode: 'half_used',
        nextQuota,
        nextEffectiveUsedDays: 0,
        nextUsedLeaveAdjustment: -sysUsed,
        restoredDays: Math.max(0, nextQuota - currentQuota),
        suggestedReason: 'Pengembalian 1/2 (50%) jatah cuti tahunan pegawai oleh Admin HR',
      };
    }

    // mode === 'half_quota' (kembalikan / tambah 1/2 kuota standar unit)
    const halfStd = Math.max(1, Math.round(stdQuota / 2));
    let nextEffectiveUsedDays = curUsed;
    let nextQuota = currentQuota;
    if (curUsed >= halfStd) {
      nextEffectiveUsedDays = curUsed - halfStd;
    } else if (curUsed > 0) {
      const remainderToAdd = halfStd - curUsed;
      nextEffectiveUsedDays = 0;
      nextQuota = Math.min(90, currentQuota + remainderToAdd);
    } else {
      nextQuota = Math.min(90, currentQuota + halfStd);
    }
    return {
      mode: 'half_quota',
      nextQuota,
      nextEffectiveUsedDays,
      nextUsedLeaveAdjustment: nextEffectiveUsedDays - sysUsed,
      restoredDays: halfStd,
      suggestedReason: 'Pengembalian 1/2 kuota standar cuti tahunan pegawai oleh Admin HR',
    };
  },

  /**
   * Menetapkan atau memperbarui override kuota & jatah cuti seorang pegawai
   */
  setEmployeeLeaveOverride(
    payload: SetEmployeeLeaveOverridePayload
  ): EmployeeLeaveOverride {
    const cleanReason = (payload.reason || '').trim();
    if (!cleanReason) {
      throw new Error('Alasan override cuti wajib diisi untuk keperluan audit dan kepatuhan.');
    }

    const standardQuota = this.getQuotaForUnit(payload.unit_name, payload.division_name);
    const rawQuota =
      payload.annual_leave_quota !== undefined && payload.annual_leave_quota !== null
        ? Number(payload.annual_leave_quota)
        : standardQuota || DEFAULT_STANDARD_ANNUAL_LEAVE_DAYS;

    if (isNaN(rawQuota) || rawQuota < 1 || rawQuota > 90) {
      throw new Error('Jatah cuti tahunan hasil override harus berada di antara 1 hingga 90 hari.');
    }
    const effectiveQuota = rawQuota;
    const year = Number(payload.year) || new Date().getFullYear();
    const now = new Date().toISOString();

    const list = this.getEmployeeLeaveOverrides();
    const existingIndex = list.findIndex(
      (o) => o.employee_id === payload.employee_id && Number(o.year) === year
    );

    const parsedUsedAdj =
      payload.used_leave_adjustment !== undefined
        ? Math.max(-90, Math.min(90, Math.round(Number(payload.used_leave_adjustment))))
        : existingIndex >= 0
          ? list[existingIndex].used_leave_adjustment
          : undefined;

    const mergedReturnedRequestIds = Array.from(
      new Set([
        ...(existingIndex >= 0 && Array.isArray(list[existingIndex].returned_request_ids)
          ? list[existingIndex].returned_request_ids
          : []),
        ...(Array.isArray(payload.returned_request_ids) ? payload.returned_request_ids : []),
        ...(Array.isArray(payload.returned_requests)
          ? payload.returned_requests.map((item) => item.request_id)
          : []),
      ].filter(Boolean))
    );

    const newOverride: EmployeeLeaveOverride = {
      id: existingIndex >= 0 ? list[existingIndex].id : `ovr-${payload.employee_id}-${year}`,
      employee_id: payload.employee_id,
      employee_name: payload.employee_name,
      employee_code: payload.employee_code,
      institution_id: payload.institution_id || null,
      unit_name: payload.unit_name || null,
      division_name: payload.division_name || null,
      year,
      annual_leave_quota: effectiveQuota,
      used_leave_adjustment: parsedUsedAdj,
      standard_unit_quota: standardQuota,
      ...(mergedReturnedRequestIds.length > 0
        ? { returned_request_ids: mergedReturnedRequestIds }
        : {}),
      reason: cleanReason,
      created_at: existingIndex >= 0 ? list[existingIndex].created_at : now,
      updated_at: now,
      updated_by: payload.updated_by || 'Admin HR',
      updated_by_profile_id: payload.updated_by_profile_id,
    };

    if (existingIndex >= 0) {
      list[existingIndex] = newOverride;
    } else {
      list.push(newOverride);
    }

    this.saveEmployeeLeaveOverrides(list);

    if (isSupabaseConfigured()) {
      resolveLiveEmployeeUuid(payload.employee_id)
        .then((empUuid) => {
          if (empUuid) {
            const instId = isValidUuid(payload.institution_id)
              ? payload.institution_id
              : '11111111-1111-1111-1111-111111111111';
            supabase
              .from('employee_leave_quota_overrides')
              .upsert(
                {
                  employee_id: empUuid,
                  institution_id: instId,
                  year,
                  annual_leave_quota: effectiveQuota,
                  used_leave_adjustment: newOverride.used_leave_adjustment || 0,
                  notes:
                    cleanReason ||
                    'Penyesuaian kuota cuti pegawai oleh Admin HR',
                  updated_at: now,
                },
                { onConflict: 'employee_id,year' }
              )
              .then(() => {});
          }
        })
        .catch(() => {});
    }

    return newOverride;
  },

  /**
   * Menghapus override cuti pegawai dan mengembalikannya ke kuota standar unit
   */
  removeEmployeeLeaveOverride(
    employeeId: string,
    year = new Date().getFullYear()
  ): boolean {
    const list = this.getEmployeeLeaveOverrides();
    const filtered = list.filter(
      (o) =>
        !(
          Number(o.year) === Number(year) &&
          (o.employee_id === employeeId ||
            isSameEmployeeIdentifier(o.employee_id, employeeId))
        )
    );
    if (filtered.length !== list.length) {
      this.saveEmployeeLeaveOverrides(filtered);

      if (isSupabaseConfigured()) {
        resolveLiveEmployeeUuid(employeeId)
          .then((empUuid) => {
            if (empUuid) {
              supabase
                .from('employee_leave_quota_overrides')
                .delete()
                .eq('employee_id', empUuid)
                .eq('year', year)
                .then(() => {});
            }
          })
          .catch(() => {});
      }

      return true;
    }
    return false;
  },

  /**
   * Mengembalikan kuota cuti efektif untuk seorang pegawai.
   * Jika ada override aktif untuk pegawai tersebut, kuota override yang dikembalikan.
   * Jika tidak ada, kuota standar unit/divisi yang dikembalikan.
   */
  getQuotaForEmployee(
    employeeId?: string | null,
    unitNameOrCode?: string | null,
    divisionName?: string | null,
    year = new Date().getFullYear()
  ): number {
    if (employeeId) {
      const override = this.getEmployeeLeaveOverride(employeeId, year);
      if (override) {
        return override.annual_leave_quota;
      }
    }
    return this.getQuotaForUnit(unitNameOrCode, divisionName);
  },
};

// Convenience named exports
export const getUnitLeaveQuotas = (branchIdOrSlug?: string) =>
  unitLeaveQuotaService.getUnitLeaveQuotas(branchIdOrSlug);
export const saveUnitLeaveQuotas = (quotas: UnitLeaveQuota[]) =>
  unitLeaveQuotaService.saveUnitLeaveQuotas(quotas);
export const updateUnitQuota = (unitId: string, newQuota: number, updatedBy = 'Admin HR') =>
  unitLeaveQuotaService.updateUnitQuota(unitId, newQuota, updatedBy);
export const updateDivisionQuota = (divisionId: string, newQuota: number, updatedBy = 'Admin HR') =>
  unitLeaveQuotaService.updateDivisionQuota(divisionId, newQuota, updatedBy);
export const getQuotaForUnit = (unitNameOrCode?: string | null, divisionName?: string | null) =>
  unitLeaveQuotaService.getQuotaForUnit(unitNameOrCode, divisionName);
export const getAnnualLeavePeriod = () => unitLeaveQuotaService.getAnnualLeavePeriod();
export const saveAnnualLeavePeriod = (
  config: Pick<AnnualLeavePeriodConfig, 'startDay' | 'startMonth' | 'endDay' | 'endMonth'>,
  updatedBy = 'Admin HR'
) => unitLeaveQuotaService.saveAnnualLeavePeriod(config, updatedBy);
export const formatAnnualLeavePeriod = (config?: AnnualLeavePeriodConfig, locale: 'id' | 'ar' = 'id') =>
  unitLeaveQuotaService.formatAnnualLeavePeriod(config, locale);
export const resetToDefaults = () => unitLeaveQuotaService.resetToDefaults();
export const getEmployeeLeaveOverrides = () => unitLeaveQuotaService.getEmployeeLeaveOverrides();
export const getEmployeeLeaveOverride = (employeeId: string, year?: number) =>
  unitLeaveQuotaService.getEmployeeLeaveOverride(employeeId, year);
export const setEmployeeLeaveOverride = (payload: SetEmployeeLeaveOverridePayload) =>
  unitLeaveQuotaService.setEmployeeLeaveOverride(payload);
export const removeEmployeeLeaveOverride = (employeeId: string, year?: number) =>
  unitLeaveQuotaService.removeEmployeeLeaveOverride(employeeId, year);
export const getQuotaForEmployee = (
  employeeId?: string | null,
  unitNameOrCode?: string | null,
  divisionName?: string | null,
  year?: number
) => unitLeaveQuotaService.getQuotaForEmployee(employeeId, unitNameOrCode, divisionName, year);
