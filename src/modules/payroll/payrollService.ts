import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv } from '../../utils/uuid';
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
  parsePayrollBuffer,
  dryRunValidatePayrollRows,
  PayrollDryRunResult,
} from './payrollImporter';
import { getStoredEmployees } from '../employees/initialEmployees';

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

const DEFAULT_FALLBACK_PERIODS: PayrollPeriod[] = [
  {
    id: 'dddd1111-1111-1111-1111-111111111111',
    institution_id: '11111111-1111-1111-1111-111111111111',
    period_code: '1447-11-IKH',
    hijri_month: 11,
    hijri_month_name: "Dzulqa'dah",
    hijri_year: 1447,
    gregorian_start: '2026-04-18',
    gregorian_end: '2026-05-17',
    status: 'open',
    created_at: '2026-04-18T00:00:00Z',
    updated_at: '2026-04-18T00:00:00Z',
  },
  {
    id: 'dddd2222-2222-2222-2222-222222222222',
    institution_id: '22222222-2222-2222-2222-222222222222',
    period_code: '1447-11-AKH',
    hijri_month: 11,
    hijri_month_name: "Dzulqa'dah",
    hijri_year: 1447,
    gregorian_start: '2026-04-18',
    gregorian_end: '2026-05-17',
    status: 'open',
    created_at: '2026-04-18T00:00:00Z',
    updated_at: '2026-04-18T00:00:00Z',
  },
];

