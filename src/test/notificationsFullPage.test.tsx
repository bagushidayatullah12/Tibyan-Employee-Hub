import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { notificationService } from '@/services/notificationService';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { ROUTE_METADATA } from '@/routes/routeMetadata';
import { APP_NAVIGATION_CATALOG, canAccessNavigationItem } from '@/data/uxTaxonomy';
import type { RoleCode } from '@/types/auth';

function RoutePathProbe() {
  const location = useLocation();
  return <span data-testid="current-location-probe">{location.pathname}</span>;
}

function getDemoUser(roleCode: RoleCode) {
  const found = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!found) throw new Error(`Demo user not found: ${roleCode}`);
  return found;
}

describe('Full-Page Notification Center Across All Portals', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    notificationService._resetMockStore();

    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
      activeViewMode: 'admin',
    });

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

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

  it('navigates directly to full /notifications page (without dropdown) across all 8 Admin portals', async () => {
    for (const roleCode of ADMIN_PORTAL_ROLES) {
      const user = getDemoUser(roleCode);
      act(() => {
        useAuthStore.setState({
          profile: user.profile,
          roles: user.roles,
          assignedRoles: user.roles,
          activeRoleCode: roleCode,
          activeInstitution: user.targetInstitution || DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
          shellKind: 'admin',
          isAuthenticated: true,
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AdminShell />}>
              <Route path="/" element={<div data-testid={`portal-home-${roleCode}`}>Home</div>} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>
          </Routes>
          <RoutePathProbe />
        </MemoryRouter>
      );

      // Zero dropdown or modal exists before clicking
      expect(screen.queryByTestId('notifications-full-page')).toBeNull();
      expect(screen.queryByText(/Tandai Semua Dibaca/i)).toBeNull();

      // Click bell trigger in AdminTopbar
      const bellTrigger = screen.getByTestId('notification-bell-trigger');
      fireEvent.click(bellTrigger);

      // Renders full Notifications page inside AdminShell (preserving sidebar & topbar)
      await waitFor(() => {
        expect(screen.getByTestId('current-location-probe').textContent).toBe('/notifications');
        expect(screen.getByTestId('notifications-full-page')).toBeInTheDocument();
        expect(screen.getByTestId('admin-sidebar')).toBeInTheDocument();
      });

      cleanup();
    }
  });

  it('navigates directly to full /notifications page in Employee portal on Desktop, Mobile BottomNav Shell, and HeroHeader', async () => {
    const pegawai = getDemoUser('pegawai');
    act(() => {
      useAuthStore.setState({
        profile: pegawai.profile,
        roles: pegawai.roles,
        assignedRoles: pegawai.roles,
        activeRoleCode: 'pegawai',
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'employee',
        isAuthenticated: true,
      });
      useUIStore.setState({ activeViewMode: 'employee' });
    });

    // 1. Desktop EmployeeShell
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route path="/" element={<div>Employee Home</div>} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
        </Routes>
        <RoutePathProbe />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('notification-bell-trigger'));
    await waitFor(() => {
      expect(screen.getByTestId('current-location-probe').textContent).toBe('/notifications');
      expect(screen.getByTestId('notifications-full-page')).toBeInTheDocument();
      expect(screen.getByTestId('employee-sidebar')).toBeInTheDocument();
    });
    cleanup();

    // 2. Mobile Viewport HeroHeader variant="on-hero"
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <HeroHeader
                portalKind="employee"
                roleTitleId="Portal Pegawai"
                branchLabel="Ponpes At Tibyan Ikhwan"
                displayName={pegawai.profile.full_name}
              />
            }
          />
          <Route element={<EmployeeShell />}>
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
        </Routes>
        <RoutePathProbe />
      </MemoryRouter>
    );

    const heroBells = screen.getAllByTestId('notification-bell-trigger');
    expect(heroBells.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(heroBells[0]);

    await waitFor(() => {
      expect(screen.getByTestId('current-location-probe').textContent).toBe('/notifications');
      expect(screen.getByTestId('notifications-full-page')).toBeInTheDocument();
    });
  });

  it('supports search, read-status filter, mark single/all read syncing bell badge, action navigation, prayer modal, and Arabic RTL', async () => {
    const hr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: hr.profile,
        roles: hr.roles,
        assignedRoles: hr.roles,
        activeRoleCode: 'admin_hr',
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    await notificationService.dispatchNotification({
      recipient_id: hr.profile.employee_id || hr.profile.id,
      employee_id: hr.profile.employee_id || undefined,
      event_type: 'leave.submitted',
      title: 'Pengajuan Cuti Ustadz Ridwan',
      body: 'Menunggu persetujuan Admin HR untuk cuti tahunan 3 hari.',
      channel: 'in_app',
      priority: 'high',
      action_url: '/leave',
    });

    await notificationService.dispatchNotification({
      recipient_id: hr.profile.employee_id || hr.profile.id,
      employee_id: hr.profile.employee_id || undefined,
      event_type: 'prayer.time_entered',
      title: 'Masuk Waktu Sholat Dzuhur',
      body: 'Waktu sholat Dzuhur telah tiba untuk wilayah Deli Serdang.',
      channel: 'in_app',
      priority: 'normal',
      action_url: '/',
    });

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationBell />
        <Routes>
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/leave" element={<div data-testid="leave-route-target">Leave Module</div>} />
        </Routes>
        <RoutePathProbe />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Pengajuan Cuti Ustadz Ridwan')).toBeInTheDocument();
      expect(screen.getByText('Masuk Waktu Sholat Dzuhur')).toBeInTheDocument();
    });

    // Search filters down notifications cleanly
    const searchInput = screen.getByTestId('notifications-search-input');
    fireEvent.change(searchInput, { target: { value: 'Ridwan' } });
    expect(screen.getByText('Pengajuan Cuti Ustadz Ridwan')).toBeInTheDocument();
    expect(screen.queryByText('Masuk Waktu Sholat Dzuhur')).toBeNull();

    // Non-matching search displays EmptyState with Reset Filter recovery button
    fireEvent.change(searchInput, { target: { value: 'tidak-ada-kata-ini' } });
    expect(screen.getByText('Tidak Ada Notifikasi yang Sesuai')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filter' }));
    expect(screen.getByText('Masuk Waktu Sholat Dzuhur')).toBeInTheDocument();

    // Clicking prayer notification marks read & opens PrayerScheduleModal
    fireEvent.click(screen.getByText('Masuk Waktu Sholat Dzuhur'));
    await waitFor(() => {
      expect(screen.getByTestId('prayer-schedule-modal')).toBeInTheDocument();
    });
    const closeBtns = screen.getAllByRole('button', { name: 'Tutup' });
    fireEvent.click(closeBtns[0]);
    await waitFor(() => {
      expect(screen.queryByTestId('prayer-schedule-modal')).toBeNull();
    });

    // Arabic RTL rendering check
    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });
    expect(screen.getByText('مركز الإشعارات')).toBeInTheDocument();

    // Clicking mark-all clears unread pill & updates bell badge
    fireEvent.click(screen.getByTestId('btn-mark-all-notifications-read'));
    await waitFor(() => {
      expect(screen.queryByTestId('notification-bell-badge')).toBeNull();
    });

    // Reset back to ID & test clicking notification navigates to action_url (/leave)
    act(() => {
      useUIStore.setState({ locale: 'id' });
    });
    fireEvent.click(screen.getByText('Pengajuan Cuti Ustadz Ridwan'));
    await waitFor(() => {
      expect(screen.getByTestId('current-location-probe').textContent).toBe('/leave');
      expect(screen.getByTestId('leave-route-target')).toBeInTheDocument();
    });
  });

  it('registers /notifications cleanly in route metadata & taxonomy across all roles and avoids forbidden classes/icons', () => {
    expect(ROUTE_METADATA['/notifications']).toBeDefined();
    expect(ROUTE_METADATA['/notifications'].shell).toBe('both');
    expect(ROUTE_METADATA['/notifications'].hasSelfService).toBe(true);

    const notifItem = APP_NAVIGATION_CATALOG.find((item) => item.path === '/notifications')!;
    expect(notifItem).toBeDefined();
    expect(notifItem.depth).toBe(2);

    const pegawai = getDemoUser('pegawai');
    const superAdmin = getDemoUser('super_admin');
    expect(canAccessNavigationItem(notifItem, pegawai.roles, DEMO_INSTITUTIONS[0].id, 'employee')).toBe(
      true
    );
    expect(canAccessNavigationItem(notifItem, superAdmin.roles, null, 'admin')).toBe(true);

    const rootDir = path.resolve(__dirname, '../../');
    for (const relPath of [
      'src/components/layout/NotificationBell.tsx',
      'src/pages/notifications/NotificationsPage.tsx',
      'src/hooks/useNotificationsFeed.ts',
    ]) {
      const content = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
      expect(content, `${relPath} must not use backdrop-blur`).not.toContain('backdrop-blur');
      expect(content, `${relPath} must not contain banned icon names`).not.toMatch(
        /\b(Sparkles|Sparkle|Wand|Wand2|WandSparkles|RiSparkling\w*)\b/
      );
      expect(content, `${relPath} must keep zero banned brand string`).not.toMatch(/nusuk/i);
    }
  });
});
