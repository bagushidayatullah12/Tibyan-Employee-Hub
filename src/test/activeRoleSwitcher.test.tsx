import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import {
  canSwitchRole,
  getAssignedRoleCodes,
  resolveActiveRoleCode,
  buildRoleLens,
} from '../modules/auth/scopeResolver';
import { DEMO_USERS, DEMO_INSTITUTIONS } from '../modules/auth/demoUsers';
import type { RoleAssignment } from '../types/auth';
import { AdminTopbar } from '../components/layout/AdminTopbar';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AppShell } from '../components/layout/AppShell';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';
import { RoleSwitcher } from '../components/layout/RoleSwitcher';
import { handleNativeBackRequest } from '../utils/overlayBackStack';

// Mock metric services for dashboard views
const { mockEnvelope } = vi.hoisted(() => ({
  mockEnvelope: <T,>(data: T) => ({
    data,
    isRealData: false,
    lastUpdated: '2026-10-22T08:00:00Z',
    hasPartialError: false,
    partialErrors: {},
  }),
}));

vi.mock('../modules/dashboard/services/superAdminMetricService', () => ({
  superAdminMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalInstitutions: 2,
        totalActiveUsers: 140,
        totalEmployees: 140,
        deviceGatewayStatus: 'online',
        onlineDevicesCount: 2,
        totalDevicesCount: 2,
        recentAuditCount: 24,
        databaseHealth: 'healthy',
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/hrMetricService', () => ({
  hrMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalEmployees: 75,
        incompleteDataCount: 2,
        pendingDocumentVerifications: 5,
        expiredDocumentsCount: 1,
        expiringContracts1Month: 2,
        expiringContracts2Months: 4,
        expiringContracts3Months: 6,
        pendingLeaveApprovals: 3,
        resignedThisYear: 1,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/payrollMetricService', () => ({
  payrollMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        activePeriodName: 'Syawwal 1447 H',
        activePeriodCode: '1447-10',
        periodStatus: 'draft',
        totalGross: 620000000,
        totalDeductions: 70000000,
        totalNet: 550000000,
        paychecksCount: 140,
        lockedPaychecksCount: 0,
        reissuedPaychecksCount: 0,
        stagedImportsCount: 2,
      })
    ),
  },
}));

