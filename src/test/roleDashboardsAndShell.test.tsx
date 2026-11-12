import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import {
  getPrimaryDashboard,
  getDashboardsForRoles,
  getShellForRoles,
  isSuperAdmin,
} from '../modules/auth/scopeResolver';
import { DEMO_USERS, DEMO_INSTITUTIONS } from '../modules/auth/demoUsers';
import type { RoleCode } from '../types/auth';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AdminSidebar } from '../components/layout/AdminSidebar';

import { AppShell } from '../components/layout/AppShell';

// Mock modular dashboard metric services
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

vi.mock('../modules/dashboard/services/pembinaMetricService', () => ({
  pembinaMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalEmployees: 140,
        ikhwanCount: 75,
        akhwatCount: 65,
        activeContractsCount: 138,
        expiringContractsCount: 12,
        pendingLeaveApprovals: 4,
        verifiedDocumentsCount: 420,
        pendingDocumentsCount: 15,
        latestPayrollPeriod: 'Syawwal 1447 H',
        totalMonthlyPayrollNet: 550000000,
        recentAuditCount: 24,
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

vi.mock('../modules/dashboard/services/leaderMetricService', () => ({
  leaderMetricService: {
    getLeaderMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        subordinatesCount: 15,
        pendingTeamApprovals: 2,
        onLeaveTodayCount: 1,
        expiringTeamContractsCount: 1,
      })
    ),
    getBranchLeaderMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        branchEmployeesCount: 75,
        pendingBranchApprovals: 3,
        expiringContractsCount: 4,
        attendanceRateToday: 96.5,
        activeShiftsCount: 2,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/unitMetricService', () => ({
  unitMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        unitName: 'Unit Tahfidz',
        unitMembersCount: 8,
        pendingUnitApprovals: 1,
        onLeaveTodayCount: 1,
        presentTodayCount: 7,
        attendanceRateToday: 95.0,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/recruiterMetricService', () => ({
  recruiterMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        activeJobsCount: 3,
        totalApplicationsCount: 18,
        pendingScreeningCount: 6,
        interviewStageCount: 4,
        offeredCount: 2,
        hiredCount: 2,
      })
    ),
  },
}));

// Helper to retrieve demo user fixture by RoleCode
function getDemoUser(code: RoleCode) {
  const user = DEMO_USERS.find((u) => u.roleCode === code);
  if (!user) throw new Error(`Demo user for role ${code} not found in DEMO_USERS`);
  return user;
}

