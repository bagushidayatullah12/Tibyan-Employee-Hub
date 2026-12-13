import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { render, screen, cleanup, within } from '@testing-library/react';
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
      expect(await screen.findByTestId('super-admin-dashboard', {}, { timeout: 5000 })).toBeInTheDocument();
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

      const hrDashboard = await screen.findByTestId('hr-dashboard', {}, { timeout: 5000 });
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

      const payrollDashboard = await screen.findByTestId('payroll-dashboard', {}, { timeout: 5000 });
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

      const unitDashboard = await screen.findByTestId('unit-dashboard', {}, { timeout: 5000 });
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

      const recruiterDashboard = await screen.findByTestId('recruiter-dashboard', {}, { timeout: 5000 });
      expect(recruiterDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });
  });

  describe('3. AppShell Security Boundary for Pegawai', () => {
    it('renders EmployeeShell for regular pegawai even if activeViewMode is manipulated to "admin"', async () => {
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
      await screen.findByText('Ustadz Ahmad Zaki, S.Pd.I, M.Sos.', {}, { timeout: 5000 });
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

    it('renders single focused dashboard without redundant lens banner and allows switching active role', async () => {
      const hrDemo = getDemoUser('admin_hr');
      const pegDemo = getDemoUser('pegawai');
      const combinedRoles = [...hrDemo.roles, ...pegDemo.roles];

      useAuthStore.getState().setMockSession(hrDemo.profile, combinedRoles, hrDemo.targetInstitution);

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      // Focused HR dashboard is active, redundant banner is removed
      expect(await screen.findByTestId('hr-dashboard', {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.queryByTestId('active-role-lens-banner')).not.toBeInTheDocument();

      // Switch role via store cleanly
      useAuthStore.getState().switchActiveRole('pegawai');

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

        const dashEl = await screen.findByTestId(dashboardTestId, {}, { timeout: 5000 });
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

    it('renders proportional mobile hero banner on HR, Payroll, and Recruiter portals without title collapse or duplicate top chrome', async () => {
      const portals: Array<{
        roleCode: RoleCode;
        dashboardTestId: string;
        expectedTitle: string;
      }> = [
        {
          roleCode: 'admin_hr',
          dashboardTestId: 'hr-dashboard',
          expectedTitle: 'Dashboard Operasional HR',
        },
        {
          roleCode: 'admin_payroll',
          dashboardTestId: 'payroll-dashboard',
          expectedTitle: 'Dashboard Payroll & Paycheck',
        },
        {
          roleCode: 'recruiter',
          dashboardTestId: 'recruiter-dashboard',
          expectedTitle: 'Dashboard Rekrutmen & Pelamar',
        },
      ];

      for (const { roleCode, dashboardTestId, expectedTitle } of portals) {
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

        const dashEl = await screen.findByTestId(dashboardTestId, {}, { timeout: 5000 });
        expect(dashEl).toBeInTheDocument();

        const hero = screen.getByTestId('employee-hero-header');
        expect(hero).toBeInTheDocument();

        // 1. Full title rendered without truncation or character collapse
        const heading = screen.getByRole('heading', { level: 1 });
        expect(heading).toHaveTextContent(expectedTitle);

        // 2. Prayer widget is rendered elongated in surface card, while redundant status widget is omitted on desktop
        expect(screen.queryByTestId('hero-default-widget')).not.toBeInTheDocument();
        const prayerWidget = screen.getByTestId('hero-prayer-widget');
        expect(prayerWidget).toBeInTheDocument();
        expect(prayerWidget.className).toContain('rounded-2xl');
        expect(prayerWidget.className).toContain('w-full');

        // 3. Quick actions rendered with clean dividers and 4 items
        const quickActions = screen.getByTestId('hero-quick-actions');
        expect(quickActions.querySelectorAll('button')).toHaveLength(4);

        cleanup();
      }
    });

    it('replaces Pimpinan Pesantren Hub with Pimpinan Ponpes At Tibyan and omits Yayasan subtitle & branch name in Pimpinan Pesantren hero banner across desktop, mobile, ID, and AR', async () => {
      const pimpinanDemo = getDemoUser('pimpinan_pesantren');
      const kdDemo = getDemoUser('kepala_divisi');
      const originalWidth = window.innerWidth;

      try {
        const cases: Array<{ locale: 'id' | 'ar'; width: number; expectedRoleTitle: string }> = [
          { locale: 'id', width: 1280, expectedRoleTitle: 'Pimpinan Ponpes At Tibyan' },
          { locale: 'id', width: 390, expectedRoleTitle: 'Pimpinan Ponpes At Tibyan' },
          { locale: 'ar', width: 1280, expectedRoleTitle: 'قيادة معهد التبيان' },
          { locale: 'ar', width: 390, expectedRoleTitle: 'قيادة معهد التبيان' },
        ];

        for (const { locale, width, expectedRoleTitle } of cases) {
          Object.defineProperty(window, 'innerWidth', {
            configurable: true,
            writable: true,
            value: width,
          });
          window.dispatchEvent(new Event('resize'));

          useUIStore.setState({ locale, activeViewMode: 'admin' });
          useAuthStore.setState({
            profile: pimpinanDemo.profile,
            roles: pimpinanDemo.roles,
            assignedRoles: pimpinanDemo.roles,
            activeRoleCode: 'pimpinan_pesantren',
            primaryDashboard: getPrimaryDashboard(pimpinanDemo.roles, pimpinanDemo.profile),
            shellKind: 'admin',
            activeInstitution: DEMO_INSTITUTIONS[0],
            institutions: DEMO_INSTITUTIONS,
          });

          render(
            <MemoryRouter>
              <AdminDashboardPage />
            </MemoryRouter>
          );

          const dashEl = await screen.findByTestId('leader-dashboard', {}, { timeout: 5000 });
          expect(dashEl).toBeInTheDocument();

          const hero = screen.getByTestId('employee-hero-header');
          expect(within(hero).getByText(expectedRoleTitle)).toBeInTheDocument();
          expect(within(hero).queryByText(/Pimpinan Pesantren Hub|مركز قيادة المعهد/i)).not.toBeInTheDocument();
          expect(
            within(hero).queryByText(
              /Yayasan Pondok Pesantren At Tibyan|Indikator Kinerja & Monitoring Terpadu|مؤسسة معهد التبيان الإسلامي/i
            )
          ).not.toBeInTheDocument();
          expect(within(hero).queryByText(new RegExp(DEMO_INSTITUTIONS[0].name, 'i'))).not.toBeInTheDocument();
          expect(hero.textContent).not.toMatch(/\|\s*\|/);

          cleanup();
        }

        // Kepala Divisi retains Kepala Divisi Hub and active branch metadata
        Object.defineProperty(window, 'innerWidth', {
          configurable: true,
          writable: true,
          value: 1280,
        });
        window.dispatchEvent(new Event('resize'));
        useUIStore.setState({ locale: 'id', activeViewMode: 'admin' });
        useAuthStore.setState({
          profile: kdDemo.profile,
          roles: kdDemo.roles,
          assignedRoles: kdDemo.roles,
          activeRoleCode: 'kepala_divisi',
          primaryDashboard: getPrimaryDashboard(kdDemo.roles, kdDemo.profile),
          shellKind: 'admin',
          activeInstitution: DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
        });

        render(
          <MemoryRouter>
            <AdminDashboardPage />
          </MemoryRouter>
        );

        await screen.findByTestId('leader-dashboard', {}, { timeout: 5000 });
        const kdHero = screen.getByTestId('employee-hero-header');
        expect(within(kdHero).getByText('Kepala Divisi Hub')).toBeInTheDocument();
        expect(within(kdHero).getByText(DEMO_INSTITUTIONS[0].name)).toBeInTheDocument();
        cleanup();
      } finally {
        Object.defineProperty(window, 'innerWidth', {
          configurable: true,
          writable: true,
          value: originalWidth,
        });
        window.dispatchEvent(new Event('resize'));
        useUIStore.setState({ locale: 'id' });
      }
    });

    it('omits Admin HR Hub, branch name, Yayasan subtitle, and Pusat Laporan widget from Admin HR hero banner on desktop, mobile, ID, and AR', async () => {
      const hrDemo = getDemoUser('admin_hr');
      const originalWidth = window.innerWidth;

      try {
        const cases: Array<{ locale: 'id' | 'ar'; width: number; expectedTitle: string }> = [
          { locale: 'id', width: 1280, expectedTitle: 'Dashboard Operasional HR' },
          { locale: 'id', width: 390, expectedTitle: 'Dashboard Operasional HR' },
          { locale: 'ar', width: 1280, expectedTitle: 'لوحة قيادة الموارد البشرية' },
          { locale: 'ar', width: 390, expectedTitle: 'لوحة قيادة الموارد البشرية' },
        ];

        for (const { locale, width, expectedTitle } of cases) {
          Object.defineProperty(window, 'innerWidth', {
            writable: true,
            configurable: true,
            value: width,
          });

          useUIStore.setState({ locale });
          useAuthStore.setState({
            profile: hrDemo.profile,
            roles: hrDemo.roles,
            assignedRoles: hrDemo.roles,
            activeRoleCode: hrDemo.roleCode,
            primaryDashboard: getPrimaryDashboard(hrDemo.roles, hrDemo.profile),
            shellKind: 'admin',
            activeInstitution: DEMO_INSTITUTIONS[0],
            institutions: DEMO_INSTITUTIONS,
          });

          render(
            <MemoryRouter>
              <AdminDashboardPage />
            </MemoryRouter>
          );

          await screen.findByTestId('hr-dashboard');
          const hero = screen.getByTestId('employee-hero-header');
          expect(hero).toBeInTheDocument();

          // Heading & core interactive elements remain intact
          expect(within(hero).getByRole('heading', { level: 1 })).toHaveTextContent(expectedTitle);
          expect(within(hero).getByTestId('hero-hijri-badge')).toBeInTheDocument();
          expect(within(hero).getByText(hrDemo.profile.full_name)).toBeInTheDocument();
          expect(within(hero).getByTestId('hero-prayer-widget')).toBeInTheDocument();
          const quickStrip = within(hero).getByTestId('hero-quick-actions');
          expect(quickStrip.querySelectorAll('button')).toHaveLength(4);
          if (locale === 'id') {
            expect(within(quickStrip).getByRole('button', { name: 'Data Pegawai' })).toBeInTheDocument();
            expect(within(quickStrip).getByRole('button', { name: 'Approval Cuti' })).toBeInTheDocument();
            expect(within(quickStrip).getByRole('button', { name: 'Kontrak & SK' })).toBeInTheDocument();
            expect(within(quickStrip).getByRole('button', { name: /^Dokumen/i })).toBeInTheDocument();
          } else {
            expect(within(quickStrip).getByRole('button', { name: /الوثائق|وثائق الموظفين/ })).toBeInTheDocument();
          }

          // Requested removals are completely absent in Admin HR hero card
          expect(within(hero).queryByText(/Admin HR Hub|مركز الموارد البشرية/i)).not.toBeInTheDocument();
          expect(within(hero).queryByText(DEMO_INSTITUTIONS[0].name)).not.toBeInTheDocument();
          expect(within(hero).queryByText('Tibyan Employee Hub')).not.toBeInTheDocument();
          expect(
            within(hero).queryByText(
              /Yayasan Pondok Pesantren At Tibyan|Indikator Kinerja & Monitoring Terpadu|مؤسسة معهد التبيان الإسلامي/i
            )
          ).not.toBeInTheDocument();
          expect(
            within(hero).queryByRole('button', { name: /Pusat Laporan|مركز التقارير|التقارير/i })
          ).not.toBeInTheDocument();
          expect(within(hero).queryByText(/Pusat Laporan/i)).not.toBeInTheDocument();

          // No leading stray delimiter before the Hijri date metadata item
          const hijriParent = within(hero).getByTestId('hero-hijri-badge').parentElement;
          expect(hijriParent?.textContent?.trim().startsWith('|')).toBe(false);

          cleanup();
        }
      } finally {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: originalWidth,
        });
        useUIStore.setState({ locale: 'id' });
      }
    });
  });
});