function getLocalPeriods(): PayrollPeriod[] {
  try {
    const raw = localStorage.getItem(LOCAL_PERIODS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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
   * List all Hijri payroll periods, optionally filtered by institution
   */
  async getPayrollPeriods(institutionId?: string): Promise<PayrollPeriod[]> {
    const localPeriods = getLocalPeriods();
    let remotePeriods: PayrollPeriod[] = [];

    if (isSupabaseConfigured()) {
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
        if (!error && data) {
          remotePeriods = data as PayrollPeriod[];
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
      if (!institutionId || p.institution_id === institutionId) {
        if (!byId.has(p.id)) {
          byId.set(p.id, p);
        } else {
          // Local override if locked/published locally
          byId.set(p.id, { ...byId.get(p.id)!, ...p });
        }
      }
    }

    let merged = Array.from(byId.values());
    if (merged.length === 0) {
      merged = DEFAULT_FALLBACK_PERIODS.filter(
        (p) => !institutionId || p.institution_id === institutionId
      );
    }

    return merged.sort((a, b) => {
      if (b.hijri_year !== a.hijri_year) return b.hijri_year - a.hijri_year;
      return b.hijri_month - a.hijri_month;
    });
  },

  /**
   * Get single Hijri payroll period by ID
   */
  async getPayrollPeriodById(periodId: string): Promise<PayrollPeriod | null> {
    if (isSupabaseConfigured()) {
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

    const local = getLocalPeriods().find((p) => p.id === periodId);
    if (local) return local;
    return DEFAULT_FALLBACK_PERIODS.find((p) => p.id === periodId) || null;
  },

  /**
   * Create a new Hijri payroll period
   */
  async createPayrollPeriod(payload: CreatePayrollPeriodPayload): Promise<PayrollPeriod> {
    const monthPad = String(payload.hijri_month).padStart(2, '0');
    const periodCode = `HP-${payload.hijri_year}-${monthPad}`;

    if (isSupabaseConfigured()) {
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
      } catch {
        // fallback to local period creation if RLS or offline
      }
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

    const existing = getLocalPeriods();
    saveLocalPeriods([newPeriod, ...existing.filter((p) => p.id !== newPeriod.id)]);
    return newPeriod;
  },

  /**
   * Lock an entire payroll period.
   * Locks all published paychecks in this period and marks the period as locked.
   */
  async lockPayrollPeriod(periodId: string, _lockedBy?: string): Promise<void> {
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured()) {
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
        // Also persist lock in local storage if remote failed or period is local
        const localPeriods = getLocalPeriods();
        const target =
          localPeriods.find((p) => p.id === periodId) ||
          DEFAULT_FALLBACK_PERIODS.find((p) => p.id === periodId);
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
   * Stage a payroll spreadsheet file (XLSX or CSV).
   * Parses rows, performs dry-run validation against active branch employees,
   * stores staged rows in `payroll_rows`, and saves import summary in `payroll_imports`.
   */
  async stagePayrollFile(params: {
    periodId: string;
    institutionId: string;
    fileName: string;
    buffer: ArrayBuffer | Uint8Array;
    createdBy?: string;
  }): Promise<{ importId: string; result: PayrollDryRunResult }> {
    // 1. Fetch branch employees for matching & active status verification
    let employees: Array<{
      id: string;
      employee_code: string;
      full_name: string;
      employment_status: string;
    }> = [];

    if (isSupabaseConfigured()) {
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

    // 2. Parse spreadsheet buffer
    const parsedRaw = parsePayrollBuffer(params.buffer);
    if (!parsedRaw.length) {
      throw new Error('Berkas spreadsheet kosong atau format sheet tidak dikenali.');
    }

    // 3. Run dry-run validation
    const dryRunResult = dryRunValidatePayrollRows(parsedRaw, employees);

    // 4. Insert payroll_imports staging record (with local fallback if RLS / offline)
    if (isSupabaseConfigured()) {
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
            summary_stats: {
              totalDeductions: dryRunResult.summary.totalDeductions,
              hasBlockingErrors: dryRunResult.hasBlockingErrors,
            },
            created_by: params.createdBy || null,
          })
          .select()
          .single();

        if (!importErr && importRecord) {
          const importId = importRecord.id as string;

          // 5. Insert rows into payroll_rows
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
            };
          }
        }
      } catch {
        // fallback to local staging
      }
    }

    // Local staging fallback
    const nowIso = new Date().toISOString();
    const localImportId = `imp-local-${Date.now().toString(36)}`;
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
      summary_stats: {
        totalDeductions: dryRunResult.summary.totalDeductions,
        hasBlockingErrors: dryRunResult.hasBlockingErrors,
      },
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
    };
  },

  /**
   * Get payroll imports for a period
   */
  async getPayrollImports(periodId: string): Promise<PayrollImport[]> {
    const local = getLocalImports().filter((i) => i.period_id === periodId);
    if (!isSupabaseConfigured()) return local;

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

    if (!isSupabaseConfigured()) return null;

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
      .map((rowItem: RawPayrollRowWithEmployee) => ({
        ...rowItem,
        matched_employee: rowItem.employees || undefined,
      }))
      .sort((a, b) => a.row_number - b.row_number);

    return {
      ...r,
      period: r.payroll_periods || undefined,
      rows: mappedRows,
    };
  },

  /**
   * Resolve an unmatched or ambiguous staging row to a specific employee
   */
  async resolvePayrollRowEmployee(
    rowId: string,
    employeeId: string
  ): Promise<PayrollRow> {
    // Check if row belongs to a local staged import first
    const localImports = getLocalImports();
    for (const imp of localImports) {
      const targetRow = imp.rows?.find((r) => r.id === rowId);
      if (targetRow) {
        const localEmp = getStoredEmployees().find((e) => e.id === employeeId);
        if (!localEmp) {
          throw new Error('Pegawai tidak ditemukan untuk resolusi.');
        }
        const currentErrors = targetRow.errors_json || [];
        const remainingErrors = currentErrors.filter(
          (e) => !e.includes('tidak ditemukan di database cabang')
        );
        if (
          localEmp.employment_status === 'resigned' ||
          localEmp.employment_status === 'terminated'
        ) {
          remainingErrors.push(
            `Pegawai terpilih ${localEmp.full_name} (${localEmp.employee_code}) berstatus tidak aktif / telah resign.`
          );
        }
        const updatedRow: PayrollRow = {
          ...targetRow,
          matched_employee_id: localEmp.id,
          matched_employee: {
            id: localEmp.id,
            full_name: localEmp.full_name,
            employee_code: localEmp.employee_code,
            employment_status: localEmp.employment_status,
          },
          match_status: 'matched',
          has_errors: remainingErrors.length > 0,
          errors_json: remainingErrors,
        };
        imp.rows = (imp.rows || []).map((r) => (r.id === rowId ? updatedRow : r));
        imp.error_count = imp.rows.filter((r) => r.has_errors).length;
        imp.valid_count = imp.rows.length - imp.error_count;
        saveLocalImports(localImports);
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

    const currentErrors = (row.errors_json as string[]) || [];
    // Filter out previous "unmatched" error
    const remainingErrors = currentErrors.filter(
      (e) => !e.includes('tidak ditemukan di database cabang')
    );

    // Validate if resolved employee is active
    if (emp.employment_status === 'resigned' || emp.employment_status === 'terminated') {
      remainingErrors.push(
        `Pegawai terpilih ${emp.full_name} (${emp.employee_code}) berstatus tidak aktif / telah resign.`
      );
    }

    const hasErrors = remainingErrors.length > 0;

    // 3. Update row
    const { data: updatedRow, error: updateErr } = await supabase
      .from('payroll_rows')
      .update({
        matched_employee_id: emp.id,
        match_status: 'matched',
        has_errors: hasErrors,
        errors_json: remainingErrors,
      })
      .eq('id', rowId)
      .select(`
        *,
        employees (id, full_name, employee_code, employment_status)
      `)
      .single();

    if (updateErr) throw toPayrollError(updateErr, 'Gagal memperbarui resolusi pegawai.');

    // 4. Update parent import counters
    const { data: allRows } = await supabase
      .from('payroll_rows')
      .select('has_errors')
      .eq('import_id', row.import_id);

    if (allRows) {
      const errCount = allRows.filter((r) => r.has_errors).length;
      const validCount = allRows.length - errCount;
      await supabase
        .from('payroll_imports')
        .update({
          error_count: errCount,
          valid_count: validCount,
        })
        .eq('id', row.import_id);
    }

    const typedRow = updatedRow as unknown as RawPayrollRowWithEmployee;
    return {
      ...typedRow,
      matched_employee: typedRow.employees || undefined,
    };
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
          employee: mapPaycheckEmployee(null, row.matched_employee_id!),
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
      institution: r.institutions || undefined,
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
        institution: r.institutions || undefined,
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
