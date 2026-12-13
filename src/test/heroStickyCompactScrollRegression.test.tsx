import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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

function setWindowScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', {
    writable: true,
    configurable: true,
    value: y,
  });
  Object.defineProperty(window, 'pageYOffset', {
    writable: true,
    configurable: true,
    value: y,
  });
}

function setAuthRole(roleCode: RoleCode, portalKind: DashboardKind) {
  const user = DEMO_USERS.find((u) => u.roleCode === roleCode)!;
  useAuthStore.setState({
    profile: user.profile,
    roles: user.roles,
    assignedRoles: user.roles,
    activeRoleCode: roleCode,
    activeInstitution: DEMO_INSTITUTIONS[0],
    institutions: DEMO_INSTITUTIONS,
    shellKind: roleCode === 'pegawai' ? 'employee' : 'admin',
    primaryDashboard: portalKind,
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

describe('Sticky Compact Beranda Header on Scroll (All Non-Super-Admin Roles)', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;
  const originalIntersectionObserver = globalThis.IntersectionObserver;
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback; cancelled: boolean }> = [];
  let nextRafId = 1;

  const flushRaf = () => {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const item of batch) {
      if (!item.cancelled) {
        item.cb(performance.now());
      }
    }
  };

  beforeEach(() => {
    cleanup();
    setMobileViewport(390);
    setWindowScrollY(0);
    document.documentElement.removeAttribute('data-nx-hero-compact-active');
    rafQueue = [];
    nextRafId = 1;

    setAuthRole('pegawai', 'employee');

    // Queue rAF callbacks realistically (never invoke synchronously before id assignment)
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb, cancelled: false });
      return id;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((id: number) => {
      const entry = rafQueue.find((item) => item.id === id);
      if (entry) entry.cancelled = true;
    }) as typeof window.cancelAnimationFrame;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setWindowScrollY(0);
    document.documentElement.removeAttribute('data-nx-hero-compact-active');
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    window.matchMedia = originalMatchMedia;
    globalThis.IntersectionObserver = originalIntersectionObserver;
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
  });

  it('portals hero-compact-bar directly to document.body outside .nx-route-stage so contain:layout never traps position:fixed', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route
              path="/"
              element={
                <HeroHeader
                  variant="mobile"
                  metrics={{
                    remainingLeaveBalance: 11,
                    pendingLeavesCount: 0,
                    profileCompletenessScore: 59,
                  }}
                />
              }
            />
            <Route path="/leave" element={<div>Halaman Cuti</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const routeStage = screen.getByTestId('nx-animated-route-stage');
    const heroWrapper = screen.getByTestId('employee-hero-header');
    const compactBar = screen.getByTestId('hero-compact-bar');

    // Main hero lives inside AnimatedRouteStage, while sticky compact bar escapes to document.body
    expect(routeStage.contains(heroWrapper)).toBe(true);
    expect(routeStage.contains(compactBar)).toBe(false);
    expect(compactBar.parentElement).toBe(document.body);

    // Explicit viewport-fixed classes and layering
    expect(compactBar.className).toContain('fixed');
    expect(compactBar.className).toContain('top-0');
    expect(compactBar.className).toContain('inset-x-0');
    expect(compactBar.className).toContain('z-40');
    expect(compactBar.className).toContain('nx-hero-compact-bar');
    expect(compactBar.className).toContain('rounded-b-[28px]');

    // CSS rule guards against .nx-hero { position: relative } overriding position: fixed
    // and hides AdminTopbar inner row underneath mobile sticky compact bar with zero CLS
    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(indexCss).toContain('.nx-hero.nx-hero-compact-bar');
    expect(indexCss).toMatch(/\.nx-hero\.nx-hero-compact-bar\s*\{[^}]*position:\s*fixed;/s);
    expect(indexCss).toContain('html[data-nx-hero-compact-active="true"] [data-testid="admin-topbar-header"] > div');

    // EmployeeShell mobile uses overflow-x-clip (never overflow-x-hidden breaking sticky)
    const employeeShellSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/EmployeeShell.tsx'),
      'utf8'
    );
    expect(employeeShellSrc).toContain('overflow-x-clip');
    expect(employeeShellSrc).not.toContain('overflow-x-hidden');

    // Unmounting cleanly removes portaled compact bar from document.body (zero DOM leaks)
    unmount();
    expect(screen.queryByTestId('hero-compact-bar')).not.toBeInTheDocument();
  });

  it('reveals and hides sticky hero-compact-bar reliably via passive scroll events even if IntersectionObserver does not fire', () => {
    class PassiveMockIO implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    globalThis.IntersectionObserver = PassiveMockIO;

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<EmployeeShell />}>
            <Route
              path="/"
              element={
                <div>
                  <HeroHeader
                    variant="mobile"
                    metrics={{
                      remainingLeaveBalance: 11,
                      pendingLeavesCount: 0,
                      profileCompletenessScore: 59,
                    }}
                  />
                  <div data-testid="inner-horizontal-carousel" />
                </div>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const heroSection = screen.getByLabelText('Header layanan cepat pegawai');
    const compactBar = screen.getByTestId('hero-compact-bar');

    let heroBottom = 320;
    vi.spyOn(heroSection, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          top: heroBottom - 320,
          bottom: heroBottom,
          left: 0,
          right: 390,
          width: 390,
          height: 320,
          x: 0,
          y: heroBottom - 320,
          toJSON: () => ({}),
        }) as DOMRect
    );

    expect(compactBar).toHaveAttribute('aria-hidden', 'true');
    expect(compactBar.className).toContain('opacity-0');
    expect(hero).toHaveAttribute('data-hero-state', 'default');

    // Scroll down past hero
    act(() => {
      setWindowScrollY(420);
      heroBottom = -100;
      fireEvent.scroll(window);
      flushRaf();
    });

    expect(hero).toHaveAttribute('data-hero-state', 'compact');
    expect(compactBar).toHaveAttribute('aria-hidden', 'false');
    expect(compactBar.className).toContain('opacity-100');
    expect(compactBar.className).toContain('translate-y-0');
    expect(compactBar.className).toContain('pointer-events-auto');

    // Unrelated inner carousel scroll does not interfere with compact state
    const carousel = screen.getByTestId('inner-horizontal-carousel');
    act(() => {
      fireEvent.scroll(carousel);
      flushRaf();
    });
    expect(compactBar).toHaveAttribute('aria-hidden', 'false');

    // Scroll back up to top of Beranda -> compact bar smoothly retracts
    act(() => {
      setWindowScrollY(0);
      heroBottom = 320;
      fireEvent.scroll(window);
      flushRaf();
    });

    expect(hero).toHaveAttribute('data-hero-state', 'default');
    expect(compactBar).toHaveAttribute('aria-hidden', 'true');
    expect(compactBar.className).toContain('opacity-0');
    expect(compactBar.className).toContain('-translate-y-full');
  });

  it('activates compact sticky bar immediately on mount when browser restores a scrolled position, and cleanly returns to top on tap', () => {
    setWindowScrollY(360);
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    render(
      <MemoryRouter initialEntries={['/']}>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 11,
            pendingLeavesCount: 1,
            profileCompletenessScore: 68,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const compactBar = screen.getByTestId('hero-compact-bar');

    expect(hero).toHaveAttribute('data-hero-state', 'compact');
    expect(compactBar).toHaveAttribute('aria-hidden', 'false');
    expect(compactBar).toHaveTextContent('Sisa cuti 11 hari');
    expect(compactBar).toHaveTextContent('1 menunggu');

    fireEvent.click(screen.getByRole('button', { name: 'Kembali ke ringkasan hero' }));
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(hero).toHaveAttribute('data-hero-state', 'default');
    expect(compactBar).toHaveAttribute('aria-hidden', 'true');

    // Intermediate mid-animation scroll events while returning toward top must not flicker compact bar back on
    act(() => {
      setWindowScrollY(220);
      fireEvent.scroll(window);
      flushRaf();
    });
    expect(compactBar).toHaveAttribute('aria-hidden', 'true');

    // Once user reaches top and scrolls down again, compact bar activates smoothly
    act(() => {
      setWindowScrollY(0);
      fireEvent.scroll(window);
      flushRaf();
    });
    act(() => {
      setWindowScrollY(320);
      fireEvent.scroll(window);
      flushRaf();
    });
    expect(compactBar).toHaveAttribute('aria-hidden', 'false');
  });

  it('enables sticky compact Beranda header on scroll for EVERY non-Super-Admin AdminShell role (pembina, hr, payroll, pimpinan, kadiv, kaunit, recruiter)', () => {
    const nonSuperAdminRoles: Array<{
      roleCode: RoleCode;
      portalKind: DashboardKind;
      statusPrimary: string;
      statusSub: string;
    }> = [
      {
        roleCode: 'pembina_yayasan',
        portalKind: 'pembina',
        statusPrimary: 'Total 140 pegawai',
        statusSub: '78 Ikhwan • 62 Akhwat',
      },
      {
        roleCode: 'admin_hr',
        portalKind: 'hr',
        statusPrimary: 'Aktif 115 pegawai',
        statusSub: '2 cuti • 1 dokumen menunggu',
      },
      {
        roleCode: 'admin_payroll',
        portalKind: 'payroll',
        statusPrimary: 'Terbit 83 slip gaji',
        statusSub: 'Periode: Safar 1448 H',
      },
      {
        roleCode: 'pimpinan_pesantren',
        portalKind: 'leader',
        statusPrimary: 'Cabang 78 pegawai',
        statusSub: '3 menunggu approval',
      },
      {
        roleCode: 'kepala_divisi',
        portalKind: 'leader',
        statusPrimary: 'Tim 24 anggota',
        statusSub: '1 menunggu approval',
      },
      {
        roleCode: 'kepala_unit',
        portalKind: 'unit',
        statusPrimary: 'Unit 12 anggota',
        statusSub: '11 hadir hari ini',
      },
      {
        roleCode: 'recruiter',
        portalKind: 'recruiter',
        statusPrimary: 'Aktif 4 lowongan',
        statusSub: '18 pelamar • 5 screening',
      },
    ];

    for (const cfg of nonSuperAdminRoles) {
      act(() => {
        setAuthRole(cfg.roleCode, cfg.portalKind);
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AdminShell />}>
              <Route
                path="/"
                element={
                  <HeroHeader
                    variant="mobile"
                    portalKind={cfg.portalKind}
                    customStatusPrimary={<span>{cfg.statusPrimary}</span>}
                    customStatusSub={cfg.statusSub}
                  />
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const mainEl = document.querySelector<HTMLElement>('[data-nx-scroll-container="main"]')!;
      const hero = screen.getByTestId('employee-hero-header');
      const heroSection = screen.getByLabelText('Header layanan cepat pegawai');
      const compactBar = screen.getByTestId('hero-compact-bar');
      const routeStage = screen.getByTestId('nx-animated-route-stage');

      // Portaled cleanly outside AdminShell AnimatedRouteStage
      expect(routeStage.contains(compactBar), cfg.roleCode).toBe(false);
      expect(compactBar.parentElement, cfg.roleCode).toBe(document.body);

      // Mock AdminShell <main> geometry starting below 64px AdminTopbar
      vi.spyOn(mainEl, 'getBoundingClientRect').mockReturnValue({
        top: 64,
        bottom: 844,
        left: 0,
        right: 390,
        width: 390,
        height: 780,
        x: 0,
        y: 64,
        toJSON: () => ({}),
      } as DOMRect);

      let heroBottom = 380;
      vi.spyOn(heroSection, 'getBoundingClientRect').mockImplementation(
        () =>
          ({
            top: heroBottom - 300,
            bottom: heroBottom,
            left: 12,
            right: 378,
            width: 366,
            height: 300,
            x: 12,
            y: heroBottom - 300,
            toJSON: () => ({}),
          }) as DOMRect
      );

      // Flush initial route-mount scroll reset rAF before simulating user scroll
      act(() => {
        flushRaf();
      });

      const mainScrollToSpy = vi.fn();
      mainEl.scrollTo = mainScrollToSpy;

      // Initially at scrollTop = 0 -> AdminTopbar visible, compact bar hidden
      expect(compactBar, cfg.roleCode).toHaveAttribute('aria-hidden', 'true');
      expect(document.documentElement.getAttribute('data-nx-hero-compact-active')).toBeNull();

      // Scroll #main-content down so hero crosses top edge of <main> (64 + 20 = 84)
      act(() => {
        mainEl.scrollTop = 340;
        heroBottom = 50;
        fireEvent.scroll(mainEl);
        flushRaf();
      });

      expect(hero, cfg.roleCode).toHaveAttribute('data-hero-state', 'compact');
      expect(compactBar, cfg.roleCode).toHaveAttribute('aria-hidden', 'false');
      expect(compactBar.className, cfg.roleCode).toContain('opacity-100');
      expect(compactBar, cfg.roleCode).toHaveTextContent(cfg.statusPrimary);
      expect(compactBar, cfg.roleCode).toHaveTextContent(cfg.statusSub);
      expect(document.documentElement.getAttribute('data-nx-hero-compact-active')).toBe('true');

      // Clicking scroll-to-top smoothly scrolls #main-content back to top & clears compact active attribute
      fireEvent.click(screen.getByRole('button', { name: 'Kembali ke ringkasan hero' }));
      expect(mainScrollToSpy, cfg.roleCode).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(compactBar, cfg.roleCode).toHaveAttribute('aria-hidden', 'true');
      expect(document.documentElement.getAttribute('data-nx-hero-compact-active')).toBeNull();

      unmount();
      cleanup();
    }
  });

  it('strictly EXCLUDES Super Admin from sticky compact Beranda header on scroll (both super_admin dashboard and dev preview)', () => {
    let observerCallback: IntersectionObserverCallback | null = null;
    class SpyIO implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    globalThis.IntersectionObserver = SpyIO;

    setAuthRole('super_admin', 'super_admin');
    setWindowScrollY(500);

    const { rerender } = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route
              path="/"
              element={<HeroHeader variant="mobile" portalKind="super_admin" />}
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const mainEl = document.querySelector<HTMLElement>('[data-nx-scroll-container="main"]')!;
    const hero = screen.getByTestId('employee-hero-header');
    const compactBar = screen.getByTestId('hero-compact-bar');

    // Even when scrolled deeply and IO reports non-intersecting, Super Admin stays excluded
    act(() => {
      mainEl.scrollTop = 520;
      fireEvent.scroll(mainEl);
      fireEvent.scroll(window);
      flushRaf();
      observerCallback?.(
        [
          {
            isIntersecting: false,
            boundingClientRect: { top: -200 } as DOMRectReadOnly,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
    });

    expect(hero).toHaveAttribute('data-hero-state', 'default');
    expect(compactBar).toHaveAttribute('aria-hidden', 'true');
    expect(compactBar.className).toContain('opacity-0');
    expect(document.documentElement.getAttribute('data-nx-hero-compact-active')).toBeNull();

    // Even if Super Admin views another portalKind while activeRoleCode === 'super_admin' (e.g. Dev Preview)
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AdminShell />}>
            <Route path="/" element={<HeroHeader variant="mobile" portalKind="hr" />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    act(() => {
      mainEl.scrollTop = 600;
      fireEvent.scroll(mainEl);
      flushRaf();
    });

    expect(screen.getByTestId('hero-compact-bar')).toHaveAttribute('aria-hidden', 'true');
    expect(document.documentElement.getAttribute('data-nx-hero-compact-active')).toBeNull();
  });
});
