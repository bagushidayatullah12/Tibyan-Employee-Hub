import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { ProgressArc } from '@/components/layout/ProgressArc';
import { NavGeoBadge } from '@/components/layout/NavGeoIcon';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { AdminShell } from '@/components/layout/AdminShell';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminTopbar } from '@/components/layout/AdminTopbar';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { RoleSwitcher } from '@/components/layout/RoleSwitcher';
import { PortalJumperBanner } from '@/components/layout/PortalJumperBanner';
import { syncStatusBarForSurface, syncStatusBarWithTheme } from '@/utils/statusBar';
import {
  getDailyPrayerSchedule,
  getHijriDateInfo,
  getNextPrayerStatus,
  getTibyanQiblaInfo,
} from '@/utils/prayerTimes';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { getAdminMobileNavForRoles } from '@/modules/auth/scopeResolver';
import type { RoleCode } from '@/types/auth';

function getDemoUser(code: RoleCode) {
  const found = DEMO_USERS.find((u) => u.roleCode === code);
  if (!found) throw new Error(`Demo user not found: ${code}`);
  return found;
}

describe('Fase 3 — Nusuk Shell, Navigation & Collapsible HeroHeader', () => {
  const originalInnerWidth = window.innerWidth;
  const originalIntersectionObserver = globalThis.IntersectionObserver;
  const originalScrollTo = window.scrollTo;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.statusBarSurface;

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1024,
    });

    const emp = getDemoUser('pegawai');
    useAuthStore.setState({
      profile: emp.profile,
      roles: emp.roles,
      assignedRoles: emp.roles,
      activeRoleCode: emp.roleCode,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'employee',
      primaryDashboard: 'employee',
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
    delete (window as unknown as Record<string, unknown>).TibyanNativeAndroid;
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    globalThis.IntersectionObserver = originalIntersectionObserver;
    window.scrollTo = originalScrollTo;
  });

  describe('1. HeroHeader 3-State (Default, Expanded, Compact Scroll), A11y & Role Guards', () => {
    it('renders mobile default state with safe-top clearance, leave balance, pending count, and expands via click, keyboard, and touch swipe', () => {
      const { rerender } = render(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            metrics={{
              remainingLeaveBalance: 9,
              pendingLeavesCount: 2,
              profileCompletenessScore: 78,
            }}
          />
        </MemoryRouter>
      );

      const hero = screen.getByTestId('employee-hero-header');
      expect(hero).toHaveAttribute('data-hero-state', 'default');
      expect(hero).toHaveAttribute('data-nx-hero-status-bar', 'true');

      // Full hero section & compact bar both account for iOS Dynamic Island / Android status bar safe-top
      const fullSection = screen.getByLabelText('Header layanan cepat pegawai');
      expect(fullSection.className).toContain('pt-[calc(var(--safe-top)+12px)]');

      const compactBar = screen.getByTestId('hero-compact-bar');
      expect(compactBar.className).toContain('pt-[calc(var(--safe-top)+8px)]');
      expect(compactBar).toHaveAttribute('aria-hidden', 'true');

      // Metrics rendered accurately
      expect(screen.getByTestId('hero-default-widget')).toHaveTextContent('Sisa cuti 9 hari');
      expect(screen.getByTestId('hero-pending-sub')).toHaveTextContent('2 pengajuan menunggu');

      // Expand handle: click toggles expanded state + mounts ProgressArc
      const handle = screen.getByTestId('hero-expand-handle');
      expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect(handle.className).toContain('min-w-[44px]');
      expect(handle.className).toContain('min-h-[44px]');

      fireEvent.click(handle);
      expect(handle).toHaveAttribute('aria-expanded', 'true');
      expect(hero).toHaveAttribute('data-hero-state', 'expanded');
      expect(screen.getByTestId('hero-expanded-arc-area')).toBeInTheDocument();
      const arc = screen.getByRole('img', { name: /Kelengkapan profil: 78%/i });
      expect(arc).toBeInTheDocument();

      // Keyboard Space collapses, Enter expands
      fireEvent.keyDown(handle, { key: ' ' });
      expect(handle).toHaveAttribute('aria-expanded', 'false');
      expect(hero).toHaveAttribute('data-hero-state', 'default');

      fireEvent.keyDown(handle, { key: 'Enter' });
      expect(handle).toHaveAttribute('aria-expanded', 'true');

      // Touch swipe up collapses, touch swipe down expands
      fireEvent.touchStart(handle, { touches: [{ clientY: 200 }] });
      fireEvent.touchEnd(handle, { changedTouches: [{ clientY: 140 }] });
      expect(handle).toHaveAttribute('aria-expanded', 'false');

      fireEvent.touchStart(handle, { touches: [{ clientY: 140 }] });
      fireEvent.touchEnd(handle, { changedTouches: [{ clientY: 200 }] });
      expect(handle).toHaveAttribute('aria-expanded', 'true');

      // When pendingLeavesCount === 0, pending subline is omitted cleanly
      rerender(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            metrics={{
              remainingLeaveBalance: 12,
              pendingLeavesCount: 0,
              profileCompletenessScore: 100,
            }}
          />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('hero-pending-sub')).not.toBeInTheDocument();
    });

    it('switches to sticky compact bar via IntersectionObserver using opacity+transform only (zero height animation) and scrolls back to top', () => {
      let observerCallback: IntersectionObserverCallback | null = null;
      const disconnectMock = vi.fn();

      class MockIntersectionObserver implements IntersectionObserver {
        readonly root = null;
        readonly rootMargin = '0px';
        readonly thresholds = [0];
        constructor(cb: IntersectionObserverCallback) {
          observerCallback = cb;
        }
        observe() {}
        unobserve() {}
        disconnect() {
          disconnectMock();
        }
        takeRecords(): IntersectionObserverEntry[] {
          return [];
        }
      }

      globalThis.IntersectionObserver = MockIntersectionObserver;
      const scrollToSpy = vi.fn();
      window.scrollTo = scrollToSpy;

      render(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            metrics={{ remainingLeaveBalance: 7, pendingLeavesCount: 1, profileCompletenessScore: 60 }}
          />
        </MemoryRouter>
      );

      const hero = screen.getByTestId('employee-hero-header');
      const compactBar = screen.getByTestId('hero-compact-bar');

      expect(compactBar.className).toContain('transition-[transform,opacity]');
      expect(compactBar.className).not.toContain('transition-[height');
      expect(compactBar).toHaveAttribute('aria-hidden', 'true');

      act(() => {
        observerCallback?.(
          [
            {
              isIntersecting: false,
              boundingClientRect: { top: -120 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver
        );
      });

      expect(hero).toHaveAttribute('data-hero-state', 'compact');
      expect(compactBar).toHaveAttribute('aria-hidden', 'false');
      expect(compactBar.className).toContain('opacity-100');

      // Clicking compact bar summary returns to top smoothly
      fireEvent.click(screen.getByRole('button', { name: 'Kembali ke ringkasan hero' }));
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(hero).toHaveAttribute('data-hero-state', 'default');

      // Re-scroll down then scroll back up to sentinel intersection
      act(() => {
        observerCallback?.(
          [
            {
              isIntersecting: false,
              boundingClientRect: { top: -80 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver
        );
      });
      expect(compactBar).toHaveAttribute('aria-hidden', 'false');

      act(() => {
        observerCallback?.(
          [
            {
              isIntersecting: true,
              boundingClientRect: { top: 240 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver
        );
      });
      expect(compactBar).toHaveAttribute('aria-hidden', 'true');
    });

    it('enforces canAccessModule role guards on hero quick actions (F-12), renders desktop non-sticky card, and supports Arabic RTL labels', () => {
      const navigateSpy = vi.fn();

      // Pegawai sees all 4 quick actions
      const { rerender } = render(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            onQuickActionNavigate={navigateSpy}
            metrics={{ remainingLeaveBalance: 5, pendingLeavesCount: 0, profileCompletenessScore: 80 }}
          />
        </MemoryRouter>
      );

      const quickStrip = screen.getByTestId('hero-quick-actions');
      expect(within(quickStrip).getByRole('button', { name: 'Ajukan Cuti' })).toBeInTheDocument();
      expect(within(quickStrip).getByRole('button', { name: 'Izin' })).toBeInTheDocument();
      expect(within(quickStrip).getByRole('button', { name: 'Paycheck' })).toBeInTheDocument();
      expect(within(quickStrip).getByRole('button', { name: 'Dokumen' })).toBeInTheDocument();

      fireEvent.click(within(quickStrip).getByRole('button', { name: 'Ajukan Cuti' }));
      expect(navigateSpy).toHaveBeenCalledWith('/leave');

      // Switch to Recruiter-only role (lacks paycheck_view & documents)
      const recruiter = getDemoUser('recruiter');
      act(() => {
        useAuthStore.setState({
          profile: recruiter.profile,
          roles: recruiter.roles,
          assignedRoles: recruiter.roles,
          activeRoleCode: recruiter.roleCode,
        });
      });

      rerender(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            onQuickActionNavigate={navigateSpy}
            metrics={{ remainingLeaveBalance: 5, pendingLeavesCount: 0, profileCompletenessScore: 80 }}
          />
        </MemoryRouter>
      );

      const restrictedStrip = screen.getByTestId('hero-quick-actions');
      expect(within(restrictedStrip).getByRole('button', { name: 'Ajukan Cuti' })).toBeInTheDocument();
      expect(within(restrictedStrip).getByRole('button', { name: 'Izin' })).toBeInTheDocument();
      expect(within(restrictedStrip).queryByRole('button', { name: 'Paycheck' })).not.toBeInTheDocument();
      expect(within(restrictedStrip).queryByRole('button', { name: 'Dokumen' })).not.toBeInTheDocument();

      // Desktop banner renders rounded-[32px] card with no drag handle or sticky bar
      rerender(
        <MemoryRouter>
          <HeroHeader
            variant="desktop"
            metrics={{ remainingLeaveBalance: 5, pendingLeavesCount: 1, profileCompletenessScore: 80 }}
          />
        </MemoryRouter>
      );
      const desktopHero = screen.getByTestId('employee-hero-header');
      expect(desktopHero.className).toContain('rounded-[32px]');
      expect(screen.queryByTestId('hero-expand-handle')).not.toBeInTheDocument();
      expect(screen.queryByTestId('hero-compact-bar')).not.toBeInTheDocument();

      // Arabic RTL locale on HeroHeader
      act(() => {
        const emp = getDemoUser('pegawai');
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
        });
        useUIStore.setState({ locale: 'ar' });
      });
      rerender(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            metrics={{ remainingLeaveBalance: 8, pendingLeavesCount: 1, profileCompletenessScore: 90 }}
          />
        </MemoryRouter>
      );
      expect(screen.getByTestId('hero-default-widget')).toHaveTextContent('رصيد الإجازة');
      expect(screen.getByRole('button', { name: 'طلب إجازة' })).toBeInTheDocument();
    });
  });

  describe('2. ProgressArc & NavGeoBadge Primitives', () => {
    it('clamps out-of-range values, renders gold-2 endpoint dot, and displays horizontal tabular percentage', () => {
      const { container, rerender } = render(
        <ProgressArc
          value={140}
          label="Kelengkapan Profil"
          sublabel="Status"
          variant="on-canvas"
          topIcon={<CalendarDays className="w-4 h-4" />}
        />
      );

      expect(screen.getByRole('img', { name: 'Kelengkapan Profil: 100%' })).toBeInTheDocument();
      expect(screen.getByText('100%').className).toContain('nx-tabular');
      expect(screen.getByText('100%').className).toContain('font-medium');
      const tipCircle = container.querySelector('circle[r="8"]');
      expect(tipCircle).toBeInTheDocument();
      expect(tipCircle).toHaveAttribute('fill', 'var(--nx-gold-2)');

      rerender(<ProgressArc value={-15} label="Kelengkapan Profil" variant="on-hero" />);
      expect(screen.getByRole('img', { name: 'Kelengkapan Profil: 0%' })).toBeInTheDocument();
    });

    it('renders NavGeoBadge with high-contrast #0A0A0A icon ink on gold medallion when active', () => {
      const { rerender } = render(
        <NavGeoBadge active={true} size="md">
          <span>Ikon</span>
        </NavGeoBadge>
      );
      const badge = screen.getByText('Ikon').closest('[data-nx-active-medallion="true"]');
      expect(badge).toBeInTheDocument();
      expect(badge?.className).toContain('text-[#0A0A0A]');
      expect(badge?.className).toContain('w-10 h-10');
      expect(badge?.querySelector('svg')).toHaveClass('fill-[var(--nx-gold)]');

      rerender(
        <NavGeoBadge active={true} size="sm">
          <span>IkonSm</span>
        </NavGeoBadge>
      );
      const smBadge = screen.getByText('IkonSm').closest('[data-nx-active-medallion="true"]');
      expect(smBadge?.className).toContain('w-7 h-7');

      rerender(
        <NavGeoBadge active={false} size="md">
          <span>Pasif</span>
        </NavGeoBadge>
      );
      expect(screen.getByText('Pasif').closest('[data-nx-active-medallion="true"]')).toBeNull();
    });
  });

  describe('3. EmployeeShell & AdminShell Flat BottomNav, Context Integration & Role-Dynamic Tabs', () => {
    function MockHomeWithHero() {
      const navigate = useNavigate();
      return (
        <div>
          <HeroHeader
            metrics={{ remainingLeaveBalance: 10, pendingLeavesCount: 1, profileCompletenessScore: 85 }}
          />
          <button type="button" onClick={() => navigate('/leave')}>
            Ke Cuti
          </button>
        </div>
      );
    }

    it('hides duplicate mobile EmployeeShell header when HeroHeader mounts on Home, preserves bottom padding above fixed bottom nav, and restores header on /leave', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 390,
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<EmployeeShell />}>
              <Route path="/" element={<MockHomeWithHero />} />
              <Route path="/leave" element={<div>Halaman Cuti Mock</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      // Home hero mounted -> duplicate EmployeeShell header suppressed
      expect(screen.getByTestId('employee-hero-header')).toBeInTheDocument();
      expect(container.querySelector('header.bg-\\[var\\(--nx-canvas\\)\\]')).toBeNull();

      // Main preserves safe bottom padding above bottom-nav even when top padding clears
      const mainEl = container.querySelector('main');
      expect(mainEl?.className).toContain('pb-[calc(92px+var(--safe-bottom,20px))]');
      expect(mainEl?.className).toContain('px-0 pt-0');

      // Bottom nav uses flat surface, no blur, no manual RTL left/right sliding math
      const bottomNav = screen.getByTestId('employee-bottom-nav');
      expect(bottomNav.className).toContain('bg-[var(--nx-surface)]');
      expect(bottomNav.className).not.toContain('backdrop-blur');
      expect(bottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(1);
      expect(bottomNav.innerHTML).not.toMatch(/style="[^"]*(left|right)\s*:/i);

      // Navigate to non-hero route (/leave) -> EmployeeShell mobile header returns
      fireEvent.click(screen.getByRole('button', { name: 'Ke Cuti' }));
      expect(screen.getByText('Halaman Cuti Mock')).toBeInTheDocument();
      expect(container.querySelector('header')).toBeInTheDocument();
      expect(mainEl?.className).toContain('px-5 pt-3');
    });

    it('renders dynamic AdminShell bottom-nav items per role without backdrop blur or sliding capsule', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 390,
      });

      const rolesToCheck: Array<{ roleCode: RoleCode; expectedLabel: string }> = [
        { roleCode: 'super_admin', expectedLabel: 'Pegawai' },
        { roleCode: 'admin_payroll', expectedLabel: 'Payroll' },
        { roleCode: 'kepala_unit', expectedLabel: 'Struktur' },
      ];

      for (const { roleCode, expectedLabel } of rolesToCheck) {
        const user = getDemoUser(roleCode);
        act(() => {
          useAuthStore.setState({
            profile: user.profile,
            roles: user.roles,
            assignedRoles: user.roles,
            activeRoleCode: user.roleCode,
            shellKind: 'admin',
          });
        });

        const expectedNav = getAdminMobileNavForRoles(user.roles);
        render(
          <MemoryRouter initialEntries={['/']}>
            <AdminShell />
          </MemoryRouter>
        );

        const bottomNav = screen.getByTestId('admin-bottom-nav');
        expect(bottomNav.className).toContain('bg-[var(--nx-surface)]');
        expect(bottomNav.className).not.toContain('backdrop-blur');
        expect(bottomNav.querySelectorAll('a')).toHaveLength(expectedNav.length);
        expect(within(bottomNav).getByText(expectedLabel)).toBeInTheDocument();
        expect(bottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(1);
        expect(bottomNav.innerHTML).not.toMatch(/style="[^"]*(left|right)\s*:/i);

        cleanup();
      }
    });

    it('renders desktop EmployeeShell floating card sidebar and collapsible AdminSidebar / AdminTopbar', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1280,
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );
      const empSidebar = screen.getByTestId('employee-sidebar');
      expect(empSidebar.className).toContain('bg-[var(--nx-surface)]');
      expect(empSidebar.className).toContain('rounded-[24px]');
      expect(empSidebar.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(1);
      cleanup();

      const admin = getDemoUser('super_admin');
      act(() => {
        useAuthStore.setState({
          profile: admin.profile,
          roles: admin.roles,
          assignedRoles: admin.roles,
          activeRoleCode: admin.roleCode,
          shellKind: 'admin',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
          <AdminTopbar />
        </MemoryRouter>
      );

      const sidebar = screen.getByTestId('admin-sidebar');
      expect(sidebar.className).toContain('w-[260px]');
      fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan sidebar' }));
      expect(sidebar.className).toContain('w-[72px]');
      fireEvent.click(screen.getByRole('button', { name: 'Buka sidebar' }));
      expect(sidebar.className).toContain('w-[260px]');

      expect(screen.getByLabelText('Pencarian global').className).toContain('neuo-search-input');
    });

    it('renders NotificationBell on-hero variant, RoleSwitcher drawer variant, and PortalJumperBanner cleanly', () => {
      const superAdmin = getDemoUser('super_admin');
      const hr = getDemoUser('admin_hr');
      act(() => {
        useAuthStore.setState({
          profile: superAdmin.profile,
          roles: [...superAdmin.roles, ...hr.roles],
          assignedRoles: [...superAdmin.roles, ...hr.roles],
          activeRoleCode: 'super_admin',
          isImpersonating: true,
          impersonatedAccount: {
            fullName: hr.profile.full_name,
            roleCode: 'admin_hr',
            roleName: 'Admin HR',
            branchName: 'Ponpes At Tibyan Ikhwan',
          },
          originalAdminSession: {
            profile: superAdmin.profile,
            roles: superAdmin.roles,
            assignedRoles: superAdmin.roles,
            activeRoleCode: 'super_admin',
            activeInstitution: DEMO_INSTITUTIONS[0],
          },
        });
      });

      render(
        <MemoryRouter>
          <div>
            <NotificationBell variant="on-hero" />
            <RoleSwitcher variant="drawer" />
            <PortalJumperBanner />
          </div>
        </MemoryRouter>
      );

      expect(screen.getByRole('button', { name: 'Notifikasi' }).className).toContain(
        'bg-[var(--nx-hero-glass)]'
      );

      const drawerTrigger = screen.getByTestId('role-switcher-drawer-trigger');
      fireEvent.click(drawerTrigger);
      expect(screen.getByTestId('role-switcher-menu')).toBeInTheDocument();

      const jumperBanner = screen.getByTestId('portal-jumper-banner');
      expect(jumperBanner.className).toContain('bg-[#0B3E22]');
      expect(screen.getByTestId('portal-jumper-revert-btn')).toBeInTheDocument();
    });
  });

  describe('4. Android/Capacitor StatusBar Bridge & Fase 3 Static Audits', () => {
    it('syncs Android status bar light/dark icon polarity safely and no-ops without crashing on web', async () => {
      const setStatusBarTheme = vi.fn();
      (window as unknown as Record<string, unknown>).TibyanNativeAndroid = {
        isNativeApk: () => false,
        setStatusBarTheme,
      };

      await syncStatusBarForSurface('hero');
      expect(setStatusBarTheme).toHaveBeenCalledWith(true);
      expect(document.documentElement.dataset.statusBarSurface).toBe('hero');

      await syncStatusBarForSurface('light');
      expect(setStatusBarTheme).toHaveBeenCalledWith(false);
      expect(document.documentElement.dataset.statusBarSurface).toBe('light');

      // When active hero status bar marker exists in DOM, syncStatusBarWithTheme(false) preserves hero icons
      const marker = document.createElement('div');
      marker.setAttribute('data-nx-hero-status-bar', 'true');
      document.body.appendChild(marker);

      await syncStatusBarWithTheme(false);
      expect(setStatusBarTheme).toHaveBeenLastCalledWith(true);

      marker.remove();
      await syncStatusBarWithTheme(false);
      expect(setStatusBarTheme).toHaveBeenLastCalledWith(false);

      // Web runtime without TibyanNativeAndroid does not throw
      delete (window as unknown as Record<string, unknown>).TibyanNativeAndroid;
      await expect(syncStatusBarForSurface('dark')).resolves.toBeUndefined();
      expect(document.documentElement.dataset.statusBarSurface).toBe('dark');
    });

    it('contains zero backdrop-blur or Nusuk brand string in Fase 3 shell, notification banner, and dev overlay files', () => {
      const rootDir = path.resolve(__dirname, '../../');
      const targetFiles = [
        'src/components/layout/HeroHeader.tsx',
        'src/components/layout/ProgressArc.tsx',
        'src/components/layout/PrayerScheduleModal.tsx',
        'src/utils/prayerTimes.ts',
        'src/components/layout/NavGeoIcon.tsx',
        'src/components/layout/EmployeeHeroContext.tsx',
        'src/components/layout/EmployeeShell.tsx',
        'src/components/layout/AdminShell.tsx',
        'src/components/layout/AdminSidebar.tsx',
        'src/components/layout/AdminTopbar.tsx',
        'src/components/layout/NotificationBell.tsx',
        'src/components/layout/RoleSwitcher.tsx',
        'src/components/layout/PortalJumperBanner.tsx',
        'src/components/layout/ThemeToggle.tsx',
        'src/components/layout/LocaleToggle.tsx',
        'src/components/notifications/PushNotificationBanner.tsx',
        'src/components/dev/DevRoleFixtureModal.tsx',
        'src/App.tsx',
      ];

      for (const relPath of targetFiles) {
        const content = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
        const codeWithoutComments = content
          .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, '');
        expect(codeWithoutComments, `${relPath} must not use backdrop-blur`).not.toContain('backdrop-blur');
        expect(codeWithoutComments, `${relPath} must not contain Nusuk brand string`).not.toMatch(/nusuk/i);
      }
    });
  });

  describe('5. Prayer Schedule, Hijriyah Date & Qibla Compass Integration (Screenshot 3 & 4)', () => {
    it('computes 6 daily prayers + 3 sunnah times, next prayer countdown, Hijriyah date, and Qibla metadata deterministically', () => {
      // Morning reference: 2026-11-12 at 08:30 WIB -> next prayer is Dzuhur
      const refMorning = new Date(2026, 10, 12, 8, 30, 0);
      const schedule = getDailyPrayerSchedule(refMorning);
      expect(schedule.mainPrayers).toHaveLength(6);
      expect(schedule.sunnahPrayers).toHaveLength(3);
      expect(schedule.mainPrayers.map((p) => p.id)).toEqual([
        'subuh',
        'syuruq',
        'dzuhur',
        'ashar',
        'maghrib',
        'isya',
      ]);

      const nextStatus = getNextPrayerStatus(refMorning);
      expect(nextStatus.nextPrayer.id).toBe('dzuhur');
      expect(nextStatus.previousPrayer.id).toBe('syuruq');
      expect(nextStatus.remainingTextId).toMatch(/Tersisa \d+ jam \d+ menit/);
      expect(nextStatus.progressPercent).toBeGreaterThanOrEqual(12);
      expect(nextStatus.progressPercent).toBeLessThanOrEqual(95);

      // Late night reference: 2026-11-12 at 22:15 WIB -> after Isya, next is Subuh
      const refNight = new Date(2026, 10, 12, 22, 15, 0);
      const nightStatus = getNextPrayerStatus(refNight);
      expect(nightStatus.nextPrayer.id).toBe('subuh');
      expect(nightStatus.previousPrayer.id).toBe('isya');

      // Hijri date conversion
      const hijri = getHijriDateInfo(refMorning);
      expect(hijri.year).toBe(1448);
      expect(hijri.formattedId).toContain('1448 H');
      expect(hijri.formattedGregorianId).toBe('12 November 2026');

      // Qibla metadata
      const qibla = getTibyanQiblaInfo();
      expect(qibla.bearingDegrees).toBe(293);
      expect(qibla.distanceLabelId).toContain('6.666 km');
    });

    it('renders Hijriyah badge, Prayer widget, switches to Prayer Arc mode (Screenshot 4), and opens Qibla & Prayer Schedule Modal (Screenshot 3)', () => {
      const refDate = new Date(2026, 10, 12, 8, 30, 0);

      render(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            referenceDate={refDate}
            metrics={{
              remainingLeaveBalance: 9,
              pendingLeavesCount: 1,
              profileCompletenessScore: 82,
            }}
          />
        </MemoryRouter>
      );

      // Hijri badge and Prayer widget are visible on HeroHeader
      expect(screen.getByTestId('hero-hijri-badge')).toHaveTextContent('1448 H');
      const prayerWidget = screen.getByTestId('hero-prayer-widget');
      expect(prayerWidget).toHaveTextContent('Dzuhur');
      expect(prayerWidget).toHaveTextContent('Tersisa');

      // Expand hero and switch arc mode to Prayer (Screenshot 4)
      fireEvent.click(screen.getByTestId('hero-expand-handle'));
      const prayerArcBtn = screen.getByTestId('hero-arc-mode-prayer');
      fireEvent.click(prayerArcBtn);

      expect(screen.getByRole('img', { name: /Dzuhur/i })).toBeInTheDocument();

      // Open PrayerScheduleModal (Screenshot 3)
      fireEvent.click(screen.getByTestId('hero-open-prayer-modal-btn'));
      const modal = screen.getByTestId('prayer-schedule-modal');
      expect(modal).toBeInTheDocument();
      expect(screen.getByTestId('qibla-compass-gauge')).toBeInTheDocument();
      expect(screen.getByTestId('active-prayer-pill')).toHaveTextContent('Dzuhur');
      expect(screen.getByTestId('active-prayer-pill')).toHaveTextContent('Berikutnya');

      // Expand Additional Sunnah Times
      const toggleSunnah = screen.getByTestId('toggle-sunnah-times');
      fireEvent.click(toggleSunnah);
      expect(screen.getByTestId('sunnah-times-panel')).toHaveTextContent('Qiyamul Lail');
      expect(screen.getByTestId('sunnah-times-panel')).toHaveTextContent('Imsak');
      expect(screen.getByTestId('sunnah-times-panel')).toHaveTextContent('Dhuha');

      // Close modal
      fireEvent.click(screen.getByTestId('close-prayer-modal-btn'));
      expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
    });
  });
});
