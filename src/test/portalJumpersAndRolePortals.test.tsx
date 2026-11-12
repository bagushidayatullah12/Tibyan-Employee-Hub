import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import {
  canAccessModule,
  getRolePortalInfo,
  MASTER_ADMIN_NAV_SECTIONS,
  getAdminMobileNavForRoles,
} from '../modules/auth/scopeResolver';
import {
  userManagementService,
  ROLE_DISPLAY_NAMES,
  detectRoleFromPosition,
} from '../services/userManagementService';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
import { PortalJumperBanner } from '../components/layout/PortalJumperBanner';
import { AdminPortalJumperPage } from '../pages/admin/AdminPortalJumperPage';
import { ScopeGuard } from '../routes/ScopeGuard';
import type { RoleCode, RoleAssignment, Profile, Institution, AppModule } from '../types/auth';
import type { Employee } from '../types/employee';

const MOCK_INSTITUTION_IKHWAN: Institution = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Ponpes At Tibyan Ikhwan',
  slug: 'ikhwan',
  branch_type: 'ikhwan',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const MOCK_INSTITUTION_AKHWAT: Institution = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Ponpes At Tibyan Akhwat',
  slug: 'akhwat',
  branch_type: 'akhwat',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const ALL_SYSTEM_MODULES: AppModule[] = [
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
  'user_management',
  'portal_jumper',
];

