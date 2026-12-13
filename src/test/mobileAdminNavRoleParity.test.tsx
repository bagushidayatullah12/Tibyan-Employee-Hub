import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeMenuPage } from '@/pages/employee/EmployeeMenuPage';
import { ScopeGuard } from '@/routes/ScopeGuard';
import { LeaderDashboardView } from '@/components/dashboard/LeaderDashboardView';
import { PembinaDashboardView } from '@/components/dashboard/PembinaDashboardView';
import { PayrollDashboardView } from '@/components/dashboard/PayrollDashboardView';
import { RecruiterDashboardView } from '@/components/dashboard/RecruiterDashboardView';
import { UnitLeaderDashboardView } from '@/components/dashboard/UnitLeaderDashboardView';
import {
  canAdminRoleOpenPath,
  getAdminMobileNavForRoles,
  getNavigationForRoles,
} from '@/modules/auth/scopeResolver';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { leaderMetricService } from '@/modules/dashboard/services/leaderMetricService';
import { pembinaMetricService } from '@/modules/dashboard/services/pembinaMetricService';
import { payrollMetricService } from '@/modules/dashboard/services/payrollMetricService';
import { recruiterMetricService } from '@/modules/dashboard/services/recruiterMetricService';
import { unitMetricService } from '@/modules/dashboard/services/unitMetricService';
import type { RoleAssignment, RoleCode } from '@/types/auth';

const ALL_ADMIN_ROLE_CODES: RoleCode[] = [
  'super_admin',
  'pembina_yayasan',
  'admin_hr',
  'admin_payroll',
  'pimpinan_pesantren',
  'kepala_divisi',
  'kepala_unit',
  'recruiter',
];

function setupRoleSession(roleCode: RoleCode) {
  const user = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!user) {
    throw new Error(`Demo fixture missing for ${roleCode}`);
  }
  useAuthStore.setState({
    profile: user.profile,
    roles: user.roles,
    assignedRoles: user.roles,
    activeRoleCode: user.roleCode,
    activeInstitution: user.targetInstitution || DEMO_INSTITUTIONS[0],
    institutions: DEMO_INSTITUTIONS,
    shellKind: roleCode === 'pegawai' ? 'employee' : 'admin',
    primaryDashboard:
      roleCode === 'super_admin'
        ? 'super_admin'
        : roleCode === 'pembina_yayasan'
        ? 'pembina'
        : roleCode === 'admin_hr'
        ? 'hr'
        : roleCode === 'admin_payroll'
        ? 'payroll'
        : roleCode === 'pimpinan_pesantren' || roleCode === 'kepala_divisi'
        ? 'leader'
        : roleCode === 'kepala_unit'
        ? 'unit'
        : roleCode === 'recruiter'
        ? 'recruiter'
        : 'employee',
    isAuthenticated: true,
    isDemoSession: true,
    isLoading: false,
  });
  return user;
}

