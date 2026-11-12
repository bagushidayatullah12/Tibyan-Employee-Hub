import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  canConfigureMultiRoles,
  canAccessModule,
  getNavigationForRoles,
} from '../modules/auth/scopeResolver';
import { userManagementService } from '../services/userManagementService';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { RoleAssignment, RoleCode } from '../types/auth';
import type { UserAccount } from '../types/userManagement';

const superAdminRoles: RoleAssignment[] = [
  {
    id: 'ra-super-1',
    profile_id: 'usr-super-1',
    role_id: 'r-super',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    created_at: new Date().toISOString(),
  },
];

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'ra-hr-1',
    profile_id: 'usr-hr-1',
    role_id: 'r-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: '11111111-1111-1111-1111-111111111111',
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  },
];

const employeeRoles: RoleAssignment[] = [
  {
    id: 'ra-emp-1',
    profile_id: 'usr-emp-1',
    role_id: 'r-emp',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: '11111111-1111-1111-1111-111111111111',
    scope_type: 'institution',
    created_at: new Date().toISOString(),
  },
];

describe('Multi-Role (Perangkapan Peran) Security & Authorization', () => {

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('strictly restricts multi-role configuration authority to Super Admin only', () => {
    // Super Admin can configure multi-roles
    expect(canConfigureMultiRoles(superAdminRoles)).toBe(true);

    // Admin HR, Pegawai, etc. CANNOT configure multi-roles
    expect(canConfigureMultiRoles(adminHrRoles)).toBe(false);
    expect(canConfigureMultiRoles(employeeRoles)).toBe(false);
    expect(canConfigureMultiRoles([])).toBe(false);
  });

  it('allows Super Admin to assign multiple roles (e.g. pegawai + admin_hr + admin_payroll + recruiter)', async () => {
    const account = await userManagementService.createUserAccount(
      {
        full_name: 'Ustadz Ahmad Fauzi Multi-Role',
        email: 'ahmad.fauzi@tibyan.sch.id',
        role_code: 'pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
      },
      superAdminRoles
    );

    const multiRoles: RoleCode[] = ['pegawai', 'admin_hr', 'admin_payroll', 'recruiter'];

    const updated = userManagementService.updateUserRoles(
      account.id,
      multiRoles,
      superAdminRoles
    );

    expect(updated.role_codes).toEqual(multiRoles);
    expect(updated.role_code).toBe('pegawai');
    expect(updated.role_name).toContain('Admin HR');
    expect(updated.role_name).toContain('Admin Payroll');
    expect(updated.role_name).toContain('Admin Rekrutmen');

    // Persisted in local storage
    const reloaded = userManagementService.getUserAccounts();
    const found = reloaded.find((a) => a.id === account.id);
    expect(found?.role_codes).toEqual(multiRoles);
  });

  it('rejects multi-role assignment when attempted by non-super admin (Admin HR)', async () => {
    const account = await userManagementService.createUserAccount(
      {
        full_name: 'Ustadz Budi Santoso',
        email: 'budi.santoso@tibyan.sch.id',
        role_code: 'pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
      },
      adminHrRoles
    );

    const multiRoles: RoleCode[] = ['pegawai', 'admin_hr', 'admin_payroll'];

    // Admin HR attempts to assign multi-roles -> must throw security error
    expect(() => {
      userManagementService.updateUserRoles(account.id, multiRoles, adminHrRoles);
    }).toThrow(/Hanya Super Admin yang berwenang mengatur dan mengonfigurasi perangkapan beberapa peran/i);
  });

  it('rejects multi-role creation during createUserAccount when attempted by non-super admin', async () => {
    await expect(
      userManagementService.createUserAccount(
        {
          full_name: 'Calon Pegawai Multi',
          email: 'calon.multi@tibyan.sch.id',
          role_code: 'pegawai',
          role_codes: ['pegawai', 'admin_hr', 'admin_payroll'],
          institution_id: '11111111-1111-1111-1111-111111111111',
        },
        adminHrRoles
      )
    ).rejects.toThrow(/Hanya Super Admin yang berwenang mengonfigurasi perangkapan beberapa peran/i);
  });

  it('grants access to ALL menus from EVERY role held by a multi-role user', () => {
    // Account holding: pegawai + admin_hr + admin_payroll + recruiter
    const userRoleAssignments: RoleAssignment[] = [
      {
        id: 'ra-1',
        profile_id: 'usr-multi-1',
        role_id: 'r-pegawai',
        role_code: 'pegawai',
        role_name: 'Pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
      {
        id: 'ra-2',
        profile_id: 'usr-multi-1',
        role_id: 'r-hr',
        role_code: 'admin_hr',
        role_name: 'Admin HR',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
      {
        id: 'ra-3',
        profile_id: 'usr-multi-1',
        role_id: 'r-payroll',
        role_code: 'admin_payroll',
        role_name: 'Admin Payroll',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
      {
        id: 'ra-4',
        profile_id: 'usr-multi-1',
        role_id: 'r-recruiter',
        role_code: 'recruiter',
        role_name: 'Admin Rekrutmen',
        institution_id: '11111111-1111-1111-1111-111111111111',
        scope_type: 'institution',
        created_at: new Date().toISOString(),
      },
    ];

    const instId = '11111111-1111-1111-1111-111111111111';

    // Verify module permissions across all held roles
    // 1. From admin_hr:
    expect(canAccessModule(userRoleAssignments, 'employees', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'organization', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'documents', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'contracts', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'leave_approval', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'performance', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'attendance', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'user_management', instId)).toBe(true);

    // 2. From admin_payroll:
    expect(canAccessModule(userRoleAssignments, 'payroll_import', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'payroll_publish', instId)).toBe(true);
    expect(canAccessModule(userRoleAssignments, 'paycheck_view', instId)).toBe(true);

    // 3. From recruiter:
    expect(canAccessModule(userRoleAssignments, 'recruitment', instId)).toBe(true);

    // 4. From pegawai:
    expect(canAccessModule(userRoleAssignments, 'leave_request', instId)).toBe(true);

    // 5. Verify navigation items in AdminSidebar contain items from HR, Payroll, and Recruitment
    const sections = getNavigationForRoles(userRoleAssignments, { institutionId: instId });
    const allItemIds = sections.flatMap((s) => s.items.map((i) => i.id));

    // Has HR items
    expect(allItemIds).toContain('employees');
    expect(allItemIds).toContain('organization');
    expect(allItemIds).toContain('documents');
    expect(allItemIds).toContain('contracts');
    expect(allItemIds).toContain('leave');
    expect(allItemIds).toContain('attendance');
    expect(allItemIds).toContain('users');

    // Has Payroll items
    expect(allItemIds).toContain('payroll');

    // Has Recruitment items
    expect(allItemIds).toContain('recruitment');
  });

  it('correctly maps all concurrent roles in useAuthStore when jumping to a multi-role account', () => {
    // Authenticate as Super Admin first so Portal Jumpers is authorized
    useAuthStore.setState({
      profile: {
        id: 'usr-super-1',
        auth_user_id: 'auth-super',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Super Admin Pesantren',
        email: 'superadmin@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: superAdminRoles,
      isAuthenticated: true,
    });

    const multiAccount: UserAccount = {
      id: 'acc-multi-test',
      profile_id: 'prof-multi-test',
      full_name: 'Drs. H. Sulaiman',
      email: 'sulaiman@tibyan.sch.id',
      institution_id: '11111111-1111-1111-1111-111111111111',
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai', 'admin_hr', 'admin_payroll'],
      role_name: 'Pegawai, Admin HR, Admin Payroll',
      status: 'active',
      is_placeholder_email: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    useAuthStore.getState().jumpToEmployeeOrAccount(multiAccount);

    const storeState = useAuthStore.getState();
    expect(storeState.assignedRoles.length).toBe(3);

    const roleCodesInStore = storeState.assignedRoles.map((r) => r.role_code);
    expect(roleCodesInStore).toContain('pegawai');
    expect(roleCodesInStore).toContain('admin_hr');
    expect(roleCodesInStore).toContain('admin_payroll');

    // Active role lens resolves to admin_hr due to role hierarchy
    expect(storeState.activeRoleCode).toBe('admin_hr');
    expect(storeState.roles.map((r) => r.role_code)).toEqual(['admin_hr']);
    expect(storeState.primaryDashboard).toBe('hr');
    expect(storeState.shellKind).toBe('admin');
  });
});

describe('AdminUsersPage Multi-Role UI & Management Interactions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('allows Super Admin to view role badges, open modal, and assign multiple roles to an account', async () => {
    // Set active session as Super Admin
    useAuthStore.setState({
      profile: {
        id: 'usr-super-1',
        auth_user_id: 'auth-super',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Super Admin Pesantren',
        email: 'superadmin@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-super-1',
          profile_id: 'usr-super-1',
          role_id: 'r-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          created_at: new Date().toISOString(),
        },
      ],
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    // Find role management button for first user in table
    const roleButtons = screen.getAllByTitle(/Kelola \/ Konfigurasi Peran Akun/i);
    expect(roleButtons.length).toBeGreaterThan(0);

    // Open modal
    fireEvent.click(roleButtons[0]);

    // Modal opens
    expect(screen.getByText(/Kelola Peran Akun Pengguna/i)).toBeDefined();
    expect(screen.getByText(/Otoritas Super Admin: Perangkapan Peran \(Multi-Role\)/i)).toBeDefined();

    // Super Admin selects additional roles: Admin HR, Admin Payroll, Admin Rekrutmen
    const hrCheckbox = screen.getByLabelText(/Admin HR/i);
    const payrollCheckbox = screen.getByLabelText(/Admin Payroll/i);
    const recruitCheckbox = screen.getByLabelText(/Admin Rekrutmen/i);

    if (!(hrCheckbox as HTMLInputElement).checked) {
      fireEvent.click(hrCheckbox);
    }
    if (!(payrollCheckbox as HTMLInputElement).checked) {
      fireEvent.click(payrollCheckbox);
    }
    if (!(recruitCheckbox as HTMLInputElement).checked) {
      fireEvent.click(recruitCheckbox);
    }

    // Live preview of permitted menus is updated
    expect(screen.getByText(/Hak Akses Menu yang Akan Dimiliki/i)).toBeDefined();

    // Save changes
    const saveRoleBtn = screen.getByRole('button', { name: /Simpan Perubahan Peran/i });
    expect(saveRoleBtn).toBeDefined();
    expect((saveRoleBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(saveRoleBtn);

    // Modal closes and user row now displays multi-role badge
    await waitFor(() => {
      expect(screen.queryByText(/Kelola Peran Akun Pengguna/i)).toBeNull();
      expect(screen.getAllByText(/Merangkap/i).length).toBeGreaterThanOrEqual(1);
    });
  }, 25000);

  it('restricts Admin HR from modifying an account that holds multiple roles', async () => {
    // Create an account that holds multiple roles first
    const multiAccount: UserAccount = {
      id: 'acc-multi-1',
      profile_id: 'prof-multi-1',
      full_name: 'Ustadz Farid Multi Peran',
      email: 'farid.multi@tibyan.sch.id',
      institution_id: '11111111-1111-1111-1111-111111111111',
      branch_name: 'Ponpes At Tibyan Ikhwan',
      role_code: 'pegawai',
      role_codes: ['pegawai', 'admin_hr', 'admin_payroll'],
      role_name: 'Pegawai, Admin HR, Admin Payroll',
      status: 'active',
      is_placeholder_email: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    userManagementService.saveUserAccounts([multiAccount]);

    // Set active session as Admin HR (not Super Admin)
    useAuthStore.setState({
      profile: {
        id: 'usr-hr-1',
        auth_user_id: 'auth-hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Admin HR Biasa',
        email: 'adminhr@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-hr-1',
          profile_id: 'usr-hr-1',
          role_id: 'r-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    // Find role button for Ustadz Farid Multi Peran
    const roleButton = screen.getByTestId('user-table-role-btn-acc-multi-1');
    fireEvent.click(roleButton);

    // Modal opens with restricted notice
    expect(screen.getByText(/Kebijakan Keamanan Peran Yayasan/i)).toBeDefined();
    expect(
      screen.getByText(/Akun ini sedang merangkap beberapa peran sehingga modifikasi peran hanya dapat dilakukan oleh Super Admin/i)
    ).toBeDefined();

    // Save button should be disabled for Admin HR on this multi-role account
    const saveRoleBtn = screen.getByRole('button', { name: /Simpan Perubahan Peran/i }) as HTMLButtonElement;
    expect(saveRoleBtn.disabled).toBe(true);
  });

  it('correctly manages an employee merangkap Super Admin (e.g. Bagus Hidayatullah) and enables full admin shell', async () => {
    // 1. Create or load employee account for Bagus Hidayatullah
    const bagusEmail = 'bagus.hidayatullah.s.pd@tibyan.sch.id';
    const existing = userManagementService.getUserAccounts().find((a) => a.email.toLowerCase() === bagusEmail.toLowerCase());
    const bagusAccount = existing || await userManagementService.createUserAccount(
      {
        full_name: 'BAGUS HIDAYATULLAH, S.Pd.',
        email: bagusEmail,
        employee_id: 'emp-095',
        role_code: 'pegawai',
        institution_id: '11111111-1111-1111-1111-111111111111',
      },
      superAdminRoles
    );

    // 2. Super Admin assigns Super Admin role so Bagus merangkap roles ['pegawai', 'super_admin']
    const updated = userManagementService.updateUserRoles(
      bagusAccount.id,
      ['pegawai', 'super_admin'],
      superAdminRoles
    );

    // Primary role becomes super_admin because super_admin has highest administrative hierarchy
    expect(updated.role_code).toBe('super_admin');
    expect(updated.role_codes).toEqual(['pegawai', 'super_admin']);
    expect(updated.role_name).toContain('Super Admin');
    expect(updated.role_name).toContain('Pegawai');

    // 3. Authenticate Bagus into the application session
    await useAuthStore.getState().login(bagusEmail, 'Attibyan2026');

    const authState = useAuthStore.getState();
    expect(authState.isAuthenticated).toBe(true);
    expect(authState.profile?.email).toBe(bagusEmail);

    // Both roles are actively assigned to session
    const assignedRoleCodes = authState.assignedRoles.map((r) => r.role_code);
    expect(assignedRoleCodes).toContain('super_admin');
    expect(assignedRoleCodes).toContain('pegawai');

    // Active role lens starts at highest hierarchy (super_admin)
    expect(authState.activeRoleCode).toBe('super_admin');
    expect(authState.roles.map((r) => r.role_code)).toEqual(['super_admin']);

    // Primary dashboard and shell kind resolve to Super Admin
    expect(authState.primaryDashboard).toBe('super_admin');
    expect(authState.shellKind).toBe('admin');
    expect(useUIStore.getState().activeViewMode).toBe('admin');

    // Authorized to access all administrative modules
    expect(canAccessModule(authState.roles, 'user_management')).toBe(true);
    expect(canAccessModule(authState.roles, 'employees')).toBe(true);
    expect(canAccessModule(authState.roles, 'payroll_import')).toBe(true);
    expect(canAccessModule(authState.roles, 'audit_logs')).toBe(true);
  });
});
