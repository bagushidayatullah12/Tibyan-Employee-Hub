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
  getPrayerTimeVisualTheme,
  getTibyanQiblaInfo,
} from '@/utils/prayerTimes';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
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
    it('clamps out-of-range values, renders monochrome ink endpoint dot on canvas and gold-2 on hero, and displays horizontal tabular percentage', () => {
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
      expect(tipCircle).toHaveAttribute('fill', 'var(--nx-ink)');

      rerender(<ProgressArc value={-15} label="Kelengkapan Profil" variant="on-hero" />);
      expect(screen.getByRole('img', { name: 'Kelengkapan Profil: 0%' })).toBeInTheDocument();
      expect(container.querySelector('circle[r="8"]')).toHaveAttribute('fill', 'var(--nx-gold-2)');
    });

    it('enforces chord-safe inner bounds and clear hierarchical slots when centerUnitText and bottomNote are provided', () => {
      const { container } = render(
        <ProgressArc
          value={64}
          size={224}
          strokeWidth={5}
          sublabel="Berikutnya · Dzuhur"
          centerValueText="12:11"
          centerUnitText="WIB"
          label="Tersisa 2 jam 6 menit"
          bottomNote="4 Jumadil Akhir 1448 H"
          topIcon={<CalendarDays className="w-3.5 h-3.5" />}
          ariaLabel="Dzuhur 12:11 - Tersisa 2 jam 6 menit"
        />
      );

      const dial = screen.getByRole('img', { name: 'Dzuhur 12:11 - Tersisa 2 jam 6 menit' });
      const radius = Number(dial.getAttribute('data-arc-radius'));
      expect(dial).toHaveAttribute('data-arc-size', '224');
      expect(radius).toBeGreaterThanOrEqual(100);

      const centerStack = container.querySelector('[data-arc-slot="center-stack"]') as HTMLElement;
      const eyebrow = container.querySelector('[data-arc-slot="eyebrow"]') as HTMLElement;
      const primaryValue = container.querySelector('[data-arc-slot="primary-value"]') as HTMLElement;
      const primaryUnit = container.querySelector('[data-arc-slot="primary-unit"]') as HTMLElement;
      const supportingLabel = container.querySelector('[data-arc-slot="supporting-label"]') as HTMLElement;
      const bottomNote = container.querySelector('[data-arc-slot="bottom-note"]') as HTMLElement;
      const topIconSlot = container.querySelector('[data-arc-slot="top-icon"]') as HTMLElement;

      expect(topIconSlot.style.width).toBe('32px');
      expect(topIconSlot.style.height).toBe('32px');

      // Lateral safe-zone constraints must sit strictly inside inner circle & bottom-mouth chord
      const innerDiameter = radius * 2 - 5;
      const bottomMouthClear = radius * Math.sqrt(3) - 5;
      expect(parseFloat(centerStack.style.maxWidth)).toBeLessThan(innerDiameter - 20);
      expect(parseFloat(eyebrow.style.maxWidth)).toBeLessThan(parseFloat(centerStack.style.maxWidth));
      expect(parseFloat(bottomNote.style.maxWidth)).toBeLessThan(bottomMouthClear - 10);

      // Clear descending visual hierarchy: focal time (30px+) >> countdown (12.5px+) > eyebrow/bottom note (11px)
      expect(primaryValue).toHaveTextContent('12:11');
      expect(primaryValue.className).toContain('text-[30px]');
      expect(primaryUnit).toHaveTextContent('WIB');
      expect(primaryUnit.closest('[dir="ltr"]')).toBeInTheDocument();
      expect(eyebrow).toHaveTextContent('Berikutnya · Dzuhur');
      expect(eyebrow.className).toContain('text-[11px]');
      expect(supportingLabel).toHaveTextContent('Tersisa 2 jam 6 menit');
      expect(supportingLabel.className).toContain('text-[12.5px]');
      expect(bottomNote).toHaveTextContent('4 Jumadil Akhir 1448 H');
      expect(bottomNote.className).toContain('text-[11px]');
      expect(bottomNote.className).toContain('bottom-0.5');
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

      // Main preserves safe bottom padding above fixed floating bottom-nav even when top padding clears
      const mainEl = container.querySelector('main');
      expect(mainEl?.className).toContain('pb-[calc(108px+var(--safe-bottom,20px))]');
      expect(mainEl?.className).toContain('px-0 pt-0');

      // Bottom nav is fixed and floating above bottom edge, uses dynamic Hero gradient surface, no blur, no manual RTL left/right sliding math
      const bottomNav = screen.getByTestId('employee-bottom-nav');
      expect(bottomNav).toHaveAttribute('data-floating-nav', 'true');
      expect(bottomNav).toHaveAttribute('data-prayer-phase');
      expect(bottomNav.className).toContain('fixed');
      expect(bottomNav.className).toContain('bottom-[calc(14px+var(--safe-bottom,0px))]');
      expect(bottomNav.className).toContain('inset-x-3');
      expect(bottomNav.className).toContain('max-w-[460px]');
      expect(bottomNav.className).toContain('rounded-[30px]');
      expect(bottomNav.className).not.toContain('bg-[var(--nx-surface)]');
      expect(bottomNav.className).not.toContain('rounded-t-[24px]');
      expect(bottomNav.className).not.toContain('backdrop-blur');
      expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toContain('linear-gradient');
      expect(bottomNav.style.backgroundImage).toBeTruthy();
      expect(bottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(0);
      expect(bottomNav.innerHTML).not.toContain('var(--nx-sidebar-active-bg)');
      expect(bottomNav.querySelectorAll('[data-bottom-nav-icon="active"]')).toHaveLength(1);
      expect(bottomNav.querySelectorAll('[data-bottom-nav-icon="inactive"]')).toHaveLength(4);
      const activeEmpIcon = bottomNav.querySelector('[data-bottom-nav-icon="active"]') as HTMLElement | null;
      const activeEmpSvg = activeEmpIcon?.querySelector('svg') as SVGElement | null;
      expect(activeEmpIcon).toHaveAttribute('data-icon-variant', 'fill');
      expect(activeEmpIcon).toHaveAttribute('data-static-icon-color', '#000000');
      expect(activeEmpIcon?.style.color).toBe('rgb(0, 0, 0)');
      expect(activeEmpSvg?.style.fill).toBe('#000000');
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
        { roleCode: 'kepala_unit', expectedLabel: 'KPI' },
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
        expect(bottomNav).toHaveAttribute('data-floating-nav', 'true');
        expect(bottomNav).toHaveAttribute('data-prayer-phase');
        expect(bottomNav.className).toContain('fixed');
        expect(bottomNav.className).toContain('bottom-[calc(14px+var(--safe-bottom,0px))]');
        expect(bottomNav.className).toContain('inset-x-3');
        expect(bottomNav.className).toContain('max-w-[460px]');
        expect(bottomNav.className).toContain('rounded-[30px]');
        expect(bottomNav.className).not.toContain('bg-[var(--nx-surface)]');
        expect(bottomNav.className).not.toContain('rounded-t-[24px]');
        expect(bottomNav.className).not.toContain('backdrop-blur');
        expect(bottomNav.style.getPropertyValue('--nx-hero-bg')).toContain('linear-gradient');
        expect(bottomNav.style.backgroundImage).toBeTruthy();
        expect(bottomNav.querySelectorAll('a')).toHaveLength(expectedNav.length);
        expect(within(bottomNav).getByText(expectedLabel)).toBeInTheDocument();
        expect(bottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(0);
        expect(bottomNav.innerHTML).not.toContain('var(--nx-sidebar-active-bg)');
        expect(bottomNav.querySelectorAll('[data-bottom-nav-icon="active"]')).toHaveLength(1);
        expect(bottomNav.querySelectorAll('[data-bottom-nav-icon="inactive"]')).toHaveLength(expectedNav.length - 1);
        const activeAdminIcon = bottomNav.querySelector('[data-bottom-nav-icon="active"]') as HTMLElement | null;
        const activeAdminSvg = activeAdminIcon?.querySelector('svg') as SVGElement | null;
        expect(activeAdminIcon).toHaveAttribute('data-icon-variant', 'fill');
        expect(activeAdminSvg?.style.fill).toBe('#000000');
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

      expect(screen.queryByLabelText('Pencarian global')).not.toBeInTheDocument();
      expect(screen.queryByTestId('admin-command-palette-trigger')).not.toBeInTheDocument();
      expect(screen.queryByText(/Cari cepat/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Keluar dari Akun' })).not.toBeInTheDocument();
    });

    it('removes global search box, shell source indicator, command palette trigger, and header logout button across AdminTopbar and EmployeeShell (all portals)', () => {
      const assertCleanPortalHeader = (headerEl: HTMLElement) => {
        expect(within(headerEl).queryByLabelText('Pencarian global')).not.toBeInTheDocument();
        expect(within(headerEl).queryByLabelText('البحث')).not.toBeInTheDocument();
        expect(within(headerEl).queryByTestId('admin-command-palette-trigger')).not.toBeInTheDocument();
        expect(within(headerEl).queryByTestId('employee-command-palette-trigger')).not.toBeInTheDocument();
        expect(within(headerEl).queryByTestId('shell-source-indicator-real')).not.toBeInTheDocument();
        expect(within(headerEl).queryByTestId('shell-source-indicator-demo')).not.toBeInTheDocument();
        expect(
          within(headerEl).queryByRole('button', { name: /Pencarian Cepat|Cari cepat|Cari layanan|بحث سريع/i })
        ).not.toBeInTheDocument();
        expect(within(headerEl).queryByText(/Cari cepat|Cari layanan|بحث\.\.\./i)).not.toBeInTheDocument();
        expect(within(headerEl).queryByText('Ctrl+K')).not.toBeInTheDocument();
        expect(within(headerEl).queryByText(/Data Terkini|Mode Simulasi/i)).not.toBeInTheDocument();
        expect(within(headerEl).queryByRole('textbox')).not.toBeInTheDocument();
        expect(within(headerEl).queryByRole('button', { name: 'Keluar dari Akun' })).not.toBeInTheDocument();
      };

      const portalRoles: RoleCode[] = [
        'super_admin',
        'pembina_yayasan',
        'admin_hr',
        'admin_payroll',
        'pimpinan_pesantren',
        'kepala_divisi',
        'kepala_unit',
        'recruiter',
      ];

      for (const roleCode of portalRoles) {
        const user = getDemoUser(roleCode);
        act(() => {
          useUIStore.setState({ locale: 'id' });
          useAuthStore.setState({
            profile: user.profile,
            roles: user.roles,
            assignedRoles: user.roles,
            activeRoleCode: user.roleCode,
            shellKind: 'admin',
          });
        });

        const { container } = render(
          <MemoryRouter>
            <AdminTopbar />
          </MemoryRouter>
        );

        const header = container.querySelector('header');
        expect(header).toBeInTheDocument();
        if (header) assertCleanPortalHeader(header);
        cleanup();
      }

      // Verifikasi Arabic locale pada AdminTopbar juga tidak merender search box, badge status, maupun tombol keluar
      const hrUser = getDemoUser('admin_hr');
      act(() => {
        useUIStore.setState({ locale: 'ar' });
        useAuthStore.setState({
          profile: hrUser.profile,
          roles: hrUser.roles,
          assignedRoles: hrUser.roles,
          activeRoleCode: hrUser.roleCode,
          shellKind: 'admin',
        });
      });

      const { container: arAdminContainer } = render(
        <MemoryRouter>
          <AdminTopbar />
        </MemoryRouter>
      );
      const arAdminHeader = arAdminContainer.querySelector('header');
      expect(arAdminHeader).toBeInTheDocument();
      if (arAdminHeader) assertCleanPortalHeader(arAdminHeader);
      cleanup();

      // Verifikasi EmployeeShell (Portal Pegawai) di desktop (>= 768px) maupun mobile (< 768px),
      // baik pada locale ID/AR maupun mode data live/simulasi
      const emp = getDemoUser('pegawai');
      for (const locale of ['id', 'ar'] as const) {
        for (const isDemoSession of [false, true]) {
          act(() => {
            useUIStore.setState({ locale, activeViewMode: 'employee' });
            useAuthStore.setState({
              profile: emp.profile,
              roles: emp.roles,
              assignedRoles: emp.roles,
              activeRoleCode: emp.roleCode,
              shellKind: 'employee',
              isDemoSession,
            });
          });

          for (const width of [1280, 375]) {
            Object.defineProperty(window, 'innerWidth', {
              writable: true,
              configurable: true,
              value: width,
            });
            act(() => {
              window.dispatchEvent(new Event('resize'));
            });

            const { container } = render(
              <MemoryRouter initialEntries={['/']}>
                <EmployeeShell />
              </MemoryRouter>
            );

            const header = container.querySelector('header');
            expect(header).toBeInTheDocument();
            if (header) assertCleanPortalHeader(header);
            cleanup();
          }
        }
      }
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
        'src/components/layout/FloatingBottomNav.tsx',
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

    it('renders Hijriyah badge, Prayer widget, switches to Prayer Arc mode (Screenshot 4), and opens Qibla & Prayer Schedule Modal (Screenshot 3)', async () => {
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

      const prayerDial = screen.getByRole('img', { name: /Dzuhur/i });
      expect(prayerDial).toBeInTheDocument();
      expect(prayerDial).toHaveAttribute('data-arc-size', '224');
      expect(prayerDial.querySelector('[data-arc-slot="eyebrow"]')).toHaveTextContent(
        /Berikutnya · Dzuhur/i
      );
      expect(prayerDial.querySelector('[data-arc-slot="primary-value"]')).toHaveTextContent(
        /\d{2}:\d{2}/
      );
      expect(prayerDial.querySelector('[data-arc-slot="primary-unit"]')).toHaveTextContent('WIB');
      expect(prayerDial.querySelector('[data-arc-slot="supporting-label"]')).toHaveTextContent(
        /Tersisa \d+ jam \d+ menit/
      );
      expect(prayerDial.querySelector('[data-arc-slot="bottom-note"]')).toHaveTextContent(/1448 H/);

      // CTA button below dial shows non-redundant schedule & Qibla action copy
      const openPrayerBtn = screen.getByTestId('hero-open-prayer-modal-btn');
      expect(openPrayerBtn).toHaveTextContent(/Jadwal Sholat & Kiblat/i);

      // Open PrayerScheduleModal (Screenshot 3)
      fireEvent.click(openPrayerBtn);
      const modal = await screen.findByTestId('prayer-schedule-modal', {}, { timeout: 5000 });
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

    it('renders Arabic RTL prayer dial hierarchy with LTR numeric clock readout and non-colliding open-mouth Hijri label', () => {
      useUIStore.setState({ locale: 'ar' });
      const refDate = new Date(2026, 10, 12, 8, 30, 0);

      render(
        <MemoryRouter>
          <HeroHeader
            variant="mobile"
            referenceDate={refDate}
            initialState="expanded"
            metrics={{
              remainingLeaveBalance: 12,
              pendingLeavesCount: 0,
              profileCompletenessScore: 54,
            }}
          />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('hero-arc-mode-prayer'));

      const prayerDial = screen.getByRole('img', { name: /الظهر/i });
      expect(prayerDial).toBeInTheDocument();
      const eyebrow = prayerDial.querySelector('[data-arc-slot="eyebrow"]') as HTMLElement;
      const primaryValue = prayerDial.querySelector('[data-arc-slot="primary-value"]') as HTMLElement;
      const bottomNote = prayerDial.querySelector('[data-arc-slot="bottom-note"]') as HTMLElement;

      expect(eyebrow).toHaveTextContent('التالية · الظهر');
      expect(eyebrow.className).not.toContain('uppercase');
      expect(primaryValue).toHaveTextContent(/\d{2}:\d{2}/);
      expect(primaryValue.closest('[dir="ltr"]')).toBeInTheDocument();
      expect(bottomNote).toHaveTextContent(/1448/);
      expect(screen.getByTestId('hero-open-prayer-modal-btn')).toHaveTextContent(
        /مواقيت الصلاة والقبلة/
      );
    });

    it('renders hero banner metadata with flat unshaded text separated by vertical pipe "|" delimiters and zero text-shadow', () => {
      render(
        <MemoryRouter>
          <HeroHeader
            portalKind="hr"
            roleTitleId="Admin HR Hub"
            branchLabel="Ponpes At Tibyan Ikhwan"
            displayName="FATTAH ALISYAHPUTRA HARAHAP, S.Pd."
          />
        </MemoryRouter>
      );

      const hero = screen.getByTestId('employee-hero-header');
      expect(hero).toBeInTheDocument();

      // Verify the pipe delimiter separates metadata cleanly
      expect(hero.textContent).toContain('Admin HR Hub');
      expect(hero.textContent).toContain('|');
      expect(hero.textContent).toContain('Ponpes At Tibyan Ikhwan');
      expect(hero.textContent).toContain('FATTAH ALISYAHPUTRA HARAHAP, S.Pd.');

      // Verify that CSS index.css specifies text-shadow: none !important for .nx-hero
      const cssContent = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
      expect(cssContent).toContain('.nx-hero *');
      expect(cssContent).toContain('text-shadow: none !important;');
    });

    it('accurately resolves all 12 atmospheric solar & prayer time phases across a 24-hour cycle', () => {
      const baseYear = 2026;
      const baseMonth = 10; // November (0-indexed)
      const baseDay = 12;

      // 1. Tengah Malam (02:00 WIB)
      const themeTengahMalam = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 2, 0, 0));
      expect(themeTengahMalam.phaseId).toBe('tengah_malam');
      expect(themeTengahMalam.phaseLabelId).toBe('Tengah Malam');
      expect(themeTengahMalam.isApproachingPrayer).toBe(false);

      // 2. Menjelang Subuh (04:35 WIB - Subuh is 04:46)
      const themeMenjelangSubuh = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 4, 35, 0));
      expect(themeMenjelangSubuh.phaseId).toBe('menjelang_subuh');
      expect(themeMenjelangSubuh.phaseLabelId).toBe('Menjelang Subuh');
      expect(themeMenjelangSubuh.isApproachingPrayer).toBe(true);

      // 3. Waktu Subuh (05:15 WIB)
      const themeSubuh = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 5, 15, 0));
      expect(themeSubuh.phaseId).toBe('subuh');
      expect(themeSubuh.phaseLabelId).toBe('Waktu Subuh');

      // 4. Waktu Syuruq (06:15 WIB - Syuruq is 06:02, Dhuha is 06:24)
      const themeSyuruq = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 6, 15, 0));
      expect(themeSyuruq.phaseId).toBe('syuruq');
      expect(themeSyuruq.phaseLabelId).toBe('Waktu Syuruq');

      // 5. Waktu Dhuha (08:30 WIB)
      const themeDhuha = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 8, 30, 0));
      expect(themeDhuha.phaseId).toBe('dhuha');
      expect(themeDhuha.phaseLabelId).toBe('Waktu Dhuha');

      // 6. Menjelang Siang (11:00 WIB)
      const themeMenjelangSiang = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 11, 0, 0));
      expect(themeMenjelangSiang.phaseId).toBe('menjelang_siang');
      expect(themeMenjelangSiang.phaseLabelId).toBe('Menjelang Siang');

      // 7a. Menjelang Dzuhur (12:00 WIB - Dzuhur is 12:09)
      const themeMenjelangDzuhur = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 12, 0, 0));
      expect(themeMenjelangDzuhur.phaseId).toBe('dzuhur');
      expect(themeMenjelangDzuhur.phaseLabelId).toBe('Menjelang Dzuhur');
      expect(themeMenjelangDzuhur.isApproachingPrayer).toBe(true);

      // 7b. Waktu Dzuhur (12:30 WIB)
      const themeDzuhur = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 12, 30, 0));
      expect(themeDzuhur.phaseId).toBe('dzuhur');
      expect(themeDzuhur.phaseLabelId).toBe('Waktu Dzuhur');
      expect(themeDzuhur.isApproachingPrayer).toBe(false);

      // 8. Menjelang Ashar (15:15 WIB - Ashar is 15:26)
      const themeMenjelangAshar = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 15, 15, 0));
      expect(themeMenjelangAshar.phaseId).toBe('menjelang_ashar');
      expect(themeMenjelangAshar.phaseLabelId).toBe('Menjelang Ashar');
      expect(themeMenjelangAshar.isApproachingPrayer).toBe(true);

      // 9. Waktu Ashar (15:45 WIB)
      const themeAshar = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 15, 45, 0));
      expect(themeAshar.phaseId).toBe('ashar');
      expect(themeAshar.phaseLabelId).toBe('Waktu Ashar');

      // 10. Waktu Sore (17:00 WIB)
      const themeSore = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 17, 0, 0));
      expect(themeSore.phaseId).toBe('sore');
      expect(themeSore.phaseLabelId).toBe('Waktu Sore');

      // 11a. Menjelang Maghrib (18:00 WIB - Maghrib is 18:12)
      const themeMenjelangMaghrib = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 18, 0, 0));
      expect(themeMenjelangMaghrib.phaseId).toBe('menjelang_maghrib');
      expect(themeMenjelangMaghrib.phaseLabelId).toBe('Menjelang Maghrib');
      expect(themeMenjelangMaghrib.isApproachingPrayer).toBe(true);

      // 11b. Waktu Maghrib (18:30 WIB)
      const themeMaghrib = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 18, 30, 0));
      expect(themeMaghrib.phaseId).toBe('menjelang_maghrib');
      expect(themeMaghrib.phaseLabelId).toBe('Waktu Maghrib');
      expect(themeMaghrib.isApproachingPrayer).toBe(false);

      // 12a. Menjelang Isya (19:15 WIB - Isya is 19:22)
      const themeMenjelangIsya = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 19, 15, 0));
      expect(themeMenjelangIsya.phaseId).toBe('isya');
      expect(themeMenjelangIsya.phaseLabelId).toBe('Menjelang Isya');
      expect(themeMenjelangIsya.isApproachingPrayer).toBe(true);

      // 12b. Malam & Isya (20:30 WIB)
      const themeIsya = getPrayerTimeVisualTheme(new Date(baseYear, baseMonth, baseDay, 20, 30, 0));
      expect(themeIsya.phaseId).toBe('isya');
      expect(themeIsya.phaseLabelId).toBe('Malam & Isya');
      expect(themeIsya.isApproachingPrayer).toBe(false);
    });

    it('verifies that all 12 phase gradients maintain strict WCAG AA (>= 4.5:1) contrast against #FFFFFF and 85% white', () => {
      function hexToRgb(hex: string): [number, number, number] {
        const clean = hex.replace('#', '');
        const n = parseInt(clean, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }

      function relLuminance([r, g, b]: [number, number, number]): number {
        const [rs, gs, bs] = [r, g, b].map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
      }

      function calcContrast(fgRgb: [number, number, number], bgRgb: [number, number, number]): number {
        const l1 = relLuminance(fgRgb);
        const l2 = relLuminance(bgRgb);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      const sampleHours = [2, 4.8, 5.3, 6.3, 8.5, 11, 12.2, 12.8, 15.4, 16.2, 17.2, 18.25, 18.7, 19.5, 21];

      for (const h of sampleHours) {
        const mins = Math.floor(h * 60);
        const date = new Date(2026, 10, 12, Math.floor(mins / 60), mins % 60, 0);
        const theme = getPrayerTimeVisualTheme(date);

        const stops: string[] = [
          ...(theme.heroBgLight.match(/#[0-9a-f]{6}/gi) ?? []),
          ...(theme.heroBgDark.match(/#[0-9a-f]{6}/gi) ?? []),
          ...(theme.sidebarBgLight.match(/#[0-9a-f]{6}/gi) ?? []),
          ...(theme.sidebarBgDark.match(/#[0-9a-f]{6}/gi) ?? []),
        ];

        expect(stops.length).toBeGreaterThanOrEqual(12);

        for (const stopHex of stops) {
          const bgRgb = hexToRgb(stopHex);
          const whiteRgb: [number, number, number] = [255, 255, 255];
          const white85Rgb: [number, number, number] = [
            Math.round(255 * 0.85 + bgRgb[0] * 0.15),
            Math.round(255 * 0.85 + bgRgb[1] * 0.15),
            Math.round(255 * 0.85 + bgRgb[2] * 0.15),
          ];

          const contrastWhite = calcContrast(whiteRgb, bgRgb);
          const contrastWhite85 = calcContrast(white85Rgb, bgRgb);

          expect(contrastWhite, `Theme ${theme.phaseId} stop ${stopHex} vs #FFFFFF`).toBeGreaterThanOrEqual(4.5);
          expect(contrastWhite85, `Theme ${theme.phaseId} stop ${stopHex} vs 85% white`).toBeGreaterThanOrEqual(4.5);
        }

        // Verify sidebar solar accent has >= 4.5:1 on dark sky stop and >= 10:1 with #0A0A0A medallion ink
        const accentLightRgb = hexToRgb(theme.sidebarAccentColorLight);
        const sidebarMidHex = (theme.sidebarBgLight.match(/#[0-9a-f]{6}/gi) ?? [])[1] ?? '#064E3B';
        expect(calcContrast(accentLightRgb, hexToRgb(sidebarMidHex))).toBeGreaterThanOrEqual(4.5);
        expect(calcContrast(accentLightRgb, [10, 10, 10])).toBeGreaterThanOrEqual(10);
      }
    });

    it('renders dynamic prayer phase attributes and updates prayer widget & modal styling', async () => {
      // 18:00 WIB -> Menjelang Maghrib (Maghrib on 2026-11-12 is 18:12)
      const menjelangMaghribDate = new Date(2026, 10, 12, 18, 0, 0);

      render(
        <MemoryRouter>
          <HeroHeader referenceDate={menjelangMaghribDate} />
        </MemoryRouter>
      );

      const hero = screen.getByTestId('employee-hero-header');
      expect(hero).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      expect(hero).toHaveAttribute('data-prayer-approaching', 'true');

      // Click prayer widget to open PrayerScheduleModal
      fireEvent.click(screen.getByTestId('hero-prayer-widget'));

      const modalWash = await screen.findByTestId('prayer-modal-header-wash', {}, { timeout: 5000 });
      expect(modalWash).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      expect(screen.getByTestId('modal-prayer-phase-badge')).toHaveTextContent('Menjelang Maghrib');
    });

    it('dynamically synchronizes AdminSidebar and EmployeeShell sidebar gradients with active HeroBanner prayer phase', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1280,
      });

      const dhuhaDate = new Date(2026, 10, 12, 8, 30, 0);
      const maghribDate = new Date(2026, 10, 12, 18, 0, 0);

      act(() => {
        useDevPrayerSimulatorStore.getState().setSimulatedDate(dhuhaDate);
      });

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
        </MemoryRouter>
      );

      const adminSidebar = screen.getByTestId('admin-sidebar');
      expect(adminSidebar).toHaveAttribute('data-prayer-phase', 'dhuha');
      const dhuhaTheme = getPrayerTimeVisualTheme(dhuhaDate);
      const dhuhaHeroStops = dhuhaTheme.heroBgLight.match(/#[0-9a-f]{6}/gi) ?? [];
      const dhuhaSidebarBg = adminSidebar.style.getPropertyValue('--nx-sidebar-bg');
      const dhuhaSidebarAccent = adminSidebar.style.getPropertyValue('--nx-sidebar-accent');
      expect(dhuhaSidebarBg).toContain('linear-gradient');
      for (const stop of dhuhaHeroStops) {
        expect(dhuhaSidebarBg).toContain(stop);
      }
      expect(adminSidebar.style.backgroundImage).toBeTruthy();

      // Switch phase to Menjelang Maghrib and verify AdminSidebar gradient & accents dynamically update
      act(() => {
        useDevPrayerSimulatorStore.getState().setSimulatedDate(maghribDate);
      });

      expect(adminSidebar).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      const maghribTheme = getPrayerTimeVisualTheme(maghribDate);
      const maghribHeroStops = maghribTheme.heroBgLight.match(/#[0-9a-f]{6}/gi) ?? [];
      const maghribSidebarBg = adminSidebar.style.getPropertyValue('--nx-sidebar-bg');
      const maghribSidebarAccent = adminSidebar.style.getPropertyValue('--nx-sidebar-accent');
      expect(maghribSidebarBg).toContain('linear-gradient');
      for (const stop of maghribHeroStops) {
        expect(maghribSidebarBg).toContain(stop);
      }
      expect(maghribSidebarBg).not.toBe(dhuhaSidebarBg);
      expect(maghribSidebarAccent).not.toBe(dhuhaSidebarAccent);

      const adminOrnament = within(adminSidebar).getByTestId('sidebar-ornament-layer');
      expect(adminOrnament).toHaveAttribute('data-ornament-style', 'subtle-noise-grain');
      expect(adminOrnament).toHaveAttribute('data-noise-texture', 'subtle-monochromatic-grain');
      expect(adminOrnament.querySelector('feTurbulence')).toBeInTheDocument();
      expect(adminOrnament.querySelector('pattern')).toBeNull();
      expect(adminOrnament.querySelector('polygon')).toBeNull();

      cleanup();

      // Verify EmployeeShell desktop sidebar also syncs dynamically (gradient + active medallion fill + subtle noise texture)
      const emp = getDemoUser('pegawai');
      act(() => {
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
          shellKind: 'employee',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      const empSidebar = screen.getByTestId('employee-sidebar');
      expect(empSidebar).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      expect(empSidebar.style.getPropertyValue('--nx-sidebar-bg')).toBe(maghribSidebarBg);
      expect(empSidebar.style.getPropertyValue('--nx-sidebar-accent')).toBe(maghribSidebarAccent);
      const empOrnament = within(empSidebar).getByTestId('sidebar-ornament-layer');
      expect(empOrnament).toHaveAttribute('data-ornament-style', 'subtle-noise-grain');
      expect(empOrnament).toHaveAttribute('data-noise-texture', 'subtle-monochromatic-grain');
      expect(empOrnament.querySelector('feTurbulence')).toBeInTheDocument();
      expect(empOrnament.querySelector('pattern')).toBeNull();
      expect(empOrnament.querySelector('polygon')).toBeNull();
      const activeMedallionSvg = empSidebar.querySelector('[data-nx-active-medallion="true"] svg') as SVGElement | null;
      expect(activeMedallionSvg?.style.fill).toBe('var(--nx-sidebar-accent)');

      // Reset simulator state cleanly
      act(() => {
        useDevPrayerSimulatorStore.getState().resetToLiveTime();
      });
    });

    it('dynamically synchronizes floating EmployeeShell and AdminShell bottom navbars with active HeroBanner colors & dark mode', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 390,
      });

      const dhuhaDate = new Date(2026, 10, 12, 8, 30, 0);
      const maghribDate = new Date(2026, 10, 12, 18, 0, 0);
      const dhuhaTheme = getPrayerTimeVisualTheme(dhuhaDate);
      const maghribTheme = getPrayerTimeVisualTheme(maghribDate);

      // 1. EmployeeShell mobile floating bottom nav synced with Dhuha hero gradient
      const emp = getDemoUser('pegawai');
      act(() => {
        useUIStore.setState({ theme: 'light', locale: 'id', activeViewMode: 'employee' });
        useDevPrayerSimulatorStore.getState().setSimulatedDate(dhuhaDate);
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
          shellKind: 'employee',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      const empBottomNav = screen.getByTestId('employee-bottom-nav');
      expect(empBottomNav).toHaveAttribute('data-floating-nav', 'true');
      expect(empBottomNav).toHaveAttribute('data-prayer-phase', 'dhuha');
      const dhuhaNavHeroBg = empBottomNav.style.getPropertyValue('--nx-hero-bg');
      const dhuhaNavAccent = empBottomNav.style.getPropertyValue('--nx-sidebar-accent');
      for (const stop of dhuhaTheme.heroBgLight.match(/#[0-9a-f]{6}/gi) ?? []) {
        expect(dhuhaNavHeroBg).toContain(stop);
        expect(empBottomNav.style.backgroundImage).toContain(stop);
      }

      expect(empBottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(0);
      expect(empBottomNav.innerHTML).not.toContain('var(--nx-sidebar-active-bg)');
      const empActiveIcon = empBottomNav.querySelector('[data-bottom-nav-icon="active"]') as HTMLElement | null;
      const empActiveSvg = empActiveIcon?.querySelector('svg') as SVGElement | null;
      expect(empActiveIcon).toHaveAttribute('data-icon-variant', 'fill');
      expect(empActiveIcon?.style.color).toBe('rgb(0, 0, 0)');
      expect(empActiveSvg?.style.fill).toBe('#000000');

      // Switch to Menjelang Maghrib -> floating bottom nav background updates in sync with Hero Banner,
      // while the active filled icon color remains statically pure black (#000000)
      act(() => {
        useDevPrayerSimulatorStore.getState().setSimulatedDate(maghribDate);
      });

      expect(empBottomNav).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      const maghribNavHeroBg = empBottomNav.style.getPropertyValue('--nx-hero-bg');
      const maghribNavAccent = empBottomNav.style.getPropertyValue('--nx-sidebar-accent');
      for (const stop of maghribTheme.heroBgLight.match(/#[0-9a-f]{6}/gi) ?? []) {
        expect(maghribNavHeroBg).toContain(stop);
        expect(empBottomNav.style.backgroundImage).toContain(stop);
      }
      expect(maghribNavHeroBg).not.toBe(dhuhaNavHeroBg);
      expect(maghribNavAccent).not.toBe(dhuhaNavAccent);
      expect((empBottomNav.querySelector('[data-bottom-nav-icon="active"]') as HTMLElement | null)?.style.color).toBe(
        'rgb(0, 0, 0)'
      );
      expect((empBottomNav.querySelector('[data-bottom-nav-icon="active"] svg') as SVGElement | null)?.style.fill).toBe(
        '#000000'
      );

      // Switch to Dark mode -> uses dark Hero gradient (heroBgDark), icon stays static black (#000000)
      act(() => {
        useUIStore.setState({ theme: 'dark' });
      });
      const darkMaghribNavHeroBg = empBottomNav.style.getPropertyValue('--nx-hero-bg');
      for (const stop of maghribTheme.heroBgDark.match(/#[0-9a-f]{6}/gi) ?? []) {
        expect(darkMaghribNavHeroBg).toContain(stop);
      }
      expect(darkMaghribNavHeroBg).not.toBe(maghribNavHeroBg);
      expect((empBottomNav.querySelector('[data-bottom-nav-icon="active"] svg') as SVGElement | null)?.style.fill).toBe(
        '#000000'
      );

      cleanup();

      // 2. AdminShell (Admin HR) mobile floating bottom nav synced dynamically with Hero Banner too
      const hrAdmin = getDemoUser('admin_hr');
      act(() => {
        useUIStore.setState({ theme: 'light', locale: 'id', activeViewMode: 'admin' });
        useAuthStore.setState({
          profile: hrAdmin.profile,
          roles: hrAdmin.roles,
          assignedRoles: hrAdmin.roles,
          activeRoleCode: hrAdmin.roleCode,
          shellKind: 'admin',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminShell />
        </MemoryRouter>
      );

      const adminBottomNav = screen.getByTestId('admin-bottom-nav');
      expect(adminBottomNav).toHaveAttribute('data-floating-nav', 'true');
      expect(adminBottomNav).toHaveAttribute('data-prayer-phase', 'menjelang_maghrib');
      expect(adminBottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(maghribNavHeroBg);
      expect(adminBottomNav.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(0);
      expect((adminBottomNav.querySelector('[data-bottom-nav-icon="active"] svg') as SVGElement | null)?.style.fill).toBe(
        '#000000'
      );

      act(() => {
        useDevPrayerSimulatorStore.getState().setSimulatedDate(dhuhaDate);
      });
      expect(adminBottomNav).toHaveAttribute('data-prayer-phase', 'dhuha');
      expect(adminBottomNav.style.getPropertyValue('--nx-hero-bg')).toBe(dhuhaNavHeroBg);
      expect((adminBottomNav.querySelector('[data-bottom-nav-icon="active"] svg') as SVGElement | null)?.style.fill).toBe(
        '#000000'
      );

      // Clean reset
      act(() => {
        useUIStore.setState({ theme: 'light' });
        useDevPrayerSimulatorStore.getState().resetToLiveTime();
      });
    });

    it('enforces proportional 8px+ nav spacing, 44px touch targets, Plus Jakarta Sans 700/modular typography, and calm resting nav item borders in sidebars', () => {
      const admin = getDemoUser('super_admin');
      act(() => {
        useAuthStore.setState({
          profile: admin.profile,
          roles: admin.roles,
          assignedRoles: admin.roles,
          activeRoleCode: admin.roleCode,
          shellKind: 'admin',
        });
        useUIStore.setState({ isSidebarOpen: true });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
        </MemoryRouter>
      );

      const adminSidebar = screen.getByTestId('admin-sidebar');
      const brandHeading = within(adminSidebar).getByText('Tibyan Employee Hub');
      expect(brandHeading.className).toContain('font-heading');
      expect(brandHeading.className).toContain('text-base');

      const navGroups = adminSidebar.querySelectorAll('nav');
      expect(navGroups.length).toBeGreaterThan(0);
      for (const nav of Array.from(navGroups)) {
        expect(nav.className).toContain('gap-2');
      }

      const adminLinks = within(adminSidebar).getAllByRole('link');
      expect(adminLinks.length).toBeGreaterThan(2);
      for (const link of adminLinks) {
        expect(link.className).toContain('min-h-[44px]');
        expect(link.className).toContain('text-sm');
        expect(link.className).toContain('leading-5');
        expect(link.innerHTML).toContain('gap-3');
      }

      // Collapsed mode retains clean 44x44 targets inside w-[72px] rail
      fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan sidebar' }));
      expect(adminSidebar.className).toContain('w-[72px]');
      for (const link of within(adminSidebar).getAllByRole('link')) {
        expect(link.className).toContain('w-11');
        expect(link.className).toContain('h-11');
      }
      cleanup();

      // Verify EmployeeShell desktop sidebar matches spacing & typography standards
      const emp = getDemoUser('pegawai');
      act(() => {
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
          shellKind: 'employee',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      const empSidebar = screen.getByTestId('employee-sidebar');
      const empBrandHeading = within(empSidebar).getByText('Tibyan Employee Hub');
      expect(empBrandHeading.className).toContain('font-heading');
      expect(empBrandHeading.className).toContain('text-base');

      const empNavListWrapper = empSidebar.querySelector('nav > div');
      expect(empNavListWrapper?.className).toContain('gap-2');

      const empLinks = within(empSidebar).getAllByRole('link');
      expect(empLinks.length).toBeGreaterThan(2);
      for (const link of empLinks) {
        expect(link.className).toContain('min-h-[44px]');
        expect(link.className).toContain('text-sm');
        expect(link.className).toContain('leading-5');
      }

      // Verify resting .neuo-sidebar-nav-item CSS uses calm transparent surface/border without heavy stacked borders
      const cssSource = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');
      const navItemBlockMatch = cssSource.match(/\.neuo-sidebar-nav-item\s*\{[\s\S]*?\}/);
      expect(navItemBlockMatch?.[0]).toContain('background-color: transparent;');
      expect(navItemBlockMatch?.[0]).toContain('border: 1px solid transparent;');
    });

    it('replaces all Sparkles and similar AI-star icons with semantic Remix Icons across all portals and menus', () => {
      const rootDir = path.resolve(__dirname, '../../');
      const walkTsFiles = (dir: string): string[] => {
        const out: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) out.push(...walkTsFiles(full));
          else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
        }
        return out;
      };

      const sourceFiles = [
        ...walkTsFiles(path.join(rootDir, 'src/components')),
        ...walkTsFiles(path.join(rootDir, 'src/pages')),
      ];
      expect(sourceFiles.length).toBeGreaterThan(20);

      for (const filePath of sourceFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        expect(content, `Forbidden Sparkles/Wand/RiSparkling in ${filePath}`).not.toMatch(
          /\b(Sparkles|Sparkle|Wand|Wand2|WandSparkles|RiSparkling\w*)\b/
        );
      }

      // Verify rendered Remix Icon SVGs inside AdminSidebar and EmployeeShell footer badges
      const admin = getDemoUser('super_admin');
      act(() => {
        useAuthStore.setState({
          profile: admin.profile,
          roles: admin.roles,
          assignedRoles: admin.roles,
          activeRoleCode: admin.roleCode,
          shellKind: 'admin',
        });
        useUIStore.setState({ isSidebarOpen: true });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
        </MemoryRouter>
      );
      const adminFooterText = within(screen.getByTestId('admin-sidebar')).getByText('Sistem Kepegawaian');
      expect(adminFooterText.parentElement?.querySelector('svg.remixicon')).toBeInTheDocument();
      cleanup();

      const emp = getDemoUser('pegawai');
      act(() => {
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
          shellKind: 'employee',
        });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );
      const empFooterText = within(screen.getByTestId('employee-sidebar')).getByText('Portal Layanan Pegawai');
      expect(empFooterText.parentElement?.querySelector('svg.remixicon')).toBeInTheDocument();
    });

    it('widens PrayerScheduleModal into a two-column desktop layout (md/lg) while preserving normal mobile layout', async () => {
      render(
        <MemoryRouter>
          <HeroHeader
            portalKind="hr"
            roleTitleId="Admin HR Hub"
            branchLabel="Ponpes At Tibyan Ikhwan"
            displayName="FATTAH ALISYAHPUTRA HARAHAP, S.Pd."
          />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('hero-prayer-widget'));
      const modal = await screen.findByTestId('prayer-schedule-modal', {}, { timeout: 5000 });
      expect(modal.className).toContain('z-[70]');

      const card = screen.getByTestId('prayer-modal-dialog-card');
      // Normal mobile width & vertical stack
      expect(card.className).toContain('max-w-[440px]');
      expect(card.className).toContain('min-h-dvh');
      expect(card.className).toContain('flex-col');
      // Wide responsive desktop mode
      expect(card.className).toContain('md:max-w-[820px]');
      expect(card.className).toContain('lg:max-w-[920px]');
      expect(card.className).toContain('md:flex-row');

      const washPanel = screen.getByTestId('prayer-modal-header-wash');
      expect(washPanel.className).toContain('md:w-[44%]');
      expect(washPanel.className).toContain('md:border-e');

      const schedulePanel = screen.getByTestId('prayer-modal-schedule-panel');
      expect(schedulePanel.className).toContain('flex-1');
      expect(schedulePanel.className).toContain('md:min-w-0');
      expect(within(schedulePanel).getByText('Jadwal Sholat Hari Ini')).toBeInTheDocument();

      // Desktop close button closes modal cleanly
      fireEvent.click(screen.getByRole('button', { name: 'Tutup modal jadwal sholat' }));
      expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
    });

    it('blends light/dark app header seamlessly into gold gradient on all non-dashboard routes across all portals while excluding / dashboard', () => {
      const rootDir = path.resolve(__dirname, '../../');
      const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf-8');

      expect(indexCss).toContain('--nx-portal-gold-canvas:');
      expect(indexCss).toContain('.nx-portal-non-dashboard-canvas');
      expect(indexCss).toContain('.nx-header-melt');
      expect(indexCss).toContain('.nx-portal-non-dashboard-canvas main .nx-wash-gold');
      expect(indexCss).toContain('var(--nx-portal-gold-canvas)');
      expect(indexCss).not.toContain('backdrop-blur');

      // 1. EmployeeShell (Mobile & Desktop) excludes '/' and enables seamless gold melt on non-dashboard routes
      const emp = getDemoUser('pegawai');
      act(() => {
        useAuthStore.setState({
          profile: emp.profile,
          roles: emp.roles,
          assignedRoles: emp.roles,
          activeRoleCode: emp.roleCode,
          shellKind: 'employee',
        });
      });

      for (const width of [390, 1280]) {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: width,
        });
        act(() => {
          window.dispatchEvent(new Event('resize'));
        });

        // Dashboard '/' MUST NOT get non-dashboard gold canvas or header melt
        const dashRender = render(
          <MemoryRouter initialEntries={['/']}>
            <EmployeeShell />
          </MemoryRouter>
        );
        expect(dashRender.container.querySelector('.nx-portal-non-dashboard-canvas')).toBeNull();
        expect(dashRender.container.querySelector('.nx-header-melt')).toBeNull();
        cleanup();

        // Non-dashboard routes MUST melt header cleanly into gold gradient
        for (const nonDashRoute of ['/leave', '/permissions', '/payroll', '/employees', '/menu', '/settings']) {
          const routeRender = render(
            <MemoryRouter initialEntries={[nonDashRoute]}>
              <EmployeeShell />
            </MemoryRouter>
          );
          const canvasEl = routeRender.container.querySelector('.nx-portal-non-dashboard-canvas');
          const headerEl = routeRender.container.querySelector('header');
          expect(canvasEl).toBeInTheDocument();
          expect(headerEl).toBeInTheDocument();
          expect(headerEl?.className).toContain('nx-header-melt');
          expect(headerEl?.className).not.toContain('bg-[var(--nx-canvas)]');
          expect(headerEl?.className).not.toContain('border-b');
          expect(headerEl?.className).not.toContain('backdrop-blur');
          cleanup();
        }
      }

      // 2. AdminShell & AdminTopbar across all 8 Admin/Operational portals (Mobile & Desktop)
      const adminPortalRoles: RoleCode[] = [
        'super_admin',
        'pembina_yayasan',
        'admin_hr',
        'admin_payroll',
        'pimpinan_pesantren',
        'kepala_divisi',
        'kepala_unit',
        'recruiter',
      ];

      for (const roleCode of adminPortalRoles) {
        const portalUser = getDemoUser(roleCode);
        act(() => {
          useAuthStore.setState({
            profile: portalUser.profile,
            roles: portalUser.roles,
            assignedRoles: portalUser.roles,
            activeRoleCode: portalUser.roleCode,
            shellKind: 'admin',
          });
        });

        for (const width of [390, 1280]) {
          Object.defineProperty(window, 'innerWidth', {
            writable: true,
            configurable: true,
            value: width,
          });
          act(() => {
            window.dispatchEvent(new Event('resize'));
          });

          // Home/Dashboard '/' remains untouched
          const adminDash = render(
            <MemoryRouter initialEntries={['/']}>
              <AdminShell />
            </MemoryRouter>
          );
          expect(adminDash.container.querySelector('.nx-portal-non-dashboard-canvas')).toBeNull();
          expect(adminDash.container.querySelector('header')?.className).toContain('bg-[var(--nx-canvas)]');
          expect(adminDash.container.querySelector('header')?.className).not.toContain('nx-header-melt');
          cleanup();

          // Non-dashboard menu activates seamless gold melt
          const adminSub = render(
            <MemoryRouter initialEntries={['/employees']}>
              <AdminShell />
            </MemoryRouter>
          );
          const canvasEl = adminSub.container.querySelector('.nx-portal-non-dashboard-canvas');
          const headerEl = adminSub.container.querySelector('header');
          expect(canvasEl).toBeInTheDocument();
          expect(headerEl).toBeInTheDocument();
          expect(headerEl?.className).toContain('nx-header-melt');
          expect(headerEl?.className).not.toContain('bg-[var(--nx-canvas)]');
          expect(headerEl?.className).not.toContain('border-b');
          expect(headerEl?.className).not.toContain('backdrop-blur');
          cleanup();
        }
      }
    });
  });
});