function createMockProfile(email: string, fullName: string): Profile {
  return {
    id: `prof-${email}`,
    auth_user_id: `auth-${email}`,
    institution_id: MOCK_INSTITUTION_IKHWAN.id,
    email,
    full_name: fullName,
    phone: '08123456789',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createMockRole(roleCode: RoleCode, institutionId: string | null = null): RoleAssignment {
  return {
    id: `role-asg-${roleCode}`,
    profile_id: 'prof-test',
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: ROLE_DISPLAY_NAMES[roleCode] || roleCode,
    institution_id: roleCode === 'super_admin' ? null : institutionId,
    scope_type: roleCode === 'super_admin' ? 'global' : 'institution',
    scope_id: institutionId,
    created_at: new Date().toISOString(),
  };
}

describe('Portal Jumpers & Role-Specific Portals Suite', () => {
  beforeEach(() => {
    sessionStorage.clear();
    const adminProfile = createMockProfile('superadmin@tibyan.sch.id', 'Super Admin Utama');
    const adminRoles = [createMockRole('super_admin')];

    useAuthStore.setState({
      profile: adminProfile,
      roles: adminRoles,
      assignedRoles: adminRoles,
      activeRoleCode: 'super_admin',
      activeInstitution: MOCK_INSTITUTION_IKHWAN,
      institutions: [MOCK_INSTITUTION_IKHWAN, MOCK_INSTITUTION_AKHWAT],
      isAuthenticated: true,
      isLoading: false,
      isImpersonating: false,
      originalAdminSession: null,
      impersonatedAccount: null,
    });
  });

  describe('1. Role-Specific Portal Isolation & Menu Filtering', () => {
    it('Super Admin has access to all modules across all portals, including portal_jumper', () => {
      const superAdminRoles = [createMockRole('super_admin')];

      // Verify all system modules are accessible
      for (const mod of ALL_SYSTEM_MODULES) {
        expect(canAccessModule(superAdminRoles, mod)).toBe(true);
      }

      // Verify portal metadata
      const portalInfo = getRolePortalInfo('super_admin');
      expect(portalInfo.portalNameId).toContain('Portal Super Admin');
      expect(portalInfo.badgeId).toContain('Akses Penuh');
    });

    it('Admin Payroll only accesses payroll, reports, announcements and NOT employees, portal_jumper, attendance, contracts', () => {
      const payrollRoles = [createMockRole('admin_payroll', MOCK_INSTITUTION_IKHWAN.id)];

      expect(canAccessModule(payrollRoles, 'payroll_import')).toBe(true);
      expect(canAccessModule(payrollRoles, 'payroll_publish')).toBe(true);
      expect(canAccessModule(payrollRoles, 'paycheck_view')).toBe(true);
      expect(canAccessModule(payrollRoles, 'reports')).toBe(true);
      expect(canAccessModule(payrollRoles, 'announcements')).toBe(true);

      // Disallowed modules (strictly no employees master data for non-HR)
      expect(canAccessModule(payrollRoles, 'employees')).toBe(false);
      expect(canAccessModule(payrollRoles, 'portal_jumper')).toBe(false);
      expect(canAccessModule(payrollRoles, 'attendance')).toBe(false);
      expect(canAccessModule(payrollRoles, 'contracts')).toBe(false);
      expect(canAccessModule(payrollRoles, 'recruitment')).toBe(false);
      expect(canAccessModule(payrollRoles, 'user_management')).toBe(false);
      expect(canAccessModule(payrollRoles, 'audit_logs')).toBe(false);
      expect(canAccessModule(payrollRoles, 'migration')).toBe(false);

      const portalInfo = getRolePortalInfo('admin_payroll');
      expect(portalInfo.portalNameId).toContain('Payroll');
    });

    it('Admin HR accesses HR modules and NOT raw payroll, recruitment, or portal_jumper', () => {
      const hrRoles = [createMockRole('admin_hr', MOCK_INSTITUTION_IKHWAN.id)];

      expect(canAccessModule(hrRoles, 'employees')).toBe(true);
      expect(canAccessModule(hrRoles, 'attendance')).toBe(true);
      expect(canAccessModule(hrRoles, 'contracts')).toBe(true);
      expect(canAccessModule(hrRoles, 'user_management')).toBe(true);
      expect(canAccessModule(hrRoles, 'leave_approval')).toBe(true);

      // Disallowed (recruitment is strictly only on Recruiter / Admin Rekrutmen portal, not Admin HR)
      expect(canAccessModule(hrRoles, 'recruitment')).toBe(false);
      expect(canAccessModule(hrRoles, 'payroll_import')).toBe(false);
      expect(canAccessModule(hrRoles, 'portal_jumper')).toBe(false);

      const portalInfo = getRolePortalInfo('admin_hr');
      expect(portalInfo.portalNameId).toContain('HR & Kepegawaian');
    });

    it('Recruiter accesses recruitment and announcements only', () => {
      const recruiterRoles = [createMockRole('recruiter', MOCK_INSTITUTION_IKHWAN.id)];

      expect(canAccessModule(recruiterRoles, 'recruitment')).toBe(true);
      expect(canAccessModule(recruiterRoles, 'announcements')).toBe(true);
      expect(canAccessModule(recruiterRoles, 'payroll_import')).toBe(false);
      expect(canAccessModule(recruiterRoles, 'contracts')).toBe(false);
      expect(canAccessModule(recruiterRoles, 'user_management')).toBe(false);
      expect(canAccessModule(recruiterRoles, 'portal_jumper')).toBe(false);

      const portalInfo = getRolePortalInfo('recruiter');
      expect(portalInfo.portalNameId).toContain('Portal Rekrutmen');
    });

    it('Regular Pegawai role is restricted to self-service and denied from all administrative modules', () => {
      const pegawaiRoles = [createMockRole('pegawai', MOCK_INSTITUTION_IKHWAN.id)];

      expect(canAccessModule(pegawaiRoles, 'leave_request')).toBe(true);
      expect(canAccessModule(pegawaiRoles, 'documents')).toBe(true);

      // Administrative modules disallowed
      expect(canAccessModule(pegawaiRoles, 'portal_jumper')).toBe(false);
      expect(canAccessModule(pegawaiRoles, 'user_management')).toBe(false);
      expect(canAccessModule(pegawaiRoles, 'payroll_import')).toBe(false);
      expect(canAccessModule(pegawaiRoles, 'audit_logs')).toBe(false);
      expect(canAccessModule(pegawaiRoles, 'migration')).toBe(false);
    });

    it('Master Admin Navigation Sections include Portal Jumpers in Section Sistem & Laporan', () => {
      const section4 = MASTER_ADMIN_NAV_SECTIONS.find((s) => s.titleId === 'Sistem & Laporan');
      expect(section4).toBeDefined();

      const jumperItem = section4?.items.find((item) => item.id === 'portal-jumper');
      expect(jumperItem).toBeDefined();
      expect(jumperItem?.path).toBe('/portal-jumper');
      expect(jumperItem?.requiredModule).toBe('portal_jumper');
    });

    it('Mobile Bottom Nav tailored specifically for different roles', () => {
      const hrNav = getAdminMobileNavForRoles([createMockRole('admin_hr')]);
      const payrollNav = getAdminMobileNavForRoles([createMockRole('admin_payroll')]);
      const recruiterNav = getAdminMobileNavForRoles([createMockRole('recruiter')]);

      // Payroll has Banknote / Payroll item
      expect(payrollNav.some((n) => n.id === 'payroll')).toBe(true);
      expect(payrollNav.some((n) => n.id === 'leave')).toBe(false);

      // HR has leave and documents
      expect(hrNav.some((n) => n.id === 'leave')).toBe(true);
      expect(hrNav.some((n) => n.id === 'documents')).toBe(true);

      // Recruiter has recruitment item
      expect(recruiterNav.some((n) => n.id === 'recruitment')).toBe(true);
    });
  });

  describe('2. Portal Jumpers Impersonation Lifecycle', () => {
    it('Super Admin can jump to an existing UserAccount and switch active role/identity', () => {
      const accounts = userManagementService.getUserAccounts();
      const targetAccount = accounts.find((a) => a.role_code === 'admin_payroll') || accounts[1];

      const success = useAuthStore.getState().jumpToEmployeeOrAccount(targetAccount);
      expect(success).toBe(true);

      const state = useAuthStore.getState();
      expect(state.isImpersonating).toBe(true);
      expect(state.originalAdminSession).not.toBeNull();
      expect(state.originalAdminSession?.profile.email).toBe('superadmin@tibyan.sch.id');

      // Target identity
      expect(state.profile?.full_name).toBe(targetAccount.full_name);
      expect(state.roles[0].role_code).toBe(targetAccount.role_code);
      expect(state.impersonatedAccount?.fullName).toBe(targetAccount.full_name);
      expect(state.impersonatedAccount?.roleCode).toBe(targetAccount.role_code);
    });

    it('Super Admin can jump to any Master Employee without a pre-existing account', () => {
      const employees = getStoredEmployees();
      const accounts = userManagementService.getUserAccounts();
      const targetEmployee =
        employees.find(
          (e) =>
            e.active === true &&
            !accounts.some((a) => a.employee_id === e.id && a.role_code !== 'pegawai') &&
            detectRoleFromPosition(e.primary_assignment?.position?.name) === 'pegawai'
        ) || {
          ...employees[0],
          id: 'test-emp-pure-pegawai',
          active: true,
          full_name: 'Pegawai Mandiri Biasa',
          primary_assignment: {
            id: 'asg-test-pure',
            employee_id: 'test-emp-pure-pegawai',
            institution_id: MOCK_INSTITUTION_IKHWAN.id,
            is_primary: true,
            effective_from: '2026-01-01',
            created_at: new Date().toISOString(),
            position: { id: 'pos-pure-guru', name: 'Guru Pengampu', code: 'GURU' },
          },
        };

      const success = useAuthStore.getState().jumpToEmployeeOrAccount(targetEmployee as Employee);
      expect(success).toBe(true);

      const state = useAuthStore.getState();
      expect(state.isImpersonating).toBe(true);
      expect(state.profile?.full_name).toBe(targetEmployee.full_name);
      expect(state.impersonatedAccount?.employeeCode).toBe(targetEmployee.employee_code);

      // If jumped to regular employee, shell switches to employee view
      expect(state.shellKind).toBe('employee');
    });

    it('RevertToAdmin returns the session cleanly back to original Super Admin', () => {
      const accounts = userManagementService.getUserAccounts();
      const targetAccount = accounts.find((a) => a.role_code === 'admin_hr') || accounts[0];

      // Jump
      useAuthStore.getState().jumpToEmployeeOrAccount(targetAccount);
      expect(useAuthStore.getState().isImpersonating).toBe(true);

      // Revert
      const revertSuccess = useAuthStore.getState().revertToAdmin();
      expect(revertSuccess).toBe(true);

      const state = useAuthStore.getState();
      expect(state.isImpersonating).toBe(false);
      expect(state.originalAdminSession).toBeNull();
      expect(state.impersonatedAccount).toBeNull();
      expect(state.profile?.email).toBe('superadmin@tibyan.sch.id');
      expect(state.roles[0].role_code).toBe('super_admin');
      expect(state.shellKind).toBe('admin');
    });

    it('PortalJumperBanner renders when impersonating and triggers revertToAdmin on button click', () => {
      const targetMeta = {
        fullName: 'Ahmad Dahlan, S.Pd.',
        roleCode: 'admin_payroll' as RoleCode,
        roleName: 'Admin Payroll',
        branchName: 'Ponpes At Tibyan Ikhwan',
        employeeCode: 'TYB-IKH-2022-0050',
      };

      useAuthStore.setState({
        isImpersonating: true,
        impersonatedAccount: targetMeta,
        originalAdminSession: {
          profile: createMockProfile('superadmin@tibyan.sch.id', 'Super Admin Utama'),
          roles: [createMockRole('super_admin')],
          activeInstitution: MOCK_INSTITUTION_IKHWAN,
        },
      });

      render(
        <MemoryRouter>
          <PortalJumperBanner />
        </MemoryRouter>
      );

      const banner = screen.getByTestId('portal-jumper-banner');
      expect(banner).toBeInTheDocument();
      expect(screen.getByText('Portal Jumper Aktif')).toBeInTheDocument();
      expect(screen.getByText('Ahmad Dahlan, S.Pd.')).toBeInTheDocument();
      expect(screen.getByText(/Admin Payroll/)).toBeInTheDocument();

      const returnBtn = screen.getByTestId('portal-jumper-revert-btn');
      expect(returnBtn).toBeInTheDocument();

      fireEvent.click(returnBtn);

      // Sesi harus kembali ke Super Admin
      expect(useAuthStore.getState().isImpersonating).toBe(false);
      expect(useAuthStore.getState().profile?.email).toBe('superadmin@tibyan.sch.id');
    });
  });

  describe('3. AdminPortalJumperPage & Security Protection', () => {
    it('ScopeGuard blocks non-super_admin users from accessing portal_jumper route', () => {
      // Set logged in user as admin_hr (non-super_admin)
      useAuthStore.setState({
        roles: [createMockRole('admin_hr')],
      });

      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="portal_jumper">
            <div>Konten Rahasia Portal Jumper</div>
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.queryByText('Konten Rahasia Portal Jumper')).not.toBeInTheDocument();
      expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
      expect(screen.getByText(/tidak memiliki kewenangan/i)).toBeInTheDocument();
    });

    it('AdminPortalJumperPage lists searchable accounts and provides jump action for Super Admin', () => {
      render(
        <MemoryRouter>
          <AdminPortalJumperPage />
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: /Portal Jumpers/i })).toBeInTheDocument();

      // Search input is present
      const searchInput = screen.getByTestId('portal-jumper-search-input');
      expect(searchInput).toBeInTheDocument();

      // Filter controls exist
      expect(screen.getByText(/Semua Role/i)).toBeInTheDocument();
      expect(screen.getByText(/Semua Cabang/i)).toBeInTheDocument();

      // Cards render jump buttons
      const jumpButtons = screen.getAllByRole('button', { name: /Jump ke|Lompat ke/i });
      expect(jumpButtons.length).toBeGreaterThan(0);

      // Perform jump on the first available jump button
      fireEvent.click(jumpButtons[0]);

      // State should update to impersonating
      expect(useAuthStore.getState().isImpersonating).toBe(true);
      expect(useAuthStore.getState().originalAdminSession).not.toBeNull();
    }, 15000);
  });
});