describe('Active Role Switcher (Beralih Peran dalam Satu Akun) Suite', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      institutions: DEMO_INSTITUTIONS,
      activeInstitution: DEMO_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
      originalAdminSession: null,
      isImpersonating: false,
      impersonatedAccount: null,
    });
    useUIStore.setState({ locale: 'id', activeViewMode: 'admin', isSidebarOpen: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  const getDemo = (code: string) => {
    const user = DEMO_USERS.find((u) => u.roleCode === code);
    if (!user) throw new Error(`Demo user ${code} not found`);
    return user;
  };

  it('1. verifies pure resolver functions: canSwitchRole, getAssignedRoleCodes, resolveActiveRoleCode, buildRoleLens', () => {
    const hr = getDemo('admin_hr');
    const payroll = getDemo('admin_payroll');
    const peg = getDemo('pegawai');

    // Single role: cannot switch
    expect(canSwitchRole(hr.roles)).toBe(false);
    expect(getAssignedRoleCodes(hr.roles)).toEqual(['admin_hr']);

    // Multi-role: 3 roles
    const multiRoles: RoleAssignment[] = [
      ...peg.roles,
      ...payroll.roles,
      ...hr.roles,
    ];
    expect(canSwitchRole(multiRoles)).toBe(true);
    // Ordered by hierarchy: admin_hr (3), admin_payroll (4), pegawai (9)
    expect(getAssignedRoleCodes(multiRoles)).toEqual(['admin_hr', 'admin_payroll', 'pegawai']);

    // resolveActiveRoleCode: falls back to highest hierarchy if preferred is invalid or null
    expect(resolveActiveRoleCode(multiRoles, null)).toBe('admin_hr');
    expect(resolveActiveRoleCode(multiRoles, 'super_admin')).toBe('admin_hr'); // Not assigned -> fallback
    expect(resolveActiveRoleCode(multiRoles, 'admin_payroll')).toBe('admin_payroll'); // Assigned -> respected

    // buildRoleLens: strictly isolates assignments to active role only
    const lensPayroll = buildRoleLens(multiRoles, 'admin_payroll');
    expect(lensPayroll).toHaveLength(1);
    expect(lensPayroll[0].role_code).toBe('admin_payroll');

    const lensFallback = buildRoleLens(multiRoles, 'super_admin');
    expect(lensFallback).toHaveLength(1);
    expect(lensFallback[0].role_code).toBe('admin_hr');
  });

  it('2. defaults multi-role account to highest hierarchy role and allows switching active role via store', () => {
    const hr = getDemo('admin_hr');
    const payroll = getDemo('admin_payroll');
    const peg = getDemo('pegawai');
    const assigned: RoleAssignment[] = [...peg.roles, ...payroll.roles, ...hr.roles];

    // Set mock session with 3 roles
    useAuthStore.getState().setMockSession(hr.profile, assigned, DEMO_INSTITUTIONS[0]);

    const state = useAuthStore.getState();
    expect(state.activeRoleCode).toBe('admin_hr');
    expect(state.roles).toHaveLength(1);
    expect(state.roles[0].role_code).toBe('admin_hr');
    expect(state.assignedRoles).toHaveLength(3);
    expect(state.primaryDashboard).toBe('hr');
    expect(state.shellKind).toBe('admin');

    // Switch to Admin Payroll
    const switched = useAuthStore.getState().switchActiveRole('admin_payroll');
    expect(switched).toBe(true);

    const updated = useAuthStore.getState();
    expect(updated.activeRoleCode).toBe('admin_payroll');
    expect(updated.roles[0].role_code).toBe('admin_payroll');
    expect(updated.primaryDashboard).toBe('payroll');
    expect(updated.shellKind).toBe('admin');
    expect(updated.assignedRoles).toHaveLength(3); // Full assigned roles remain intact!

    // Reject switching to role not owned
    const invalidSwitch = useAuthStore.getState().switchActiveRole('super_admin');
    expect(invalidSwitch).toBe(false);
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_payroll');
  });

  it('3. renders RoleSwitcher in AdminTopbar and changes active role via dropdown click', async () => {
    const hr = getDemo('admin_hr');
    const payroll = getDemo('admin_payroll');
    const peg = getDemo('pegawai');
    const assigned: RoleAssignment[] = [...hr.roles, ...payroll.roles, ...peg.roles];

    useAuthStore.getState().setMockSession(hr.profile, assigned, DEMO_INSTITUTIONS[0]);

    render(
      <MemoryRouter>
        <AdminTopbar />
      </MemoryRouter>
    );

    // Initial topbar shows active role "Admin HR" in RoleSwitcher trigger
    const trigger = screen.getByTestId('role-switcher-trigger');
    expect(trigger).toHaveTextContent('Admin HR');

    // Open dropdown
    fireEvent.click(trigger);
    expect(screen.getByTestId('role-switcher-menu')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-admin_hr')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-admin_payroll')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-pegawai')).toBeInTheDocument();

    // Select Admin Payroll
    fireEvent.click(screen.getByTestId('role-switcher-item-admin_payroll'));

    // Trigger updates immediately to "Admin Payroll"
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_payroll');
    expect(screen.getByTestId('role-switcher-trigger')).toHaveTextContent('Admin Payroll');
  });

  it('4. switching to pegawai activates EmployeeShell and preserves switcher to return to admin role', async () => {
    const hr = getDemo('admin_hr');
    const peg = getDemo('pegawai');
    const assigned: RoleAssignment[] = [...hr.roles, ...peg.roles];

    useAuthStore.getState().setMockSession(hr.profile, assigned, DEMO_INSTITUTIONS[0]);

    // Initial state: Admin HR
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_hr');
    expect(useAuthStore.getState().shellKind).toBe('admin');

    // Switch to Pegawai
    useAuthStore.getState().switchActiveRole('pegawai');
    expect(useAuthStore.getState().activeRoleCode).toBe('pegawai');
    expect(useAuthStore.getState().shellKind).toBe('employee');
    expect(useAuthStore.getState().primaryDashboard).toBe('employee');

    render(
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>
    );

    // AppShell must render EmployeeShell (lazy-loaded)
    await screen.findByText('Portal Layanan Mandiri Pegawai', {}, { timeout: 5000 });

    // Employee desktop header provides RoleSwitcher in the exact same position (profile pill) to return to Admin HR
    const employeeSwitcher = screen.getByTestId('role-switcher-trigger');
    expect(employeeSwitcher).toBeInTheDocument();
    expect(employeeSwitcher).toHaveTextContent('Pegawai');

    // Click to switch back to Admin HR
    fireEvent.click(employeeSwitcher);
    fireEvent.click(screen.getByTestId('role-switcher-item-admin_hr'));

    expect(useAuthStore.getState().activeRoleCode).toBe('admin_hr');
    expect(useAuthStore.getState().shellKind).toBe('admin');
  });

  it('5. ignores unauthorized role injected into localStorage and falls back safely to highest assigned role', () => {
    const hr = getDemo('admin_hr');
    const peg = getDemo('pegawai');
    const assigned: RoleAssignment[] = [...hr.roles, ...peg.roles];

    // Attacker tries to elevate privileges by writing super_admin to active role localStorage
    localStorage.setItem(`tibyan_active_role_v1:${hr.profile.id}`, 'super_admin');

    useAuthStore.getState().setMockSession(hr.profile, assigned, DEMO_INSTITUTIONS[0]);

    // System ignores super_admin because it is not in assignedRoles!
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_hr');
    expect(useAuthStore.getState().roles[0].role_code).toBe('admin_hr');
  });

  it('6. does not render interactive dropdown for single-role account (shows static indicator)', () => {
    const hr = getDemo('admin_hr');
    useAuthStore.getState().setMockSession(hr.profile, hr.roles, DEMO_INSTITUTIONS[0]);

    expect(canSwitchRole(hr.roles)).toBe(false);

    render(
      <MemoryRouter>
        <AdminTopbar />
      </MemoryRouter>
    );

    // No dropdown trigger
    expect(screen.queryByTestId('role-switcher-trigger')).not.toBeInTheDocument();
    // Static indicator rendered
    expect(screen.getByTestId('single-role-indicator')).toHaveTextContent('Admin HR');
  });

  it('7. AdminDashboardPage renders single focused active dashboard without redundant chip banner', async () => {
    const hr = getDemo('admin_hr');
    const payroll = getDemo('admin_payroll');
    const assigned: RoleAssignment[] = [...hr.roles, ...payroll.roles];

    useAuthStore.getState().setMockSession(hr.profile, assigned, DEMO_INSTITUTIONS[0]);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    // HR dashboard is rendered as single focused view, redundant banner is removed
    expect(await screen.findByTestId('hr-dashboard', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByTestId('payroll-dashboard')).not.toBeInTheDocument();
    expect(screen.queryByTestId('active-role-lens-banner')).not.toBeInTheDocument();

    // Switching active role via store switches active role cleanly
    act(() => {
      useAuthStore.getState().switchActiveRole('admin_payroll');
    });

    // Role switched to Payroll
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_payroll');
  });

  it('8. Portal Jumper: jumping to an account and reverting restores the original admin session and active role', () => {
    const superAdmin = getDemo('super_admin');
    const hr = getDemo('admin_hr');
    const peg = getDemo('pegawai');
    const multiAssigned: RoleAssignment[] = [...superAdmin.roles, ...peg.roles];

    // Super Admin starts active
    useAuthStore.getState().setMockSession(superAdmin.profile, multiAssigned, DEMO_INSTITUTIONS[0]);
    expect(useAuthStore.getState().activeRoleCode).toBe('super_admin');

    // Super Admin jumps to HR account
    const jumped = useAuthStore.getState().jumpToAccount({
      profile: hr.profile,
      roles: hr.roles,
      activeInstitution: DEMO_INSTITUTIONS[0],
    });
    expect(jumped).toBe(true);
    expect(useAuthStore.getState().isImpersonating).toBe(true);
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_hr');

    // Revert back to Super Admin
    const reverted = useAuthStore.getState().revertToAdmin();
    expect(reverted).toBe(true);
    expect(useAuthStore.getState().isImpersonating).toBe(false);
    expect(useAuthStore.getState().activeRoleCode).toBe('super_admin');
    expect(useAuthStore.getState().assignedRoles).toHaveLength(2);
  });

  it('9. shows all 4 held roles in EmployeeMenuPage (/menu) via unclipped mobile sheet without overflow clipping', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    const hr = getDemo('admin_hr');
    const payroll = getDemo('admin_payroll');
    const recruiter = getDemo('recruiter');
    const peg = getDemo('pegawai');
    const fourRoles: RoleAssignment[] = [
      ...hr.roles,
      ...payroll.roles,
      ...recruiter.roles,
      ...peg.roles,
    ];

    useAuthStore.getState().setMockSession(hr.profile, fourRoles, DEMO_INSTITUTIONS[0]);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <EmployeeMenuPage />
      </MemoryRouter>
    );

    // Preferences card must never trap dropdowns with overflow-hidden
    const prefCard = screen.getByTestId('menu-preferences-card');
    expect(prefCard.className).not.toContain('overflow-hidden');
    expect(screen.getByTestId('menu-active-role-row')).toHaveTextContent(
      '4 peran tersedia di akun ini'
    );

    const trigger = screen.getByTestId('role-switcher-trigger');
    fireEvent.click(trigger);

    const menu = screen.getByTestId('role-switcher-menu');
    expect(menu).toBeInTheDocument();
    expect(menu).toHaveAttribute('data-role-switcher-layout', 'mobile-sheet');
    expect(menu).toHaveTextContent('Pilih 1 dari 4 peran yang dipegang');
    // Portaled outside card container directly into body so all 4 roles remain unclipped
    expect(prefCard.contains(menu)).toBe(false);

    expect(screen.getByTestId('role-switcher-item-admin_hr')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-admin_payroll')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-recruiter')).toBeInTheDocument();
    expect(screen.getByTestId('role-switcher-item-pegawai')).toBeInTheDocument();

    // Selecting the 3rd role (previously cut off) switches active role cleanly
    fireEvent.click(screen.getByTestId('role-switcher-item-recruiter'));
    expect(useAuthStore.getState().activeRoleCode).toBe('recruiter');
    expect(screen.queryByTestId('role-switcher-menu')).not.toBeInTheDocument();
  });

  it('10. renders all 9 roles in desktop portal popover without clipping and closes cleanly on Escape / Android Back', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });

    const allNineCodes = [
      'super_admin',
      'pembina_yayasan',
      'admin_hr',
      'admin_payroll',
      'pimpinan_pesantren',
      'kepala_divisi',
      'kepala_unit',
      'recruiter',
      'pegawai',
    ] as const;

    const allNineAssignments: RoleAssignment[] = allNineCodes.flatMap(
      (code) => getDemo(code).roles
    );
    const hr = getDemo('admin_hr');

    useAuthStore.getState().setMockSession(hr.profile, allNineAssignments, DEMO_INSTITUTIONS[0]);

    render(
      <MemoryRouter>
        <RoleSwitcher variant="topbar" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('role-switcher-trigger'));

    const menu = screen.getByTestId('role-switcher-menu');
    expect(menu).toHaveAttribute('data-role-switcher-layout', 'desktop-popover');
    expect(menu).toHaveTextContent('Pilih 1 dari 9 peran yang dipegang');

    for (const code of allNineCodes) {
      expect(screen.getByTestId(`role-switcher-item-${code}`)).toBeInTheDocument();
    }

    // Pressing native Android back closes the top-most RoleSwitcher overlay
    act(() => {
      const outcome = handleNativeBackRequest();
      expect(outcome).toBe('overlay');
    });
    expect(screen.queryByTestId('role-switcher-menu')).not.toBeInTheDocument();
  });
});
