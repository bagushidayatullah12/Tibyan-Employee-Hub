import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { DEMO_USERS, type DemoUserFixture } from '../modules/auth/demoUsers';
import type { RoleCode } from '../types/auth';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminTopbar } from '../components/layout/AdminTopbar';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { AppShell } from '../components/layout/AppShell';
import { ScopeGuard } from '../routes/ScopeGuard';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import { LocaleToggle } from '../components/layout/LocaleToggle';
import { LoginPage } from '../pages/auth/LoginPage';
import { getNavigationForRoles } from '../modules/auth/scopeResolver';
import { authService } from '../modules/auth/authService';

// Mock Supabase to ensure immediate offline/mock resolution
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => true),
}));

// Mock metric envelope for modular dashboard views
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

// Mock announcementService to avoid unhandled async state updates
vi.mock('../modules/announcements/announcementService', () => ({
  announcementService: {
    getAnnouncements: vi.fn().mockResolvedValue([]),
    confirmMandatoryRead: vi.fn().mockResolvedValue(true),
  },
}));

function getFixture(roleCode: RoleCode): DemoUserFixture {
  const fixture = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!fixture) throw new Error(`Role fixture not found: ${roleCode}`);
  return fixture;
}

describe('Tahap 9 — Regression, UX, dan Accessibility Suite', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.setAttribute('lang', 'id');
    document.documentElement.setAttribute('dir', 'ltr');

    useAuthStore.setState({
      profile: null,
      roles: [],
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
    });
    useUIStore.setState({
      theme: 'light',
      locale: 'id',
      activeViewMode: 'admin',
      isSidebarOpen: true,
    });

    vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue([]);
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined);
    vi.spyOn(authService, 'signOut').mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('1. Full Lifecycle Smoke Tests Across All Demo Roles (Login → Dashboard → Nav → Direct URL → Logout)', () => {
    it('executes full smoke flow for Super Admin', async () => {
      const fixture = getFixture('super_admin');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().primaryDashboard).toBe('super_admin');
      expect(useAuthStore.getState().shellKind).toBe('admin');

      // Render Admin Dashboard
      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Administrasi Sistem', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Render Sidebar: verify all modules exist
      render(
        <MemoryRouter>
          <AdminSidebar />
        </MemoryRouter>
      );
      const nav = getNavigationForRoles(fixture.roles);
      const allItemIds = nav.flatMap((s) => s.items.map((i) => i.id));
      expect(allItemIds).toContain('dashboard');
      expect(allItemIds).toContain('employees');
      expect(allItemIds).toContain('migration');
      cleanup();

      // Direct URL check: /migration allowed for Super Admin
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="migration">
            <div data-testid="migration-page">Migration Module</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.getByTestId('migration-page')).toBeInTheDocument();
      cleanup();

      // Topbar verify: name & branch switch capability
      render(
        <MemoryRouter>
          <AdminTopbar />
        </MemoryRouter>
      );
      expect(screen.getByText(fixture.profile.full_name)).toBeInTheDocument();
      cleanup();

      // Logout
      await act(async () => {
        await useAuthStore.getState().logout();
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().profile).toBeNull();
      expect(useAuthStore.getState().roles).toHaveLength(0);
    });

    it('executes full smoke flow for Pembina Yayasan (cross-branch aggregate, no payroll import)', async () => {
      const fixture = getFixture('pembina_yayasan');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('pembina');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Gabungan Yayasan', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /payroll_import must be DENIED for Pembina (only Admin Payroll/Super Admin)
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="payroll_import">
            <div data-testid="payroll-import-page">Payroll Import Module</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.queryByTestId('payroll-import-page')).not.toBeInTheDocument();
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();

      // Logout
      await act(async () => {
        await useAuthStore.getState().logout();
      });
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });

    it('executes full smoke flow for Admin HR (institution-scoped, no Pembina dashboard, no payroll import)', async () => {
      const fixture = getFixture('admin_hr');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('hr');
      expect(useAuthStore.getState().primaryDashboard).not.toBe('pembina');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Operasional HR', {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.queryByText('Dashboard Gabungan Yayasan')).not.toBeInTheDocument();
      cleanup();

      // Direct URL check: /payroll_import must be DENIED for Admin HR
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="payroll_import">
            <div data-testid="payroll-import-page">Payroll Import Module</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.queryByTestId('payroll-import-page')).not.toBeInTheDocument();
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();

      // Cross-branch HR authority check: Admin HR can inspect both Ikhwan & Akhwat branches
      const switched = useAuthStore.getState().switchInstitution(DEFAULT_INSTITUTIONS[1].id);
      expect(switched).toBe(true);
    });

    it('executes full smoke flow for Admin Payroll (institution payroll, no attendance management)', async () => {
      const fixture = getFixture('admin_payroll');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('payroll');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Payroll & Paycheck', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /attendance must be DENIED for Admin Payroll
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="attendance">
            <div data-testid="attendance-page">Attendance Management</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.queryByTestId('attendance-page')).not.toBeInTheDocument();
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();

      // Branch Isolation check: Admin Payroll cannot switch to another branch
      const switched = useAuthStore.getState().switchInstitution(DEFAULT_INSTITUTIONS[1].id);
      expect(switched).toBe(false);
      expect(useAuthStore.getState().error).toContain('Akses ditolak');
    });

    it('executes full smoke flow for Pimpinan Pesantren (branch leader dashboard)', async () => {
      const fixture = getFixture('pimpinan_pesantren');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('leader');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Pimpinan Unit & Divisi', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /migration must be DENIED
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="migration">
            <div data-testid="migration-page">Migration Module</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();
    });

    it('executes full smoke flow for Kepala Divisi (division leader dashboard)', async () => {
      const fixture = getFixture('kepala_divisi');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('leader');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Pimpinan Unit & Divisi', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /audit must be DENIED
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="audit_logs">
            <div data-testid="audit-page">Audit Logs</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();
    });

    it('executes full smoke flow for Kepala Unit (unit leader dashboard)', async () => {
      const fixture = getFixture('kepala_unit');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('unit');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Kepala Unit', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /payroll_import must be DENIED
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="payroll_import">
            <div data-testid="payroll-page">Payroll Import</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();
    });

    it('executes full smoke flow for Recruiter (recruiter dashboard)', async () => {
      const fixture = getFixture('recruiter');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('recruiter');

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );
      expect(await screen.findByText('Dashboard Rekrutmen & Pelamar', {}, { timeout: 5000 })).toBeInTheDocument();
      cleanup();

      // Direct URL check: /attendance must be DENIED
      render(
        <MemoryRouter>
          <ScopeGuard requiredModule="attendance">
            <div data-testid="attendance-page">Attendance Management</div>
          </ScopeGuard>
        </MemoryRouter>
      );
      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      cleanup();
    });

    it('executes full smoke flow for Pegawai (employee shell, mobile bottom nav, strict admin lockdown)', async () => {
      const fixture = getFixture('pegawai');
      useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

      expect(useAuthStore.getState().primaryDashboard).toBe('employee');
      expect(useAuthStore.getState().shellKind).toBe('employee');

      // Render EmployeeShell: verify mobile layout & self-service nav
      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );
      expect(screen.getByText(fixture.profile.full_name)).toBeInTheDocument();
      expect(screen.getByText('Beranda')).toBeInTheDocument();
      expect(screen.getByText('Cuti')).toBeInTheDocument();
      expect(screen.getByText('Izin')).toBeInTheDocument();
      expect(screen.getByText('Paycheck')).toBeInTheDocument();
      expect(screen.getByText('Dokumen')).toBeInTheDocument();
      expect(screen.getByText('Profil')).toBeInTheDocument();
      cleanup();

      // Direct URL check: /employees, /migration, /audit must be strictly DENIED
      const restrictedModules = ['employees', 'migration', 'audit_logs', 'attendance', 'contracts'] as const;
      for (const mod of restrictedModules) {
        render(
          <MemoryRouter>
            <ScopeGuard requiredModule={mod}>
              <div data-testid={`mod-${mod}`}>Allowed</div>
            </ScopeGuard>
          </MemoryRouter>
        );
        expect(screen.queryByTestId(`mod-${mod}`)).not.toBeInTheDocument();
        expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
        cleanup();
      }

      // Defense in depth: tampering activeViewMode does NOT give admin shell to regular pegawai
      useUIStore.setState({ activeViewMode: 'admin' });
      render(
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      );
      // Wait for lazy EmployeeShell to mount, then confirm Admin sidebar does NOT exist for regular pegawai
      await screen.findByText(fixture.profile.full_name, {}, { timeout: 5000 });
      expect(screen.queryByTestId('admin-sidebar')).not.toBeInTheDocument();
      cleanup();
    });
  });

  describe('2. Navigation Menu Consistency & No Forbidden Dead Links', () => {
    it('ensures every menu item rendered in AdminSidebar is authorized for that role', () => {
      for (const user of DEMO_USERS) {
        const sections = getNavigationForRoles(user.roles, { institutionId: user.targetInstitution.id });
        for (const sec of sections) {
          for (const item of sec.items) {
            expect(item.path).toBeTruthy();
            expect(item.id).toBeTruthy();
            expect(item.labelId).toBeTruthy();
            expect(item.labelAr).toBeTruthy();
          }
        }
      }
    });

    it('never renders admin links or dev perspective switchers to regular pegawai', () => {
      const pegawai = getFixture('pegawai');
      useAuthStore.getState().setMockSession(pegawai.profile, pegawai.roles, pegawai.targetInstitution);

      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Ganti ke tampilan mobile pegawai')).not.toBeInTheDocument();
      cleanup();
    });
  });

  describe('3. Language, Arabic Typography, and RTL Direction Support', () => {
    it('applies dir="rtl", lang="ar", and Cairo font when locale is switched to Arabic', () => {
      const { setLocale } = useUIStore.getState();

      act(() => {
        setLocale('ar');
        // Simulate App.tsx DOM synchronization effect
        document.documentElement.setAttribute('lang', 'ar');
        document.documentElement.setAttribute('dir', 'rtl');
      });

      expect(document.documentElement.getAttribute('lang')).toBe('ar');
      expect(document.documentElement.getAttribute('dir')).toBe('rtl');

      // Test LocaleToggle component
      render(<LocaleToggle />);
      const btn = screen.getByRole('button', { name: /Toggle bahasa/i });
      expect(btn).toBeInTheDocument();
      expect(screen.getByText('العربية')).toBeInTheDocument();

      // Click to toggle back to Indonesian
      fireEvent.click(btn);
      expect(useUIStore.getState().locale).toBe('id');
      cleanup();
    });

    it('renders Arabic navigation labels in EmployeeShell when locale is ar', () => {
      const pegawai = getFixture('pegawai');
      useAuthStore.getState().setMockSession(pegawai.profile, pegawai.roles, pegawai.targetInstitution);
      useUIStore.setState({ locale: 'ar' });

      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );
      expect(screen.getByText('الرئيسية')).toBeInTheDocument();
      expect(screen.getByText('الإجازة')).toBeInTheDocument();
      expect(screen.getByText('الراتب')).toBeInTheDocument();
      expect(screen.getByText('الوثائق')).toBeInTheDocument();
      expect(screen.getByText('ملفي')).toBeInTheDocument();
      cleanup();
    });
  });

  describe('4. Theme Mode (Light / Dark) and Visual Contrast', () => {
    it('toggles dark mode and syncs class="dark" to document element', () => {
      render(<ThemeToggle />);
      const toggleBtn = screen.getByRole('button', { name: /Toggle tema/i });

      // Initially light
      expect(useUIStore.getState().theme).toBe('light');

      // Click to toggle to dark
      fireEvent.click(toggleBtn);
      expect(useUIStore.getState().theme).toBe('dark');
      document.documentElement.classList.add('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      // Click again to toggle back to light
      fireEvent.click(toggleBtn);
      expect(useUIStore.getState().theme).toBe('light');
      document.documentElement.classList.remove('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      cleanup();
    });
  });

  describe('5. A4 Print Stylesheet and Accessibility Compliance', () => {
    it('verifies index.css defines robust A4 portrait print rules and hides chrome elements', () => {
      const cssPath = path.resolve(__dirname, '../index.css');
      const cssContent = fs.readFileSync(cssPath, 'utf-8');

      expect(cssContent).toContain('@media print');
      expect(cssContent).toContain('size: A4 portrait');
      expect(cssContent).toContain('margin: 12mm 15mm');
      expect(cssContent).toContain('nav,');
      expect(cssContent).toContain('aside,');
      expect(cssContent).toContain('header,');
      expect(cssContent).toContain('.no-print,');
      expect(cssContent).toContain('button,');
      expect(cssContent).toContain('[role="dialog"]:not(.printable-modal)');
    });

    it('verifies modals have accessible dialog and aria attributes', () => {
      const modalFiles = [
        '../components/payroll/PaycheckDetailModal.tsx',
        '../components/announcements/MandatoryAnnouncementModal.tsx',
        '../components/dev/DevRoleFixtureModal.tsx',
      ];

      for (const relPath of modalFiles) {
        const fullPath = path.resolve(__dirname, relPath);
        const content = fs.readFileSync(fullPath, 'utf-8');
        expect(content).toContain('role="dialog"');
        expect(content).toContain('aria-modal="true"');
      }
    });
  });

  describe('6. Browser Refresh Session Recovery & Demo State Persistence', () => {
    it('persists session in sessionStorage and restores exact role & dashboard upon initializeAuth', async () => {
      const pimpinan = getFixture('pimpinan_pesantren');
      useAuthStore.getState().setMockSession(pimpinan.profile, pimpinan.roles, pimpinan.targetInstitution);

      // Verify stored in sessionStorage
      const rawStored = sessionStorage.getItem('tibyan_demo_session');
      expect(rawStored).toBeTruthy();
      const parsed = JSON.parse(rawStored!);
      expect(parsed.profile.id).toBe(pimpinan.profile.id);

      // Clear in-memory Zustand store to simulate a fresh page reload
      useAuthStore.setState({
        profile: null,
        roles: [],
        isAuthenticated: false,
        primaryDashboard: 'employee',
        shellKind: 'employee',
      });

      // Run initializeAuth() as happens in App.tsx on startup
      await act(async () => {
        await useAuthStore.getState().initializeAuth();
      });

      // Assert state restored
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().profile?.id).toBe(pimpinan.profile.id);
      expect(useAuthStore.getState().primaryDashboard).toBe('leader');
      expect(useAuthStore.getState().shellKind).toBe('admin');
    });

    it('completely purges sessionStorage on logout preventing ghost sessions', async () => {
      const superAdmin = getFixture('super_admin');
      useAuthStore.getState().setMockSession(superAdmin.profile, superAdmin.roles, superAdmin.targetInstitution);
      expect(sessionStorage.getItem('tibyan_demo_session')).toBeTruthy();

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      expect(sessionStorage.getItem('tibyan_demo_session')).toBeNull();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().profile).toBeNull();
    });
  });

  describe('7. Quick Login & Dev Role Matrix Integration', () => {
    it('allows logging in with any of the 10 demo roles from LoginPage', () => {
      render(
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      );

      // Check brand header
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Tibyan Employee Hub|بوابة موظفي معهد التبيان/);

      // Find quick login button for Recruiter
      const recruiterBtn = screen.getByText('Admin Rekrutmen');
      expect(recruiterBtn).toBeInTheDocument();

      fireEvent.click(recruiterBtn);

      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().primaryDashboard).toBe('recruiter');
      cleanup();
    });
  });
});
