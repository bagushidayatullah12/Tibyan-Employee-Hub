import * as XLSX from 'xlsx';
import { staffMasterConfigService } from '../../services/staffMasterConfigService';
import type {
  EmployeeImportRow,
  ImportDryRunResult,
  ImportValidationIssue,
  Gender,
  EmploymentStatus,
} from '../../types/employee';

const ID_MONTHS: Record<string, string> = {
  januari: '01',
  februari: '02',
  maret: '03',
  april: '04',
  mei: '05',
  juni: '06',
  juli: '07',
  agustus: '08',
  september: '09',
  oktober: '10',
  november: '11',
  desember: '12',
};

/**
 * Normalizes Indonesian date formats (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, Excel serial number, or text '01 Januari 2020')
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

  // Check Indonesian text date e.g. "01 Januari 2020" or "1 Juni 2020"
  const textMatch = str.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
  if (textMatch) {
    const month = ID_MONTHS[textMatch[2].toLowerCase()];
    if (month) {
      const day = textMatch[1].padStart(2, '0');
      const year = textMatch[3];
      return `${year}-${month}-${day}`;
    }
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
 * Normalizes employment status using Pusat Konfigurasi Master Data Kepegawaian & Penempatan
 */
export function normalizeEmploymentStatus(input: unknown): EmploymentStatus {
  const str = String(input || '').trim().toLowerCase();
  if (!str) return 'permanent';

  try {
    const masterStatuses = staffMasterConfigService.getEmploymentStatuses();
    const match = masterStatuses.find(
      (m) =>
        m.code.toLowerCase() === str ||
        m.labelId.toLowerCase() === str ||
        m.labelId.toLowerCase().includes(str) ||
        (m.labelAr && m.labelAr.toLowerCase().includes(str))
    );
    if (match && ['permanent', 'contract', 'probation', 'honorary', 'intern', 'resigned', 'terminated'].includes(match.code)) {
      return match.code as EmploymentStatus;
    }
  } catch {
    // fallback
  }

  if (str.includes('pkwtt') || str.includes('tetap') || str.includes('permanent')) return 'permanent';
  if (str.includes('pkwt') || str.includes('kontrak') || str.includes('contract')) return 'contract';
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

const MAX_SPREADSHEET_BYTES = 30 * 1024 * 1024; // 30 MB cap (supports real HR workbooks with photos while preventing zip-bomb DoS)
const MAX_SPREADSHEET_ROWS = 5000;

/**
 * Smartly parse Excel or CSV buffer into standard raw rows.
 * Supports both standard system template and the canonical Ponpes At Tibyan Master Database format (DATA MASTER & PEGAWAI AKTIF).
 */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer | Uint8Array): Record<string, unknown>[] {
  const byteLength = buffer instanceof Uint8Array ? buffer.byteLength : buffer.byteLength;
  if (byteLength > MAX_SPREADSHEET_BYTES) {
    throw new Error('Ukuran file spreadsheet melebihi batas maksimum 30 MB.');
  }
  const workbook = XLSX.read(buffer, { type: 'array', sheetRows: MAX_SPREADSHEET_ROWS });

  // 1. Sheet selection: prefer DATA MASTER, PEGAWAI AKTIF, or sheets with employee headers
  let targetSheetName = workbook.SheetNames[0];
  for (const name of workbook.SheetNames) {
    if (/data\s*master/i.test(name)) {
      targetSheetName = name;
      break;
    }
    if (/pegawai\s*aktif/i.test(name)) {
      targetSheetName = name;
    }
  }

  const worksheet = workbook.Sheets[targetSheetName];
  if (!worksheet) return [];

  // Convert to 2D matrix to detect header offset
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
  if (matrix.length === 0) return [];

  // 2. Detect Header Row Index and Format Signature
  let headerIdx = -1;
  let isTibyanFormat = false;

  for (let i = 0; i < Math.min(30, matrix.length); i++) {
    const row = (matrix[i] || []).map((c) => String(c ?? '').trim());
    if (row.includes('Kode Pegawai') || row.includes('employee_code')) {
      headerIdx = i;
      isTibyanFormat = false;
      break;
    }
    const hasNik = row.some((c) => /^nik$/i.test(c));
    const hasNipty = row.some((c) => /^nipty$/i.test(c));
    const hasNama = row.some((c) => /^nama$/i.test(c));
    if (hasNik && (hasNipty || hasNama)) {
      headerIdx = i;
      isTibyanFormat = true;
      break;
    }
  }

  // 3. Process At-Tibyan Master Database Format
  if (isTibyanFormat && headerIdx !== -1) {
    const h0 = matrix[headerIdx] || [];
    const h1 = matrix[headerIdx + 1] || [];
    const h2 = matrix[headerIdx + 2] || [];

    const getCol = (predicate: (v0: string, v1: string, v2: string) => boolean, defaultCol: number): number => {
      const limit = Math.max(h0.length, h1.length, h2.length);
      for (let c = 0; c < limit; c++) {
        const val0 = String(h0[c] || '').trim();
        const val1 = String(h1[c] || '').trim();
        const val2 = String(h2[c] || '').trim();
        if (predicate(val0, val1, val2)) return c;
      }
      return defaultCol;
    };

    const colNo = getCol((v0) => /^no$/i.test(v0), 0);
    const colNik = getCol((v0) => /^nik$/i.test(v0), 2);
    const colNipty = getCol((v0) => /^nipty$/i.test(v0) || /^nip$/i.test(v0), 3);
    const colNama = getCol((v0) => /^nama$/i.test(v0), 4);
    const colGelarDepan = getCol((_v0, v1) => /gelar\s*depan/i.test(v1), 5);
    const colGelarBelakang = getCol((v0, v1) => /gelar\s*belakang/i.test(v1) || /akademik/i.test(v0), 6);
    const colGender = getCol((v0) => /jenis\s*kelamin/i.test(v0), 7);
    const colTempatLahir = getCol((v0) => /tempat\s*lahir/i.test(v0), 8);
    const colTglLahir = getCol((_v0, v1) => /^tgl$/i.test(v1), 9);
    const colBlnLahir = getCol((_v0, v1) => /^bln$/i.test(v1), 10);
    const colThnLahir = getCol((_v0, v1) => /^thn$/i.test(v1), 11);
    const colPhone = getCol((v0, v1) => /handphone/i.test(v0) || /no\s*hp/i.test(v1), 12);
    const colTanggalMasuk = getCol((v0) => /tanggal\s*(awal\s*kerja|masuk)/i.test(v0), 13);
    const colJenisPegawai = getCol((v0) => /jenis\s*pegawai/i.test(v0), 15);
    const colStatusPersonel = getCol((v0) => /status\s*personel/i.test(v0), 17);
    const colJabatan1 = getCol((v0) => /jabatan\s*1/i.test(v0), 22);
    const colStatusAktif = getCol((v0) => /status\s*kepegawaian/i.test(v0) || /keaktifan/i.test(v0), 39);

    const rows: Record<string, unknown>[] = [];
    const seenCodesInParse = new Set<string>();
    const seenNiksInParse = new Set<string>();

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      const rawNama = String(row[colNama] ?? '').trim();
      // Skip subheaders or empty names
      if (!rawNama || rawNama === 'Nama' || rawNama === 'Gelar Depan' || rawNama === 'Tgl') continue;

      const rawNik = String(row[colNik] ?? '').trim();
      const rawNipty = String(row[colNipty] ?? '').trim();

      // Skip casual helper notes without NIK/NIPTY and without full employee name
      if (!rawNik && !rawNipty && rawNama.length < 10 && (rawNama.toLowerCase() === 'ob' || rawNama.toLowerCase().startsWith('sianah'))) {
        continue;
      }

      const no = row[colNo] || r;
      const gDepan = String(row[colGelarDepan] ?? '').trim();
      const gBelakang = String(row[colGelarBelakang] ?? '').trim();
      let fullName = rawNama;
      if (gDepan && gDepan !== '-') fullName = `${gDepan} ${fullName}`;
      if (gBelakang && gBelakang !== '-') fullName = `${fullName}, ${gBelakang}`;

      // Build birth date from columns
      let birthDate: string | null;
      const tgl = String(row[colTglLahir] ?? '').trim();
      const bln = String(row[colBlnLahir] ?? '').trim();
      const thn = String(row[colThnLahir] ?? '').trim();
      if (tgl && bln && thn && !isNaN(Number(tgl)) && !isNaN(Number(bln)) && !isNaN(Number(thn))) {
        birthDate = `${thn.padStart(4, '0')}-${bln.padStart(2, '0')}-${tgl.padStart(2, '0')}`;
      } else {
        birthDate = normalizeDate(row[colTglLahir]);
      }

      const joinedDate = normalizeDate(row[colTanggalMasuk]) || '2020-01-01';

      let phone = String(row[colPhone] ?? '').replace(/\D/g, '').trim();
      if (phone.startsWith('8')) phone = `0${phone}`;
      if (phone.startsWith('62')) phone = `0${phone.substring(2)}`;

      // Disambiguate legacy duplicate NIPTYs gracefully
      let code = rawNipty ? `TYB-${rawNipty}` : `TYB-PEG-${String(no).padStart(4, '0')}`;
      if (seenCodesInParse.has(code.toLowerCase())) {
        code = `${code}-${String(no)}`;
      }
      seenCodesInParse.add(code.toLowerCase());

      // Disambiguate legacy duplicate NIKs gracefully
      let nik = rawNik.replace(/\D/g, '').trim();
      if (!nik) {
        nik = `3201000000${String(no).padStart(6, '0')}`;
      } else if (seenNiksInParse.has(nik)) {
        nik = `${nik.slice(0, 12)}${String(no).padStart(4, '0')}`;
      }
      seenNiksInParse.add(nik);

      const positionName = String(row[colJabatan1] || row[colStatusPersonel] || 'Pegawai Ponpes').trim();
      let divisionName = 'Administrasi Umum';
      let unitName = 'Tata Usaha';

      if (/guru|ustadz|tahfizh|pengajar/i.test(positionName)) {
        divisionName = 'Pendidikan & Pengajaran';
        unitName = 'Kurikulum & Guru';
      } else if (/pimpinan/i.test(positionName)) {
        divisionName = 'Pimpinan Pondok';
        unitName = 'Sekretariat';
      } else if (/sarana|prasarana|keamanan/i.test(positionName)) {
        divisionName = 'Sarana & Prasarana';
        unitName = 'Logistik & Keamanan';
      } else if (/keuangan|bendahara/i.test(positionName)) {
        divisionName = 'Keuangan';
        unitName = 'Perbendaharaan';
      } else if (/santri|asrama|musyrif/i.test(positionName)) {
        divisionName = 'Kepengasuhan';
        unitName = 'Kesantrian & Asrama';
      }

      rows.push({
        'Kode Pegawai': code,
        'Nama Lengkap': fullName,
        'NIK': nik,
        'NIP': rawNipty || undefined,
        'Jenis Kelamin': normalizeGender(row[colGender]),
        'Tempat Lahir': String(row[colTempatLahir] || '-').trim(),
        'Tanggal Lahir': birthDate || '1990-01-01',
        'No HP': phone || '-',
        'Email': `${code.toLowerCase().replace(/[^a-z0-9]/g, '.')}@tibyan.sch.id`,
        'Alamat': 'Komplek Pondok Pesantren At Tibyan',
        'Divisi': divisionName,
        'Unit': unitName,
        'Jabatan': positionName,
        'Tanggal Masuk': joinedDate,
        'ID Fingerprint': String(no),
        'Status': String(row[colJenisPegawai] || '').toLowerCase().includes('tetap') ? 'Tetap' : 'Kontrak',
        'Status Keaktifan': String(row[colStatusAktif] || 'Aktif').trim(),
      });
    }

    return rows;
  }

  // 4. Standard System Template Format (with possible title rows)
  if (headerIdx !== -1 && headerIdx > 0) {
    const headers = (matrix[headerIdx] || []).map((h) => String(h || '').trim());
    const standardRows: Record<string, unknown>[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;
      const obj: Record<string, unknown> = {};
      let hasData = false;
      headers.forEach((h, colIdx) => {
        if (h) {
          obj[h] = row[colIdx];
          if (row[colIdx] !== undefined && row[colIdx] !== '') hasData = true;
        }
      });
      if (hasData) standardRows.push(obj);
    }
    return standardRows;
  }

  // 5. Default Fallback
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
        type: 'warning',
        message: 'Nomor Induk Kependudukan (NIK) belum terdata di berkas (disiapkan nomor sementara).',
      });
      warningCount++;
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
        type: 'warning',
        message: 'Format tanggal lahir belum lengkap (ditetapkan ke default 1990-01-01).',
      });
      warningCount++;
    }

    // 5. Joined Date
    const joinedDate = normalizeDate(row['Tanggal Masuk'] || row['joined_date']) || new Date().toISOString().split('T')[0];

    // 6. Organization mapping check
    const divisionName = String(row['Divisi'] || row['division_name'] || 'Administrasi Umum').trim();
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
        nik: nik || `3201000000${String(rowNum).padStart(6, '0')}`,
        nip: String(row['NIP'] || '').trim() || undefined,
        full_name: fullName,
        gender: normalizeGender(row['Jenis Kelamin'] || row['gender']),
        birth_place: String(row['Tempat Lahir'] || row['birth_place'] || '-').trim(),
        birth_date: birthDate || '1990-01-01',
        marital_status: 'single',
        phone: String(row['No HP'] || row['phone'] || '-').trim(),
        email: String(row['Email'] || `${rawCode.toLowerCase()}@tibyan.sch.id`).trim(),
        address: String(row['Alamat'] || row['address'] || 'Komplek Pondok Pesantren At Tibyan').trim(),
        division_name: divisionName,
        unit_name: unitName,
        position_name: positionName,
        joined_date: joinedDate,
        device_user_id: deviceUserId || undefined,
        employment_status: normalizeEmploymentStatus(row['Status'] || row['employment_status']),
        personnel_status: String(row['Status Personel'] || row['personnel_status'] || '').trim() || undefined,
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
