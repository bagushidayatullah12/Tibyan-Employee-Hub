import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { canAccessModule, getNavigationForRoles } from '../modules/auth/scopeResolver';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { useAuthStore } from '../stores/useAuthStore';
import type { RoleAssignment } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

function makeRole(role_code: RoleAssignment['role_code'], institution_id?: string, scope_type: RoleAssignment['scope_type'] = 'institution', scope_id?: string): RoleAssignment {
  return {
    id: `role-${role_code}`,
    profile_id: 'prof-test',
    role_id: `r-${role_code}`,
    role_code,
    role_name: role_code,
    institution_id: institution_id || (scope_type === 'global' ? null : IKHWAN_ID),
    scope_type,
    scope_id: scope_id || null,
    created_at: new Date().toISOString(),
  };
}

describe('Strict Employee Master Access Control Policy', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. canAccessModule Permissions Matrix for "employees" Module', () => {
    it('Super Admin has global access to employee data', () => {
      const superAdminRoles = [makeRole('super_admin', undefined, 'global')];
      expect(canAccessModule(superAdminRoles, 'employees')).toBe(true);
      expect(canAccessModule(superAdminRoles, 'employees', IKHWAN_ID)).toBe(true);
      expect(canAccessModule(superAdminRoles, 'employees', AKHWAT_ID)).toBe(true);
    });

    it('Admin HR has cross-branch Yayasan access to employee data across Ikhwan and Akhwat', () => {
      const hrIkhwanRoles = [makeRole('admin_hr', IKHWAN_ID)];
      expect(canAccessModule(hrIkhwanRoles, 'employees', IKHWAN_ID)).toBe(true);
      expect(canAccessModule(hrIkhwanRoles, 'employees', AKHWAT_ID)).toBe(true);
      expect(canAccessModule(hrIkhwanRoles, 'tenant_config')).toBe(false);
    });

    it('Kepala Unit is strictly DENIED from viewing employee data overall', () => {
      const kepalaUnitRoles = [makeRole('kepala_unit', IKHWAN_ID, 'unit', 'u-asrama')];
      // When requesting overall employee directory (no unitId supplied)
      expect(canAccessModule(kepalaUnitRoles, 'employees')).toBe(false);
      expect(canAccessModule(kepalaUnitRoles, 'employees', IKHWAN_ID)).toBe(false);

      // Only scoped unit query with matching unitId is permitted
      expect(canAccessModule(kepalaUnitRoles, 'employees', IKHWAN_ID, undefined, 'u-asrama')).toBe(true);
      expect(canAccessModule(kepalaUnitRoles, 'employees', IKHWAN_ID, undefined, 'u-other')).toBe(false);
    });

    it('Kepala Divisi is strictly DENIED from viewing employee data overall', () => {
      const kepalaDivisiRoles = [makeRole('kepala_divisi', IKHWAN_ID, 'division', 'div-akademik')];
      // Overall employee directory
      expect(canAccessModule(kepalaDivisiRoles, 'employees')).toBe(false);
      expect(canAccessModule(kepalaDivisiRoles, 'employees', IKHWAN_ID)).toBe(false);

      // Scoped division query with matching divisionId
      expect(canAccessModule(kepalaDivisiRoles, 'employees', IKHWAN_ID, 'div-akademik')).toBe(true);
      expect(canAccessModule(kepalaDivisiRoles, 'employees', IKHWAN_ID, 'div-sarpras')).toBe(false);
    });

    it('All other roles are strictly DENIED from viewing employee data overall', () => {
      const deniedRoles: RoleAssignment['role_code'][] = [
        'admin_payroll',
        'pembina_yayasan',
        'pimpinan_pesantren',
        'recruiter',
        'pegawai',
      ];

      for (const role of deniedRoles) {
        const roles = [makeRole(role, IKHWAN_ID)];
        expect(canAccessModule(roles, 'employees')).toBe(false);
        expect(canAccessModule(roles, 'employees', IKHWAN_ID)).toBe(false);
      }
    });
  });

  describe('2. Navigation Menu Visibility in Sidebar', () => {
    it('shows "Data Pegawai" in AdminSidebar ONLY for Super Admin and Admin HR', () => {
      // Super Admin
      const saNav = getNavigationForRoles([makeRole('super_admin', undefined, 'global')]);
      const saItems = saNav.flatMap((s) => s.items.map((i) => i.id));
      expect(saItems).toContain('employees');

      // Admin HR
      const hrNav = getNavigationForRoles([makeRole('admin_hr', IKHWAN_ID)]);
      const hrItems = hrNav.flatMap((s) => s.items.map((i) => i.id));
      expect(hrItems).toContain('employees');
    });

    it('hides "Data Pegawai" from AdminSidebar for Kepala Unit, Kepala Divisi, Payroll, Pembina, and Recruiter', () => {
      const rolesToTest: RoleAssignment['role_code'][] = [
        'kepala_unit',
        'kepala_divisi',
        'admin_payroll',
        'pembina_yayasan',
        'pimpinan_pesantren',
        'recruiter',
      ];

      for (const roleCode of rolesToTest) {
        const nav = getNavigationForRoles([makeRole(roleCode, IKHWAN_ID)]);
        const items = nav.flatMap((s) => s.items.map((i) => i.id));
        expect(items, `Role ${roleCode} must NOT see 'employees' in navigation`).not.toContain('employees');
      }
    });
  });

  describe('3. In-Page Barrier in AdminEmployeesPage', () => {
    it('blocks Kepala Unit (e.g. Ustadz Muhammad Rizky) from viewing master employee data with Akses Dibatasi', () => {
      useAuthStore.setState({
        profile: {
          id: 'usr-kepala-unit-1',
          auth_user_id: 'usr-kepala-unit-1',
          email: 'rizky.asrama@attibyan.id',
          full_name: 'Ustadz Muhammad Rizky, Lc.',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          institution_id: IKHWAN_ID,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        roles: [makeRole('kepala_unit', IKHWAN_ID, 'unit', 'u-301')],
        activeInstitution: {
          id: IKHWAN_ID,
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ponpes-at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      // Must show "Akses Dibatasi" security barrier
      expect(screen.getByTestId('scope-guard-denied')).toBeDefined();
      expect(screen.getByText(/Akses Dibatasi/i)).toBeDefined();
      expect(screen.getByText(/Hanya Admin HR dan Super Admin yang berhak melihat data pegawai secara keseluruhan/i)).toBeDefined();

      // Master employee data directory and actions MUST NOT be rendered
      expect(screen.queryByRole('heading', { level: 1, name: /Data Master Pegawai/i })).toBeNull();
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.queryByText(/135 total pegawai/i)).toBeNull();
      expect(screen.queryByText(/Import Excel/i)).toBeNull();
      expect(screen.queryByText(/Tambah Pegawai/i)).toBeNull();
    });

    it('blocks Admin Payroll from viewing master employee data with Akses Dibatasi', () => {
      useAuthStore.setState({
        profile: {
          id: 'usr-payroll-1',
          auth_user_id: 'usr-payroll-1',
          email: 'payroll@attibyan.id',
          full_name: 'Admin Payroll',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          institution_id: IKHWAN_ID,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        roles: [makeRole('admin_payroll', IKHWAN_ID)],
        activeInstitution: {
          id: IKHWAN_ID,
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ponpes-at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      expect(screen.getByTestId('scope-guard-denied')).toBeDefined();
      expect(screen.queryByRole('heading', { level: 1, name: /Data Master Pegawai/i })).toBeNull();
      expect(screen.queryByRole('table')).toBeNull();
    });

    it('grants Super Admin full access to Data Master Pegawai', () => {
      useAuthStore.setState({
        profile: {
          id: 'usr-super-1',
          auth_user_id: 'usr-super-1',
          email: 'superadmin@attibyan.id',
          full_name: 'Dr. H. Muhammad Ilyas, M.A.',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          institution_id: IKHWAN_ID,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        roles: [makeRole('super_admin', undefined, 'global')],
        activeInstitution: {
          id: IKHWAN_ID,
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ponpes-at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      expect(screen.queryByTestId('scope-guard-denied')).toBeNull();
      expect(screen.getByText(/Data Master Pegawai/i)).toBeDefined();
      expect(screen.getByText(/Tambah Pegawai/i)).toBeDefined();
    });

    it('grants Admin HR access to Data Master Pegawai in their branch', () => {
      useAuthStore.setState({
        profile: {
          id: 'usr-hr-1',
          auth_user_id: 'usr-hr-1',
          email: 'hr.ikhwan@attibyan.id',
          full_name: 'Ustadz Ahmad Fauzi (HR)',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          institution_id: IKHWAN_ID,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        roles: [makeRole('admin_hr', IKHWAN_ID)],
        activeInstitution: {
          id: IKHWAN_ID,
          name: 'Ponpes At Tibyan Ikhwan',
          slug: 'ponpes-at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        isAuthenticated: true,
      });

      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      expect(screen.queryByTestId('scope-guard-denied')).toBeNull();
      expect(screen.getByText(/Data Master Pegawai/i)).toBeDefined();
    });
  });
});
