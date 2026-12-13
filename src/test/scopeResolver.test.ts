import { describe, it, expect } from 'vitest';
import {
  isSuperAdmin,
  isPembinaYayasan,
  hasRole,
  canAccessInstitution,
  canAccessEmployeeRecord,
  canAccessModule,
  canMutateRoles,
} from '../modules/auth/scopeResolver';
import type { RoleAssignment, Profile } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

describe('Scope Resolver & Matriks Hak Akses', () => {
  const superAdminRole: RoleAssignment = {
    id: 'ra-1',
    profile_id: 'p-super',
    role_id: 'r-1',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    created_at: new Date().toISOString(),
  };

  const pembinaRole: RoleAssignment = {
    id: 'ra-2',
    profile_id: 'p-pembina',
    role_id: 'r-2',
    role_code: 'pembina_yayasan',
    role_name: 'Pembina Yayasan',
    institution_id: null,
    scope_type: 'global',
    created_at: new Date().toISOString(),
  };

  const hrIkhwanRole: RoleAssignment = {
    id: 'ra-3',
    profile_id: 'p-hr-ikhwan',
    role_id: 'r-3',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  };

  const pegawaiIkhwanRole: RoleAssignment = {
    id: 'ra-4',
    profile_id: 'p-pegawai-1',
    role_id: 'r-4',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  };

  const profilePegawaiIkhwan: Profile = {
    id: 'p-pegawai-1',
    auth_user_id: 'auth-1',
    institution_id: IKHWAN_ID,
    full_name: 'Ustadz Ahmad',
    email: 'ahmad@tibyan.sch.id',
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  describe('isSuperAdmin & isPembinaYayasan', () => {
    it('mengidentifikasi Super Admin dengan benar', () => {
      expect(isSuperAdmin([superAdminRole])).toBe(true);
      expect(isSuperAdmin([hrIkhwanRole])).toBe(false);
      expect(isSuperAdmin([pegawaiIkhwanRole])).toBe(false);
    });

    it('mengidentifikasi Pembina Yayasan dengan benar', () => {
      expect(isPembinaYayasan([pembinaRole])).toBe(true);
      expect(isPembinaYayasan([superAdminRole])).toBe(false);
      expect(isPembinaYayasan([hrIkhwanRole])).toBe(false);
    });

    it('memvalidasi hasRole berdasarkan kode role dan institutionId', () => {
      expect(hasRole([hrIkhwanRole], 'admin_hr', IKHWAN_ID)).toBe(true);
      expect(hasRole([hrIkhwanRole], 'admin_hr', AKHWAT_ID)).toBe(false);
      expect(hasRole([hrIkhwanRole], 'admin_payroll', IKHWAN_ID)).toBe(false);
      // Super admin bypasses all role checks
      expect(hasRole([superAdminRole], 'admin_hr', AKHWAT_ID)).toBe(true);
    });
  });

  describe('Tenant Isolation (canAccessInstitution)', () => {
    it('Super Admin dan Pembina Yayasan dapat mengakses seluruh cabang (Ikhwan & Akhwat)', () => {
      expect(canAccessInstitution([superAdminRole], IKHWAN_ID, IKHWAN_ID)).toBe(true);
      expect(canAccessInstitution([superAdminRole], IKHWAN_ID, AKHWAT_ID)).toBe(true);

      expect(canAccessInstitution([pembinaRole], IKHWAN_ID, IKHWAN_ID)).toBe(true);
      expect(canAccessInstitution([pembinaRole], IKHWAN_ID, AKHWAT_ID)).toBe(true);
    });

    it('Admin HR memiliki akses lintas cabang (Ikhwan & Akhwat) untuk manajemen pegawai dan akun', () => {
      expect(canAccessInstitution([hrIkhwanRole], IKHWAN_ID, IKHWAN_ID)).toBe(true);
      expect(canAccessInstitution([hrIkhwanRole], IKHWAN_ID, AKHWAT_ID)).toBe(true);
    });

    it('Pegawai Ikhwan ditolak mengakses cabang Akhwat', () => {
      expect(canAccessInstitution([pegawaiIkhwanRole], IKHWAN_ID, IKHWAN_ID)).toBe(true);
      expect(canAccessInstitution([pegawaiIkhwanRole], IKHWAN_ID, AKHWAT_ID)).toBe(false);
    });
  });

  describe('Employee Record Access (canAccessEmployeeRecord)', () => {
    it('Pegawai dapat mengakses record miliknya sendiri', () => {
      expect(
        canAccessEmployeeRecord(profilePegawaiIkhwan, [pegawaiIkhwanRole], {
          profileId: 'p-pegawai-1',
          institutionId: IKHWAN_ID,
        })
      ).toBe(true);
    });

    it('Pegawai DITOLAK mengakses record pegawai lain', () => {
      expect(
        canAccessEmployeeRecord(profilePegawaiIkhwan, [pegawaiIkhwanRole], {
          profileId: 'p-pegawai-2',
          institutionId: IKHWAN_ID,
        })
      ).toBe(false);
    });

    it('Admin HR dapat mengakses seluruh pegawai lintas cabang Ikhwan & Akhwat', () => {
      const profileHRIkhwan: Profile = {
        ...profilePegawaiIkhwan,
        id: 'p-hr-ikhwan',
      };

      // Akses pegawai Ikhwan -> Boleh
      expect(
        canAccessEmployeeRecord(profileHRIkhwan, [hrIkhwanRole], {
          profileId: 'p-pegawai-1',
          institutionId: IKHWAN_ID,
        })
      ).toBe(true);

      // Akses pegawai Akhwat -> Boleh (Admin HR Lintas Cabang Yayasan)
      expect(
        canAccessEmployeeRecord(profileHRIkhwan, [hrIkhwanRole], {
          profileId: 'p-pegawai-akhwat',
          institutionId: AKHWAT_ID,
        })
      ).toBe(true);
    });
  });

  describe('Module Level Permissions (canAccessModule)', () => {
    it('Konfigurasi tenant hanya bisa diakses oleh Super Admin', () => {
      expect(canAccessModule([superAdminRole], 'tenant_config')).toBe(true);
      expect(canAccessModule([pembinaRole], 'tenant_config')).toBe(false);
      expect(canAccessModule([hrIkhwanRole], 'tenant_config')).toBe(false);
      expect(canAccessModule([pegawaiIkhwanRole], 'tenant_config')).toBe(false);
    });

    it('Payroll Import hanya boleh untuk Super Admin dan Admin Payroll dalam institusinya', () => {
      const payrollRole: RoleAssignment = {
        id: 'ra-payroll',
        profile_id: 'p-pay',
        role_id: 'r-pay',
        role_code: 'admin_payroll',
        role_name: 'Admin Payroll',
        institution_id: IKHWAN_ID,
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      };

      expect(canAccessModule([superAdminRole], 'payroll_import')).toBe(true);
      expect(canAccessModule([payrollRole], 'payroll_import', IKHWAN_ID)).toBe(true);
      expect(canAccessModule([payrollRole], 'payroll_import', AKHWAT_ID)).toBe(false);
      expect(canAccessModule([hrIkhwanRole], 'payroll_import', IKHWAN_ID)).toBe(false);
    });
  });

  describe('Privilege Escalation Defense (canMutateRoles)', () => {
    it('Hanya Super Admin yang diizinkan memodifikasi atau memberikan role', () => {
      expect(canMutateRoles([superAdminRole])).toBe(true);
      expect(canMutateRoles([pembinaRole])).toBe(false);
      expect(canMutateRoles([hrIkhwanRole])).toBe(false);
      expect(canMutateRoles([pegawaiIkhwanRole])).toBe(false);
    });
  });
});
