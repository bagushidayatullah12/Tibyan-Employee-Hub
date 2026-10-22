import * as XLSX from 'xlsx';
import type {
  EmployeeImportRow,
  ImportDryRunResult,
  ImportValidationIssue,
  Gender,
  EmploymentStatus,
} from '../../types/employee';

/**
 * Normalizes Indonesian date formats (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, or Excel serial number)
 * into standard ISO YYYY-MM-DD string
 */
export function normalizeDate(input: unknown): string | null {
  if (!input) return null;

  // Handle Excel Serial Date Number
  if (typeof input === 'number') {
    const date = new Date(Math.round((input - 25569) * 86400 * 1000));
    return date.toISOString().split('T')[0];
  }

  const str = String(input).trim();
  if (!str) return null;

  // Check YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // Check DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  return null;
}

/**
 * Normalizes gender strings into 'L' or 'P'
 */
export function normalizeGender(input: unknown): Gender {
  const str = String(input || '').trim().toUpperCase();
  if (str.startsWith('L') || str.includes('PRIA') || str.includes('IKHWAN') || str.includes('LAKI')) {
    return 'L';
  }
  return 'P';
}

/**
 * Normalizes employment status
 */
export function normalizeEmploymentStatus(input: unknown): EmploymentStatus {
  const str = String(input || '').trim().toLowerCase();
  if (str.includes('kontrak') || str.includes('pkwtt')) return 'contract';
  if (str.includes('honorer') || str.includes('honor')) return 'honorary';
  if (str.includes('magang') || str.includes('intern')) return 'intern';
  if (str.includes('probation') || str.includes('percobaan')) return 'probation';
  if (str.includes('keluar') || str.includes('resign')) return 'resigned';
  return 'permanent';
}

/**
 * Clean NIK (strip non-digits)
 */
export function normalizeNik(input: unknown): string {
  return String(input || '').replace(/\D/g, '').trim();
}

/**
 * Parse Excel buffer or array buffer into standard raw rows
 */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer): Record<string, unknown>[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
}

/**
 * Dry-run validator and normalizer for Employee Import
 */
