import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import type { DashboardKind, RoleCode } from '@/types/auth';

function setMobileViewport(width = 390) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('max-width'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function setRoleSession(roleCode: RoleCode, primaryDashboard: DashboardKind) {
  const user = DEMO_USERS.find((u) => u.roleCode === roleCode)!;
  useAuthStore.setState({
    profile: user.profile,
    roles: user.roles,
    assignedRoles: user.roles,
    activeRoleCode: roleCode,
    activeInstitution: DEMO_INSTITUTIONS[0],
    institutions: DEMO_INSTITUTIONS,
    shellKind: roleCode === 'pegawai' ? 'employee' : 'admin',
    primaryDashboard,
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
    activeViewMode: roleCode === 'pegawai' ? 'employee' : 'admin',
  });
}

describe('Non-Beranda Mobile Header Pinning & Android Status Bar Visibility Protection', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    cleanup();
    setMobileViewport(390);
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.statusBarSurface;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.statusBarSurface;
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    window.matchMedia = originalMatchMedia;
  });

  it('pins non-Beranda EmployeeShell mobile header permanently above an isolated scrollable <main> so cards never bleed behind Android status bar', () => {
    setRoleSession('pegawai', 'employee');

    const nonBerandaRoutes = [
      '/leave',
      '/permissions',
      '/payroll',
      '/documents',
      '/employees',
      '/kpi',
      '/sop',
      '/disciplinary',
      '/announcements',
      '/menu',
      '/profile',
      '/settings',
      '/notifications',
    ];

    for (const route of nonBerandaRoutes) {
      const { container, unmount } = render(
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route element={<EmployeeShell />}>
              <Route path={route} element={<div>Konten {route}</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const shellRoot = container.firstElementChild as HTMLElement;
      const headerEl = screen.getByTestId('employee-mobile-header');
      const mainEl = container.querySelector('main#main-content') as HTMLElement;

      // Locked viewport shell with non-scrolling header and isolated scrolling <main>
      expect(shellRoot.className, route).toContain('h-[100dvh]');
      expect(shellRoot.className, route).toContain('overflow-hidden');
      expect(shellRoot.className, route).toContain('nx-portal-non-dashboard-canvas');

      expect(headerEl.className, route).toContain('shrink-0');
      expect(headerEl.className, route).toContain('pt-[var(--safe-top)]');
      expect(headerEl.className, route).toContain('nx-header-melt');
      expect(headerEl.className, route).not.toContain('backdrop-blur');

      expect(mainEl.className, route).toContain('flex-1');
      expect(mainEl.className, route).toContain('overflow-y-auto');
      expect(mainEl.className, route).toContain('overscroll-y-contain');

      // Native status bar polarity synced cleanly to light surface (dark Android indicators)
      expect(document.documentElement.dataset.statusBarSurface, route).toBe('light');

      unmount();
      cleanup();
    }
  });

  it('preserves Beranda (/) header completely untouched while syncing dark mode status bar polarity on non-Beranda routes', () => {
    setRoleSession('pegawai', 'employee');

    // 1. Beranda ('/') remains completely untouched (HeroHeader manages top chrome, window scroll intact)
    const { container: homeContainer, unmount: unmountHome } = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route
              path="/"
              element={
                <HeroHeader
                  variant="mobile"
                  metrics={{ remainingLeaveBalance: 12, pendingLeavesCount: 0, profileCompletenessScore: 80 }}
                />
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const homeShellRoot = homeContainer.firstElementChild as HTMLElement;
    const homeMainEl = homeContainer.querySelector('main#main-content') as HTMLElement;
    expect(homeShellRoot.className).toContain('min-h-[100dvh]');
    expect(homeShellRoot.className).toContain('overflow-x-clip');
    expect(homeShellRoot.className).not.toContain('overflow-hidden');
    expect(homeMainEl.className).not.toContain('overflow-y-auto');
    expect(screen.queryByTestId('employee-mobile-header')).not.toBeInTheDocument();
    expect(screen.getByTestId('employee-hero-header')).toBeInTheDocument();
    unmountHome();
    cleanup();

    // 2. Dark mode on non-Beranda syncs Android status bar to dark surface (white Android indicators)
    document.documentElement.classList.add('dark');
    act(() => {
      useUIStore.setState({ theme: 'dark' });
    });

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route path="/leave" element={<div>Cuti Dark Mode</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(document.documentElement.dataset.statusBarSurface).toBe('dark');
  });

  it('guarantees solid opaque canvas over the entire Android status bar safe-top zone in .nx-header-melt and protects AdminShell non-Beranda routes', () => {
    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const meltBlockMatch = indexCss.match(/\.nx-header-melt\s*\{[\s\S]*?\}/);
    expect(meltBlockMatch).not.toBeNull();
    const meltBlock = meltBlockMatch![0];

    // Entire safe-top Android status bar zone is 100% solid var(--nx-canvas) with zero backdrop-blur
    expect(meltBlock).toContain('var(--nx-canvas) 0%');
    expect(meltBlock).toContain('var(--nx-canvas) max(var(--safe-top, 0px), 42%)');
    expect(meltBlock).not.toContain('backdrop-blur');

    // AdminShell non-Beranda route retains pinned shrink-0 AdminTopbar above isolated overflow-y-auto <main>
    setRoleSession('admin_hr', 'hr');
    const { container } = render(
      <MemoryRouter initialEntries={['/leave']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route path="/leave" element={<div>Persetujuan Cuti</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const adminTopbar = screen.getByTestId('admin-topbar-header');
    const adminMain = container.querySelector('main#main-content') as HTMLElement;
    expect(adminTopbar.className).toContain('shrink-0');
    expect(adminTopbar.className).toContain('pt-[var(--safe-top)]');
    expect(adminTopbar.className).toContain('nx-header-melt');
    expect(adminMain.className).toContain('flex-1');
    expect(adminMain.className).toContain('overflow-y-auto');
    expect(document.documentElement.dataset.statusBarSurface).toBe('light');
  });
});