describe('Tahap 3 — Role-Specific Shell, Dashboard, and Home Route Resolution', () => {
  beforeEach(() => {
    useAuthStore.setState({
      profile: null,
      roles: [],
      activeInstitution: null,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
    useUIStore.setState({ activeViewMode: 'admin' });
  });


  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('1. Authoritative Role-to-Dashboard and Role-to-Shell Resolution', () => {
    it('resolves super_admin to AdminShell and super_admin dashboard', () => {
      const demo = getDemoUser('super_admin');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('super_admin');
    });

    it('resolves pembina_yayasan to AdminShell and pembina dashboard', () => {
      const demo = getDemoUser('pembina_yayasan');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('pembina');
    });

    it('resolves admin_hr to AdminShell and hr dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('admin_hr');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('hr');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves admin_payroll to AdminShell and payroll dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('admin_payroll');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('payroll');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves pimpinan_pesantren to AdminShell and leader dashboard', () => {
      const pimpinan = getDemoUser('pimpinan_pesantren');
      expect(getShellForRoles(pimpinan.roles)).toBe('admin');
      expect(getPrimaryDashboard(pimpinan.roles, pimpinan.profile)).toBe('leader');
    });

    it('resolves kepala_divisi to AdminShell and leader dashboard', () => {
      const demo = getDemoUser('kepala_divisi');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('leader');
    });

    it('resolves kepala_unit to AdminShell and unit dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('kepala_unit');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('unit');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves recruiter to AdminShell and recruiter dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('recruiter');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('recruiter');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves pegawai to EmployeeShell and employee dashboard (NEVER Pembina or AdminShell)', () => {
      const demo = getDemoUser('pegawai');
      expect(getShellForRoles(demo.roles)).toBe('employee');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('employee');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });
  });

  describe('2. Perspective Switcher Restriction (Defense-in-Depth)', () => {
    it('isSuperAdmin returns true ONLY for super_admin role', () => {
      expect(isSuperAdmin(getDemoUser('super_admin').roles)).toBe(true);
      expect(isSuperAdmin(getDemoUser('pembina_yayasan').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('admin_hr').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('admin_payroll').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('kepala_divisi').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('kepala_unit').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('recruiter').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('pegawai').roles)).toBe(false);
    });

    it('renders dev perspective switcher when super_admin is logged in', async () => {
      const demo = getDemoUser('super_admin');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'super_admin',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const switcher = await screen.findByTestId('dev-perspective-switcher');
      expect(switcher).toBeInTheDocument();
      expect(screen.getByText('Dev Preview')).toBeInTheDocument();
      expect(screen.getByTestId('super-admin-dashboard')).toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Admin HR', async () => {
      const demo = getDemoUser('admin_hr');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'hr',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const hrDashboard = await screen.findByTestId('hr-dashboard');
      expect(hrDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Admin Payroll', async () => {
      const demo = getDemoUser('admin_payroll');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'payroll',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const payrollDashboard = await screen.findByTestId('payroll-dashboard');
      expect(payrollDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Kepala Unit', async () => {
      const demo = getDemoUser('kepala_unit');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'unit',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const unitDashboard = await screen.findByTestId('unit-dashboard');
      expect(unitDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Recruiter', async () => {
      const demo = getDemoUser('recruiter');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'recruiter',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const recruiterDashboard = await screen.findByTestId('recruiter-dashboard');
      expect(recruiterDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });
  });

  describe('3. AppShell Security Boundary for Pegawai', () => {
    it('renders EmployeeShell for regular pegawai even if activeViewMode is manipulated to "admin"', () => {
      const demo = getDemoUser('pegawai');
      // Malicious attempt: Pegawai UI state is manipulated to activeViewMode = 'admin'
      useUIStore.setState({ activeViewMode: 'admin' });

      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'employee',
        shellKind: 'employee',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      );

      // Must render EmployeeShell navigation, NOT AdminShell sidebar!
      expect(screen.getByText('SUHENDRI, S.Pd.I, M.Sos.')).toBeInTheDocument();
      expect(screen.queryByText('Pusat Laporan')).not.toBeInTheDocument();
      expect(screen.queryByText('Audit Trail')).not.toBeInTheDocument();
    });
  });

  describe('4. Multi-Role Active Lens Resolution and Dashboard Switching', () => {
    it('resolves exact number and hierarchy order of dashboards via getDashboardsForRoles', () => {
      const hrDemo = getDemoUser('admin_hr');
      const pegDemo = getDemoUser('pegawai');
      const payrollDemo = getDemoUser('admin_payroll');
      const recruiterDemo = getDemoUser('recruiter');

      // Single role -> 1 dashboard
      expect(getDashboardsForRoles(hrDemo.roles)).toHaveLength(1);
      expect(getDashboardsForRoles(hrDemo.roles)[0].roleCode).toBe('admin_hr');

      // 2 roles (Admin HR + Pegawai) -> 2 dashboards ordered by hierarchy
      const twoRoles = [...pegDemo.roles, ...hrDemo.roles];
      const twoDashboards = getDashboardsForRoles(twoRoles);
      expect(twoDashboards).toHaveLength(2);
      expect(twoDashboards.map((d) => d.roleCode)).toEqual(['admin_hr', 'pegawai']);

      // 4 roles -> 4 dashboards ordered by hierarchy
      const fourRoles = [
        ...pegDemo.roles,
        ...recruiterDemo.roles,
        ...payrollDemo.roles,
        ...hrDemo.roles,
      ];
      const fourDashboards = getDashboardsForRoles(fourRoles);
      expect(fourDashboards).toHaveLength(4);
      expect(fourDashboards.map((d) => d.roleCode)).toEqual([
        'admin_hr',
        'admin_payroll',
        'recruiter',
        'pegawai',
      ]);
    });

    it('renders single focused dashboard with active role lens banner and allows switching active role', async () => {
      const hrDemo = getDemoUser('admin_hr');
      const pegDemo = getDemoUser('pegawai');
      const combinedRoles = [...hrDemo.roles, ...pegDemo.roles];

      useAuthStore.getState().setMockSession(hrDemo.profile, combinedRoles, hrDemo.targetInstitution);

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      // Active role lens banner indicates current active role
      const banner = await screen.findByTestId('active-role-lens-banner');
      expect(banner).toBeInTheDocument();
      expect(banner).toHaveTextContent('Admin HR');

      // Focused HR dashboard is active
      expect(await screen.findByTestId('hr-dashboard')).toBeInTheDocument();

      // Quick switch button to Pegawai
      const quickPegBtn = screen.getByTestId('quick-role-switch-btn-pegawai');
      expect(quickPegBtn).toBeInTheDocument();
      fireEvent.click(quickPegBtn);

      // Store switched to Pegawai
      expect(useAuthStore.getState().activeRoleCode).toBe('pegawai');
      expect(useAuthStore.getState().shellKind).toBe('employee');
    });

    it('renders clean single NavLink for Dashboard in AdminSidebar without submenu', async () => {
      const hrDemo = getDemoUser('admin_hr');
      const payrollDemo = getDemoUser('admin_payroll');
      const fourRoles = [
        ...hrDemo.roles,
        ...payrollDemo.roles,
      ];

      useAuthStore.getState().setMockSession(hrDemo.profile, fourRoles, hrDemo.targetInstitution);
      useUIStore.setState({ isSidebarOpen: true });

      render(
        <MemoryRouter>
          <AdminSidebar />
        </MemoryRouter>
      );

      // Sidebar has clean single Dashboard item (no count badge and no multi-dashboard submenu)
      expect(screen.queryByTestId('sidebar-dashboard-count-badge')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sidebar-multi-dashboard-menu')).not.toBeInTheDocument();
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
    });
  });

  describe('5. Unified Dashboard HeroHeader Across All Role Portals', () => {
    it('renders HeroHeader with Prayer & Hijriyah widget on super_admin, pembina, hr, payroll, leader, unit, and recruiter portals', async () => {
      const portals: Array<{
        roleCode: RoleCode;
        dashboardTestId: string;
        expectedPortalKind: string;
      }> = [
        {
          roleCode: 'super_admin',
          dashboardTestId: 'super-admin-dashboard',
          expectedPortalKind: 'super_admin',
        },
        {
          roleCode: 'pembina_yayasan',
          dashboardTestId: 'pembina-dashboard',
          expectedPortalKind: 'pembina',
        },
        {
          roleCode: 'admin_hr',
          dashboardTestId: 'hr-dashboard',
          expectedPortalKind: 'hr',
        },
        {
          roleCode: 'admin_payroll',
          dashboardTestId: 'payroll-dashboard',
          expectedPortalKind: 'payroll',
        },
        {
          roleCode: 'kepala_divisi',
          dashboardTestId: 'leader-dashboard',
          expectedPortalKind: 'leader',
        },
        {
          roleCode: 'kepala_unit',
          dashboardTestId: 'unit-dashboard',
          expectedPortalKind: 'unit',
        },
        {
          roleCode: 'recruiter',
          dashboardTestId: 'recruiter-dashboard',
          expectedPortalKind: 'recruiter',
        },
      ];

      for (const { roleCode, dashboardTestId, expectedPortalKind } of portals) {
        const demo = getDemoUser(roleCode);
        useAuthStore.setState({
          profile: demo.profile,
          roles: demo.roles,
          assignedRoles: demo.roles,
          activeRoleCode: demo.roleCode,
          primaryDashboard: getPrimaryDashboard(demo.roles, demo.profile),
          shellKind: 'admin',
          activeInstitution: demo.targetInstitution || DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
        });

        render(
          <MemoryRouter>
            <AdminDashboardPage />
          </MemoryRouter>
        );

        const dashEl = await screen.findByTestId(dashboardTestId);
        expect(dashEl).toBeInTheDocument();

        const hero = screen.getByTestId('employee-hero-header');
        expect(hero).toBeInTheDocument();
        expect(hero).toHaveAttribute('data-portal-kind', expectedPortalKind);
        expect(screen.getByTestId('hero-hijri-badge')).toBeInTheDocument();
        expect(screen.getByTestId('hero-prayer-widget')).toBeInTheDocument();
        expect(screen.getByTestId('hero-quick-actions')).toBeInTheDocument();

        cleanup();
      }
    });
  });
});


