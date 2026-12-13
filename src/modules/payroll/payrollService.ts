import * as supabaseModule from '../../lib/supabase';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv } from '../../utils/uuid';
import { normalizeInstitutionRecord } from '../../utils/institutionFormat';
import { notificationService } from '../../services/notificationService';
import type {
  PayrollPeriod,
  PayrollImport,
  PayrollRow,
  Paycheck,
  PaycheckItem,
  PaycheckStatus,
  PaycheckItemRow,
} from '../../types/payroll';
import {
  parsePayrollWorkbookSheet,
  dryRunValidatePayrollRows,
  normalizePayrollAliasKey,
  PayrollDryRunResult,
  ParsedPayrollSheetResult,
} from './payrollImporter';
import { getStoredEmployees } from '../employees/initialEmployees';

async function canUseRemoteSupabase(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const checker = (
    supabaseModule as unknown as {
      hasAuthenticatedSupabaseSession?: () => boolean | Promise<boolean>;
    }
  ).hasAuthenticatedSupabaseSession;
  if (typeof checker === 'function' && !isTestEnv()) {
    try {
      return Boolean(await checker());
    } catch {
      return false;
    }
  }
  return true;
}

function toPayrollError(err: unknown, fallbackMessage: string): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').trim();
    if (msg) return new Error(msg);
  }
  return new Error(fallbackMessage);
}

const LOCAL_PERIODS_KEY = 'tibyan_local_payroll_periods_v1';
const LOCAL_IMPORTS_KEY = 'tibyan_local_payroll_imports_v1';
const LOCAL_PAYCHECKS_KEY = 'tibyan_local_paychecks_v1';
const LOCAL_NAME_ALIASES_KEY = 'tibyan_payroll_name_aliases_v1';

interface StagedRowUiMeta {
  arabic_name?: string;
  transliterated_name?: string;
  department_name?: string;
  suggested_employee_ids?: string[];
  match_confidence?: number;
  match_method?: PayrollRow['match_method'];
}

// In-memory UI enrichment cache keyed by `${importId}:${rowNumber}` so remote Supabase fetches retain transliteration/suggestions
const stagedRowMetaCache = new Map<string, StagedRowUiMeta>();

