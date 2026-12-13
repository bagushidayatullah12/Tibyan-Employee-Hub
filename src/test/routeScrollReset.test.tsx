import fs from 'node:fs';
import path from 'node:path';
import { lazy, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { AdminEmployeesPage } from '@/pages/admin/AdminEmployeesPage';
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage';
import { LazyRouteSuspense } from '@/routes/RouteScrollReset';
import { saveStoredEmployees } from '@/modules/employees/initialEmployees';
import { userManagementService } from '@/services/userManagementService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import {
  installManualScrollRestoration,
  resetViewportScrollToTop,
  scheduleRouteScrollReset,
} from '@/utils/scrollReset';
import type { RoleAssignment, Profile } from '@/types/auth';
import type { Employee } from '@/types/employee';
import type { UserAccount } from '@/types/userManagement';

const INST_ID = '11111111-1111-1111-1111-111111111111';

const SYNTH_PROFILE: Profile = {
  id: 'prof-scroll-test-1',
  auth_user_id: 'auth-scroll-test-1',
  employee_id: 'emp-scroll-test-1',
  institution_id: INST_ID,
  full_name: 'Pengguna Uji Scroll',
  email: 'scroll.test@attibyan.invalid',
  avatar_url: null,
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const ADMIN_ROLE: RoleAssignment[] = [
  {
    id: 'ra-scroll-admin',
    profile_id: SYNTH_PROFILE.id,
    role_id: 'role-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: INST_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

const EMPLOYEE_ROLE: RoleAssignment[] = [
  {
    id: 'ra-scroll-emp',
    profile_id: SYNTH_PROFILE.id,
    role_id: 'role-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: INST_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

describe('Menu & Route Navigation Scroll-to-Top Remediation', () => {
  const originalScrollTo = window.scrollTo;
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      profile: SYNTH_PROFILE,
      roles: ADMIN_ROLE,
      assignedRoles: ADMIN_ROLE,
      activeRoleCode: 'admin_hr',
      activeInstitution: {
        id: INST_ID,
        name: 'Ponpes At Tibyan Uji',
        slug: 'ponpes-at-tibyan-uji',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      institutions: [],
      shellKind: 'admin',
      primaryDashboard: 'hr',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
      isImpersonating: false,
      impersonatedAccount: null,
      originalAdminSession: null,
    });
    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'admin',
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.scrollTo = originalScrollTo;
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
  });

  it('resetViewportScrollToTop and scheduleRouteScrollReset zero window, documentElement, body, and #main-content immediately and post-frame', () => {
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    document.documentElement.scrollTop = 980;
    document.body.scrollTop = 440;

    const mainEl = document.createElement('main');
    mainEl.id = 'main-content';
    mainEl.setAttribute('data-nx-scroll-container', 'main');
    mainEl.scrollTop = 1420;
    document.body.appendChild(mainEl);

    const extraContainer = document.createElement('div');
    extraContainer.setAttribute('data-nx-scroll-container', 'main');
    extraContainer.scrollTop = 650;
    document.body.appendChild(extraContainer);

    resetViewportScrollToTop();

    expect(document.documentElement.scrollTop).toBe(0);
    expect(document.body.scrollTop).toBe(0);
    expect(mainEl.scrollTop).toBe(0);
    expect(extraContainer.scrollTop).toBe(0);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });

    // Simulate delayed layout drift before requestAnimationFrame fires
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    mainEl.scrollTop = 320;
    const cancel = scheduleRouteScrollReset();
    expect(mainEl.scrollTop).toBe(0);

    mainEl.scrollTop = 180;
    rafCallbacks.forEach((cb) => cb(16));
    expect(mainEl.scrollTop).toBe(0);

    cancel();
    document.body.removeChild(mainEl);
    document.body.removeChild(extraContainer);
  });

  it('sets history.scrollRestoration to manual cleanly', () => {
    installManualScrollRestoration();
    if ('scrollRestoration' in window.history) {
      expect(window.history.scrollRestoration).toBe('manual');
    }
  });

  it('AdminShell resets #main-content scrollTop to 0 when navigating between menus via sidebar or bottom nav (and when re-clicking active menu)', () => {
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    render(
      <MemoryRouter initialEntries={['/employees']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route path="/" element={<div data-testid="page-home">Dashboard Atas</div>} />
            <Route path="/employees" element={<div data-testid="page-employees">Data Pegawai</div>} />
            <Route path="/leave" element={<div data-testid="page-leave">Persetujuan Cuti</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const mainEl = document.getElementById('main-content') as HTMLElement;
    expect(mainEl).toBeTruthy();
    expect(mainEl.getAttribute('data-nx-scroll-container')).toBe('main');

    // User scrolls down deeply inside /employees
    mainEl.scrollTop = 1650;
    expect(mainEl.scrollTop).toBe(1650);

    // Open Cuti accordion for Admin HR, then click Persetujuan Cuti in sidebar -> must reset mainEl.scrollTop to 0 immediately
    const leaveAccordion = screen.queryByTestId('nav-accordion-leave');
    if (leaveAccordion) {
      fireEvent.click(leaveAccordion);
    }
    const leaveLinks = screen.getAllByRole('link', { name: /Persetujuan Cuti/i });
    expect(leaveLinks.length).toBeGreaterThan(0);
    fireEvent.click(leaveLinks[0]);

    expect(screen.getByTestId('page-leave')).toBeInTheDocument();
    expect(mainEl.scrollTop).toBe(0);

    // User scrolls down inside /leave and re-clicks active menu link -> snaps back to top
    mainEl.scrollTop = 890;
    fireEvent.click(leaveLinks[0]);
    expect(mainEl.scrollTop).toBe(0);
  });

  it('EmployeeShell resets both mobile window/document scroll and desktop #main-content scroll across menu switches', () => {
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    useAuthStore.setState({
      roles: EMPLOYEE_ROLE,
      assignedRoles: EMPLOYEE_ROLE,
      activeRoleCode: 'pegawai',
      shellKind: 'employee',
      primaryDashboard: 'employee',
    });

    // 1. Mobile layout (< 768px)
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const { unmount } = render(
      <MemoryRouter initialEntries={['/menu']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route path="/" element={<div data-testid="emp-home">Beranda</div>} />
            <Route path="/leave" element={<div data-testid="emp-leave">Cuti Pegawai</div>} />
            <Route path="/menu" element={<div data-testid="emp-menu">Menu Lainnya</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    document.documentElement.scrollTop = 1140;
    const dockCutiLink = screen.getByRole('link', { name: /Cuti/i });
    fireEvent.click(dockCutiLink);

    expect(screen.getByTestId('emp-leave')).toBeInTheDocument();
    expect(document.documentElement.scrollTop).toBe(0);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });

    unmount();

    // 2. Desktop layout (>= 768px)
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    });
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route path="/" element={<div data-testid="emp-home-desktop">Beranda</div>} />
            <Route path="/payroll" element={<div data-testid="emp-payroll-desktop">Paycheck</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const desktopMain = document.getElementById('main-content') as HTMLElement;
    desktopMain.scrollTop = 1320;
    const paycheckLink = screen.getByRole('link', { name: /Paycheck/i });
    fireEvent.click(paycheckLink);

    expect(screen.getByTestId('emp-payroll-desktop')).toBeInTheDocument();
    expect(desktopMain.scrollTop).toBe(0);
  });

  it('LazyRouteSuspense resets scroll again right as an async lazy route finishes loading', async () => {
    window.scrollTo = vi.fn();

    let resolveChunk!: (mod: { default: React.ComponentType }) => void;
    const LazyTarget = lazy(
      () =>
        new Promise<{ default: React.ComponentType }>((resolve) => {
          resolveChunk = resolve;
        })
    );

    function Harness() {
      const [showLazy, setShowLazy] = useState(false);
      return (
        <main id="main-content" data-nx-scroll-container="main">
          <button type="button" onClick={() => setShowLazy(true)}>
            Buka Menu Baru
          </button>
          {showLazy && (
            <LazyRouteSuspense fallback={<div data-testid="loading-skeleton">Memuat...</div>}>
              <LazyTarget />
            </LazyRouteSuspense>
          )}
        </main>
      );
    }

    render(<Harness />);
    const mainEl = document.getElementById('main-content') as HTMLElement;
    mainEl.scrollTop = 1500;

    fireEvent.click(screen.getByText('Buka Menu Baru'));
    expect(screen.getByTestId('loading-skeleton')).toBeInTheDocument();

    // Even if scroll was still down while Suspense skeleton rendered, resolving chunk snaps scroll to 0
    mainEl.scrollTop = 740;
    await act(async () => {
      resolveChunk({
        default: () => <div data-testid="lazy-resolved-page">Halaman Baru Bagian Atas</div>,
      });
    });

    expect(screen.getByTestId('lazy-resolved-page')).toBeInTheDocument();
    expect(mainEl.scrollTop).toBe(0);
  });

  it('ensures no navigation sidebar or bottom dock still has preventScrollReset and enforces CSS overflow-anchor: none', () => {
    const adminSidebar = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/AdminSidebar.tsx'),
      'utf-8'
    );
    const employeeShell = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/EmployeeShell.tsx'),
      'utf-8'
    );
    const indexCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/index.css'),
      'utf-8'
    );

    expect(adminSidebar).not.toContain('preventScrollReset');
    expect(employeeShell).not.toContain('preventScrollReset');
    expect(indexCss).toContain('overflow-anchor: none');
    expect(indexCss).toContain('scroll-behavior: auto');
  });

  it('AdminEmployeesPage pagination scrolls page/table back to top when switching next and previous pages', () => {
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    const syntheticEmployees: Employee[] = Array.from({ length: 25 }, (_, i) => {
      const num = i + 1;
      const code = `SYN-${String(num).padStart(3, '0')}`;
      return {
        id: `emp-pag-${num}`,
        institution_id: INST_ID,
        employee_code: code,
        full_name: `Pegawai Uji Pagination ${String(num).padStart(2, '0')}`,
        gender: 'L',
        email: `emp.pag.${num}@attibyan.invalid`,
        employment_status: 'permanent',
        joined_date: '2024-01-01',
        active: true,
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z',
      };
    });
    saveStoredEmployees(syntheticEmployees);

    render(
      <MemoryRouter>
        <main id="main-content" data-nx-scroll-container="main">
          <AdminEmployeesPage />
        </main>
      </MemoryRouter>
    );

    const mainEl = document.getElementById('main-content') as HTMLElement;
    expect(screen.getByText('Pegawai Uji Pagination 01')).toBeInTheDocument();
    expect(screen.queryByText('Pegawai Uji Pagination 21')).toBeNull();

    // User scrolls down to pagination controls at bottom of Data Pegawai page
    mainEl.scrollTop = 1480;
    document.documentElement.scrollTop = 620;

    fireEvent.click(screen.getByTestId('employees-pagination-next'));

    // Page 2 is rendered AND page/table container automatically jumped back to top
    expect(screen.getByText('Pegawai Uji Pagination 21')).toBeInTheDocument();
    expect(mainEl.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });

    // Scroll down again on Page 2, then click Halaman Sebelumnya
    mainEl.scrollTop = 920;
    fireEvent.click(screen.getByTestId('employees-pagination-prev'));

    expect(screen.getByText('Pegawai Uji Pagination 01')).toBeInTheDocument();
    expect(mainEl.scrollTop).toBe(0);
  });

  it('AdminUsersPage renders pagination controls and automatically scrolls back to top when switching pagination', () => {
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    const syntheticAccounts: UserAccount[] = Array.from({ length: 26 }, (_, i) => {
      const num = i + 1;
      return {
        id: `usr-pag-${num}`,
        profile_id: `prof-pag-${num}`,
        employee_id: `emp-pag-${num}`,
        employee_code: `TYB-PAG-${String(num).padStart(3, '0')}`,
        full_name: `Akun Uji Pagination ${String(num).padStart(2, '0')}`,
        email: `akun.pag.${num}@attibyan.invalid`,
        institution_id: INST_ID,
        branch_name: 'Ponpes At Tibyan Ikhwan',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: false,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      };
    });
    userManagementService.saveUserAccounts(syntheticAccounts);

    render(
      <MemoryRouter>
        <main id="main-content" data-nx-scroll-container="main">
          <AdminUsersPage />
        </main>
      </MemoryRouter>
    );

    const mainEl = document.getElementById('main-content') as HTMLElement;
    expect(screen.getAllByText('Akun Uji Pagination 01').length).toBeGreaterThan(0);
    expect(screen.queryByText('Akun Uji Pagination 21')).toBeNull();
    expect(screen.getByTestId('users-pagination')).toBeInTheDocument();

    // User scrolls down to pagination controls at bottom of Manajemen Pengguna page
    mainEl.scrollTop = 1620;
    document.documentElement.scrollTop = 700;

    fireEvent.click(screen.getByTestId('users-pagination-next'));

    // Page 2 rows are shown AND scroll returned cleanly to top
    expect(screen.getAllByText('Akun Uji Pagination 21').length).toBeGreaterThan(0);
    expect(screen.queryByText('Akun Uji Pagination 01')).toBeNull();
    expect(mainEl.scrollTop).toBe(0);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });

    // Scroll down on Page 2, then switch back to Page 1 -> returns to top
    mainEl.scrollTop = 880;
    fireEvent.click(screen.getByTestId('users-pagination-prev'));

    expect(screen.getAllByText('Akun Uji Pagination 01').length).toBeGreaterThan(0);
    expect(mainEl.scrollTop).toBe(0);
  });
});
