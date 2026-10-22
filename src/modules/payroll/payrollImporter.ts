import * as XLSX from 'xlsx';
import type { PayrollRow, PaycheckItemRow } from '../../types/payroll';

export interface RawPayrollSpreadsheetRow {
  nip?: string | number;
  kode_pegawai?: string | number;
  nama_pegawai?: string;
  nama?: string;
  gaji_pokok?: string | number;
  tunjangan_jabatan?: string | number;
  tunjangan_kehadiran?: string | number;
  tunjangan_keluarga?: string | number;
  honor_mengajar?: string | number;
  bonus?: string | number;
  potongan_bpjs?: string | number;
  potongan_pajak?: string | number;
  potongan_sosial?: string | number;
  potongan_pinjaman?: string | number;
  potongan_absen?: string | number;
  potongan_lainnya?: string | number;
  catatan?: string;
}

export interface PayrollDryRunResult {
  rows: PayrollRow[];
  summary: {
    totalRows: number;
    validCount: number;
    errorCount: number;
    totalGross: number;
    totalDeductions: number;
    totalNet: number;
  };
  hasBlockingErrors: boolean;
}

/**
 * Clean and parse currency/number strings from spreadsheet
 */
export function parseNominal(val: unknown): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.max(0, Math.round(val));
  }
  let str = String(val).trim();
  // Remove currency prefixes like "Rp", "Rp.", "IDR"
  str = str.replace(/^(rp\.?|idr)\s*/i, '');
  // Remove suffix like ",-" or "/-"
  str = str.replace(/[,-]\s*$/, '');

  // Detect formatting:
  // If both dots and commas exist (e.g. 1.250.000,00 or 1,250,000.00)
  if (str.includes('.') && str.includes(',')) {
    const lastDot = str.lastIndexOf('.');
    const lastComma = str.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Indonesian style: 1.250.000,00 -> remove dots, replace comma with dot
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: 1,250,000.00 -> remove commas
      str = str.replace(/,/g, '');
    }
  } else if (str.includes('.')) {
    // Has dots, no comma: e.g. 4.500.000
    const dotParts = str.split('.');
    if (dotParts.length > 2 || (dotParts.length === 2 && dotParts[1].length === 3)) {
      str = str.replace(/\./g, '');
    }
  } else if (str.includes(',')) {
    // Has commas, no dot: e.g. 4,500,000
    const commaParts = str.split(',');
    if (commaParts.length > 2 || (commaParts.length === 2 && commaParts[1].length === 3)) {
      str = str.replace(/,/g, '');
    } else {
      str = str.replace(',', '.');
    }
  }

  const cleaned = str.replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed));
}

/**
 * Normalizes name for fuzzy matching (stripping titles, honorifics, extra spaces)
 */