function readAllPayrollAliases(): Record<string, Record<string, string>> {
  try {
    const raw = localStorage.getItem(LOCAL_NAME_ALIASES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, Record<string, string>>;
  } catch {
    return {};
  }
}

function getLocalPayrollNameAliases(institutionId: string): Record<string, string> {
  const all = readAllPayrollAliases();
  const branchMap = all[institutionId];
  return branchMap && typeof branchMap === 'object' ? { ...branchMap } : {};
}

function persistLocalPayrollNameAlias(
  institutionId: string,
  sourceName: string,
  employeeId: string
): void {
  const aliasKey = normalizePayrollAliasKey(sourceName);
  if (!institutionId || !aliasKey || !employeeId) return;
  try {
    const all = readAllPayrollAliases();
    const branchMap =
      all[institutionId] && typeof all[institutionId] === 'object'
        ? { ...all[institutionId] }
        : {};
    branchMap[aliasKey] = employeeId;
    all[institutionId] = branchMap;
    localStorage.setItem(LOCAL_NAME_ALIASES_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function recalculateImportSummaryFromRows(
  rows: Array<{ has_errors: boolean; gross: number; deductions: number; net: number }>,
  existingStats?: Record<string, unknown>
): {
  total_rows: number;
  valid_count: number;
  error_count: number;
  total_gross: number;
  total_net: number;
  summary_stats: Record<string, unknown>;
} {
  let validCount = 0;
  let errorCount = 0;
  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;

  for (const r of rows) {
    if (r.has_errors) {
      errorCount += 1;
    } else {
      validCount += 1;
      totalGross += Number(r.gross) || 0;
      totalDeductions += Number(r.deductions) || 0;
      totalNet += Number(r.net) || 0;
    }
  }

  return {
    total_rows: rows.length,
    valid_count: validCount,
    error_count: errorCount,
    total_gross: totalGross,
    total_net: totalNet,
    summary_stats: {
      ...(existingStats || {}),
      totalDeductions,
      hasBlockingErrors: errorCount > 0,
    },
  };
}

function isResolvableMatchingError(msg: string): boolean {
  return (
    msg.includes('tidak ditemukan di database cabang') ||
    msg.includes('tidak ditemukan secara pasti') ||
    msg.includes('berstatus tidak aktif') ||
    msg.includes('Duplikasi entri penggajian')
  );
}

const LEGACY_DUMMY_FALLBACK_PERIOD_IDS = new Set([
  'dddd1111-1111-1111-1111-111111111111',
  'dddd2222-2222-2222-2222-222222222222',
]);

function getLocalPeriods(): PayrollPeriod[] {
  try {
    const raw = localStorage.getItem(LOCAL_PERIODS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed.filter(
      (p): p is PayrollPeriod =>
        Boolean(p && typeof p === 'object' && 'id' in p) &&
        !LEGACY_DUMMY_FALLBACK_PERIOD_IDS.has(String((p as { id?: unknown }).id || ''))
    );
    if (cleaned.length !== parsed.length) {
      saveLocalPeriods(cleaned);
    }
    return cleaned;
  } catch {
    return [];
  }
}

function saveLocalPeriods(periods: PayrollPeriod[]): void {
  try {
    localStorage.setItem(LOCAL_PERIODS_KEY, JSON.stringify(periods));
  } catch {
    // ignore storage quota errors
  }
}

function getLocalImports(): PayrollImport[] {
  try {
    const raw = localStorage.getItem(LOCAL_IMPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalImports(imports: PayrollImport[]): void {
  try {
    localStorage.setItem(LOCAL_IMPORTS_KEY, JSON.stringify(imports));
  } catch {
    // ignore storage quota errors
  }
}

function getLocalPaychecks(): Paycheck[] {
  try {
    const raw = localStorage.getItem(LOCAL_PAYCHECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalPaychecks(paychecks: Paycheck[]): void {
  try {
    localStorage.setItem(LOCAL_PAYCHECKS_KEY, JSON.stringify(paychecks));
  } catch {
    // ignore storage quota errors
  }
}

export const HIJRI_MONTHS = [
  { value: 1, name: 'Muharram' },
  { value: 2, name: 'Shafar' },
  { value: 3, name: "Rabi'ul Awwal" },
  { value: 4, name: "Rabi'ul Akhir" },
  { value: 5, name: 'Jumadil Ula' },
  { value: 6, name: 'Jumadil Akhir' },
  { value: 7, name: 'Rajab' },
  { value: 8, name: "Sya'ban" },
  { value: 9, name: 'Ramadhan' },
  { value: 10, name: 'Syawwal' },
  { value: 11, name: "Dzulqa'dah" },
  { value: 12, name: 'Dzulhijjah' },
];

export interface CreatePayrollPeriodPayload {
  institution_id: string;
  hijri_month: number;
  hijri_month_name: string;
  hijri_year: number;
  gregorian_start: string;
  gregorian_end: string;
}

export interface PaycheckFilterOptions {
  institutionId?: string;
  periodId?: string;
  employeeId?: string;
  status?: PaycheckStatus;
  search?: string;
}

interface RawPaycheckDbRow {
  id: string;
  employee_id: string;
  institution_id: string;
  period_id: string;
  import_id: string | null;
  paycheck_no: string;
  gross: number;
  deductions: number;
  net: number;
  status: PaycheckStatus;
  reissue_of_id: string | null;
  cancel_reason: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  published_by: string | null;
  published_at: string;
  locked_at: string | null;
  verification_hash: string | null;
  created_at: string;
  updated_at: string;
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
    nik?: string;
    marital_status?: string | null;
    bank_account?: {
      bank_name?: string | null;
      account_number?: string | null;
      account_no?: string | null;
    } | null;
    bank_name?: string | null;
    bank_account_no?: string | null;
    ptkp_status?: string | null;
  } | null;
  institutions?: {
    id: string;
    name: string;
    slug: string;
  } | null;
  payroll_periods?: PayrollPeriod | null;
  paycheck_items?: PaycheckItem[] | null;
}

function mapPaycheckEmployee(
  emp: RawPaycheckDbRow['employees'],
  employeeId?: string
): Paycheck['employee'] | undefined {
  if (!emp && employeeId) {
    const localEmp = getStoredEmployees().find((e) => e.id === employeeId);
    if (localEmp) {
      return {
        id: localEmp.id,
        full_name: localEmp.full_name,
        employee_code: localEmp.employee_code,
        nik: localEmp.nik || undefined,
        bank_name: localEmp.bank_account?.bank_name || null,
        bank_account_no: localEmp.bank_account?.account_number || null,
        ptkp_status: localEmp.marital_status || null,
      };
    }
    return undefined;
  }
  if (!emp) return undefined;

  const bankObj =
    emp.bank_account && typeof emp.bank_account === 'object'
      ? emp.bank_account
      : null;

  return {
    id: emp.id,
    full_name: emp.full_name,
    employee_code: emp.employee_code,
    nik: emp.nik,
    bank_name: emp.bank_name ?? bankObj?.bank_name ?? null,
    bank_account_no:
      emp.bank_account_no ?? bankObj?.account_number ?? bankObj?.account_no ?? null,
    ptkp_status: emp.ptkp_status ?? emp.marital_status ?? null,
  };
}

interface RawPayrollRowWithEmployee extends PayrollRow {
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
    employment_status: string;
  } | null;
}

interface RawPayrollImportRow {
  id: string;
  period_id: string;
  institution_id: string;
  file_name: string;
  file_path: string | null;
  file_hash: string | null;
  total_rows: number;
  valid_count: number;
  error_count: number;
  total_gross: number;
  total_net: number;
  status: PayrollImport['status'];
  summary_stats: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  payroll_periods?: PayrollPeriod | null;
  payroll_rows?: RawPayrollRowWithEmployee[] | null;
}

export const payrollService = {
  /**
   * List all Hijri payroll periods, optionally filtered by institution.
   * Never fabricates dummy fallback periods when the database/local list is empty.
   */
  async getPayrollPeriods(institutionId?: string): Promise<PayrollPeriod[]> {
    const localPeriods = getLocalPeriods();
    let remotePeriods: PayrollPeriod[] = [];
    let remoteQueried = false;

    if (await canUseRemoteSupabase()) {
      try {
        let query = supabase
          .from('payroll_periods')
          .select('*')
          .order('hijri_year', { ascending: false })
          .order('hijri_month', { ascending: false });

        if (institutionId) {
          query = query.eq('institution_id', institutionId);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          remotePeriods = data as PayrollPeriod[];
          remoteQueried = true;
        }
      } catch {
        // fallback below
      }
    }

    const byId = new Map<string, PayrollPeriod>();
    for (const p of remotePeriods) {
      byId.set(p.id, p);
    }
    for (const p of localPeriods) {
      if (institutionId && p.institution_id !== institutionId) continue;
      // When online Supabase succeeded, keep only genuine offline-created periods (period-*)
      // so remotely deleted periods never reappear from stale local overrides.
      if (remoteQueried && !p.id.startsWith('period-')) {
        continue;
      }
      if (!byId.has(p.id)) {
        byId.set(p.id, p);
      } else {
        byId.set(p.id, { ...byId.get(p.id)!, ...p });
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      if (b.hijri_year !== a.hijri_year) return b.hijri_year - a.hijri_year;
      return b.hijri_month - a.hijri_month;
    });
  },

  /**
   * Get single Hijri payroll period by ID
   */
  async getPayrollPeriodById(periodId: string): Promise<PayrollPeriod | null> {
    if ((await canUseRemoteSupabase()) && !periodId.startsWith('period-')) {
      try {
        const { data, error } = await supabase
          .from('payroll_periods')
          .select('*')
          .eq('id', periodId)
          .maybeSingle();

        if (!error && data) {
          return data as PayrollPeriod;
        }
      } catch {
        // fallback to local
      }
    }

    return getLocalPeriods().find((p) => p.id === periodId) || null;
  },

  /**
   * Create a new Hijri payroll period
   */
  async createPayrollPeriod(payload: CreatePayrollPeriodPayload): Promise<PayrollPeriod> {
    const monthPad = String(payload.hijri_month).padStart(2, '0');
    const periodCode = `HP-${payload.hijri_year}-${monthPad}`;

    if (await canUseRemoteSupabase()) {
      let remoteErr: { code?: string; message?: string } | null = null;
      try {
        const { data, error } = await supabase
          .from('payroll_periods')
          .insert({
            institution_id: payload.institution_id,
            hijri_month: payload.hijri_month,
            hijri_month_name: payload.hijri_month_name,
            hijri_year: payload.hijri_year,
            period_code: periodCode,
            gregorian_start: payload.gregorian_start,
            gregorian_end: payload.gregorian_end,
            status: 'open',
          })
          .select()
          .single();

        if (!error && data) {
          return data as PayrollPeriod;
        }
        if (error) {
          remoteErr = error as { code?: string; message?: string };
        }
      } catch {
        // offline/network error falls back below
      }

      if (remoteErr) {
        const msg = String(remoteErr.message || '');
        if (remoteErr.code === '23505' || msg.toLowerCase().includes('duplicate key')) {
          throw new Error(
            `Periode ${payload.hijri_month_name} ${payload.hijri_year} H (${periodCode}) sudah ada untuk cabang ini.`
          );
        }
        if (remoteErr.code === '42501' || msg.toLowerCase().includes('row-level security')) {
          throw new Error(
            'Akses ditolak: hanya Super Admin atau Admin Payroll cabang terkait yang dapat membuka periode penggajian.'
          );
        }
      }
    }

    const existing = getLocalPeriods();
    const localDup = existing.find(
      (p) =>
        p.institution_id === payload.institution_id &&
        (p.period_code === periodCode ||
          (p.hijri_year === payload.hijri_year && p.hijri_month === payload.hijri_month))
    );
    if (localDup) {
      throw new Error(
        `Periode ${payload.hijri_month_name} ${payload.hijri_year} H (${periodCode}) sudah ada untuk cabang ini.`
      );
    }

    const nowIso = new Date().toISOString();
    const newPeriod: PayrollPeriod = {
      id: `period-${payload.hijri_year}-${monthPad}-${Date.now().toString(36)}`,
      institution_id: payload.institution_id,
      hijri_month: payload.hijri_month,
      hijri_month_name: payload.hijri_month_name,
      hijri_year: payload.hijri_year,
      period_code: periodCode,
      gregorian_start: payload.gregorian_start,
      gregorian_end: payload.gregorian_end,
      status: 'open',
      created_at: nowIso,
      updated_at: nowIso,
    };

    saveLocalPeriods([newPeriod, ...existing.filter((p) => p.id !== newPeriod.id)]);
    return newPeriod;
  },

  /**
   * Delete an empty, unlocked Hijri payroll period (0 issued paychecks).
   * Locked/closed periods or periods that already contain paychecks are strictly protected.
   */
  async deletePayrollPeriod(periodId: string, reason?: string): Promise<void> {
    if (!periodId) {
      throw new Error('ID periode payroll tidak valid.');
    }

    const isLocalOnlyPeriod = periodId.startsWith('period-');

    // Local guard (covers offline/local staging)
    const localPeriods = getLocalPeriods();
    const localPeriod = localPeriods.find((p) => p.id === periodId);
    if (localPeriod && (localPeriod.status === 'locked' || localPeriod.status === 'closed')) {
      throw new Error('Periode penggajian yang sudah dikunci tidak dapat dihapus.');
    }
    const localPaychecksForPeriod = getLocalPaychecks().filter((pc) => pc.period_id === periodId);
    if (localPaychecksForPeriod.length > 0) {
      throw new Error(
        `Periode ini sudah memiliki ${localPaychecksForPeriod.length} slip gaji sehingga tidak dapat dihapus.`
      );
    }

    if (!isLocalOnlyPeriod && (await canUseRemoteSupabase())) {
      let rpcHandled = false;

      // 1. Prefer SECURITY DEFINER RPC `delete_payroll_period` (Migration 061)
      if (typeof (supabase as unknown as { rpc?: unknown }).rpc === 'function') {
        const { error: rpcError } = await supabase.rpc('delete_payroll_period', {
          p_period_id: periodId,
          p_reason: reason || null,
        });

        if (!rpcError) {
          rpcHandled = true;
        } else {
          const code = String((rpcError as { code?: unknown }).code || '');
          const message = String((rpcError as { message?: unknown }).message || '');
          const isMissingRpc =
            code === '42883' ||
            code === 'PGRST202' ||
            message.toLowerCase().includes('could not find the function') ||
            message.toLowerCase().includes('does not exist');

          if (!isMissingRpc) {
            throw toPayrollError(rpcError, 'Gagal menghapus periode payroll.');
          }
        }
      }

      // 2. Fallback direct delete when Migration 061 RPC is not yet pushed to remote DB
      if (!rpcHandled) {
        const { count: paycheckCount, error: countErr } = await supabase
          .from('paychecks')
          .select('id', { count: 'exact', head: true })
          .eq('period_id', periodId);

        if (!countErr && (paycheckCount || 0) > 0) {
          throw new Error(
            `Periode ini sudah memiliki ${paycheckCount} slip gaji sehingga tidak dapat dihapus.`
          );
        }

        // Remove unpublished staging imports belonging to this period first
        await supabase.from('payroll_imports').delete().eq('period_id', periodId);

        const { data: deletedRows, error: delErr } = await supabase
          .from('payroll_periods')
          .delete()
          .eq('id', periodId)
          .select('id');

        if (delErr) {
          throw toPayrollError(
            delErr,
            'Gagal menghapus periode payroll. Jalankan migrasi 061 di Supabase agar penghapusan periode kosong aktif.'
          );
        }

        if (!deletedRows || deletedRows.length === 0) {
          throw new Error(
            'Penghapusan periode ditahan oleh trigger database versi lama. Jalankan "npx supabase db push --remote" (Migrasi 061) agar penghapusan periode kosong dapat diproses.'
          );
        }
      }
    }

    // Prune deleted period & its unpublished local staging imports from localStorage
    if (localPeriods.some((p) => p.id === periodId)) {
      saveLocalPeriods(localPeriods.filter((p) => p.id !== periodId));
    }
    const localImports = getLocalImports();
    if (localImports.some((imp) => imp.period_id === periodId)) {
      saveLocalImports(localImports.filter((imp) => imp.period_id !== periodId));
    }
  },

  /**
   * Lock an entire payroll period.
   * Locks all published paychecks in this period and marks the period as locked.
   */
  async lockPayrollPeriod(periodId: string, _lockedBy?: string): Promise<void> {
    const nowIso = new Date().toISOString();

    if ((await canUseRemoteSupabase()) && !periodId.startsWith('period-')) {
      // 1. Lock the period
      const { error: periodErr } = await supabase
        .from('payroll_periods')
        .update({
          status: 'locked',
          locked_at: nowIso,
        })
        .eq('id', periodId);

      // 2. Lock all published paychecks belonging to this period
      const { error: paycheckErr } = await supabase
        .from('paychecks')
        .update({
          status: 'locked',
          locked_at: nowIso,
        })
        .eq('period_id', periodId)
        .eq('status', 'published');

      if (periodErr || paycheckErr) {
        const localPeriods = getLocalPeriods();
        const target = localPeriods.find((p) => p.id === periodId);
        if (target) {
          const updated: PayrollPeriod = { ...target, status: 'locked', locked_at: nowIso };
          saveLocalPeriods([updated, ...localPeriods.filter((p) => p.id !== periodId)]);
        } else if (periodErr) {
          throw toPayrollError(periodErr, 'Gagal mengunci periode payroll.');
        }
      }
    }

    // Update local periods and paychecks if present
    const localPeriods = getLocalPeriods();
    if (localPeriods.some((p) => p.id === periodId)) {
      saveLocalPeriods(
        localPeriods.map((p) =>
          p.id === periodId ? { ...p, status: 'locked', locked_at: nowIso } : p
        )
      );
    }
    const localPaychecks = getLocalPaychecks();
    if (localPaychecks.some((pc) => pc.period_id === periodId && pc.status === 'published')) {
      saveLocalPaychecks(
        localPaychecks.map((pc) =>
          pc.period_id === periodId && pc.status === 'published'
            ? { ...pc, status: 'locked', locked_at: nowIso }
            : pc
        )
      );
    }

    // Dispatch PWA Push notifications for locked paychecks idempotently
    try {
      this.getPaychecks({ periodId }).then(async (paychecks) => {
        for (const pc of paychecks) {
          await notificationService.dispatchNotification({
            recipient_id: pc.employee_id,
            employee_id: pc.employee_id,
            institution_id: pc.institution_id,
            event_type: 'paycheck.published',
            title: 'Slip Gaji Diterbitkan',
            body: `Slip gaji resmi Anda telah dikunci dan siap diunduh.`,
            entity_id: pc.id,
            entity_type: 'paychecks',
            action_url: '/payroll',
            channel: 'both',
            priority: 'high',
            deduplication_key: `paycheck.published:${periodId}:${pc.employee_id}`,
          }).catch(() => {});
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
        }
      }).catch(() => {});
    } catch {
      // non-blocking
    }
  },

  /**
   * Read saved payroll name aliases for a branch (local + historical matched RLS payroll_rows when online).
   */
  async getPayrollNameAliases(institutionId: string): Promise<Record<string, string>> {
    const merged: Record<string, string> = {};

    // Pull historical matched mappings from RLS-protected payroll_rows first (so local overrides win if newer)
    if (await canUseRemoteSupabase()) {
      try {
        const { data: recentImports } = await supabase
          .from('payroll_imports')
          .select('id')
          .eq('institution_id', institutionId)
          .order('created_at', { ascending: false })
          .limit(6);

        const importIds = (recentImports || []).map((i) => i.id as string).filter(Boolean);
        if (importIds.length > 0) {
          const { data: matchedRows } = await supabase
            .from('payroll_rows')
            .select('source_name, matched_employee_id')
            .in('import_id', importIds)
            .eq('match_status', 'matched')
            .not('matched_employee_id', 'is', null)
            .limit(600);

          if (Array.isArray(matchedRows)) {
            for (const row of matchedRows) {
              const src = String(row.source_name || '').trim();
              const empId = String(row.matched_employee_id || '').trim();
              if (!src || !empId) continue;
              const aliasKey = normalizePayrollAliasKey(src);
              if (aliasKey && !merged[aliasKey]) {
                merged[aliasKey] = empId;
              }
            }
          }
        }
      } catch {
        // non-blocking — continue with local aliases
      }
    }

    const localAliases = getLocalPayrollNameAliases(institutionId);
    return { ...merged, ...localAliases };
  },

  /**
   * Persist a source_name -> employee_id mapping locally for future monthly payroll imports.
   */
  savePayrollNameAlias(institutionId: string, sourceName: string, employeeId: string): void {
    persistLocalPayrollNameAlias(institutionId, sourceName, employeeId);
  },

  /**
   * Stage a payroll spreadsheet file (XLSX, XLS, or CSV — including multi-sheet Arabic Sullam Rawatib).
   * Parses rows, performs dry-run validation against active branch employees,
   * stores staged rows in `payroll_rows`, and saves import summary in `payroll_imports`.
   */
  async stagePayrollFile(params: {
    periodId: string;
    institutionId: string;
    fileName: string;
    buffer: ArrayBuffer | Uint8Array;
    createdBy?: string;
    sheetName?: string;
    employeesOverride?: Array<{
      id: string;
      employee_code: string;
      full_name: string;
      employment_status: string;
    }>;
  }): Promise<{
    importId: string;
    result: PayrollDryRunResult;
    parsedSheet: ParsedPayrollSheetResult;
  }> {
    // 1. Fetch branch employees for matching & active status verification
    let employees: Array<{
      id: string;
      employee_code: string;
      full_name: string;
      employment_status: string;
    }> = [];

    if (await canUseRemoteSupabase()) {
      try {
        const { data: employeesData, error: empErr } = await supabase
          .from('employees')
          .select('id, employee_code, full_name, employment_status')
          .eq('institution_id', params.institutionId);

        if (!empErr && employeesData && employeesData.length > 0) {
          employees = employeesData as Array<{
            id: string;
            employee_code: string;
            full_name: string;
            employment_status: string;
          }>;
        }
      } catch {
        // fallback below
      }
    }

    if (employees.length === 0 && params.employeesOverride && params.employeesOverride.length > 0) {
      employees = params.employeesOverride.map((e) => ({
        id: e.id,
        employee_code: e.employee_code,
        full_name: e.full_name,
        employment_status: e.employment_status,
      }));
    }

    if (employees.length === 0) {
      employees = getStoredEmployees()
        .filter((e) => e.institution_id === params.institutionId)
        .map((e) => ({
          id: e.id,
          employee_code: e.employee_code,
          full_name: e.full_name,
          employment_status: e.employment_status,
        }));
    }

    // 2. Parse spreadsheet buffer (auto-detects Arabic Sullam Rawatib, multi-sheet branch, merged headers, or standard template)
    const parsedSheet = parsePayrollWorkbookSheet(params.buffer, {
      sheetName: params.sheetName,
      preferredInstitutionId: params.institutionId,
    });
    if (!parsedSheet.rows.length) {
      const sheetList = parsedSheet.availableSheets.map((s) => s.sheetName).join(', ');
      throw new Error(
        parsedSheet.availableSheets.length > 1
          ? `Sheet "${parsedSheet.sheetName}" tidak memiliki baris gaji yang terbaca. Sheet tersedia: ${sheetList}.`
          : 'Berkas spreadsheet kosong atau format header tabel gaji tidak dikenali.'
      );
    }

    // 3. Load learned aliases & run dry-run validation
    const nameAliases = await this.getPayrollNameAliases(params.institutionId);
    const dryRunResult = dryRunValidatePayrollRows(parsedSheet.rows, employees, {
      nameAliases,
    });

    const summaryStatsPayload: Record<string, unknown> = {
      totalDeductions: dryRunResult.summary.totalDeductions,
      hasBlockingErrors: dryRunResult.hasBlockingErrors,
      sheetName: parsedSheet.sheetName,
      availableSheets: parsedSheet.availableSheets,
      detectedFormat: parsedSheet.detectedFormat,
      detectedTitle: parsedSheet.detectedTitle || null,
      skippedBlankOrSummaryRows: parsedSheet.skippedBlankOrSummaryRows,
    };

    // 4. Insert payroll_imports staging record (with local fallback if RLS / offline)
    if (await canUseRemoteSupabase()) {
      try {
        const { data: importRecord, error: importErr } = await supabase
          .from('payroll_imports')
          .insert({
            period_id: params.periodId,
            institution_id: params.institutionId,
            file_name: params.fileName,
            total_rows: dryRunResult.summary.totalRows,
            valid_count: dryRunResult.summary.validCount,
            error_count: dryRunResult.summary.errorCount,
            total_gross: dryRunResult.summary.totalGross,
            total_net: dryRunResult.summary.totalNet,
            status: 'staged',
            summary_stats: summaryStatsPayload,
            created_by: params.createdBy || null,
          })
          .select()
          .single();

        if (!importErr && importRecord) {
          const importId = importRecord.id as string;

          // Cache UI-only enrichment metadata so getPayrollImportById rehydrates transliteration & suggestions
          for (const r of dryRunResult.rows) {
            stagedRowMetaCache.set(`${importId}:${r.row_number}`, {
              arabic_name: r.arabic_name,
              transliterated_name: r.transliterated_name,
              department_name: r.department_name,
              suggested_employee_ids: r.suggested_employee_ids,
              match_confidence: r.match_confidence,
              match_method: r.match_method,
            });
          }

          // 5. Insert rows into payroll_rows (strict DB schema columns only)
          const rowsToInsert = dryRunResult.rows.map((r) => ({
            import_id: importId,
            row_number: r.row_number,
            source_code: r.source_code || null,
            source_name: r.source_name,
            matched_employee_id: r.matched_employee_id || null,
            match_status: r.match_status,
            earnings_json: r.earnings_json,
            deductions_json: r.deductions_json,
            gross: r.gross,
            deductions: r.deductions,
            net: r.net,
            has_errors: r.has_errors,
            errors_json: r.errors_json,
            warnings_json: r.warnings_json,
          }));

          const { error: rowsErr } = await supabase
            .from('payroll_rows')
            .insert(rowsToInsert);

          if (!rowsErr) {
            return {
              importId,
              result: dryRunResult,
              parsedSheet,
            };
          }
        }
      } catch {
        // fallback to local staging
      }
    }

    // Local staging fallback
    const nowIso = new Date().toISOString();
    const localImportId = `imp-local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const localRows: PayrollRow[] = dryRunResult.rows.map((r, idx) => ({
      id: `row-local-${localImportId}-${idx + 1}`,
      import_id: localImportId,
      row_number: r.row_number,
      source_code: r.source_code || undefined,
      source_name: r.source_name,
      matched_employee_id: r.matched_employee_id || undefined,
      matched_employee: r.matched_employee_id ? empMap.get(r.matched_employee_id) : undefined,
      match_status: r.match_status,
      earnings_json: r.earnings_json,
      deductions_json: r.deductions_json,
      gross: r.gross,
      deductions: r.deductions,
      net: r.net,
      has_errors: r.has_errors,
      errors_json: r.errors_json,
      warnings_json: r.warnings_json,
      arabic_name: r.arabic_name,
      transliterated_name: r.transliterated_name,
      department_name: r.department_name,
      suggested_employee_ids: r.suggested_employee_ids,
      match_confidence: r.match_confidence,
      match_method: r.match_method,
      created_at: nowIso,
    }));

    const localImport: PayrollImport = {
      id: localImportId,
      period_id: params.periodId,
      institution_id: params.institutionId,
      file_name: params.fileName,
      total_rows: dryRunResult.summary.totalRows,
      valid_count: dryRunResult.summary.validCount,
      error_count: dryRunResult.summary.errorCount,
      total_gross: dryRunResult.summary.totalGross,
      total_net: dryRunResult.summary.totalNet,
      status: 'staged',
      summary_stats: summaryStatsPayload,
      created_by: params.createdBy,
      created_at: nowIso,
      updated_at: nowIso,
      rows: localRows,
    };

    const existingImports = getLocalImports();
    saveLocalImports([localImport, ...existingImports]);

    return {
      importId: localImportId,
      result: dryRunResult,
      parsedSheet,
    };
  },

  /**
   * Get payroll imports for a period
   */
  async getPayrollImports(periodId: string): Promise<PayrollImport[]> {
    const local = getLocalImports().filter((i) => i.period_id === periodId);
    if (!(await canUseRemoteSupabase())) return local;

    try {
      const { data, error } = await supabase
        .from('payroll_imports')
        .select(`
          *,
          payroll_periods (*)
        `)
        .eq('period_id', periodId)
        .order('created_at', { ascending: false });

      if (error) throw toPayrollError(error, 'Gagal memuat riwayat import payroll.');
      const raw = (data as unknown as RawPayrollImportRow[]) || [];
      const remote = raw.map((r) => ({
        ...r,
        period: r.payroll_periods || undefined,
      }));
      return [...remote, ...local];
    } catch {
      return local;
    }
  },

  /**
   * Get single payroll import with all its staged rows
   */
  async getPayrollImportById(importId: string): Promise<PayrollImport | null> {
    const localMatch = getLocalImports().find((i) => i.id === importId);
    if (localMatch) return localMatch;

    if (!(await canUseRemoteSupabase())) return null;

    const { data, error } = await supabase
      .from('payroll_imports')
      .select(`
        *,
        payroll_periods (*),
        payroll_rows (
          *,
          employees (id, full_name, employee_code, employment_status)
        )
      `)
      .eq('id', importId)
      .maybeSingle();

    if (error) throw toPayrollError(error, 'Gagal memuat detail import payroll.');
    if (!data) return null;

    const r = data as unknown as RawPayrollImportRow;
    const mappedRows: PayrollRow[] = (r.payroll_rows || [])
      .map((rowItem: RawPayrollRowWithEmployee) => {
        const uiMeta = stagedRowMetaCache.get(`${importId}:${rowItem.row_number}`);
        return {
          ...rowItem,
          ...(uiMeta || {}),
          matched_employee: rowItem.employees || undefined,
        };
      })
      .sort((a, b) => a.row_number - b.row_number);

    return {
      ...r,
      period: r.payroll_periods || undefined,
      rows: mappedRows,
    };
  },

  /**
   * Resolve or re-map a staging row to a specific employee.
   * Recalculates import totals (gross, net, deductions, valid/error counts) and saves alias memory.
   */
  async resolvePayrollRowEmployee(
    rowId: string,
    employeeId: string,
    options?: {
      employeeHint?: {
        id: string;
        full_name: string;
        employee_code: string;
        employment_status?: string;
      };
    }
  ): Promise<PayrollRow> {
    // Check if row belongs to a local staged import first
    const localImports = getLocalImports();
    for (const imp of localImports) {
      const targetRow = imp.rows?.find((r) => r.id === rowId);
      if (targetRow) {
        const storedEmp = getStoredEmployees().find((e) => e.id === employeeId);
        const resolvedEmp = storedEmp
          ? {
              id: storedEmp.id,
              full_name: storedEmp.full_name,
              employee_code: storedEmp.employee_code,
              employment_status: storedEmp.employment_status,
            }
          : options?.employeeHint && options.employeeHint.id === employeeId
            ? {
                id: options.employeeHint.id,
                full_name: options.employeeHint.full_name,
                employee_code: options.employeeHint.employee_code,
                employment_status: options.employeeHint.employment_status || 'permanent',
              }
            : null;

        if (!resolvedEmp) {
          throw new Error('Pegawai tidak ditemukan untuk resolusi.');
        }

        // Prevent duplicate employee mapping within the same import
        const duplicateRow = (imp.rows || []).find(
          (r) => r.id !== rowId && r.matched_employee_id === resolvedEmp.id
        );
        if (duplicateRow) {
          throw new Error(
            `Pegawai ${resolvedEmp.full_name} sudah dipetakan pada baris #${duplicateRow.row_number} dalam berkas ini.`
          );
        }

        const currentErrors = targetRow.errors_json || [];
        const remainingErrors = currentErrors.filter((e) => !isResolvableMatchingError(e));
        if (
          resolvedEmp.employment_status === 'resigned' ||
          resolvedEmp.employment_status === 'terminated'
        ) {
          remainingErrors.push(
            `Pegawai terpilih ${resolvedEmp.full_name} (${resolvedEmp.employee_code}) berstatus tidak aktif / telah resign.`
          );
        }

        const remainingWarnings = (targetRow.warnings_json || []).filter(
          (w) =>
            !w.includes('Dicocokkan otomatis dari nama Arab') &&
            !w.includes('Dicocokkan otomatis berdasarkan kemiripan nama')
        );

        const updatedRow: PayrollRow = {
          ...targetRow,
          matched_employee_id: resolvedEmp.id,
          matched_employee: resolvedEmp,
          match_status: 'matched',
          match_method: 'manual',
          match_confidence: 1,
          has_errors: remainingErrors.length > 0,
          errors_json: remainingErrors,
          warnings_json: remainingWarnings,
        };

        imp.rows = (imp.rows || []).map((r) => (r.id === rowId ? updatedRow : r));
        const recalc = recalculateImportSummaryFromRows(imp.rows, imp.summary_stats);
        imp.total_rows = recalc.total_rows;
        imp.valid_count = recalc.valid_count;
        imp.error_count = recalc.error_count;
        imp.total_gross = recalc.total_gross;
        imp.total_net = recalc.total_net;
        imp.summary_stats = recalc.summary_stats;
        saveLocalImports(localImports);

        if (!updatedRow.has_errors) {
          if (targetRow.source_name) {
            persistLocalPayrollNameAlias(imp.institution_id, targetRow.source_name, resolvedEmp.id);
          }
          if (targetRow.arabic_name) {
            persistLocalPayrollNameAlias(imp.institution_id, targetRow.arabic_name, resolvedEmp.id);
          }
        }
        return updatedRow;
      }
    }

    // 1. Fetch employee
    const { data: emp, error: empErr } = await supabase
      .from('employees')
      .select('id, full_name, employee_code, employment_status, institution_id')
      .eq('id', employeeId)
      .single();

    if (empErr || !emp) {
      throw new Error('Pegawai tidak ditemukan untuk resolusi.');
    }

    // 2. Fetch current row
    const { data: row, error: rowErr } = await supabase
      .from('payroll_rows')
      .select('*')
      .eq('id', rowId)
      .single();

    if (rowErr || !row) {
      throw new Error('Baris payroll tidak ditemukan.');
    }

    // Check duplicate mapping within the same import
    const { data: existingDup } = await supabase
      .from('payroll_rows')
      .select('id, row_number')
      .eq('import_id', row.import_id)
      .eq('matched_employee_id', emp.id)
      .neq('id', rowId)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      throw new Error(
        `Pegawai ${emp.full_name} sudah dipetakan pada baris #${existingDup[0].row_number} dalam berkas ini.`
      );
    }

    const currentErrors = (row.errors_json as string[]) || [];
    const remainingErrors = currentErrors.filter((e) => !isResolvableMatchingError(e));

    // Validate if resolved employee is active
    if (emp.employment_status === 'resigned' || emp.employment_status === 'terminated') {
      remainingErrors.push(
        `Pegawai terpilih ${emp.full_name} (${emp.employee_code}) berstatus tidak aktif / telah resign.`
      );
    }

    const currentWarnings = (row.warnings_json as string[]) || [];
    const remainingWarnings = currentWarnings.filter(
      (w) =>
        !w.includes('Dicocokkan otomatis dari nama Arab') &&
        !w.includes('Dicocokkan otomatis berdasarkan kemiripan nama')
    );

    const hasErrors = remainingErrors.length > 0;

    // 3. Update row
    const { data: updatedRow, error: updateErr } = await supabase
      .from('payroll_rows')
      .update({
        matched_employee_id: emp.id,
        match_status: 'matched',
        has_errors: hasErrors,
        errors_json: remainingErrors,
        warnings_json: remainingWarnings,
      })
      .eq('id', rowId)
      .select(`
        *,
        employees (id, full_name, employee_code, employment_status)
      `)
      .single();

    if (updateErr) throw toPayrollError(updateErr, 'Gagal memperbarui resolusi pegawai.');

    // 4. Recalculate & update parent import counters AND totals (gross, net, deductions)
    const { data: allRows } = await supabase
      .from('payroll_rows')
      .select('has_errors, gross, deductions, net')
      .eq('import_id', row.import_id);

    const { data: parentImport } = await supabase
      .from('payroll_imports')
      .select('institution_id, summary_stats')
      .eq('id', row.import_id)
      .maybeSingle();

    if (allRows) {
      const recalc = recalculateImportSummaryFromRows(
        allRows as Array<{ has_errors: boolean; gross: number; deductions: number; net: number }>,
        (parentImport?.summary_stats as Record<string, unknown> | undefined) || undefined
      );
      await supabase
        .from('payroll_imports')
        .update({
          total_rows: recalc.total_rows,
          error_count: recalc.error_count,
          valid_count: recalc.valid_count,
          total_gross: recalc.total_gross,
          total_net: recalc.total_net,
          summary_stats: recalc.summary_stats,
        })
        .eq('id', row.import_id);
    }

    const typedRow = updatedRow as unknown as RawPayrollRowWithEmployee;
    const uiMeta = stagedRowMetaCache.get(`${row.import_id}:${typedRow.row_number}`);

    const aliasInstId =
      (parentImport?.institution_id as string | undefined) || (emp.institution_id as string);
    if (aliasInstId && !hasErrors) {
      if (row.source_name) {
        persistLocalPayrollNameAlias(aliasInstId, String(row.source_name), emp.id);
      }
      if (uiMeta?.arabic_name) {
        persistLocalPayrollNameAlias(aliasInstId, uiMeta.arabic_name, emp.id);
      }
    }

    return {
      ...typedRow,
      ...(uiMeta || {}),
      match_method: 'manual',
      match_confidence: 1,
      matched_employee: typedRow.employees || undefined,
    };
  },

  /**
   * Exclude a staged row (e.g., non-branch guest or resigned person not paid this cycle)
   * and recalculate parent import totals.
   */
  async excludePayrollRow(
    importId: string,
    rowId: string
  ): Promise<{
    total_rows: number;
    valid_count: number;
    error_count: number;
    total_gross: number;
    total_net: number;
    summary_stats: Record<string, unknown>;
  }> {
    // Local staging branch
    const localImports = getLocalImports();
    const localImp = localImports.find((i) => i.id === importId);
    if (localImp) {
      if (localImp.status === 'published') {
        throw new Error('Tidak dapat mengecualikan baris dari berkas payroll yang sudah diterbitkan.');
      }
      localImp.rows = (localImp.rows || []).filter((r) => r.id !== rowId);
      const recalc = recalculateImportSummaryFromRows(localImp.rows, localImp.summary_stats);
      localImp.total_rows = recalc.total_rows;
      localImp.valid_count = recalc.valid_count;
      localImp.error_count = recalc.error_count;
      localImp.total_gross = recalc.total_gross;
      localImp.total_net = recalc.total_net;
      localImp.summary_stats = recalc.summary_stats;
      saveLocalImports(localImports);
      return recalc;
    }

    if (!(await canUseRemoteSupabase())) {
      throw new Error('Data staging import tidak ditemukan.');
    }

    const { data: parentImport, error: parentErr } = await supabase
      .from('payroll_imports')
      .select('status, summary_stats')
      .eq('id', importId)
      .single();

    if (parentErr || !parentImport) {
      throw new Error('Data import payroll tidak ditemukan.');
    }
    if (parentImport.status === 'published') {
      throw new Error('Tidak dapat mengecualikan baris dari berkas payroll yang sudah diterbitkan.');
    }

    const { error: delErr } = await supabase
      .from('payroll_rows')
      .delete()
      .eq('id', rowId)
      .eq('import_id', importId);

    if (delErr) throw toPayrollError(delErr, 'Gagal mengecualikan baris dari daftar staging.');

    const { data: remainingRows } = await supabase
      .from('payroll_rows')
      .select('has_errors, gross, deductions, net')
      .eq('import_id', importId);

    const recalc = recalculateImportSummaryFromRows(
      (remainingRows || []) as Array<{
        has_errors: boolean;
        gross: number;
        deductions: number;
        net: number;
      }>,
      (parentImport.summary_stats as Record<string, unknown> | undefined) || undefined
    );

    await supabase
      .from('payroll_imports')
      .update({
        total_rows: recalc.total_rows,
        valid_count: recalc.valid_count,
        error_count: recalc.error_count,
        total_gross: recalc.total_gross,
        total_net: recalc.total_net,
        summary_stats: recalc.summary_stats,
      })
      .eq('id', importId);

    return recalc;
  },

  /**
   * Publish a staged payroll import into official paychecks and itemized lines.
   * STRICT BLOCKING CHECK:
   * Will throw an error and abort immediately if any row still has `has_errors: true`.
   */
  async publishPayrollImport(
    importId: string,
    publishedBy?: string
  ): Promise<{ publishedCount: number; paychecks: Paycheck[] }> {
    // 1. Fetch import details & all rows
    const importData = await this.getPayrollImportById(importId);
    if (!importData) {
      throw new Error('Data import payroll tidak ditemukan.');
    }

    if (importData.status === 'published') {
      throw new Error('Berkas payroll ini sudah pernah dipublikasikan.');
    }

    const rows = importData.rows || [];
    if (!rows.length) {
      throw new Error('Tidak ada baris gaji untuk dipublikasikan.');
    }

    // 2. CRITICAL VALIDATION: Check for ANY blocking errors
    const blockingRows = rows.filter((r) => r.has_errors || !r.matched_employee_id);
    if (blockingRows.length > 0) {
      throw new Error(
        `GAGAL PUBLIKASI: Masih terdapat ${blockingRows.length} baris dengan kesalahan pemblokir. ` +
        `Semua kesalahan (pegawai tidak cocok, resign, duplikasi, nominal negatif) harus diperbaiki sebelum publikasi.`
      );
    }

    // 3. Fetch period details for paycheck numbering
    const period = await this.getPayrollPeriodById(importData.period_id);
    const monthPad = period ? String(period.hijri_month).padStart(2, '0') : '00';
    const yearStr = period ? String(period.hijri_year) : '1447';

    // 4. Fetch branch slug/name for formatting paycheck number
    let branchCode =
      importData.institution_id === '22222222-2222-2222-2222-222222222222' ? 'AKHWAT' : 'IKHWAN';

    if (isSupabaseConfigured()) {
      try {
        const { data: inst } = await supabase
          .from('institutions')
          .select('slug, name')
          .eq('id', importData.institution_id)
          .maybeSingle();
        if (inst?.slug) {
          branchCode = inst.slug.toUpperCase();
        }
      } catch {
        // keep default branchCode
      }
    }

    const timestampStr = Date.now().toString(36).toUpperCase().slice(-4);
    const createdPaychecks: Paycheck[] = [];
    const isLocalImport = importId.startsWith('imp-local-');

    // 5. Process each row into a Paycheck and PaycheckItems
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const seqPad = String(i + 1).padStart(4, '0');
      const paycheckNo = `SLIP/${branchCode}/${yearStr}${monthPad}/${seqPad}-${timestampStr}`;
      const verificationHash = `VER-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      const nowIso = new Date().toISOString();

      let insertedRemotely = false;

      if (isSupabaseConfigured() && !isLocalImport) {
        const { data: paycheckRec, error: pcErr } = await supabase
          .from('paychecks')
          .insert({
            employee_id: row.matched_employee_id!,
            institution_id: importData.institution_id,
            period_id: importData.period_id,
            import_id: importData.id,
            paycheck_no: paycheckNo,
            gross: row.gross,
            deductions: row.deductions,
            net: row.net,
            status: 'published',
            published_by: publishedBy || null,
            verification_hash: verificationHash,
          })
          .select()
          .single();

        if (!pcErr && paycheckRec) {
          const pcId = paycheckRec.id as string;

          // Prepare itemized rows
          const itemsToInsert: Array<{
            paycheck_id: string;
            category: string;
            direction: 'earning' | 'deduction';
            code: string;
            label: string;
            amount: number;
            order_index: number;
          }> = [];

          let orderIdx = 1;
          for (const earn of row.earnings_json) {
            itemsToInsert.push({
              paycheck_id: pcId,
              category: earn.category,
              direction: 'earning',
              code: earn.code,
              label: earn.label,
              amount: earn.amount,
              order_index: orderIdx++,
            });
          }

          for (const ded of row.deductions_json) {
            itemsToInsert.push({
              paycheck_id: pcId,
              category: ded.category,
              direction: 'deduction',
              code: ded.code,
              label: ded.label,
              amount: ded.amount,
              order_index: orderIdx++,
            });
          }

          if (itemsToInsert.length > 0) {
            const { error: itemsErr } = await supabase
              .from('paycheck_items')
              .insert(itemsToInsert);

            if (itemsErr) {
              throw toPayrollError(itemsErr, 'Gagal menyimpan rincian item slip gaji.');
            }
          }

          createdPaychecks.push(paycheckRec as Paycheck);
          insertedRemotely = true;
        }
      }

      if (!insertedRemotely) {
        const localPcId = `pc-local-${Date.now().toString(36)}-${i + 1}`;
        let orderIdx = 1;
        const localItems: PaycheckItem[] = [
          ...row.earnings_json.map((earn) => ({
            id: `item-${localPcId}-${orderIdx}`,
            paycheck_id: localPcId,
            category: earn.category,
            direction: 'earning' as const,
            code: earn.code,
            label: earn.label,
            amount: earn.amount,
            order_index: orderIdx++,
          })),
          ...row.deductions_json.map((ded) => ({
            id: `item-${localPcId}-${orderIdx}`,
            paycheck_id: localPcId,
            category: ded.category,
            direction: 'deduction' as const,
            code: ded.code,
            label: ded.label,
            amount: ded.amount,
            order_index: orderIdx++,
          })),
        ];

        const localPc: Paycheck = {
          id: localPcId,
          employee_id: row.matched_employee_id!,
          institution_id: importData.institution_id,
          period_id: importData.period_id,
          import_id: importData.id,
          paycheck_no: paycheckNo,
          gross: row.gross,
          deductions: row.deductions,
          net: row.net,
          status: 'published',
          published_by: publishedBy,
          published_at: nowIso,
          verification_hash: verificationHash,
          created_at: nowIso,
          updated_at: nowIso,
          employee:
            mapPaycheckEmployee(null, row.matched_employee_id!) ||
            (row.matched_employee
              ? {
                  id: row.matched_employee.id,
                  full_name: row.matched_employee.full_name,
                  employee_code: row.matched_employee.employee_code,
                }
              : undefined),
          period: period || undefined,
          items: localItems,
        };
        createdPaychecks.push(localPc);
      }
    }

    if (isLocalImport) {
      const localImports = getLocalImports().map((imp) =>
        imp.id === importId ? { ...imp, status: 'published' as const } : imp
      );
      saveLocalImports(localImports);
      const existingPaychecks = getLocalPaychecks();
      saveLocalPaychecks([...createdPaychecks, ...existingPaychecks]);
    } else if (isSupabaseConfigured()) {
      // 6. Mark import as published
      await supabase
        .from('payroll_imports')
        .update({ status: 'published' })
        .eq('id', importId);

      // 7. Mark period as published
      await supabase
        .from('payroll_periods')
        .update({ status: 'published', published_at: new Date().toISOString() })
        .eq('id', importData.period_id);
    }

    // Dispatch PWA Push notifications for all employees in this published batch
    const periodLabel = period ? `${period.hijri_month_name} ${period.hijri_year} H` : 'Bulan Ini';
    await Promise.all(
      createdPaychecks.map((pc) =>
        notificationService.dispatchNotification({
          recipient_id: pc.employee_id,
          employee_id: pc.employee_id,
          institution_id: pc.institution_id,
          event_type: 'paycheck.published',
          title: 'Slip Gaji Diterbitkan',
          body: `Slip gaji periode ${periodLabel} telah diterbitkan dan siap diunduh.`,
          entity_id: pc.id,
          entity_type: 'paychecks',
          action_url: '/payroll',
          channel: 'both',
          priority: 'high',
          deduplication_key: `paycheck.published:${pc.period_id}:${pc.employee_id}`,
        }).catch(() => {})
      )
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    return {
      publishedCount: createdPaychecks.length,
      paychecks: createdPaychecks,
    };
  },

  /**
   * Get paychecks with filtering (scope-friendly)
   */
  async getPaychecks(filters: PaycheckFilterOptions = {}): Promise<Paycheck[]> {
    let raw: RawPaycheckDbRow[] = [];
    if (isSupabaseConfigured()) {
      try {
        let query = supabase
          .from('paychecks')
          .select(`
            *,
            employees (
              id,
              full_name,
              employee_code,
              nik,
              marital_status,
              bank_account
            ),
            institutions (
              id,
              name,
              slug
            ),
            payroll_periods (*)
          `)
          .order('created_at', { ascending: false });

        let targetEmpUuid: string | null = null;
        if (filters.employeeId) {
          targetEmpUuid = await resolveLiveEmployeeUuid(filters.employeeId);
          if (!targetEmpUuid && !isTestEnv()) {
            return getLocalPaychecks().filter((p) => {
              if (filters.institutionId && p.institution_id !== filters.institutionId) return false;
              if (filters.periodId && p.period_id !== filters.periodId) return false;
              if (filters.employeeId && p.employee_id !== filters.employeeId) return false;
              if (filters.status && p.status !== filters.status) return false;
              return true;
            });
          }
        }

        if (filters.institutionId) {
          query = query.eq('institution_id', filters.institutionId);
        }
        if (filters.periodId) {
          query = query.eq('period_id', filters.periodId);
        }
        if (filters.employeeId) {
          query = query.eq('employee_id', targetEmpUuid || filters.employeeId);
        }
        if (filters.status) {
          query = query.eq('status', filters.status);
        }

        const { data, error } = await query;
        if (!error && data) {
          raw = data as unknown as RawPaycheckDbRow[];
        } else if (error) {
          // Fallback query without optional employee JSONB columns if schema differs
          let fallbackQuery = supabase
            .from('paychecks')
            .select(`
              *,
              employees (
                id,
                full_name,
                employee_code,
                nik
              ),
              institutions (
                id,
                name,
                slug
              ),
              payroll_periods (*)
            `)
            .order('created_at', { ascending: false });

          if (filters.institutionId) {
            fallbackQuery = fallbackQuery.eq('institution_id', filters.institutionId);
          }
          if (filters.periodId) {
            fallbackQuery = fallbackQuery.eq('period_id', filters.periodId);
          }
          if (filters.employeeId) {
            fallbackQuery = fallbackQuery.eq('employee_id', targetEmpUuid || filters.employeeId);
          }
          if (filters.status) {
            fallbackQuery = fallbackQuery.eq('status', filters.status);
          }

          const { data: fbData, error: fbError } = await fallbackQuery;
          if (!fbError && fbData) {
            raw = fbData as unknown as RawPaycheckDbRow[];
          }
        }
      } catch {
        // offline / mock fallback
      }
    }

    let mapped: Paycheck[] = raw.map((r) => ({
      ...r,
      employee: mapPaycheckEmployee(r.employees, r.employee_id),
      institution: r.institutions ? normalizeInstitutionRecord(r.institutions) : undefined,
      period: r.payroll_periods || undefined,
    }));

    // Merge any locally published paychecks
    const localPaychecks = getLocalPaychecks().filter((p) => {
      if (filters.institutionId && p.institution_id !== filters.institutionId) return false;
      if (filters.periodId && p.period_id !== filters.periodId) return false;
      if (filters.employeeId && p.employee_id !== filters.employeeId) return false;
      if (filters.status && p.status !== filters.status) return false;
      return true;
    });

    if (localPaychecks.length > 0) {
      const existingIds = new Set(mapped.map((m) => m.id));
      for (const lp of localPaychecks) {
        if (!existingIds.has(lp.id)) {
          mapped.push({
            ...lp,
            employee: lp.employee || mapPaycheckEmployee(null, lp.employee_id),
          });
        }
      }
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      mapped = mapped.filter(
        (p) =>
          p.paycheck_no.toLowerCase().includes(q) ||
          p.employee?.full_name.toLowerCase().includes(q) ||
          p.employee?.employee_code.toLowerCase().includes(q)
      );
    }

    return mapped;
  },

  /**
   * Get single paycheck with full itemized breakdown
   */
  async getPaycheckById(paycheckId: string): Promise<Paycheck | null> {
    const localMatch = getLocalPaychecks().find((p) => p.id === paycheckId);
    if (localMatch) {
      return {
        ...localMatch,
        employee: localMatch.employee || mapPaycheckEmployee(null, localMatch.employee_id),
      };
    }

    if (!isSupabaseConfigured()) return null;

    try {
      let { data, error } = await supabase
        .from('paychecks')
        .select(`
          *,
          employees (
            id,
            full_name,
            employee_code,
            nik,
            marital_status,
            bank_account
          ),
          institutions (
            id,
            name,
            slug
          ),
          payroll_periods (*),
          paycheck_items (*)
        `)
        .eq('id', paycheckId)
        .maybeSingle();

      if (error) {
        const fb = await supabase
          .from('paychecks')
          .select(`
            *,
            employees (
              id,
              full_name,
              employee_code,
              nik
            ),
            institutions (
              id,
              name,
              slug
            ),
            payroll_periods (*),
            paycheck_items (*)
          `)
          .eq('id', paycheckId)
          .maybeSingle();
        data = fb.data;
        error = fb.error;
      }

      if (error) throw toPayrollError(error, 'Gagal memuat detail slip gaji.');
      if (!data) return null;

      const r = data as unknown as RawPaycheckDbRow;
      const sortedItems = ((r.paycheck_items || []) as PaycheckItem[]).sort(
        (a, b) => a.order_index - b.order_index
      );

      return {
        ...r,
        employee: mapPaycheckEmployee(r.employees, r.employee_id),
        institution: r.institutions ? normalizeInstitutionRecord(r.institutions) : undefined,
        period: r.payroll_periods || undefined,
        items: sortedItems,
      };
    } catch {
      return null;
    }
  },

  /**
   * Cancel a paycheck with a mandatory reason.
   * An append-only audit log is automatically created by PostgreSQL trigger.
   */
  async cancelPaycheck(
    paycheckId: string,
    cancelReason: string,
    cancelledBy?: string
  ): Promise<Paycheck> {
    if (!cancelReason || !cancelReason.trim()) {
      throw new Error('Alasan pembatalan slip gaji wajib diisi.');
    }

    const existing = await this.getPaycheckById(paycheckId);
    if (!existing) {
      throw new Error('Slip gaji tidak ditemukan.');
    }

    if (existing.status === 'cancelled') {
      throw new Error('Slip gaji ini sudah berstatus dibatalkan.');
    }

    const nowIso = new Date().toISOString();
    const localPaychecks = getLocalPaychecks();
    if (localPaychecks.some((p) => p.id === paycheckId)) {
      const updated: Paycheck = {
        ...existing,
        status: 'cancelled',
        cancel_reason: cancelReason.trim(),
        cancelled_by: cancelledBy,
        cancelled_at: nowIso,
        updated_at: nowIso,
      };
      saveLocalPaychecks(localPaychecks.map((p) => (p.id === paycheckId ? updated : p)));
      return updated;
    }

    const { data, error } = await supabase
      .from('paychecks')
      .update({
        status: 'cancelled',
        cancel_reason: cancelReason.trim(),
        cancelled_by: cancelledBy || null,
        cancelled_at: nowIso,
      })
      .eq('id', paycheckId)
      .select()
      .single();

    if (error) throw toPayrollError(error, 'Gagal membatalkan slip gaji.');
    return data as Paycheck;
  },

  /**
   * Reissue a paycheck with adjustments and mandatory audit reason.
   * Cancels previous paycheck (if not cancelled yet) and creates a new one referencing `reissue_of_id`.
   */
  async reissuePaycheck(
    priorPaycheckId: string,
    payload: {
      newItems: PaycheckItemRow[];
      reason: string;
      reissuedBy?: string;
    }
  ): Promise<Paycheck> {
    if (!payload.reason || !payload.reason.trim()) {
      throw new Error('Alasan penerbitan ulang (reissue) wajib diisi.');
    }

    const prior = await this.getPaycheckById(priorPaycheckId);
    if (!prior) {
      throw new Error('Slip gaji referensi awal tidak ditemukan.');
    }

    // 1. Mark prior paycheck as cancelled / reissued if still active
    if (prior.status !== 'cancelled') {
      await this.cancelPaycheck(
        priorPaycheckId,
        `Dibatalkan untuk diterbitkan ulang (Reissue): ${payload.reason}`,
        payload.reissuedBy
      );
    }

    // 2. Calculate new totals
    const earnings = payload.newItems.filter((i) => !i.code.startsWith('DEDUCT'));
    const deductions = payload.newItems.filter((i) => i.code.startsWith('DEDUCT'));

    const gross = earnings.reduce((sum, item) => sum + item.amount, 0);
    const totalDeduct = deductions.reduce((sum, item) => sum + item.amount, 0);
    const net = gross - totalDeduct;

    if (net < 0) {
      throw new Error('Gaji bersih baru bernilai negatif. Reissue ditolak.');
    }

    // 3. Generate new unique paycheck number
    const suffix = `-R${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const newPaycheckNo = `${prior.paycheck_no.split('-R')[0]}${suffix}`;
    const verificationHash = `VER-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

    const localPaychecks = getLocalPaychecks();
    if (localPaychecks.some((p) => p.id === priorPaycheckId)) {
      const nowIso = new Date().toISOString();
      const newId = `pc-local-${Date.now().toString(36)}-reissue`;
      const newItems: PaycheckItem[] = payload.newItems.map((item, idx) => ({
        id: `item-${newId}-${idx + 1}`,
        paycheck_id: newId,
        category: item.category,
        direction: item.code.startsWith('DEDUCT') ? 'deduction' : 'earning',
        code: item.code,
        label: item.label,
        amount: item.amount,
        order_index: idx + 1,
      }));
      const reissuedPc: Paycheck = {
        ...prior,
        id: newId,
        paycheck_no: newPaycheckNo,
        gross,
        deductions: totalDeduct,
        net,
        status: 'published',
        reissue_of_id: priorPaycheckId,
        published_by: payload.reissuedBy,
        published_at: nowIso,
        verification_hash: verificationHash,
        created_at: nowIso,
        updated_at: nowIso,
        items: newItems,
      };
      saveLocalPaychecks([reissuedPc, ...getLocalPaychecks()]);

      await notificationService.dispatchNotification({
        recipient_id: prior.employee_id,
        employee_id: prior.employee_id,
        institution_id: prior.institution_id,
        event_type: 'paycheck.reissued',
        title: 'Koreksi Slip Gaji (Reissue)',
        body: `Slip gaji Anda telah diterbitkan ulang (${newPaycheckNo}): ${payload.reason}`,
        entity_id: newId,
        entity_type: 'paychecks',
        action_url: '/payroll',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
      }

      return reissuedPc;
    }

    // 4. Insert reissued paycheck
    const { data: newPaycheck, error: pcErr } = await supabase
      .from('paychecks')
      .insert({
        employee_id: prior.employee_id,
        institution_id: prior.institution_id,
        period_id: prior.period_id,
        import_id: prior.import_id,
        paycheck_no: newPaycheckNo,
        gross,
        deductions: totalDeduct,
        net,
        status: 'published',
        reissue_of_id: priorPaycheckId,
        published_by: payload.reissuedBy || null,
        verification_hash: verificationHash,
      })
      .select()
      .single();

    if (pcErr) throw toPayrollError(pcErr, 'Gagal menerbitkan ulang slip gaji.');

    const newId = newPaycheck.id as string;

    // 5. Insert new paycheck items
    const itemsToInsert = payload.newItems.map((item, idx) => ({
      paycheck_id: newId,
      category: item.category,
      direction: (item.code.startsWith('DEDUCT') ? 'deduction' : 'earning') as 'deduction' | 'earning',
      code: item.code,
      label: item.label,
      amount: item.amount,
      order_index: idx + 1,
    }));

    if (itemsToInsert.length > 0) {
      const { error: itemsErr } = await supabase
        .from('paycheck_items')
        .insert(itemsToInsert);

      if (itemsErr) throw toPayrollError(itemsErr, 'Gagal menyimpan rincian item reissue slip gaji.');
    }

    await notificationService.dispatchNotification({
      recipient_id: prior.employee_id,
      employee_id: prior.employee_id,
      institution_id: prior.institution_id,
      event_type: 'paycheck.reissued',
      title: 'Koreksi Slip Gaji (Reissue)',
      body: `Slip gaji Anda telah diterbitkan ulang (${newPaycheckNo}): ${payload.reason}`,
      entity_id: newId,
      entity_type: 'paychecks',
      action_url: '/payroll',
      channel: 'both',
      priority: 'high',
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    return newPaycheck as Paycheck;
  },

  /**
   * Helper to generate printable / QR verification link
   */
  generatePaycheckQrUrl(paycheckNo: string, verificationHash?: string | null): string {
    const base = window.location.origin;
    const v = verificationHash ? `?v=${encodeURIComponent(verificationHash)}` : '';
    return `${base}/verify/paycheck/${encodeURIComponent(paycheckNo)}${v}`;
  },
};
