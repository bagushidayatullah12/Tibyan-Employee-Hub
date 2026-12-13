import { describe, it, expect } from 'vitest';
import {
  ROLE_HIERARCHY,
  getEffectiveRoles,
  getPrimaryRole,
  getPrimaryDashboard,
  getShellForRoles,
  getDefaultRouteForRoles,
  getFallbackRouteForRole,
  canAccessModule,
  getNavigationForRoles,
} from '../modules/auth/scopeResolver';
import type { RoleAssignment, RoleCode, AppModule } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';
const DIV_AKADEMIK_ID = 'div-akademik-01';
const DIV_SARPRAS_ID = 'div-sarpras-01';
const UNIT_DINIYAH_ID = 'unit-diniyah-01';

function makeRole(
  code: RoleCode,
  institutionId: string | null = IKHWAN_ID,
  scopeType: 'global' | 'institution' | 'division' | 'unit' = 'institution',
  scopeId: string | null = null
): RoleAssignment {
  return {
    id: `ra-${code}-${Math.random().toString(36).substring(7)}`,
    profile_id: `p-${code}`,
    role_id: `r-${code}`,
    role_code: code,
    role_name: code.replace('_', ' ').toUpperCase(),
    institution_id: institutionId,
    scope_type: scopeType,
    scope_id: scopeId,
    created_at: new Date().toISOString(),
  };
}