export function dryRunValidateEmployeeRows(
  rawRows: Record<string, unknown>[],
  existingCodes: Set<string> = new Set(),
  existingNiks: Set<string> = new Set()
): ImportDryRunResult {
  const issues: ImportValidationIssue[] = [];
  const parsedData: EmployeeImportRow[] = [];

  const seenCodesInFile = new Set<string>();
  const seenNiksInFile = new Set<string>();

  let errorCount = 0;
  let warningCount = 0;

  rawRows.forEach((row, index) => {
    const rowNum = index + 2; // Row number in Excel (header is row 1)
    let hasRowError = false;

    // 1. Employee Code Validation & Deduplication
    const rawCode = String(
      row['Kode Pegawai'] || row['employee_code'] || row['NIP'] || ''
    ).trim();
    if (!rawCode) {
      issues.push({
        row: rowNum,
        field: 'Kode Pegawai',
        type: 'error',
        message: 'Kode pegawai / NIP tidak boleh kosong.',
      });
      hasRowError = true;
    } else if (seenCodesInFile.has(rawCode.toLowerCase())) {
      issues.push({
        row: rowNum,
        field: 'Kode Pegawai',
        type: 'error',
        message: `Duplikasi kode pegawai "${rawCode}" ditemukan di dalam file.`,
      });
      hasRowError = true;
    } else if (existingCodes.has(rawCode.toLowerCase())) {
      issues.push({
        row: rowNum,
        field: 'Kode Pegawai',
        type: 'error',
        message: `Kode pegawai "${rawCode}" sudah terdaftar di sistem.`,
      });
      hasRowError = true;
    } else {
      seenCodesInFile.add(rawCode.toLowerCase());
    }

    // 2. Full Name
    const fullName = String(row['Nama Lengkap'] || row['full_name'] || row['Nama'] || '').trim();
    if (!fullName) {
      issues.push({
        row: rowNum,
        field: 'Nama Lengkap',
        type: 'error',
        message: 'Nama pegawai tidak boleh kosong.',
      });
      hasRowError = true;
    }

    // 3. NIK Validation & Deduplication
    const nik = normalizeNik(row['NIK'] || row['nik'] || row['No KTP']);
    if (!nik) {
      issues.push({
        row: rowNum,
        field: 'NIK',
        type: 'error',
        message: 'Nomor Induk Kependudukan (NIK) wajib diisi.',
      });
      hasRowError = true;
    } else if (nik.length !== 16) {
      issues.push({
        row: rowNum,
        field: 'NIK',
        type: 'warning',
        message: `Panjang NIK (${nik.length} digit) tidak standar 16 digit.`,
      });
      warningCount++;
    } else if (seenNiksInFile.has(nik)) {
      issues.push({
        row: rowNum,
        field: 'NIK',
        type: 'error',
        message: `Duplikasi NIK "${nik}" ditemukan di dalam file.`,
      });
      hasRowError = true;
    } else if (existingNiks.has(nik)) {
      issues.push({
        row: rowNum,
        field: 'NIK',
        type: 'error',
        message: `NIK "${nik}" sudah ada di database pegawai.`,
      });
      hasRowError = true;
    } else {
      seenNiksInFile.add(nik);
    }

    // 4. Birth Date
    const birthDate = normalizeDate(row['Tanggal Lahir'] || row['birth_date']);
    if (!birthDate) {
      issues.push({
        row: rowNum,
        field: 'Tanggal Lahir',
        type: 'error',
        message: 'Format tanggal lahir tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY).',
      });
      hasRowError = true;
    }

    // 5. Joined Date
    const joinedDate = normalizeDate(row['Tanggal Masuk'] || row['joined_date']) || new Date().toISOString().split('T')[0];

    // 6. Organization mapping check
    const divisionName = String(row['Divisi'] || row['division_name'] || 'Administrasi').trim();
    const unitName = String(row['Unit'] || row['unit_name'] || 'Tata Usaha').trim();
    const positionName = String(row['Jabatan'] || row['position_name'] || 'Guru Diniyah / Ustadz').trim();

    // 7. Solution P208 Fingerprint device mapping
    const deviceUserId = String(row['ID Fingerprint'] || row['device_user_id'] || '').trim();
    if (!deviceUserId) {
      issues.push({
        row: rowNum,
        field: 'ID Fingerprint',
        type: 'warning',
        message: 'ID Fingerprint Solution P208 belum diisi (dapat dipetakan nanti).',
      });
      warningCount++;
    }

    if (hasRowError) {
      errorCount++;
    } else {
      parsedData.push({
        employee_code: rawCode,
        nik,
        nip: String(row['NIP'] || '').trim() || undefined,
        full_name: fullName,
        gender: normalizeGender(row['Jenis Kelamin'] || row['gender']),
        birth_place: String(row['Tempat Lahir'] || row['birth_place'] || '-').trim(),
        birth_date: birthDate || '2000-01-01',
        marital_status: 'single',
        phone: String(row['No HP'] || row['phone'] || '-').trim(),
        email: String(row['Email'] || `${rawCode.toLowerCase()}@tibyan.sch.id`).trim(),
        address: String(row['Alamat'] || row['address'] || '-').trim(),
        division_name: divisionName,
        unit_name: unitName,
        position_name: positionName,
        joined_date: joinedDate,
        device_user_id: deviceUserId || undefined,
        employment_status: normalizeEmploymentStatus(row['Status'] || row['employment_status']),
      });
    }
  });

  return {
    totalRows: rawRows.length,
    validRows: parsedData.length,
    errorRows: errorCount,
    warningRows: warningCount,
    issues,
    parsedData,
    canImport: errorCount === 0 && parsedData.length > 0,
  };
}