describe('Mobile vs Desktop Admin Navigation RBAC Parity & Kepala Divisi Fix', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ theme: 'light', locale: 'id', activeViewMode: 'admin' });
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it('never shows Data Pegawai (/employees) or Pusat Dokumen (/documents) on mobile bottom nav for Kepala Divisi', () => {
    const kadiv = setupRoleSession('kepala_divisi');

    const desktopPaths = new Set(
      getNavigationForRoles(kadiv.roles, { institutionId: kadiv.targetInstitution?.id })
        .flatMap((s) => s.items)
        .map((i) => i.path)
    );
    const mobileNav = getAdminMobileNavForRoles(kadiv.roles, {
      institutionId: kadiv.targetInstitution?.id,
    });

    expect(desktopPaths.has('/employees')).toBe(false);
    expect(desktopPaths.has('/documents')).toBe(false);

    expect(mobileNav.some((item) => item.path === '/employees')).toBe(false);
    expect(mobileNav.some((item) => item.path === '/documents')).toBe(false);
    expect(mobileNav.map((i) => i.path)).toEqual([
      '/',
      '/leave',
      '/permissions',
      '/performance',
      '/menu',
    ]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminShell />
      </MemoryRouter>
    );

    const bottomNav = screen.getByTestId('admin-bottom-nav');
    expect(within(bottomNav).queryByText('Pegawai')).not.toBeInTheDocument();
    expect(within(bottomNav).queryByText('Dokumen')).not.toBeInTheDocument();
    expect(within(bottomNav).getByText('Dashboard')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Cuti')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Izin')).toBeInTheDocument();
    expect(within(bottomNav).queryByText('Persetujuan Cuti')).not.toBeInTheDocument();
    expect(within(bottomNav).queryByText('Persetujuan Izin')).not.toBeInTheDocument();
    expect(within(bottomNav).getByText('Kinerja')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Lainnya')).toBeInTheDocument();
  });

  it('guarantees ALL 8 admin roles on mobile bottom bar contain zero unauthorized routes and match desktop RBAC parity', () => {
    for (const roleCode of ALL_ADMIN_ROLE_CODES) {
      const user = setupRoleSession(roleCode);
      const instId = user.targetInstitution?.id;
      const desktopPaths = new Set(
        getNavigationForRoles(user.roles, { institutionId: instId })
          .flatMap((s) => s.items)
          .map((i) => i.path)
      );

      const mobileItems = getAdminMobileNavForRoles(user.roles, { institutionId: instId });
      expect(mobileItems.length, `Role ${roleCode} mobile items count`).toBe(5);
      expect(mobileItems[mobileItems.length - 1].path).toBe('/menu');

      for (const item of mobileItems) {
        if (item.path === '/menu' || item.path === '/profile') continue;

        expect(
          canAdminRoleOpenPath(user.roles, item.path, item.requiredModule, instId),
          `Mobile item ${item.path} must be permitted for ${roleCode}`
        ).toBe(true);

        expect(
          desktopPaths.has(item.path),
          `Mobile item ${item.path} for ${roleCode} must align with desktop sidebar paths`
        ).toBe(true);
      }

      if (roleCode !== 'super_admin' && roleCode !== 'admin_hr') {
        expect(
          mobileItems.some((item) => item.path === '/employees'),
          `Non-HR role ${roleCode} must NEVER receive /employees in mobile bottom nav`
        ).toBe(false);
      }

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminShell />
        </MemoryRouter>
      );
      const nav = screen.getByTestId('admin-bottom-nav');
      const renderedLinks = Array.from(nav.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(renderedLinks).toEqual(mobileItems.map((i) => i.path));
      cleanup();
    }
  });

  it('never leaks /employees in default fallback when primary role is unrecognized or unprivileged', () => {
    const unknownAdminFallback: RoleAssignment[] = [
      {
        id: 'role-custom-1',
        profile_id: 'prof-custom-1',
        role_id: 'r-peg',
        role_code: 'pegawai',
        role_name: 'Pegawai',
        institution_id: DEMO_INSTITUTIONS[0].id,
        scope_type: 'unit',
        scope_id: 'u-1',
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const mobile = getAdminMobileNavForRoles(unknownAdminFallback, {
      institutionId: DEMO_INSTITUTIONS[0].id,
    });
    expect(mobile.some((i) => i.path === '/employees')).toBe(false);
    expect(mobile.some((i) => i.path === '/documents')).toBe(false);
  });

  it('routes EmployeeMenuPage (/menu) profile CTA to /profile (never /employees) when in AdminShell for Kepala Divisi', () => {
    setupRoleSession('kepala_divisi');

    const { container } = render(
      <MemoryRouter initialEntries={['/menu']}>
        <EmployeeMenuPage />
      </MemoryRouter>
    );

    const anchors = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(anchors).not.toContain('/employees');
    expect(anchors).not.toContain('/documents');
    expect(anchors).toContain('/profile');
  });

  it('filters unauthorized quick actions out of HeroHeader across Leader, Pembina, Payroll, Recruiter, and Unit dashboards', async () => {
    vi.spyOn(leaderMetricService, 'getLeaderMetrics').mockResolvedValue({
      data: {
        subordinatesCount: 12,
        pendingTeamApprovals: 2,
        onLeaveTodayCount: 1,
        expiringTeamContractsCount: 0,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);
    vi.spyOn(leaderMetricService, 'getBranchLeaderMetrics').mockResolvedValue({
      data: {
        branchEmployeesCount: 40,
        pendingBranchApprovals: 3,
        attendanceRateToday: 96,
        expiringContractsCount: 2,
        activeShiftsCount: 4,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);
    vi.spyOn(pembinaMetricService, 'getMetrics').mockResolvedValue({
      data: {
        totalEmployees: 140,
        ikhwanCount: 70,
        akhwatCount: 70,
        activeContractsCount: 120,
        expiringContractsCount: 3,
        pendingLeaveApprovals: 1,
        verifiedDocumentsCount: 100,
        pendingDocumentsCount: 5,
        latestPayrollPeriod: '1448-06',
        totalMonthlyPayrollNet: 150000000,
        recentAuditCount: 12,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);
    vi.spyOn(payrollMetricService, 'getMetrics').mockResolvedValue({
      data: {
        activePeriodName: 'Jumadil Akhir 1448 H',
        activePeriodCode: '1448-06',
        periodStatus: 'published',
        totalGross: 120000000,
        totalDeductions: 10000000,
        totalNet: 110000000,
        paychecksCount: 140,
        lockedPaychecksCount: 100,
        reissuedPaychecksCount: 0,
        stagedImportsCount: 0,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);
    vi.spyOn(recruiterMetricService, 'getMetrics').mockResolvedValue({
      data: {
        activeJobsCount: 2,
        totalApplicationsCount: 10,
        pendingScreeningCount: 4,
        interviewStageCount: 3,
        offeredCount: 1,
        hiredCount: 1,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);
    vi.spyOn(unitMetricService, 'getMetrics').mockResolvedValue({
      data: {
        unitName: 'Unit Tahfizh Uji',
        unitMembersCount: 8,
        pendingUnitApprovals: 1,
        onLeaveTodayCount: 0,
        presentTodayCount: 8,
        attendanceRateToday: 95,
      },
      isRealData: false,
      lastUpdated: 'Baru saja',
      partialErrors: {},
    } as never);

    // 1. Kepala Divisi
    setupRoleSession('kepala_divisi');
    render(
      <MemoryRouter>
        <LeaderDashboardView />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('hero-quick-actions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Data Pegawai/i })).not.toBeInTheDocument();
    // Contracts card must not act as clickable button for Kepala Divisi
    const contractsHeading = screen.getByText(/Kontrak Berakhir/i).closest('div[class*="rounded-2xl"]');
    expect(contractsHeading).not.toHaveAttribute('role', 'button');
    cleanup();

    // 2. Pembina Yayasan
    setupRoleSession('pembina_yayasan');
    render(
      <MemoryRouter>
        <PembinaDashboardView />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('hero-quick-actions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Master Pegawai/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Struktur/i })).toBeInTheDocument();
    cleanup();

    // 3. Admin Payroll
    setupRoleSession('admin_payroll');
    render(
      <MemoryRouter>
        <PayrollDashboardView />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('hero-quick-actions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Data Pegawai/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rekap Presensi/i })).not.toBeInTheDocument();
    cleanup();

    // 4. Recruiter
    setupRoleSession('recruiter');
    render(
      <MemoryRouter>
        <RecruiterDashboardView />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('hero-quick-actions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Data Pegawai/i })).not.toBeInTheDocument();
    cleanup();

    // 5. Kepala Unit
    setupRoleSession('kepala_unit');
    render(
      <MemoryRouter>
        <UnitLeaderDashboardView />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('hero-quick-actions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approval Izin/i })).not.toBeInTheDocument();
  });

  it('uses high-contrast text-[var(--nx-on-ink)] instead of undefined --nx-text-inverse on ScopeGuard back CTA button', () => {
    act(() => {
      document.documentElement.classList.add('dark');
      setupRoleSession('kepala_divisi');
    });

    render(
      <MemoryRouter>
        <ScopeGuard requiredModule="employees">
          <div>Protected</div>
        </ScopeGuard>
      </MemoryRouter>
    );

    expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
    const backBtn = screen.getByTestId('return-home-button');
    expect(backBtn.className).toContain('bg-[var(--nx-ink)]');
    expect(backBtn.className).toContain('text-[var(--nx-on-ink)]');
    expect(backBtn.className).not.toContain('text-[var(--nx-text-inverse)]');
    expect(backBtn).toHaveTextContent('Kembali ke Dashboard Utama');

    document.documentElement.classList.remove('dark');
  });

  it('replaces Presensi with Persetujuan Izin (/permissions) on Pimpinan Pesantren mobile bottom navbar and shortens labels strictly to Cuti & Izin on mobile while keeping full labels in desktop sidebar & Menu Lainnya', () => {
    const pimpinan = setupRoleSession('pimpinan_pesantren');

    const mobileItems = getAdminMobileNavForRoles(pimpinan.roles, {
      institutionId: pimpinan.targetInstitution?.id,
    });
    expect(mobileItems.map((i) => i.path)).toEqual([
      '/',
      '/leave',
      '/permissions',
      '/reports',
      '/menu',
    ]);
    expect(mobileItems.map((i) => i.labelId)).toEqual([
      'Dashboard',
      'Cuti',
      'Izin',
      'Laporan',
      'Lainnya',
    ]);
    expect(mobileItems.some((i) => i.path === '/attendance')).toBe(false);

    // Indonesian mobile view render
    useUIStore.setState({ locale: 'id', activeViewMode: 'admin', isSidebarOpen: true });
    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminShell />
      </MemoryRouter>
    );

    const bottomNav = screen.getByTestId('admin-bottom-nav');
    expect(within(bottomNav).getByText('Dashboard')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Cuti')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Izin')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Laporan')).toBeInTheDocument();
    expect(within(bottomNav).getByText('Lainnya')).toBeInTheDocument();
    expect(within(bottomNav).queryByText('Presensi')).not.toBeInTheDocument();
    expect(within(bottomNav).queryByText('Persetujuan Cuti')).not.toBeInTheDocument();
    expect(within(bottomNav).queryByText('Persetujuan Izin')).not.toBeInTheDocument();

    // Desktop sidebar retains full Persetujuan Cuti & Persetujuan Izin labels
    const desktopSidebar = screen.getByTestId('admin-sidebar');
    expect(within(desktopSidebar).getByText('Persetujuan Cuti')).toBeInTheDocument();
    expect(within(desktopSidebar).getByText('Persetujuan Izin')).toBeInTheDocument();
    cleanup();

    // Mobile Menu Lainnya (/menu) retains full Persetujuan Cuti & Persetujuan Izin card titles
    render(
      <MemoryRouter initialEntries={['/menu']}>
        <EmployeeMenuPage />
      </MemoryRouter>
    );
    expect(screen.getAllByText('Persetujuan Cuti').length).toBeGreaterThan(0);
    expect(screen.getByText('Persetujuan Izin')).toBeInTheDocument();
    cleanup();

    // Arabic RTL mobile bottom navbar render
    useUIStore.setState({ locale: 'ar', activeViewMode: 'admin' });
    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminShell />
      </MemoryRouter>
    );
    const arBottomNav = screen.getByTestId('admin-bottom-nav');
    expect(within(arBottomNav).getByText('الإجازات')).toBeInTheDocument();
    expect(within(arBottomNav).getByText('الأذونات')).toBeInTheDocument();
    expect(within(arBottomNav).queryByText('البصمة')).not.toBeInTheDocument();
  });
});
