import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseNominal,
  normalizeNameForMatching,
  generatePayrollTemplateBuffer,
  parsePayrollBuffer,
  dryRunValidatePayrollRows,
  RawPayrollSpreadsheetRow,
} from '../modules/payroll/payrollImporter';

describe('Payroll Import, Parsing, and Dry-Run Engine', () => {
  // Synthetic dummy employees for testing (NO REAL EMPLOYEE DATA)
  const mockBranchEmployees = [
    {
      id: 'emp-uuid-001',
      employee_code: 'ATB-IKH-001',
      full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
      employment_status: 'permanent',
    },
    {
      id: 'emp-uuid-002',
      employee_code: 'ATB-IKH-002',
      full_name: 'Ustadz Muhammad Ziyad, Lc.',
      employment_status: 'contract',
    },
    {
      id: 'emp-uuid-003',
      employee_code: 'ATB-IKH-003',
      full_name: 'Ustadz Bilal Ramadhan',
      employment_status: 'resigned', // Resigned employee
    },
    {
      id: 'emp-uuid-004',
      employee_code: 'ATB-IKH-004',
      full_name: 'Ustadzah Fatimah Azzahra',
      employment_status: 'permanent',
    },
  ];

  describe('parseNominal', () => {
    it('parses raw numbers, formatted currency strings, and handles null/undefined', () => {
      expect(parseNominal(3500000)).toBe(3500000);
      expect(parseNominal('Rp 4.500.000')).toBe(4500000);
      expect(parseNominal('4,500,000.00')).toBe(4500000);
      expect(parseNominal('Rp. 250.000,-')).toBe(250000);
      expect(parseNominal(null)).toBe(0);
      expect(parseNominal(undefined)).toBe(0);
      expect(parseNominal('')).toBe(0);
      expect(parseNominal(-50000)).toBe(0); // Clamped to 0
    });
  });

  describe('normalizeNameForMatching', () => {
    it('strips honorifics, titles, dots, and lowercases for fuzzy match', () => {
      expect(normalizeNameForMatching('Ustadz Ahmad Fauzi, M.Pd.')).toBe('ahmadfauzi');
      expect(normalizeNameForMatching('Ustadzah Fatimah Azzahra')).toBe('fatimahazzahra');
      expect(normalizeNameForMatching('Kyai Haji Muhammad Ziyad, Lc.')).toBe('muhammadziyad');
    });
  });

  describe('generatePayrollTemplateBuffer', () => {
    it('generates a valid XLSX template containing required headers', () => {
      const buffer = generatePayrollTemplateBuffer();
      expect(buffer).toBeInstanceOf(Uint8Array);
      expect(buffer.byteLength).toBeGreaterThan(100);

      const wb = XLSX.read(buffer, { type: 'array' });
      expect(wb.SheetNames).toContain('Template Payroll');

      const sheet = wb.Sheets['Template Payroll'];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
      const headers = rows[0];

      expect(headers).toContain('NIP / Kode Pegawai');
      expect(headers).toContain('Nama Lengkap Pegawai');
      expect(headers).toContain('Gaji Pokok');
      expect(headers).toContain('Tunjangan Jabatan');
      expect(headers).toContain('Potongan BPJS');
    });
  });

  describe('parsePayrollBuffer', () => {
    it('correctly maps spreadsheet columns into normalized raw rows', () => {
      const sampleData = [
        {
          'NIP / Kode Pegawai': 'ATB-IKH-001',
          'Nama Lengkap Pegawai': 'Ahmad Fauzi',
          'Gaji Pokok': '3.500.000',
          'Tunjangan Jabatan': '500.000',
          'Potongan BPJS': '100.000',
        },
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sampleData);
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

      const parsed = parsePayrollBuffer(buf);
      expect(parsed.length).toBe(1);
      expect(parsed[0].nip).toBe('ATB-IKH-001');
      expect(parsed[0].nama_pegawai).toBe('Ahmad Fauzi');
      expect(parsed[0].gaji_pokok).toBe('3.500.000');
      expect(parsed[0].tunjangan_jabatan).toBe('500.000');
      expect(parsed[0].potongan_bpjs).toBe('100.000');
    });
  });

  describe('dryRunValidatePayrollRows', () => {
    it('validates clean rows successfully with accurate totals', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          nip: 'ATB-IKH-001',
          nama_pegawai: 'Ustadz Ahmad Fauzi, M.Pd.',
          gaji_pokok: 3500000,
          tunjangan_jabatan: 500000,
          tunjangan_kehadiran: 300000,
          potongan_bpjs: 100000,
          potongan_sosial: 50000,
        },
        {
          nip: 'ATB-IKH-002',
          nama_pegawai: 'Muhammad Ziyad',
          gaji_pokok: 4000000,
          honor_mengajar: 600000,
          potongan_pajak: 150000,
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(false);
      expect(result.summary.totalRows).toBe(2);
      expect(result.summary.validCount).toBe(2);
      expect(result.summary.errorCount).toBe(0);

      // Row 1: Gross = 3.5M + 500k + 300k = 4.3M, Deductions = 150k, Net = 4.15M
      expect(result.rows[0].gross).toBe(4300000);
      expect(result.rows[0].deductions).toBe(150000);
      expect(result.rows[0].net).toBe(4150000);
      expect(result.rows[0].has_errors).toBe(false);
      expect(result.rows[0].matched_employee_id).toBe('emp-uuid-001');

      // Row 2: Gross = 4.6M, Deductions = 150k, Net = 4.45M
      expect(result.rows[1].gross).toBe(4600000);
      expect(result.rows[1].deductions).toBe(150000);
      expect(result.rows[1].net).toBe(4450000);
      expect(result.rows[1].has_errors).toBe(false);
      expect(result.rows[1].matched_employee_id).toBe('emp-uuid-002');

      // Summary
      expect(result.summary.totalGross).toBe(8900000);
      expect(result.summary.totalDeductions).toBe(300000);
      expect(result.summary.totalNet).toBe(8600000);
    });

    it('blocks row if employee is not found in database', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          nip: 'ATB-UNKNOWN-999',
          nama_pegawai: 'Orang Asing Tidak Dikenal',
          gaji_pokok: 3000000,
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(true);
      expect(result.summary.errorCount).toBe(1);
      expect(result.rows[0].has_errors).toBe(true);
      expect(result.rows[0].match_status).toBe('unmatched');
      expect(result.rows[0].errors_json[0]).toContain('tidak ditemukan di database');
    });

    it('blocks row if employee is inactive / resigned', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          nip: 'ATB-IKH-003',
          nama_pegawai: 'Ustadz Bilal Ramadhan',
          gaji_pokok: 3000000,
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(true);
      expect(result.rows[0].has_errors).toBe(true);
      expect(result.rows[0].errors_json.some((e) => e.includes('telah resign'))).toBe(true);
    });

    it('blocks row if duplicate employee entry appears in the same file', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          nip: 'ATB-IKH-001',
          nama_pegawai: 'Ustadz Ahmad Fauzi',
          gaji_pokok: 3500000,
        },
        {
          nip: 'ATB-IKH-001',
          nama_pegawai: 'Ustadz Ahmad Fauzi',
          gaji_pokok: 2000000,
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(true);
      expect(result.rows[1].has_errors).toBe(true);
      expect(result.rows[1].errors_json.some((e) => e.includes('Duplikasi entri'))).toBe(true);
    });

    it('blocks row if deductions exceed earnings (negative net pay)', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          nip: 'ATB-IKH-001',
          nama_pegawai: 'Ustadz Ahmad Fauzi',
          gaji_pokok: 2000000,
          potongan_pinjaman: 2500000, // Deduction > Gross
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(true);
      expect(result.rows[0].has_errors).toBe(true);
      expect(result.rows[0].errors_json.some((e) => e.includes('Gaji bersih negatif'))).toBe(true);
      expect(result.rows[0].net).toBe(-500000);
    });

    it('blocks completely empty rows', () => {
      const rawRows: RawPayrollSpreadsheetRow[] = [
        {
          catatan: 'Catatan saja tanpa pegawai',
        },
      ];

      const result = dryRunValidatePayrollRows(rawRows, mockBranchEmployees);

      expect(result.hasBlockingErrors).toBe(true);
      expect(result.rows[0].has_errors).toBe(true);
      expect(result.rows[0].errors_json.some((e) => e.includes('Baris kosong'))).toBe(true);
    });
  });
});
