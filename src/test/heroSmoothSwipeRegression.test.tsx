import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';

function seedEmployeeSession() {
  const emp = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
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
    activeViewMode: 'employee',
  });
}

describe('HeroHeader Smooth Press, Downward Spring Expansion & 1:1 Swipe Physics', () => {
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancelRaf = globalThis.cancelAnimationFrame;
  const originalPointerEvent = globalThis.PointerEvent;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    seedEmployeeSession();

    // Polyfill JSDOM PointerEvent from MouseEvent so clientX/clientY/pointerId/pointerType propagate faithfully
    class JsdomPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, params: PointerEventInit = {}) {
        super(type, { bubbles: true, cancelable: true, ...params });
        this.pointerId = params.pointerId ?? 1;
        this.pointerType = params.pointerType ?? 'mouse';
      }
    }
    globalThis.PointerEvent = JsdomPointerEvent as unknown as typeof PointerEvent;

    // Run rAF synchronously in deterministic test steps
    let rafId = 0;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback): number => {
      rafId += 1;
      cb(performance.now());
      return rafId;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = vi.fn();

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancelRaf;
    globalThis.PointerEvent = originalPointerEvent;
    window.matchMedia = originalMatchMedia;
  });

  it('gives immediate tactile press feedback and animates collapsible height smoothly downward on tap, then cleans up on transitionend', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 12,
            pendingLeavesCount: 1,
            profileCompletenessScore: 68,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const handle = screen.getByTestId('hero-expand-handle');
    const viewport = screen.getByTestId('hero-collapsible-viewport');
    const pill = handle.querySelector('span');

    expect(handle).toHaveAttribute('aria-controls', viewport.id);
    expect(hero).toHaveAttribute('data-hero-dragging', 'false');
    expect(pill?.className).toContain('w-10');

    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      width: 350,
      height: 136,
      top: 150,
      right: 370,
      bottom: 286,
      left: 20,
      toJSON: () => ({}),
    });

    const scrollHeightProto = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    const scrollHeightSpy = vi
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('data-testid') === 'hero-expanded-arc-area') {
          return 320;
        }
        if (this.parentElement === viewport) {
          return 136;
        }
        return scrollHeightProto?.get ? scrollHeightProto.get.call(this) : 0;
      });

    // Pressing handle activates tactile widened pill state immediately
    fireEvent.pointerDown(handle, { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 280 });
    expect(pill?.className).toContain('w-14');
    expect(pill?.className).toContain('bg-white/95');

    // Releasing without drag triggers normal click toggle -> spring FLIP height animation downward
    fireEvent.pointerUp(handle, { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 280 });
    fireEvent.click(handle);

    expect(handle).toHaveAttribute('aria-expanded', 'true');
    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(viewport.style.transition).toContain('height');
    expect(parseFloat(viewport.style.height)).toBe(320);

    // After height transition completes, inline styles settle cleanly to height: auto
    const transitionEvent = new Event('transitionend', { bubbles: true }) as TransitionEvent;
    Object.defineProperty(transitionEvent, 'propertyName', { value: 'height' });
    act(() => {
      viewport.dispatchEvent(transitionEvent);
    });

    expect(viewport.style.height).toBe('');
    expect(screen.getByTestId('hero-expanded-arc-area')).toBeInTheDocument();
    scrollHeightSpy.mockRestore();
  });

  it('tracks pointer drag 1:1 with elastic rubber-band over-pull, suppresses spurious trailing click, and supports drag-up collapse', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 8,
            pendingLeavesCount: 2,
            profileCompletenessScore: 84,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const handle = screen.getByTestId('hero-expand-handle');
    const viewport = screen.getByTestId('hero-collapsible-viewport');
    const section = screen.getByLabelText('Header layanan cepat pegawai');

    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.textContent?.includes('Status Profil')) {
        return 316;
      }
      if (this.parentElement === viewport) {
        return 132;
      }
      return 0;
    });

    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      width: 350,
      height: 132,
      top: 150,
      right: 370,
      bottom: 282,
      left: 20,
      toJSON: () => ({}),
    });

    // Start dragging down via touch/mouse pointer
    fireEvent.pointerDown(handle, {
      pointerId: 7,
      pointerType: 'mouse',
      button: 0,
      clientX: 180,
      clientY: 200,
    });

    // Drag halfway (~92px down): height interpolates smoothly between 132 and 316
    fireEvent.pointerMove(handle, {
      pointerId: 7,
      pointerType: 'mouse',
      clientX: 180,
      clientY: 292,
    });

    expect(hero).toHaveAttribute('data-hero-dragging', 'true');
    const midHeight = parseFloat(viewport.style.height);
    expect(midHeight).toBeGreaterThan(150);
    expect(midHeight).toBeLessThan(316);

    // Over-pull past full range (+240px down): elastic rubber-band extends smoothly above 316 + adds cushion padding
    fireEvent.pointerMove(handle, {
      pointerId: 7,
      pointerType: 'mouse',
      clientX: 180,
      clientY: 440,
    });
    expect(parseFloat(viewport.style.height)).toBeGreaterThan(316);
    expect(parseFloat(section.style.paddingBottom)).toBeGreaterThan(8);

    // Release pointer & trailing browser click after drag must NOT undo expansion
    fireEvent.pointerUp(handle, {
      pointerId: 7,
      pointerType: 'mouse',
      button: 0,
      clientX: 180,
      clientY: 440,
    });
    fireEvent.click(handle);

    expect(handle).toHaveAttribute('aria-expanded', 'true');
    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(hero).toHaveAttribute('data-hero-dragging', 'false');

    // Drag back UP on handle collapses cleanly
    fireEvent.pointerDown(handle, {
      pointerId: 8,
      pointerType: 'mouse',
      button: 0,
      clientX: 180,
      clientY: 400,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 8,
      pointerType: 'mouse',
      clientX: 180,
      clientY: 290,
    });
    expect(hero).toHaveAttribute('data-hero-dragging', 'true');
    fireEvent.pointerUp(handle, {
      pointerId: 8,
      pointerType: 'mouse',
      button: 0,
      clientX: 180,
      clientY: 290,
    });
    fireEvent.click(handle);

    expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(hero).toHaveAttribute('data-hero-state', 'default');
  });

  it('allows swiping down on the hero surface via pointer and native touch while protecting child widgets from accidental modal clicks', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 10,
            pendingLeavesCount: 0,
            profileCompletenessScore: 72,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const section = screen.getByLabelText('Header layanan cepat pegawai');
    const prayerWidget = screen.getByTestId('hero-prayer-widget');

    // 1. Native touch pull-down directly on the hero surface expands cleanly and preserves scroll up on collapsed state
    fireEvent.touchStart(section, { touches: [{ clientX: 180, clientY: 200 }] });
    fireEvent.touchMove(section, { touches: [{ clientX: 180, clientY: 160 }] });
    // Swiping UP when collapsed must NOT hijack page scroll
    expect(hero).toHaveAttribute('data-hero-dragging', 'false');
    fireEvent.touchEnd(section, { changedTouches: [{ clientX: 180, clientY: 160 }] });

    // Now swipe DOWN from prayer widget via pointer drag -> expands hero without opening PrayerScheduleModal
    fireEvent.pointerDown(prayerWidget, {
      pointerId: 11,
      pointerType: 'mouse',
      button: 0,
      clientX: 150,
      clientY: 210,
    });
    fireEvent.pointerMove(window, {
      pointerId: 11,
      pointerType: 'mouse',
      clientX: 152,
      clientY: 310,
    });

    expect(hero).toHaveAttribute('data-hero-dragging', 'true');

    fireEvent.pointerUp(window, {
      pointerId: 11,
      pointerType: 'mouse',
      clientX: 152,
      clientY: 310,
    });
    fireEvent.click(prayerWidget);

    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(screen.queryByTestId('prayer-schedule-modal')).not.toBeInTheDocument();
  });

  it('reverts cleanly on small partial pull below commit threshold and supports ArrowDown/ArrowUp keys', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 12,
            pendingLeavesCount: 1,
            profileCompletenessScore: 90,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const handle = screen.getByTestId('hero-expand-handle');

    // Small partial pull (14px down < 50px and < 32% threshold): snaps back to collapsed
    fireEvent.pointerDown(handle, {
      pointerId: 3,
      pointerType: 'mouse',
      button: 0,
      clientY: 200,
      clientX: 180,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 3,
      pointerType: 'mouse',
      clientY: 214,
      clientX: 180,
    });
    fireEvent.pointerUp(handle, {
      pointerId: 3,
      pointerType: 'mouse',
      button: 0,
      clientY: 214,
      clientX: 180,
    });

    expect(hero).toHaveAttribute('data-hero-state', 'default');
    expect(handle).toHaveAttribute('aria-expanded', 'false');

    // Keyboard ArrowDown expands, ArrowUp collapses cleanly
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(handle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(hero).toHaveAttribute('data-hero-state', 'default');
    expect(handle).toHaveAttribute('aria-expanded', 'false');
  });

  it('pre-warms the expanded layer on pointerDown and coalesces rapid pointerMove events into one async rAF without cancelAnimationFrame thrashing', () => {
    const queuedCallbacks: FrameRequestCallback[] = [];
    let rafSeq = 0;
    const rafSpy = vi.fn((cb: FrameRequestCallback): number => {
      rafSeq += 1;
      queuedCallbacks.push(cb);
      return rafSeq;
    });
    const cancelRafSpy = vi.fn();
    globalThis.requestAnimationFrame = rafSpy as unknown as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = cancelRafSpy as unknown as typeof cancelAnimationFrame;

    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 12,
            pendingLeavesCount: 1,
            profileCompletenessScore: 68,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const handle = screen.getByTestId('hero-expand-handle');
    const viewport = screen.getByTestId('hero-collapsible-viewport');

    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      width: 350,
      height: 136,
      top: 150,
      right: 370,
      bottom: 286,
      left: 20,
      toJSON: () => ({}),
    });

    const scrollHeightProto = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.parentElement === viewport) {
        return this === viewport.children[1] || this.getAttribute('data-testid') === 'hero-expanded-arc-area'
          ? 320
          : 136;
      }
      return scrollHeightProto?.get ? scrollHeightProto.get.call(this) : 0;
    });

    // Target layer stays unmounted before interaction
    expect(screen.queryAllByText('Status Profil')).toHaveLength(0);

    // Pointer down pre-warms target layer (switcher pill + ProgressArc) before finger movement
    fireEvent.pointerDown(handle, {
      pointerId: 7,
      pointerType: 'touch',
      button: 0,
      clientY: 280,
      clientX: 180,
    });
    expect(screen.getAllByText('Status Profil').length).toBeGreaterThanOrEqual(1);

    rafSpy.mockClear();
    cancelRafSpy.mockClear();

    // Burst of 4 high-frequency move events before frame flush must coalesce into 1 pending rAF
    fireEvent.pointerMove(handle, { pointerId: 7, pointerType: 'touch', clientY: 292, clientX: 180 });
    fireEvent.pointerMove(handle, { pointerId: 7, pointerType: 'touch', clientY: 312, clientX: 180 });
    fireEvent.pointerMove(handle, { pointerId: 7, pointerType: 'touch', clientY: 336, clientX: 180 });
    fireEvent.pointerMove(handle, { pointerId: 7, pointerType: 'touch', clientY: 364, clientX: 180 });

    expect(hero).toHaveAttribute('data-hero-dragging', 'true');
    expect(rafSpy).toHaveBeenCalledTimes(1);
    expect(cancelRafSpy).not.toHaveBeenCalled();

    // Flush the single queued animation frame and verify live height reflects the latest pointer sample
    act(() => {
      const batch = queuedCallbacks.splice(0, queuedCallbacks.length);
      for (const cb of batch) cb(performance.now());
    });
    expect(parseFloat(viewport.style.height)).toBeGreaterThan(136);

    fireEvent.pointerUp(handle, { pointerId: 7, pointerType: 'touch', button: 0, clientY: 375, clientX: 180 });
    act(() => {
      const batch = queuedCallbacks.splice(0, queuedCallbacks.length);
      for (const cb of batch) cb(performance.now());
    });

    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(handle).toHaveAttribute('aria-expanded', 'true');
  });

  it('tracks drag gestures seamlessly via window pointer listeners even when the pointer moves outside the handle', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 12,
            pendingLeavesCount: 0,
            profileCompletenessScore: 60,
          }}
        />
      </MemoryRouter>
    );

    const hero = screen.getByTestId('employee-hero-header');
    const handle = screen.getByTestId('hero-expand-handle');
    const viewport = screen.getByTestId('hero-collapsible-viewport');

    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      width: 350,
      height: 136,
      top: 140,
      right: 370,
      bottom: 276,
      left: 20,
      toJSON: () => ({}),
    });

    const scrollHeightProto = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.parentElement === viewport) {
        return this === viewport.children[1] || this.getAttribute('data-testid') === 'hero-expanded-arc-area'
          ? 320
          : 136;
      }
      return scrollHeightProto?.get ? scrollHeightProto.get.call(this) : 0;
    });

    fireEvent.pointerDown(handle, {
      pointerId: 11,
      pointerType: 'touch',
      button: 0,
      clientY: 260,
      clientX: 160,
    });

    // Finger slips outside the handle so subsequent pointermove/pointerup arrive on window
    act(() => {
      window.dispatchEvent(
        new globalThis.PointerEvent('pointermove', {
          pointerId: 11,
          pointerType: 'touch',
          clientY: 284,
          clientX: 160,
        })
      );
      window.dispatchEvent(
        new globalThis.PointerEvent('pointermove', {
          pointerId: 11,
          pointerType: 'touch',
          clientY: 380,
          clientX: 160,
        })
      );
    });

    expect(hero).toHaveAttribute('data-hero-dragging', 'true');
    expect(parseFloat(viewport.style.height)).toBeGreaterThan(200);

    act(() => {
      window.dispatchEvent(
        new globalThis.PointerEvent('pointerup', {
          pointerId: 11,
          pointerType: 'touch',
          button: 0,
          clientY: 380,
          clientX: 160,
        })
      );
    });

    expect(hero).toHaveAttribute('data-hero-dragging', 'false');
    expect(hero).toHaveAttribute('data-hero-state', 'expanded');
    expect(handle).toHaveAttribute('aria-expanded', 'true');
  });

  it('uses fixed mobile SVG overscan with strict GPU containment and hover-media gating on the swipe handle', () => {
    render(
      <MemoryRouter>
        <HeroHeader
          variant="mobile"
          metrics={{
            remainingLeaveBalance: 12,
            pendingLeavesCount: 0,
            profileCompletenessScore: 54,
          }}
        />
      </MemoryRouter>
    );

    const ornamentLayers = screen.getAllByTestId('sidebar-ornament-layer');
    const handle = screen.getByTestId('hero-expand-handle');

    expect(ornamentLayers.length).toBeGreaterThanOrEqual(1);
    for (const ornamentLayer of ornamentLayers) {
      const ornamentSvg = ornamentLayer.querySelector('svg');
      expect(ornamentLayer.style.contain).toBe('strict');
      expect(ornamentLayer.style.backfaceVisibility).toBe('hidden');
      expect(ornamentSvg?.className.baseVal ?? ornamentSvg?.getAttribute('class')).toContain('h-[760px]');
      expect(ornamentSvg?.className.baseVal ?? ornamentSvg?.getAttribute('class')).toContain('md:h-full');
    }

    // Hover background must only apply on true hover-capable pointers so Android/iOS touch taps do not stay highlighted
    expect(handle.className).toContain('[@media(hover:hover)]:hover:bg-[var(--nx-hero-glass)]');
    expect(handle.className).not.toMatch(/(?:^|\s)hover:bg-\[var\(--nx-hero-glass\)\]/);
  });
});
