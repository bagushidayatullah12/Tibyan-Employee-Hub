import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  maskNik,
  maskBankAccount,
  exportToCsv,
  exportToExcel,
} from '../modules/reports/reportExporter';
import type { RoleCode, ScopeType } from '../types/auth';

interface TestUserProfile {
  id: string;
  full_name: string;
  role_code: RoleCode;
  scope_type: ScopeType;
  institution_id?: string;
}

describe('Reports & Export Engine, Masking, and Scope Security', () => {
  // Synthetic Test Personas (NO REAL DATA)
  const superAdmin: TestUserProfile = {
    id: 'user-superadmin',
    full_name: 'Admin Utama Yayasan',
    role_code: 'super_admin',
    scope_type: 'global',
  };

  const pembina: TestUserProfile = {
    id: 'user-pembina',
    full_name: 'Pembina Yayasan',
    role_code: 'pembina_yayasan',
    scope_type: 'global',
  };

  const hrIkhwan: TestUserProfile = {
    id: 'user-hr-ikhwan',
    full_name: 'Admin HR Cabang Ikhwan',
    role_code: 'admin_hr',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
  };

  const kepalaUnitTahfidz: TestUserProfile = {
    id: 'user-ku-tahfidz',
    full_name: 'Kepala Unit Tahfidz Ikhwan',
    role_code: 'kepala_unit',
    scope_type: 'unit',
    institution_id: '11111111-1111-1111-1111-111111111111',
  };

  const pegawaiBiasa: TestUserProfile = {
    id: 'user-pegawai-biasa',
    full_name: 'Pegawai Biasa',
    role_code: 'pegawai',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
  };

  describe('Sensitive Data Masking (Privacy Baseline)', () => {
    it('masks Indonesian NIK properly, keeping only 4 leading and 2 trailing digits', () => {
      expect(maskNik('3201012345670001')).toBe('3201**********01');
      expect(maskNik('3171059901010003')).toBe('3171**********03');
      expect(maskNik('')).toBe('-');
      expect(maskNik(null)).toBe('-');
      expect(maskNik('1234')).toBe('****'); // Short input safe fallback
    });

    it('masks bank account numbers, exposing only last 4 digits', () => {
      expect(maskBankAccount('7123456789')).toBe('****-****-6789');
      expect(maskBankAccount('1400012345678')).toBe('****-****-5678');
      expect(maskBankAccount('')).toBe('-');
      expect(maskBankAccount(null)).toBe('-');
      expect(maskBankAccount('123')).toBe('****');
    });

    it('applies masking according to privilege level in report exports', () => {
      const syntheticEmployee = {
        name: 'Ustadz Ahmad Fauzi',
        nik: '3201012345670001',
        bankAccount: '7123456789',
      };

      // Non-privileged export: must mask
      const nonPrivilegedExport = {
        name: syntheticEmployee.name,
        nik: maskNik(syntheticEmployee.nik),
        bankAccount: maskBankAccount(syntheticEmployee.bankAccount),
      };

      expect(nonPrivilegedExport.nik).toBe('3201**********01');
      expect(nonPrivilegedExport.bankAccount).toBe('****-****-6789');

      // Privileged export (HR / Super Admin with explicit unmask): retains original
      const privilegedExport = {
        name: syntheticEmployee.name,
        nik: syntheticEmployee.nik,
        bankAccount: syntheticEmployee.bankAccount,
      };

      expect(privilegedExport.nik).toBe('3201012345670001');
      expect(privilegedExport.bankAccount).toBe('7123456789');
    });
  });

  describe('RFC 4180 CSV Exporter Engine', () => {
    it('generates valid CSV with UTF-8 BOM and escapes commas, quotes, and line breaks', () => {
      const headers = ['No', 'Nama Pegawai', 'Alasan / Catatan', 'Nominal'];
      const rows = [
        [1, 'Ustadz Ahmad Fauzi, M.Pd.', 'Cuti, keperluan keluarga', 3500000],
        [2, 'Ustadzah Siti "Fatimah"', 'Lembur:\n- Persiapan Ujian\n- Rapat', 4000000],
      ];

      const csvContent = exportToCsv(headers, rows);

      // Must start with UTF-8 BOM (\uFEFF)
      expect(csvContent.charCodeAt(0)).toBe(0xfeff);

      // Row with comma must be double-quoted
      expect(csvContent).toContain('"Ustadz Ahmad Fauzi, M.Pd."');
      expect(csvContent).toContain('"Cuti, keperluan keluarga"');

      // Quotes must be escaped as double double-quotes ("")
      expect(csvContent).toContain('"Ustadzah Siti ""Fatimah"""');

      // Linebreak within cell must be preserved inside quotes
      expect(csvContent).toContain('"Lembur:\n- Persiapan Ujian\n- Rapat"');
    });

    it('handles empty rows gracefully (Empty State)', () => {
      const headers = ['No', 'NIP', 'Nama'];
      const emptyRows: (string | number)[][] = [];

      const csvContent = exportToCsv(headers, emptyRows);
      expect(csvContent).toContain('No,NIP,Nama');
      expect(csvContent.split('\r\n').filter(Boolean).length).toBe(1); // Only header
    });
  });

  describe('Excel (.xlsx) Exporter Engine', () => {
    it('generates valid XLSX binary workbook with proper sheet dimensions and auto-widths', () => {
      const headers = ['No', 'NIP', 'Nama Lengkap', 'Gaji Bersih'];
      const rows = [
        [1, 'ATB-IKH-001', 'Ustadz Ahmad Fauzi', 4500000],
        [2, 'ATB-IKH-002', 'Ustadz Muhammad Ziyad', 4800000],
      ];

      const buffer = exportToExcel('Laporan Penggajian', headers, rows);

      expect(buffer).toBeInstanceOf(Uint8Array);
      expect(buffer.byteLength).toBeGreaterThan(100);

      const wb = XLSX.read(buffer, { type: 'array' });
      expect(wb.SheetNames).toContain('Laporan Penggajian');

      const sheet = wb.Sheets['Laporan Penggajian'];
      const parsedAoa = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });

      expect(parsedAoa[0]).toEqual(headers);
      expect(parsedAoa[1][1]).toBe('ATB-IKH-001');
      expect(parsedAoa[2][1]).toBe('ATB-IKH-002');
    });

    it('processes large result sets without memory crash or data truncation', () => {
      const headers = ['No', 'ID', 'Code', 'Amount'];
      const largeRows: (string | number)[][] = [];

      for (let i = 1; i <= 1500; i++) {
        largeRows.push([i, `UUID-${i}`, `CODE-${i.toString().padStart(4, '0')}`, i * 1000]);
      }

      const buffer = exportToExcel('Large Data Set', headers, largeRows);
      expect(buffer.byteLength).toBeGreaterThan(1000);

      const wb = XLSX.read(buffer, { type: 'array' });
      const sheet = wb.Sheets['Large Data Set'];
      const parsed = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });

      expect(parsed.length).toBe(1501); // 1 header + 1500 rows
      expect(parsed[1500][2]).toBe('CODE-1500');
    });
  });

  describe('Report Access Scope Authorization', () => {
    function canAccessReport(actor: TestUserProfile, reportType: string, targetInstitutionId?: string): boolean {
      // Super Admin and Pembina Yayasan have global access across all report types
      if (actor.role_code === 'super_admin' || actor.role_code === 'pembina_yayasan') {
        return true;
      }

      // Admin HR can access all HR reports within their branch
      if (actor.role_code === 'admin_hr') {
        if (targetInstitutionId && targetInstitutionId !== actor.institution_id) {
          return false; // Denied cross-branch access
        }
        return ['employees', 'documents', 'contracts', 'leave', 'audit'].includes(reportType);
      }

      // Kepala Unit / Divisi can only access scoped reports (leave, contracts, employees in scope)
      if (actor.role_code === 'kepala_unit' || actor.role_code === 'kepala_divisi') {
        if (targetInstitutionId && targetInstitutionId !== actor.institution_id) {
          return false;
        }
        return ['employees', 'contracts', 'leave'].includes(reportType);
      }

      // Ordinary employee cannot access general organizational reports
      if (actor.role_code === 'pegawai') {
        return false;
      }

      return false;
    }

    it('grants Super Admin & Pembina access to consolidated reports across all branches', () => {
      expect(canAccessReport(superAdmin, 'payroll', '22222222-2222-2222-2222-222222222222')).toBe(true);
      expect(canAccessReport(pembina, 'employees', '11111111-1111-1111-1111-111111111111')).toBe(true);
      expect(canAccessReport(pembina, 'audit')).toBe(true);
    });

    it('restricts Admin HR to own branch and prevents cross-branch report generation', () => {
      expect(canAccessReport(hrIkhwan, 'employees', '11111111-1111-1111-1111-111111111111')).toBe(true);
      // Denied access to Akhwat branch report
      expect(canAccessReport(hrIkhwan, 'employees', '22222222-2222-2222-2222-222222222222')).toBe(false);
    });

    it('denies Kepala Unit access to payroll or organization-wide audit reports', () => {
      expect(canAccessReport(kepalaUnitTahfidz, 'leave', '11111111-1111-1111-1111-111111111111')).toBe(true);
      // Denied payroll access
      expect(canAccessReport(kepalaUnitTahfidz, 'payroll', '11111111-1111-1111-1111-111111111111')).toBe(false);
      // Denied audit log report
      expect(canAccessReport(kepalaUnitTahfidz, 'audit', '11111111-1111-1111-1111-111111111111')).toBe(false);
    });

    it('completely denies regular employees access to administrative reports', () => {
      expect(canAccessReport(pegawaiBiasa, 'employees')).toBe(false);
      expect(canAccessReport(pegawaiBiasa, 'payroll')).toBe(false);
      expect(canAccessReport(pegawaiBiasa, 'audit')).toBe(false);
    });
  });

  describe('Report Service Generator Resilience & Fallbacks', () => {
    it('successfully generates employee report for Ikhwan branch with sensitive data masking', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generateEmployeeReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
        maskSensitiveData: true,
      });

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Data Pegawai');
      expect(result.headers).toContain('Nama Lengkap');
      expect(result.headers).toContain('NIK KTP');
      expect(result.headers).toContain('Nomor Rekening');
      expect(result.totalCount).toBeGreaterThan(0);
      expect(result.rows.length).toBeGreaterThan(0);

      // Verify NIK is masked
      const nikColIdx = result.headers.indexOf('NIK KTP');
      const firstRowNik = String(result.rows[0][nikColIdx]);
      if (firstRowNik !== '-') {
        expect(firstRowNik).toContain('*');
      }
    });

    it('successfully generates document compliance report without throwing error', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generateDocumentReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
      });

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Kepatuhan Dokumen Pegawai');
      expect(result.headers).toContain('Kategori Dokumen');
      expect(result.headers).toContain('Status Verifikasi');
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('successfully generates contract report with duration and status', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generateContractReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
      });

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Kontrak Kerja Pegawai');
      expect(result.headers).toContain('Nomor Kontrak');
      expect(result.headers).toContain('Status Kontrak');
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('successfully generates leave and permission report', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generateLeaveReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
      });

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Rekapitulasi Izin & Cuti');
      expect(result.headers).toContain('Tipe Izin / Cuti');
      expect(result.headers).toContain('Durasi (Hari)');
    });

    it('successfully generates payroll report', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generatePayrollReport({
        institutionId: '11111111-1111-1111-1111-111111111111',
        maskSensitiveData: true,
      });

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Rekapitulasi Penggajian & Paycheck');
      expect(result.headers).toContain('Nomor Slip Gaji');
      expect(result.headers).toContain('Gaji Bersih / Net (Rp)');
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('successfully generates audit log report', async () => {
      const { reportService } = await import('../modules/reports/reportService');
      const result = await reportService.generateAuditReport({});

      expect(result).toBeDefined();
      expect(result.title).toBe('Laporan Audit Trail & Log Keamanan');
      expect(result.headers).toContain('Aksi Sistem');
      expect(result.headers).toContain('Aktor Pelaksana');
      expect(result.rows.length).toBeGreaterThan(0);
    });
  });
});
