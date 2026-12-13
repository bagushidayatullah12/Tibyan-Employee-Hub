import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { EmployeeMenuPage } from '@/pages/employee/EmployeeMenuPage';
import { SettingsPage } from '@/pages/shared/SettingsPage';
import { ScopeGuard } from '@/routes/ScopeGuard';
import {
  canAccessModule,
  getNavigationForRoles,
} from '@/modules/auth/scopeResolver';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { ROUTE_METADATA } from '@/routes/routeMetadata';
import { APP_NAVIGATION_CATALOG, canAccessNavigationItem } from '@/data/uxTaxonomy';
import { notificationService } from '@/services/notificationService';
import { useAuthStore } from '@/stores/useAuthStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import { loadPrayerPushPrefs } from '@/utils/prayerNotificationEngine';
import type { RoleAssignment, RoleCode } from '@/types/auth';

function RouteProbe() {
  const location = useLocation();
  return <span data-testid="settings-route-probe">{location.pathname}</span>;
}

function getDemoUser(roleCode: RoleCode) {
  const found = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!found) throw new Error(`Demo user not found: ${roleCode}`);
  return found;
}

const ADMIN_PORTAL_ROLES: RoleCode[] = [
  'super_admin',
  'pembina_yayasan',
  'admin_hr',
  'admin_payroll',
  'pimpinan_pesantren',
  'kepala_divisi',
  'kepala_unit',
  'recruiter',
];

const ALL_PORTAL_ROLES: RoleCode[] = ['pegawai', ...ADMIN_PORTAL_ROLES];