describe('Tahap 1: Authorization Model & Role Context', () => {
  const superAdminRole = makeRole('super_admin', null, 'global');
  const pembinaRole = makeRole('pembina_yayasan', null, 'global');
  const adminHrRole = makeRole('admin_hr', IKHWAN_ID, 'institution');
  const adminPayrollRole = makeRole('admin_payroll', IKHWAN_ID, 'institution');
  const pimpinanRole = makeRole('pimpinan_pesantren', IKHWAN_ID, 'institution');
  const kepalaDivisiRole = makeRole('kepala_divisi', IKHWAN_ID, 'division', DIV_AKADEMIK_ID);
  const kepalaUnitRole = makeRole('kepala_unit', IKHWAN_ID, 'unit', UNIT_DINIYAH_ID);
  const recruiterRole = makeRole('recruiter', IKHWAN_ID, 'institution');
  const pegawaiRole = makeRole('pegawai', IKHWAN_ID, 'institution');

  describe('1. Role Hierarchy & Priority Resolution', () => {
    it('memastikan hierarki numerik 9 role terdefinisi dengan tepat', () => {
      expect(ROLE_HIERARCHY.super_admin).toBe(1);
      expect(ROLE_HIERARCHY.pembina_yayasan).toBe(2);
      expect(ROLE_HIERARCHY.admin_hr).toBe(3);
      expect(ROLE_HIERARCHY.admin_payroll).toBe(4);
      expect(ROLE_HIERARCHY.pimpinan_pesantren).toBe(5);
      expect(ROLE_HIERARCHY.kepala_divisi).toBe(6);
      expect(ROLE_HIERARCHY.kepala_unit).toBe(7);
      expect(ROLE_HIERARCHY.recruiter).toBe(8);
      expect(ROLE_HIERARCHY.pegawai).toBe(9);
    });

    it('mengurutkan multi-role berdasarkan prioritas tertinggi dengan getEffectiveRoles()', () => {
      // User memiliki role pegawai dan kepala_unit
      const multiRoles = [pegawaiRole, kepalaUnitRole];
      const sorted = getEffectiveRoles(multiRoles);
      expect(sorted[0].role_code).toBe('kepala_unit');
      expect(sorted[1].role_code).toBe('pegawai');

      // User memiliki role admin_hr, pegawai, dan super_admin
      const adminMulti = [pegawaiRole, adminHrRole, superAdminRole];
      const sortedAdmin = getEffectiveRoles(adminMulti);
      expect(sortedAdmin[0].role_code).toBe('super_admin');
      expect(sortedAdmin[1].role_code).toBe('admin_hr');
      expect(sortedAdmin[2].role_code).toBe('pegawai');
    });

    it('menghasilkan getPrimaryRole yang tepat untuk masing-masing role dan multi-role', () => {
      expect(getPrimaryRole([superAdminRole])).toBe('super_admin');
      expect(getPrimaryRole([pembinaRole])).toBe('pembina_yayasan');
      expect(getPrimaryRole([adminHrRole])).toBe('admin_hr');
      expect(getPrimaryRole([adminPayrollRole])).toBe('admin_payroll');
      expect(getPrimaryRole([pimpinanRole])).toBe('pimpinan_pesantren');
      expect(getPrimaryRole([kepalaDivisiRole])).toBe('kepala_divisi');
      expect(getPrimaryRole([kepalaUnitRole])).toBe('kepala_unit');
      expect(getPrimaryRole([recruiterRole])).toBe('recruiter');
      expect(getPrimaryRole([pegawaiRole])).toBe('pegawai');
      expect(getPrimaryRole([])).toBe('pegawai');

      // Multi-role kombinasi kepala divisi + pegawai
      expect(getPrimaryRole([pegawaiRole, kepalaDivisiRole])).toBe('kepala_divisi');
    });
  });

  describe('2. Primary Dashboard Resolution (getPrimaryDashboard)', () => {
    it('mengalokasikan dashboard yang berbeda untuk setiap peran utama', () => {
      expect(getPrimaryDashboard([superAdminRole])).toBe('super_admin');
      expect(getPrimaryDashboard([pembinaRole])).toBe('pembina');
      expect(getPrimaryDashboard([adminHrRole])).toBe('hr');
      expect(getPrimaryDashboard([adminPayrollRole])).toBe('payroll');
      expect(getPrimaryDashboard([pimpinanRole])).toBe('leader');
      expect(getPrimaryDashboard([kepalaDivisiRole])).toBe('leader');
      expect(getPrimaryDashboard([kepalaUnitRole])).toBe('unit');
      expect(getPrimaryDashboard([recruiterRole])).toBe('recruiter');
      expect(getPrimaryDashboard([pegawaiRole])).toBe('employee');
      expect(getPrimaryDashboard([])).toBe('employee');
    });

    it('memastikan Pegawai biasa tidak pernah memperoleh dashboard pembina atau hr', () => {
      const dashboard = getPrimaryDashboard([pegawaiRole]);
      expect(dashboard).not.toBe('pembina');
      expect(dashboard).not.toBe('hr');
      expect(dashboard).not.toBe('super_admin');
      expect(dashboard).toBe('employee');
    });
  });

  describe('3. Shell Kind Resolution (getShellForRoles)', () => {
    it('mengembalikan EmployeeShell hanya untuk pegawai tanpa peran kepemimpinan/admin', () => {
      expect(getShellForRoles([pegawaiRole])).toBe('employee');
      expect(getShellForRoles([])).toBe('employee');
    });

    it('mengembalikan AdminShell untuk peran administratif dan pimpinan', () => {
      expect(getShellForRoles([superAdminRole])).toBe('admin');
      expect(getShellForRoles([pembinaRole])).toBe('admin');
      expect(getShellForRoles([adminHrRole])).toBe('admin');
      expect(getShellForRoles([adminPayrollRole])).toBe('admin');
      expect(getShellForRoles([pimpinanRole])).toBe('admin');
      expect(getShellForRoles([kepalaDivisiRole])).toBe('admin');
      expect(getShellForRoles([kepalaUnitRole])).toBe('admin');
      expect(getShellForRoles([recruiterRole])).toBe('admin');
    });

    it('mengembalikan AdminShell jika user memiliki peran ganda (kepala unit + pegawai)', () => {
      expect(getShellForRoles([pegawaiRole, kepalaUnitRole])).toBe('admin');
    });
  });

  describe('4. Strict Default-Deny Permission Registry (canAccessModule)', () => {
    it('menolak modul yang tidak terdaftar secara default (Default Deny = false)', () => {
      // @ts-expect-error testing invalid/unregistered module code
      expect(canAccessModule([pegawaiRole], 'non_existent_module')).toBe(false);
      // @ts-expect-error testing invalid module code for admin hr
      expect(canAccessModule([adminHrRole], 'hack_admin_console')).toBe(false);
      // Empty roles must reject everything
      expect(canAccessModule([], 'dashboard')).toBe(false);
      expect(canAccessModule([], 'employees')).toBe(false);
    });

    it('Super Admin memiliki akses penuh ke seluruh modul sistem', () => {
      const allModules: AppModule[] = [
        'dashboard',
        'tenant_config',
        'organization',
        'employees',
        'documents',
        'contracts',
        'leave_request',
        'leave_approval',
        'payroll_import',
        'payroll_publish',
        'paycheck_view',
        'attendance',
        'performance',
        'recruitment',
        'announcements',
        'audit_logs',
        'migration',
        'reports',
        'profile',
      ];
      for (const mod of allModules) {
        expect(canAccessModule([superAdminRole], mod), `Super admin must access ${mod}`).toBe(true);
      }
    });

    it('Pegawai biasa hanya boleh mengakses modul mandiri, bukan modul operasional admin', () => {
      // Boleh
      expect(canAccessModule([pegawaiRole], 'dashboard')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'leave_request')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'paycheck_view')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'documents')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'performance')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'announcements')).toBe(true);
      expect(canAccessModule([pegawaiRole], 'profile')).toBe(true);

      // Ditolak secara mutlak
      expect(canAccessModule([pegawaiRole], 'tenant_config')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'organization')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'employees')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'contracts')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'leave_approval')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'payroll_import')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'payroll_publish')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'attendance')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'recruitment')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'audit_logs')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'migration')).toBe(false);
      expect(canAccessModule([pegawaiRole], 'reports')).toBe(false);
    });

    it('Admin Payroll hanya boleh mengakses modul payroll & laporan terkait, bukan data pegawai master, leave approval atau contracts', () => {
      expect(canAccessModule([adminPayrollRole], 'payroll_import')).toBe(true);
      expect(canAccessModule([adminPayrollRole], 'payroll_publish')).toBe(true);
      expect(canAccessModule([adminPayrollRole], 'paycheck_view')).toBe(true);
      expect(canAccessModule([adminPayrollRole], 'reports')).toBe(true);

      // Data pegawai secara keseluruhan mutlak tidak boleh diakses selain Super Admin & Admin HR
      expect(canAccessModule([adminPayrollRole], 'employees')).toBe(false);
      expect(canAccessModule([adminPayrollRole], 'leave_approval')).toBe(false);
      expect(canAccessModule([adminPayrollRole], 'contracts')).toBe(false);
      expect(canAccessModule([adminPayrollRole], 'recruitment')).toBe(false);
      expect(canAccessModule([adminPayrollRole], 'audit_logs')).toBe(false);
      expect(canAccessModule([adminPayrollRole], 'migration')).toBe(false);
    });

    it('Recruiter hanya boleh mengakses modul rekrutmen & pengumuman', () => {
      expect(canAccessModule([recruiterRole], 'recruitment')).toBe(true);
      expect(canAccessModule([recruiterRole], 'announcements')).toBe(true);
      expect(canAccessModule([recruiterRole], 'dashboard')).toBe(true);

      expect(canAccessModule([recruiterRole], 'payroll_import')).toBe(false);
      expect(canAccessModule([recruiterRole], 'leave_approval')).toBe(false);
      expect(canAccessModule([recruiterRole], 'audit_logs')).toBe(false);
      expect(canAccessModule([recruiterRole], 'migration')).toBe(false);
      expect(canAccessModule([recruiterRole], 'employees')).toBe(false);
    });

    it('Memberikan akses lintas cabang bagi Admin HR sementara role cabang (Payroll) tetap terisolasi per institusi', () => {
      // Admin HR memiliki akses Lintas Cabang Yayasan untuk modul kepegawaian
      expect(canAccessModule([adminHrRole], 'employees', IKHWAN_ID)).toBe(true);
      expect(canAccessModule([adminHrRole], 'employees', AKHWAT_ID)).toBe(true);
      expect(canAccessModule([adminHrRole], 'tenant_config')).toBe(false);

      // Admin Payroll tetap terisolasi ketat pada cabangnya
      expect(canAccessModule([adminPayrollRole], 'payroll_import', IKHWAN_ID)).toBe(true);
      expect(canAccessModule([adminPayrollRole], 'payroll_import', AKHWAT_ID)).toBe(false);
    });

    it('Menerapkan pembatasan scope divisi dan unit', () => {
      // Kepala Divisi Akademik
      expect(
        canAccessModule([kepalaDivisiRole], 'employees', IKHWAN_ID, DIV_AKADEMIK_ID)
      ).toBe(true);
      expect(
        canAccessModule([kepalaDivisiRole], 'employees', IKHWAN_ID, DIV_SARPRAS_ID)
      ).toBe(false);

      // Kepala Unit Diniyah
      expect(
        canAccessModule([kepalaUnitRole], 'employees', IKHWAN_ID, undefined, UNIT_DINIYAH_ID)
      ).toBe(true);
      expect(
        canAccessModule([kepalaUnitRole], 'employees', IKHWAN_ID, undefined, 'unit-lain')
      ).toBe(false);
    });
  });

  describe('5. Role-Based Navigation Generator (getNavigationForRoles)', () => {
    it('menghasilkan 4 section lengkap untuk Super Admin', () => {
      const nav = getNavigationForRoles([superAdminRole]);
      expect(nav.length).toBe(4);
      const allItemPaths = nav.flatMap((s) => s.items.map((i) => i.path));
      expect(allItemPaths).toContain('/');
      expect(allItemPaths).toContain('/employees');
      expect(allItemPaths).toContain('/payroll');
      expect(allItemPaths).toContain('/audit');
      expect(allItemPaths).toContain('/migration');
    });

    it('menyembunyikan menu payroll, presensi, dan migrasi untuk Pembina Yayasan', () => {
      const nav = getNavigationForRoles([pembinaRole]);
      const allItemPaths = nav.flatMap((s) => s.items.map((i) => i.path));
      expect(allItemPaths).toContain('/');
      expect(allItemPaths).toContain('/organization');
      expect(allItemPaths).toContain('/contracts');
      expect(allItemPaths).toContain('/reports');
      expect(allItemPaths).toContain('/audit');

      expect(allItemPaths).not.toContain('/payroll');
      expect(allItemPaths).not.toContain('/attendance');
    });

    it('hanya menampilkan menu payroll, laporan, pengumuman untuk Admin Payroll (tanpa data master pegawai)', () => {
      const nav = getNavigationForRoles([adminPayrollRole]);
      const allItemPaths = nav.flatMap((s) => s.items.map((i) => i.path));
      expect(allItemPaths).toContain('/');
      expect(allItemPaths).not.toContain('/employees');
      expect(allItemPaths).toContain('/payroll');
      expect(allItemPaths).toContain('/reports');
      expect(allItemPaths).toContain('/announcements');

      expect(allItemPaths).not.toContain('/contracts');
      expect(allItemPaths).not.toContain('/recruitment');
      expect(allItemPaths).not.toContain('/audit');
      expect(allItemPaths).not.toContain('/migration');
    });

    it('hanya menampilkan menu rekrutmen dan pengumuman untuk Recruiter', () => {
      const nav = getNavigationForRoles([recruiterRole]);
      const allItemPaths = nav.flatMap((s) => s.items.map((i) => i.path));
      expect(allItemPaths).toContain('/');
      expect(allItemPaths).toContain('/recruitment');
      expect(allItemPaths).toContain('/announcements');

      expect(allItemPaths).not.toContain('/employees');
      expect(allItemPaths).not.toContain('/payroll');
      expect(allItemPaths).not.toContain('/audit');
    });

    it('mengembalikan array kosong untuk Pegawai biasa (karena menggunakan EmployeeShell)', () => {
      const nav = getNavigationForRoles([pegawaiRole]);
      expect(nav).toEqual([]);
    });
  });

  describe('6. Default & Fallback Routes', () => {
    it('mengembalikan default route "/" untuk semua pengguna terotentikasi', () => {
      expect(getDefaultRouteForRoles([superAdminRole])).toBe('/');
      expect(getDefaultRouteForRoles([pegawaiRole])).toBe('/');
      expect(getDefaultRouteForRoles([])).toBe('/login');
    });

    it('mengembalikan fallback route yang aman saat unauthorized access', () => {
      expect(getFallbackRouteForRole([pegawaiRole], '/migration')).toBe('/');
      expect(getFallbackRouteForRole([recruiterRole], '/payroll')).toBe('/');
    });
  });
});