export function normalizeNameForMatching(name: string): string {
  return name
    .toLowerCase()
    .replace(/(ustadzah|ustadz|k\.?h\.?|kyai|haji|h\.|hj\.|m\.pd|s\.pd|lc|m\.a|s\.ag|dr\.|dra\.)/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Generates official Excel template for Payroll Import
 */
export function generatePayrollTemplateBuffer(): Uint8Array {
  const headers = [
    'NIP / Kode Pegawai',
    'Nama Lengkap Pegawai',
    'Gaji Pokok',
    'Tunjangan Jabatan',
    'Tunjangan Kehadiran',
    'Tunjangan Keluarga',
    'Honor Mengajar',
    'Bonus / Insentif',
    'Potongan BPJS',
    'Potongan Pajak PPh21',
    'Potongan Sosial',
    'Potongan Pinjaman',
    'Potongan Kehadiran',
    'Catatan Khusus',
  ];

  const sampleRow1 = [
    'ATB-IKH-001',
    'Ustadz Ahmad Fauzi, M.Pd.',
    3500000,
    750000,
    450000,
    300000,
    500000,
    0,
    150000,
    0,
    50000,
    0,
    0,
    'Gaji normal periode Syawwal',
  ];

  const sampleRow2 = [
    'ATB-IKH-002',
    'Ustadz Muhammad Ziyad, Lc.',
    3800000,
    500000,
    400000,
    0,
    600000,
    200000,
    150000,
    0,
    50000,
    0,
    0,
    'Bonus pembinaan tahfidz mutqin',
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow1, sampleRow2]);

  // Set column widths
  ws['!cols'] = [
    { wch: 18 },
    { wch: 32 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
    { wch: 30 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Template Payroll');
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(buffer);
}

/**
 * Parses XLSX / CSV buffer into structured rows
 */
export function parsePayrollBuffer(data: ArrayBuffer | Uint8Array): RawPayrollSpreadsheetRow[] {
  const workbook = XLSX.read(data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];

  const worksheet = workbook.Sheets[sheetName];
  const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    raw: false,
    defval: '',
  });

  return rawJson.map((row) => {
    // Column normalization mapping
    const normalized: RawPayrollSpreadsheetRow = {};
    for (const [key, val] of Object.entries(row)) {
      const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (k.includes('nip') || k.includes('kode')) {
        normalized.nip = String(val).trim();
      } else if (k.includes('nama')) {
        normalized.nama_pegawai = String(val).trim();
      } else if (k.includes('gajipokok') || k === 'gaji') {
        normalized.gaji_pokok = val as string | number;
      } else if (k.includes('jabatan') || k.includes('struktural')) {
        normalized.tunjangan_jabatan = val as string | number;
      } else if (k.includes('kehadiran') && !k.includes('potongan')) {
        normalized.tunjangan_kehadiran = val as string | number;
      } else if (k.includes('keluarga') || k.includes('istri')) {
        normalized.tunjangan_keluarga = val as string | number;
      } else if (k.includes('mengajar') || k.includes('honor')) {
        normalized.honor_mengajar = val as string | number;
      } else if (k.includes('bonus') || k.includes('insentif')) {
        normalized.bonus = val as string | number;
      } else if (k.includes('bpjs')) {
        normalized.potongan_bpjs = val as string | number;
      } else if (k.includes('pajak') || k.includes('pph')) {
        normalized.potongan_pajak = val as string | number;
      } else if (k.includes('sosial') || k.includes('iuran')) {
        normalized.potongan_sosial = val as string | number;
      } else if (k.includes('pinjaman') || k.includes('kasbon')) {
        normalized.potongan_pinjaman = val as string | number;
      } else if (k.includes('potonganabsen') || (k.includes('potongan') && k.includes('kehadiran'))) {
        normalized.potongan_absen = val as string | number;
      } else if (k.includes('catatan') || k.includes('keterangan')) {
        normalized.catatan = String(val).trim();
      }
    }
    return normalized;
  });
}

/**
 * Dry-run validation engine for staged payroll rows against database employees
 */
export function dryRunValidatePayrollRows(
  parsedRows: RawPayrollSpreadsheetRow[],
  existingEmployees: Array<{
    id: string;
    employee_code: string;
    full_name: string;
    employment_status: string;
  }>
): PayrollDryRunResult {
  const rows: PayrollRow[] = [];
  const seenEmployeeCodes = new Set<string>();
  const seenEmployeeIds = new Set<string>();

  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;
  let validCount = 0;
  let errorCount = 0;

  parsedRows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    const sourceCode = raw.nip ? String(raw.nip).trim() : '';
    const sourceName = raw.nama_pegawai ? String(raw.nama_pegawai).trim() : '';

    // 1. Check mandatory fields
    if (!sourceName && !sourceCode) {
      errors.push('Baris kosong atau tidak memiliki nama/kode pegawai.');
    }

    // 2. Match employee
    let matchedEmp = existingEmployees.find(
      (e) => sourceCode && e.employee_code.toLowerCase() === sourceCode.toLowerCase()
    );

    if (!matchedEmp && sourceName) {
      // Fallback exact name match
      matchedEmp = existingEmployees.find(
        (e) => e.full_name.toLowerCase() === sourceName.toLowerCase()
      );
    }

    if (!matchedEmp && sourceName) {
      // Fuzzy normalized name match
      const normInput = normalizeNameForMatching(sourceName);
      matchedEmp = existingEmployees.find(
        (e) => normalizeNameForMatching(e.full_name) === normInput
      );
    }

    let matchStatus: 'matched' | 'manual_resolution_needed' | 'unmatched' = 'matched';

    if (!matchedEmp) {
      errors.push(`Pegawai "${sourceName || sourceCode}" tidak ditemukan di database cabang.`);
      matchStatus = 'unmatched';
    } else {
      // Check active employment
      if (matchedEmp.employment_status === 'resigned' || matchedEmp.employment_status === 'terminated') {
        errors.push(`Pegawai ${matchedEmp.full_name} (${matchedEmp.employee_code}) berstatus tidak aktif / telah resign.`);
      }

      // Check duplicates in same import
      if (seenEmployeeIds.has(matchedEmp.id)) {
        errors.push(`Duplikasi entri penggajian untuk pegawai ${matchedEmp.full_name} (${matchedEmp.employee_code}).`);
      } else {
        seenEmployeeIds.add(matchedEmp.id);
      }
    }

    if (sourceCode) {
      if (seenEmployeeCodes.has(sourceCode.toLowerCase())) {
        errors.push(`Kode/NIP "${sourceCode}" muncul lebih dari satu kali dalam berkas spreadsheet.`);
      } else {
        seenEmployeeCodes.add(sourceCode.toLowerCase());
      }
    }

    // 3. Parse Earnings
    const earnings: PaycheckItemRow[] = [];
    const basic = parseNominal(raw.gaji_pokok);
    if (basic > 0) {
      earnings.push({ code: 'BASIC_SALARY', label: 'Gaji Pokok', amount: basic, category: 'basic_salary' });
    } else if (matchedEmp && !errors.length) {
      warnings.push('Gaji pokok bernilai Rp 0.');
    }

    const tJabatan = parseNominal(raw.tunjangan_jabatan);
    if (tJabatan > 0) {
      earnings.push({ code: 'ALLOW_STRUCTURAL', label: 'Tunjangan Jabatan', amount: tJabatan, category: 'allowance_structural' });
    }

    const tKehadiran = parseNominal(raw.tunjangan_kehadiran);
    if (tKehadiran > 0) {
      earnings.push({ code: 'ALLOW_ATTENDANCE', label: 'Tunjangan Kehadiran', amount: tKehadiran, category: 'allowance_attendance' });
    }

    const tKeluarga = parseNominal(raw.tunjangan_keluarga);
    if (tKeluarga > 0) {
      earnings.push({ code: 'ALLOW_FAMILY', label: 'Tunjangan Keluarga', amount: tKeluarga, category: 'allowance_family' });
    }

    const hMengajar = parseNominal(raw.honor_mengajar);
    if (hMengajar > 0) {
      earnings.push({ code: 'HONOR_TEACHING', label: 'Honor Mengajar / Jam Lebih', amount: hMengajar, category: 'honor_teaching' });
    }

    const bonus = parseNominal(raw.bonus);
    if (bonus > 0) {
      earnings.push({ code: 'BONUS_PERF', label: 'Bonus / Insentif Kinerja', amount: bonus, category: 'bonus_performance' });
    }

    // 4. Parse Deductions
    const deductions: PaycheckItemRow[] = [];
    const pBpjs = parseNominal(raw.potongan_bpjs);
    if (pBpjs > 0) {
      deductions.push({ code: 'DEDUCT_BPJS', label: 'Iuran BPJS', amount: pBpjs, category: 'deduction_bpjs' });
    }

    const pPajak = parseNominal(raw.potongan_pajak);
    if (pPajak > 0) {
      deductions.push({ code: 'DEDUCT_TAX', label: 'Potongan PPh 21', amount: pPajak, category: 'deduction_tax' });
    }

    const pSosial = parseNominal(raw.potongan_sosial);
    if (pSosial > 0) {
      deductions.push({ code: 'DEDUCT_SOCIAL', label: 'Iuran Sosial / Duka', amount: pSosial, category: 'deduction_social' });
    }

    const pPinjaman = parseNominal(raw.potongan_pinjaman);
    if (pPinjaman > 0) {
      deductions.push({ code: 'DEDUCT_LOAN', label: 'Potongan Koperasi / Pinjaman', amount: pPinjaman, category: 'deduction_loan' });
    }

    const pAbsen = parseNominal(raw.potongan_absen);
    if (pAbsen > 0) {
      deductions.push({ code: 'DEDUCT_ABSENCE', label: 'Potongan Keterlambatan / Alfa', amount: pAbsen, category: 'deduction_absence' });
    }

    const gross = earnings.reduce((sum, item) => sum + item.amount, 0);
    const totalDeduct = deductions.reduce((sum, item) => sum + item.amount, 0);
    const net = gross - totalDeduct;

    if (net < 0) {
      errors.push(`Gaji bersih negatif (Bruto: Rp ${gross.toLocaleString('id-ID')}, Potongan: Rp ${totalDeduct.toLocaleString('id-ID')}, Bersih: Rp ${net.toLocaleString('id-ID')}).`);
    }

    const hasErrors = errors.length > 0;
    if (hasErrors) {
      errorCount++;
    } else {
      validCount++;
      totalGross += gross;
      totalDeductions += totalDeduct;
      totalNet += net;
    }

    rows.push({
      row_number: rowNum,
      source_code: sourceCode,
      source_name: sourceName,
      matched_employee_id: matchedEmp?.id || null,
      match_status: matchStatus,
      earnings_json: earnings,
      deductions_json: deductions,
      gross,
      deductions: totalDeduct,
      net,
      has_errors: hasErrors,
      errors_json: errors,
      warnings_json: warnings,
      matched_employee: matchedEmp
        ? {
            id: matchedEmp.id,
            full_name: matchedEmp.full_name,
            employee_code: matchedEmp.employee_code,
            employment_status: matchedEmp.employment_status,
          }
        : undefined,
    });
  });

  return {
    rows,
    summary: {
      totalRows: parsedRows.length,
      validCount,
      errorCount,
      totalGross,
      totalDeductions,
      totalNet,
    },
    hasBlockingErrors: errorCount > 0,
  };
}
