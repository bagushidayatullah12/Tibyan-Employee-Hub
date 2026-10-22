import { supabase } from '../../lib/supabase';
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
    let query = supabase
      .from('payroll_periods')
      .select('*')
      .order('hijri_year', { ascending: false })
      .order('hijri_month', { ascending: false });

    if (institutionId) {
      query = query.eq('institution_id', institutionId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data as PayrollPeriod[]) || [];
  },

  /**
   * Get single Hijri payroll period by ID
   */
  async getPayrollPeriodById(periodId: string): Promise<PayrollPeriod | null> {
    const { data, error } = await supabase
      .from('payroll_periods')
      .select('*')
      .eq('id', periodId)
      .maybeSingle();

    if (error) throw error;
    return data as PayrollPeriod | null;
  },

  /**
   * Create a new Hijri payroll period
   */
  async createPayrollPeriod(payload: CreatePayrollPeriodPayload): Promise<PayrollPeriod> {
    const monthPad = String(payload.hijri_month).padStart(2, '0');
    const periodCode = `HP-${payload.hijri_year}-${monthPad}`;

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

    if (error) throw error;
    return data as PayrollPeriod;
  },

  /**
   * Lock an entire payroll period.
   * Locks all published paychecks in this period and marks the period as locked.
   */
  async lockPayrollPeriod(periodId: string, _lockedBy?: string): Promise<void> {
    const nowIso = new Date().toISOString();

    // 1. Lock the period
    const { error: periodErr } = await supabase
      .from('payroll_periods')
      .update({
        status: 'locked',
        locked_at: nowIso,
      })
      .eq('id', periodId);

    if (periodErr) throw periodErr;

    // 2. Lock all published paychecks belonging to this period
    const { error: paycheckErr } = await supabase
      .from('paychecks')
      .update({
        status: 'locked',
        locked_at: nowIso,
      })
      .eq('period_id', periodId)
      .eq('status', 'published');

    if (paycheckErr) throw paycheckErr;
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
    const { data: employeesData, error: empErr } = await supabase
      .from('employees')
      .select('id, employee_code, full_name, employment_status')
      .eq('institution_id', params.institutionId);

    if (empErr) throw empErr;

    const employees = (employeesData || []) as Array<{
      id: string;
      employee_code: string;
      full_name: string;
      employment_status: string;
    }>;

    // 2. Parse spreadsheet buffer
    const parsedRaw = parsePayrollBuffer(params.buffer);
    if (!parsedRaw.length) {
      throw new Error('Berkas spreadsheet kosong atau format sheet tidak dikenali.');
    }

    // 3. Run dry-run validation
    const dryRunResult = dryRunValidatePayrollRows(parsedRaw, employees);

    // 4. Insert payroll_imports staging record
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

    if (importErr) throw importErr;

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

    if (rowsErr) throw rowsErr;

    return {
      importId,
      result: dryRunResult,
    };
  },

  /**
   * Get payroll imports for a period
   */
  async getPayrollImports(periodId: string): Promise<PayrollImport[]> {
    const { data, error } = await supabase
      .from('payroll_imports')
      .select(`
        *,
        payroll_periods (*)
      `)
      .eq('period_id', periodId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const raw = (data as unknown as RawPayrollImportRow[]) || [];
    return raw.map((r) => ({
      ...r,
      period: r.payroll_periods || undefined,
    }));
  },

  /**
   * Get single payroll import with all its staged rows
   */
  async getPayrollImportById(importId: string): Promise<PayrollImport | null> {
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

    if (error) throw error;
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

    if (updateErr) throw updateErr;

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
    const { data: inst } = await supabase
      .from('institutions')
      .select('slug, name')
      .eq('id', importData.institution_id)
      .maybeSingle();

    const branchCode = inst?.slug?.toUpperCase() || 'ATB';
    const timestampStr = Date.now().toString(36).toUpperCase().slice(-4);

    const createdPaychecks: Paycheck[] = [];

    // 5. Process each row into a Paycheck and PaycheckItems
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const seqPad = String(i + 1).padStart(4, '0');
      const paycheckNo = `SLIP/${branchCode}/${yearStr}${monthPad}/${seqPad}-${timestampStr}`;
      const verificationHash = `VER-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

      // Insert Paycheck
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

      if (pcErr) throw pcErr;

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

        if (itemsErr) throw itemsErr;
      }

      createdPaychecks.push(paycheckRec as Paycheck);
    }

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

    return {
      publishedCount: createdPaychecks.length,
      paychecks: createdPaychecks,
    };
  },

  /**
   * Get paychecks with filtering (scope-friendly)
   */
  async getPaychecks(filters: PaycheckFilterOptions = {}): Promise<Paycheck[]> {
    let query = supabase
      .from('paychecks')
      .select(`
        *,
        employees (
          id,
          full_name,
          employee_code,
          nik,
          bank_name,
          bank_account_no,
          ptkp_status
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
      query = query.eq('institution_id', filters.institutionId);
    }
    if (filters.periodId) {
      query = query.eq('period_id', filters.periodId);
    }
    if (filters.employeeId) {
      query = query.eq('employee_id', filters.employeeId);
    }
    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    const { data, error } = await query;
    if (error) throw error;

    const raw = (data as unknown as RawPaycheckDbRow[]) || [];
    let mapped = raw.map((r) => ({
      ...r,
      employee: r.employees || undefined,
      institution: r.institutions || undefined,
      period: r.payroll_periods || undefined,
    }));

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
    const { data, error } = await supabase
      .from('paychecks')
      .select(`
        *,
        employees (
          id,
          full_name,
          employee_code,
          nik,
          bank_name,
          bank_account_no,
          ptkp_status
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

    if (error) throw error;
    if (!data) return null;

    const r = data as unknown as RawPaycheckDbRow;
    const sortedItems = ((r.paycheck_items || []) as PaycheckItem[]).sort(
      (a, b) => a.order_index - b.order_index
    );

    return {
      ...r,
      employee: r.employees || undefined,
      institution: r.institutions || undefined,
      period: r.payroll_periods || undefined,
      items: sortedItems,
    };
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

    const { data, error } = await supabase
      .from('paychecks')
      .update({
        status: 'cancelled',
        cancel_reason: cancelReason.trim(),
        cancelled_by: cancelledBy || null,
        cancelled_at: new Date().toISOString(),
      })
      .eq('id', paycheckId)
      .select()
      .single();

    if (error) throw error;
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

    if (pcErr) throw pcErr;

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

      if (itemsErr) throw itemsErr;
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