describe('Settings Menu & Page Across All Portals', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    notificationService._resetMockStore();

    usePrayerLocationStore.getState().resetToTibyanDefault();
    usePrayerLocationStore.getState().setModalOpen(false);

    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'employee',
    });

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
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

  it('registers /settings across routeMetadata, uxTaxonomy, and canAccessModule with strict empty-role deny', () => {
    expect(canAccessModule([], 'settings')).toBe(false);

    for (const roleCode of ALL_PORTAL_ROLES) {
      const user = getDemoUser(roleCode);
      expect(canAccessModule(user.roles, 'settings')).toBe(true);
    }

    expect(ROUTE_METADATA['/settings']).toMatchObject({
      path: '/settings',
      module: 'settings',
      shell: 'both',
      hasSelfService: true,
    });

    const catalogItem = APP_NAVIGATION_CATALOG.find((item) => item.path === '/settings');
    expect(catalogItem).toBeDefined();
    expect(
      canAccessNavigationItem(catalogItem!, getDemoUser('pegawai').roles, 'employee')
    ).toBe(true);
    expect(
      canAccessNavigationItem(catalogItem!, getDemoUser('admin_hr').roles, 'admin')
    ).toBe(true);
  });

  it('includes Pengaturan in Portal Pegawai sidebar & /menu and renders SettingsPage inside EmployeeShell', async () => {
    const employee = getDemoUser('pegawai');
    act(() => {
      useAuthStore.setState({
        profile: employee.profile,
        roles: employee.roles,
        assignedRoles: employee.roles,
        activeRoleCode: 'pegawai',
        activeInstitution: employee.targetInstitution || DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'employee',
        isAuthenticated: true,
      });
    });

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route path="/menu" element={<EmployeeMenuPage />} />
            <Route
              path="/settings"
              element={
                <ScopeGuard requiredModule="settings">
                  <SettingsPage />
                </ScopeGuard>
              }
            />
          </Route>
        </Routes>
        <RouteProbe />
      </MemoryRouter>
    );

    const sidebar = screen.getByTestId('employee-sidebar');
    const sidebarSettingsLink = sidebar.querySelector('a[href="/settings"]');
    expect(sidebarSettingsLink).not.toBeNull();
    expect(sidebarSettingsLink?.textContent).toContain('Pengaturan');

    const menuPageLinks = document.querySelectorAll('main a[href="/settings"]');
    expect(menuPageLinks.length).toBeGreaterThan(0);

    fireEvent.click(sidebarSettingsLink!);
    expect(screen.getByTestId('settings-route-probe').textContent).toBe('/settings');
    expect(screen.getByTestId('settings-page')).toBeTruthy();

    // Privilege isolation: pegawai sees self profile link only and zero admin/preview controls
    expect(screen.getByTestId('settings-self-profile-link')).toBeTruthy();
    expect(screen.queryByTestId('settings-admin-employees-link')).toBeNull();
    expect(screen.queryByTestId('settings-preview-switcher')).toBeNull();

    // Embedded UxPreferencesPanel has no redundant nested outer card border
    const embeddedUx = screen.getByTestId('ux-preferences-panel');
    expect(embeddedUx.className).not.toContain('border-[var(--nx-hairline)]');
  });

  it('includes Pengaturan in navigation & AdminSidebar across ALL 8 Admin/Operational portals', () => {
    for (const roleCode of ADMIN_PORTAL_ROLES) {
      const user = getDemoUser(roleCode);
      const institution = user.targetInstitution || DEMO_INSTITUTIONS[0];

      const sections = getNavigationForRoles(user.roles, {
        institutionId: institution.id,
      });
      const allItems = sections.flatMap((s) => s.items);
      const settingsNav = allItems.find((i) => i.path === '/settings');
      expect(settingsNav, `Missing /settings nav item for role ${roleCode}`).toBeDefined();
      expect(settingsNav?.iconName).toBe('Settings');

      act(() => {
        useUIStore.setState({ activeViewMode: 'admin' });
        useAuthStore.setState({
          profile: user.profile,
          roles: user.roles,
          assignedRoles: user.roles,
          activeRoleCode: roleCode,
          activeInstitution: institution,
          institutions: DEMO_INSTITUTIONS,
          shellKind: 'admin',
          isAuthenticated: true,
        });
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AdminShell />}>
              <Route path="/" element={<div data-testid={`home-${roleCode}`}>Home</div>} />
              <Route
                path="/settings"
                element={
                  <ScopeGuard requiredModule="settings">
                    <SettingsPage />
                  </ScopeGuard>
                }
              />
            </Route>
          </Routes>
          <RouteProbe />
        </MemoryRouter>
      );

      const sidebarLink = document.querySelector('aside a[href="/settings"]');
      expect(sidebarLink, `Sidebar link /settings missing for ${roleCode}`).not.toBeNull();
      expect(sidebarLink?.textContent).toContain('Pengaturan');

      fireEvent.click(sidebarLink!);
      expect(screen.getByTestId('settings-route-probe').textContent).toBe('/settings');
      expect(screen.getByTestId('settings-page')).toBeTruthy();

      if (roleCode === 'super_admin') {
        expect(screen.getByTestId('settings-admin-employees-link')).toBeTruthy();
        expect(screen.getByTestId('settings-preview-switcher')).toBeTruthy();
      } else if (roleCode === 'recruiter') {
        expect(screen.queryByTestId('settings-admin-employees-link')).toBeNull();
        expect(screen.queryByTestId('settings-preview-switcher')).toBeNull();
      }

      unmount();
    }
  });

  it('supports interactive category filters, theme/locale switches, 5-prayer toggles, location reset confirmation, APK download, and logout confirmation', async () => {
    const employee = getDemoUser('pegawai');
    const logoutSpy = vi.fn().mockResolvedValue(undefined);

    act(() => {
      useAuthStore.setState({
        profile: employee.profile,
        roles: employee.roles,
        assignedRoles: employee.roles,
        activeRoleCode: 'pegawai',
        activeInstitution: employee.targetInstitution || DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'employee',
        isAuthenticated: true,
        logout: logoutSpy,
      });

      usePrayerLocationStore.getState().setManualLocation({
        provinceId: '31',
        provinceName: 'DKI Jakarta',
        regencyId: '3171',
        regencyName: 'Jakarta Selatan',
        latitude: -6.2615,
        longitude: 106.8106,
        timezoneOffset: 7,
        timezoneLabel: 'WIB',
      });
    });

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/login" element={<div data-testid="login-screen">Login</div>} />
        </Routes>
        <RouteProbe />
      </MemoryRouter>
    );

    // 1. Category tab filtering
    fireEvent.click(screen.getByTestId('settings-tab-prayer'));
    expect(screen.getByTestId('settings-section-prayer')).toBeTruthy();
    expect(screen.queryByTestId('settings-section-appearance')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-tab-all'));
    expect(screen.getByTestId('settings-section-appearance')).toBeTruthy();
    expect(screen.getByTestId('settings-section-prayer')).toBeTruthy();
    expect(screen.getByTestId('settings-section-notifications')).toBeTruthy();
    expect(screen.getByTestId('settings-section-account')).toBeTruthy();

    // 2. Theme switching
    fireEvent.click(screen.getByTestId('settings-theme-dark'));
    expect(useUIStore.getState().theme).toBe('dark');
    expect(screen.getByTestId('settings-feedback-banner')).toBeTruthy();

    // 3. Language switching (AR RTL + back to ID)
    fireEvent.click(screen.getByTestId('settings-locale-ar'));
    expect(useUIStore.getState().locale).toBe('ar');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('الإعدادات');

    fireEvent.click(screen.getByTestId('settings-locale-id'));
    expect(useUIStore.getState().locale).toBe('id');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pengaturan');

    // 4. Prayer 5-waktu notification toggles
    fireEvent.click(screen.getByTestId('settings-prayer-toggle-subuh'));
    expect(loadPrayerPushPrefs().prayers.subuh).toBe(false);

    fireEvent.click(screen.getByTestId('settings-prayer-master-toggle'));
    expect(loadPrayerPushPrefs().enabled).toBe(false);

    // 5. Location modal trigger & guarded reset confirmation
    fireEvent.click(screen.getByTestId('settings-open-location-modal'));
    expect(usePrayerLocationStore.getState().isModalOpen).toBe(true);
    act(() => {
      usePrayerLocationStore.getState().setModalOpen(false);
    });

    fireEvent.click(screen.getByTestId('settings-reset-location'));
    // Still custom before confirmation
    expect(usePrayerLocationStore.getState().isCustom).toBe(true);
    fireEvent.click(screen.getByTestId('settings-confirm-reset-location'));
    expect(usePrayerLocationStore.getState().isCustom).toBe(false);

    // 6. APK distribution anchor
    const apkLink = screen.getByTestId('settings-apk-download-link');
    expect(apkLink.getAttribute('href')).toBe('/tibyan-employee-hub.apk');

    // 7. Logout requires confirmation step and both buttons use red danger styling
    const settingsLogoutBtn = screen.getByTestId('settings-logout-btn');
    expect(settingsLogoutBtn.className).toContain('bg-[var(--nx-danger)]');
    expect(settingsLogoutBtn.className).toContain('dark:bg-red-700');
    expect(settingsLogoutBtn.className).toContain('text-white');

    fireEvent.click(settingsLogoutBtn);
    expect(logoutSpy).not.toHaveBeenCalled();

    const confirmLogoutBtn = screen.getByTestId('settings-confirm-logout-btn');
    expect(confirmLogoutBtn.className).toContain('bg-[var(--nx-danger)]');
    expect(confirmLogoutBtn.className).toContain('dark:bg-red-700');
    expect(confirmLogoutBtn.className).toContain('text-white');

    await act(async () => {
      fireEvent.click(confirmLogoutBtn);
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('settings-route-probe').textContent).toBe('/login');
  });

  it('renders Keluar dari Akun pill button in EmployeeMenuPage with high-contrast red styling', async () => {
    const pegawai = getDemoUser('pegawai');
    const logoutSpy = vi.spyOn(useAuthStore.getState(), 'logout').mockResolvedValue(undefined);
    useAuthStore.getState().setMockSession(pegawai.profile, pegawai.roles, DEMO_INSTITUTIONS[0]);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <EmployeeMenuPage />
      </MemoryRouter>
    );

    const menuLogoutBtn = screen.getByTestId('menu-logout-btn');
    expect(menuLogoutBtn).toHaveTextContent('Keluar dari Akun');
    expect(menuLogoutBtn.className).toContain('bg-[var(--nx-danger)]');
    expect(menuLogoutBtn.className).toContain('dark:bg-red-700');
    expect(menuLogoutBtn.className).toContain('text-white');

    expect(screen.queryByTestId('toggle-menu-sitemap')).toBeNull();
    expect(screen.queryByTestId('sitemap-index')).toBeNull();
    expect(screen.queryByText(/Peta Situs Aplikasi/i)).toBeNull();

    await act(async () => {
      fireEvent.click(menuLogoutBtn);
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  it('does not render Peta Situs Aplikasi in EmployeeMenuPage (AR/ID) or SettingsPage', () => {
    const admin = getDemoUser('super_admin');
    act(() => {
      useUIStore.setState({ locale: 'ar', activeViewMode: 'admin' });
      useAuthStore.getState().setMockSession(admin.profile, admin.roles, DEMO_INSTITUTIONS[0]);
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/menu']}>
        <EmployeeMenuPage />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('toggle-menu-sitemap')).toBeNull();
    expect(screen.queryByTestId('sitemap-index')).toBeNull();
    expect(screen.queryByText(/عرض خريطة صفحات التطبيق/)).toBeNull();
    expect(screen.queryByText(/Peta Situs Aplikasi/i)).toBeNull();
    unmount();

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(screen.queryByTestId('toggle-menu-sitemap')).toBeNull();
    expect(screen.queryByTestId('sitemap-index')).toBeNull();
    expect(screen.queryByText(/Peta Situs/i)).toBeNull();
  });

  it('displays all 4 assigned roles directly and in unclipped RoleSwitcher inside SettingsPage on mobile without overflow clipping', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    const hr = getDemoUser('admin_hr');
    const payroll = getDemoUser('admin_payroll');
    const recruiter = getDemoUser('recruiter');
    const pegawai = getDemoUser('pegawai');
    const fourRoles: RoleAssignment[] = [
      ...hr.roles,
      ...payroll.roles,
      ...recruiter.roles,
      ...pegawai.roles,
    ];

    act(() => {
      useAuthStore.getState().setMockSession(hr.profile, fourRoles, DEMO_INSTITUTIONS[0]);
    });

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/" element={<div data-testid="home-after-role-switch">Dashboard</div>} />
        </Routes>
        <RouteProbe />
      </MemoryRouter>
    );

    const accountSection = screen.getByTestId('settings-section-account');
    expect(accountSection.className).not.toContain('overflow-hidden');
    expect(screen.getByTestId('settings-multi-role-switcher')).toBeTruthy();
    expect(screen.getByTestId('settings-multi-role-count').textContent).toBe('4 Peran');

    // All 4 roles appear directly inside /settings without needing a hidden dropdown
    expect(screen.getByTestId('settings-role-option-admin_hr')).toBeTruthy();
    expect(screen.getByTestId('settings-role-active-badge-admin_hr')).toBeTruthy();
    expect(screen.getByTestId('settings-role-option-admin_payroll')).toBeTruthy();
    expect(screen.getByTestId('settings-role-option-recruiter')).toBeTruthy();
    expect(screen.getByTestId('settings-role-option-pegawai')).toBeTruthy();

    // Tapping RoleSwitcher pill in /settings ALSO opens all 4 roles cleanly in mobile portal sheet
    fireEvent.click(screen.getByTestId('role-switcher-trigger'));
    const portalMenu = screen.getByTestId('role-switcher-menu');
    expect(portalMenu).toHaveAttribute('data-role-switcher-layout', 'mobile-sheet');
    expect(accountSection.contains(portalMenu)).toBe(false);
    expect(screen.getByTestId('role-switcher-item-admin_hr')).toBeTruthy();
    expect(screen.getByTestId('role-switcher-item-admin_payroll')).toBeTruthy();
    expect(screen.getByTestId('role-switcher-item-recruiter')).toBeTruthy();
    expect(screen.getByTestId('role-switcher-item-pegawai')).toBeTruthy();

    // Dismiss sheet via backdrop and switch to the 4th role directly from Settings row
    fireEvent.click(screen.getByTestId('role-switcher-backdrop'));
    expect(screen.queryByTestId('role-switcher-menu')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-role-option-pegawai'));
    expect(useAuthStore.getState().activeRoleCode).toBe('pegawai');
    expect(screen.getByTestId('settings-route-probe').textContent).toBe('/');
  });

  it('enforces design-system visual guardrails cleanly in SettingsPage source', () => {
    const filePath = path.resolve(process.cwd(), 'src/pages/shared/SettingsPage.tsx');
    const source = fs.readFileSync(filePath, 'utf-8');
    const forbiddenPrefix = 'n' + 'usuk';

    expect(source).not.toContain('text-[var(--nx-text)]');
    expect(source).not.toContain('text-[var(--nx-brand)]');
    expect(source).not.toContain('backdrop-blur');
    expect(source).not.toContain('Sparkles');
    expect(source).not.toMatch(/bg-emerald-(50|100|200|300|400)\b/);
    expect(source.toLowerCase()).not.toContain(forbiddenPrefix);
  });
});
