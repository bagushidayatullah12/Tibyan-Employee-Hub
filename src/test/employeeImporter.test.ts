import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  normalizeDate,
  normalizeGender,
  normalizeEmploymentStatus,
  normalizeNik,
  dryRunValidateEmployeeRows,
  parseSpreadsheetBuffer,
} from '../modules/employees/employeeImporter';

describe('Employee Importer & Normalizer', () => {
  describe('normalizeDate', () => {
    it('mengubah format DD/MM/YYYY ke YYYY-MM-DD', () => {
      expect(normalizeDate('25/08/1990')).toBe('1990-08-25');
      expect(normalizeDate('01-01-2020')).toBe('2020-01-01');
    });

    it('mempertahankan format ISO YYYY-MM-DD yang valid', () => {
      expect(normalizeDate('1984-03-12')).toBe('1984-03-12');
    });

    it('mengonversi Excel serial date number ke tanggal ISO', () => {
      // 32953 -> 1990-03-21 approx
      const result = normalizeDate(32953);
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('mengembalikan null jika input invalid atau kosong', () => {
      expect(normalizeDate('')).toBeNull();
      expect(normalizeDate('tanggal-salah')).toBeNull();
      expect(normalizeDate(undefined)).toBeNull();
    });
  });

  describe('normalizeGender', () => {
    it('menormalisasi variasi input laki-laki ke L', () => {
      expect(normalizeGender('L')).toBe('L');
      expect(normalizeGender('Laki-laki')).toBe('L');
      expect(normalizeGender('pria')).toBe('L');
      expect(normalizeGender('Ikhwan')).toBe('L');
    });

    it('menormalisasi variasi input perempuan ke P', () => {
      expect(normalizeGender('P')).toBe('P');
      expect(normalizeGender('Perempuan')).toBe('P');
      expect(normalizeGender('Wanita')).toBe('P');
      expect(normalizeGender('Akhwat')).toBe('P');
    });
  });

  describe('normalizeEmploymentStatus', () => {
    it('menormalisasi status kepegawaian dengan benar', () => {
      expect(normalizeEmploymentStatus('Tetap')).toBe('permanent');
      expect(normalizeEmploymentStatus('Kontrak PKWT')).toBe('contract');
      expect(normalizeEmploymentStatus('Guru Honorer')).toBe('honorary');
      expect(normalizeEmploymentStatus('Magang')).toBe('intern');
      expect(normalizeEmploymentStatus('Resign')).toBe('resigned');
    });
  });

  describe('normalizeNik', () => {
    it('menghilangkan spasi dan karakter non-digit', () => {
      expect(normalizeNik('3201 0112 0384 0001')).toBe('3201011203840001');
      expect(normalizeNik('3201-0112-0384-0001')).toBe('3201011203840001');
    });
  });

  describe('dryRunValidateEmployeeRows', () => {
    it('meloloskan baris valid dan menghasilkan dry-run report sukses', () => {
      const rawRows = [
        {
          'Kode Pegawai': 'TYB-IKH-2026-0001',
          'Nama Lengkap': 'Ustadz Salman Faris',
          'NIK': '3201011203840001',
          'Tanggal Lahir': '12/03/1984',
          'Jenis Kelamin': 'L',
          'Divisi': 'Akademik',
          'Unit': 'Kurikulum',
          'Jabatan': 'Guru Diniyah / Ustadz',
          'ID Fingerprint': '101',
        },
      ];

      const result = dryRunValidateEmployeeRows(rawRows);
      expect(result.canImport).toBe(true);
      expect(result.totalRows).toBe(1);
      expect(result.validRows).toBe(1);
      expect(result.errorRows).toBe(0);
      expect(result.parsedData[0].full_name).toBe('Ustadz Salman Faris');
      expect(result.parsedData[0].birth_date).toBe('1984-03-12');
      expect(result.parsedData[0].gender).toBe('L');
    });

    it('mendeteksi duplikasi internal kode pegawai di dalam file (blocking error)', () => {
      const duplicateRows = [
        {
          'Kode Pegawai': 'TYB-IKH-0001',
          'Nama Lengkap': 'Ustadz A',
          'NIK': '3201011203840001',
          'Tanggal Lahir': '1984-03-12',
        },
        {
          'Kode Pegawai': 'TYB-IKH-0001', // DUPLIKAT
          'Nama Lengkap': 'Ustadz B',
          'NIK': '3201011203840002',
          'Tanggal Lahir': '1990-01-01',
        },
      ];

      const result = dryRunValidateEmployeeRows(duplicateRows);
      expect(result.canImport).toBe(false);
      expect(result.errorRows).toBeGreaterThan(0);
      expect(result.issues.some((i) => i.message.includes('Duplikasi kode pegawai'))).toBe(true);
    });

    it('mendeteksi kode pegawai yang sudah ada di database (blocking error)', () => {
      const existingCodes = new Set(['tyb-ikh-0001']);
      const rows = [
        {
          'Kode Pegawai': 'TYB-IKH-0001', // SUDAH ADA DI DB
          'Nama Lengkap': 'Ustadz C',
          'NIK': '3201011203840009',
          'Tanggal Lahir': '1985-05-05',
        },
      ];

      const result = dryRunValidateEmployeeRows(rows, existingCodes);
      expect(result.canImport).toBe(false);
      expect(result.errorRows).toBe(1);
      expect(result.issues[0].message).toContain('sudah terdaftar di sistem');
    });

    it('mencatat warning jika NIK tidak standar 16 digit atau ID fingerprint belum diisi', () => {
      const rows = [
        {
          'Kode Pegawai': 'TYB-IKH-0099',
          'Nama Lengkap': 'Ustadz D',
          'NIK': '12345', // < 16 digit
          'Tanggal Lahir': '1988-08-08',
          // ID Fingerprint tidak ada
        },
      ];

      const result = dryRunValidateEmployeeRows(rows);
      expect(result.warningRows).toBeGreaterThan(0);
      expect(result.issues.some((i) => i.type === 'warning' && i.field === 'NIK')).toBe(true);
      expect(result.issues.some((i) => i.type === 'warning' && i.field === 'ID Fingerprint')).toBe(true);
    });
  });

  describe('At-Tibyan Reference Files Integration', () => {
    it('mampu mem-parsing file real Ponpes At-Tibyan (CSV) dengan presisi', () => {
      const csvPath = path.resolve(process.cwd(), 'employee data reference/1. DATA UMUM PEGAWAI & GURU PONPES AT-TIBYAN 2026 - DATA MASTER.csv');
      if (fs.existsSync(csvPath)) {
        const csvBuffer = fs.readFileSync(csvPath);
        const parsed = parseSpreadsheetBuffer(csvBuffer);
        expect(parsed.length).toBeGreaterThanOrEqual(130);

        const dryRun = dryRunValidateEmployeeRows(parsed);
        expect(dryRun.canImport).toBe(true);
        expect(dryRun.errorRows).toBe(0);
        expect(dryRun.validRows).toBeGreaterThanOrEqual(130);
      }
    });

    it('mampu mem-parsing file real Ponpes At-Tibyan (XLSX) dengan presisi', () => {
      const xlsxPath = path.resolve(process.cwd(), 'employee data reference/1. DATA UMUM PEGAWAI & GURU PONPES AT-TIBYAN 2026.xlsx');
      if (fs.existsSync(xlsxPath)) {
        const xlsxBuffer = fs.readFileSync(xlsxPath);
        const parsed = parseSpreadsheetBuffer(xlsxBuffer);
        expect(parsed.length).toBeGreaterThanOrEqual(130);

        const dryRun = dryRunValidateEmployeeRows(parsed);
        expect(dryRun.canImport).toBe(true);
        expect(dryRun.errorRows).toBe(0);
        expect(dryRun.validRows).toBeGreaterThanOrEqual(130);
      }
    });
  });
});

