import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  AnimatedRouteStage,
  TibyanMotionProvider,
} from '@/components/motion/TibyanMotionPrimitives';
import { AdminShell } from '@/components/layout/AdminShell';
import { AdminTopbar } from '@/components/layout/AdminTopbar';
import {
  resetMotionBootStateForTests,
  runGpuRouteStageTransition,
} from '@/utils/motionEngine';
import { scheduleRouteScrollReset } from '@/utils/scrollReset';
import {
  preloadRouteByPath,
  resetRoutePreloaderCacheForTests,
  scheduleIdlePortalRoutesWarmup,
} from '@/utils/routePreloader';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';

function readSource(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

describe('Comprehensive Seamless & Fluid Menu-to-Menu Transitions', () => {
  beforeEach(() => {
    cleanup();
    resetMotionBootStateForTests();
    resetRoutePreloaderCacheForTests();
    delete window.__TIBYAN_FORCE_MOTION__;
    document.documentElement.removeAttribute('data-reduced-motion');

    const hrAdmin = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;
    useAuthStore.setState({
      profile: hrAdmin.profile,
      roles: hrAdmin.roles,
      assignedRoles: hrAdmin.roles,
      activeRoleCode: 'admin_hr',
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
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
    resetMotionBootStateForTests();
    resetRoutePreloaderCacheForTests();
    delete window.__TIBYAN_FORCE_MOTION__;
    document.documentElement.removeAttribute('data-reduced-motion');
  });

  it('keeps a single stable DOM stage node across route switches and runs GPU Web Animations API transitions with rapid-switch cancellation', () => {
    window.__TIBYAN_FORCE_MOTION__ = true;

    const cancelSpies: Array<ReturnType<typeof vi.fn>> = [];
    const animateSpy = vi.fn(() => {
      const cancel = vi.fn();
      cancelSpies.push(cancel);
      return {
        cancel,
        finished: Promise.resolve(),
      } as unknown as Animation;
    });

    const originalAnimate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animateSpy;

    try {
      const { rerender } = render(
        <TibyanMotionProvider>
          <AnimatedRouteStage routeKey="admin:/">
            <div>Halaman Dashboard</div>
          </AnimatedRouteStage>
        </TibyanMotionProvider>
      );

      const stageInitial = screen.getByTestId('nx-animated-route-stage');
      // Initial mount must NOT animate (preserves instant LCP paint)
      expect(animateSpy).not.toHaveBeenCalled();

      // Switch 1: / -> /leave
      rerender(
        <TibyanMotionProvider>
          <AnimatedRouteStage routeKey="admin:/leave">
            <div>Halaman Persetujuan Cuti</div>
          </AnimatedRouteStage>
        </TibyanMotionProvider>
      );

      const stageAfterSwitch1 = screen.getByTestId('nx-animated-route-stage');
      // Exact same DOM node preserved (zero full-subtree remount)
      expect(stageAfterSwitch1).toBe(stageInitial);
      expect(animateSpy).toHaveBeenCalledTimes(1);

      const firstCallArgs = animateSpy.mock.calls[0] as unknown as [
        Array<Record<string, string | number>>,
        KeyframeAnimationOptions
      ];
      expect(firstCallArgs[0][0].transform).toContain('translate3d');
      expect(firstCallArgs[0][1].opacity).toBe(1);
      expect(firstCallArgs[1].duration).toBe(240);

      // Rapid Switch 2: /leave -> /permissions must cancel prior animation cleanly before starting next
      rerender(
        <TibyanMotionProvider>
          <AnimatedRouteStage routeKey="admin:/permissions">
            <div>Halaman Persetujuan Izin</div>
          </AnimatedRouteStage>
        </TibyanMotionProvider>
      );

      expect(screen.getByTestId('nx-animated-route-stage')).toBe(stageInitial);
      expect(cancelSpies[0]).toHaveBeenCalledTimes(1);
      expect(animateSpy).toHaveBeenCalledTimes(2);
    } finally {
      HTMLElement.prototype.animate = originalAnimate;
    }
  });

  it('respects reduced-motion policy cleanly in runGpuRouteStageTransition', () => {
    const el = document.createElement('div');
    const animateSpy = vi.fn();
    el.animate = animateSpy;

    // Default test runtime (reduced motion active)
    const cleanupReduced = runGpuRouteStageTransition(el);
    expect(animateSpy).not.toHaveBeenCalled();
    cleanupReduced();
  });

  it('coalesces overlapping scheduleRouteScrollReset calls within the same frame to avoid duplicate layout thrashing', () => {
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback; cancelled: boolean }> = [];
    let nextId = 1;

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextId++;
      rafQueue.push({ id, cb, cancelled: false });
      return id;
    });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      const entry = rafQueue.find((item) => item.id === id);
      if (entry) entry.cancelled = true;
    });

    const c1 = scheduleRouteScrollReset();
    const c2 = scheduleRouteScrollReset();
    const c3 = scheduleRouteScrollReset();

    // Only the latest rAF remains active; earlier duplicate frames were cancelled
    expect(cancelRafSpy).toHaveBeenCalledTimes(2);
    expect(rafQueue.filter((item) => !item.cancelled)).toHaveLength(1);

    c1();
    c2();
    c3();
  });

  it('renders DynamicBreadcrumbs inside AnimatedRouteStage and keeps AdminTopbar memoized for smooth shell transitions', () => {
    expect((AdminTopbar as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo')
    );

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route path="/" element={<div>Dashboard</div>} />
            <Route path="/leave" element={<div>Persetujuan Cuti</div>} />
            <Route path="/permissions" element={<div>Persetujuan Izin</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const stage = screen.getByTestId('nx-animated-route-stage');
    const breadcrumbs = screen.getByTestId('dynamic-breadcrumbs');
    // Breadcrumbs live inside the unified GPU route stage so they never snap/jump independently
    expect(stage.contains(breadcrumbs)).toBe(true);

    // Navigating between routes updates content smoothly inside the same stage element
    const permLinks = screen.getAllByRole('link', { name: /Persetujuan Izin/i });
    act(() => {
      fireEvent.click(permLinks[0]);
    });
    expect(screen.getByText('Persetujuan Izin', { selector: 'div' })).toBeInTheDocument();
    expect(screen.getByTestId('nx-animated-route-stage')).toBe(stage);
  });

  it('wires predictive route chunk preloading, idle portal warmup, anti-flash Suspense, and GPU CSS containment across navigation surfaces', () => {
    expect(typeof preloadRouteByPath).toBe('function');
    expect(typeof scheduleIdlePortalRoutesWarmup).toBe('function');

    const adminSidebar = readSource('src/components/layout/AdminSidebar.tsx');
    const adminShell = readSource('src/components/layout/AdminShell.tsx');
    const employeeShell = readSource('src/components/layout/EmployeeShell.tsx');
    const bottomNav = readSource('src/components/layout/FloatingBottomNav.tsx');
    const menuPage = readSource('src/pages/employee/EmployeeMenuPage.tsx');
    const motionPrimitives = readSource('src/components/motion/TibyanMotionPrimitives.tsx');
    const routeSuspense = readSource('src/routes/RouteScrollReset.tsx');
    const indexCss = readSource('src/index.css');

    // Predictive preloading wired on pointer/touch/focus
    expect(adminSidebar).toContain('preloadRouteByPath(item.path');
    expect(employeeShell).toContain('preloadRouteByPath(item.path');
    expect(bottomNav).toContain('preloadRouteByPath(item.path');
    expect(menuPage).toContain('preloadRouteByPath(menu.to');

    // Idle portal route warming wired in both shells
    expect(adminShell).toContain('scheduleIdlePortalRoutesWarmup(');
    expect(employeeShell).toContain('scheduleIdlePortalRoutesWarmup(');

    // No competing anime.js .nx-card double-stagger inside AnimatedRouteStage
    expect(motionPrimitives).not.toContain('[data-nx-motion-item="card"], .nx-card');
    expect(motionPrimitives).toContain('runGpuRouteStageTransition');

    // Anti-flash deferred fallback prevents jarring <130ms skeleton flashes
    expect(routeSuspense).toContain('DeferredRouteFallback');
    expect(routeSuspense).toContain('nx-skeleton-fade-in');

    // GPU compositor containment & reduced-motion CSS guards
    expect(indexCss).toContain('.nx-route-stage');
    expect(indexCss).toContain('contain: layout style');
    expect(indexCss).toContain('@keyframes nxRouteStageEnter');
    expect(indexCss).toContain('.nx-medallion-pop');
  });
});
