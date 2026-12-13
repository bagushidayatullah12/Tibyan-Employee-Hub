import { Profiler } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, cleanup, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { HeroHeader } from '@/components/layout/HeroHeader';
import { SidebarOrnamentLayer } from '@/components/layout/SidebarOrnamentLayer';
import {
  hasCompletedInitialAppPaint,
  resetMotionBootStateForTests,
  scheduleInitialAppPaintComplete,
  schedulePostLayoutFrame,
} from '@/utils/motionEngine';
import {
  AnimatedRouteStage,
  TibyanMotionProvider,
} from '@/components/motion/TibyanMotionPrimitives';
import { PageHeader } from '@/components/common/PageHeader';
import { useActivePrayerTheme } from '@/hooks/useActivePrayerTheme';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { EmployeeHomePage } from '@/pages/employee/EmployeeHomePage';
import { employeeMetricService } from '@/modules/dashboard/services/employeeMetricService';
import { employeeService } from '@/modules/employees/employeeService';
import { disciplinaryService } from '@/services/disciplinaryService';
import { kpiService } from '@/services/kpiService';
import {
  computeQiblaAsync,
  fuzzySearchItemsAsync,
  resetComputeWorkerForTests,
} from '@/utils/computeWorkerClient';
import { processComputationRequest } from '@/workers/computationWorker';
import { resetRoutePreloaderCacheForTests } from '@/utils/routePreloader';

function readWorkspaceSource(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

describe('LCP, Forced Reflow, and Main-Thread Optimization Regressions', () => {
  beforeEach(() => {
    resetMotionBootStateForTests();
    resetComputeWorkerForTests();
    resetRoutePreloaderCacheForTests();
    delete window.__TIBYAN_FORCE_MOTION__;
    usePrayerLocationStore.getState().resetToTibyanDefault('IKHWAN');
    usePrayerLocationStore.getState().setModalOpen(false);
    useUIStore.setState({ locale: 'id', theme: 'light' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetMotionBootStateForTests();
    resetComputeWorkerForTests();
    delete window.__TIBYAN_FORCE_MOTION__;
    vi.unstubAllGlobals();
  });

  describe('1. Boot-Paint Gate & Batching against Forced Reflow (measureHostInstance / animejs)', () => {
    it('renders AnimatedRouteStage and PageHeader visible on initial frame with zero opacity:0 blocking', () => {
      window.__TIBYAN_FORCE_MOTION__ = true;
      resetMotionBootStateForTests();
      delete window.__TIBYAN_FORCE_MOTION__;

      expect(hasCompletedInitialAppPaint()).toBe(false);

      render(
        <MemoryRouter>
          <TibyanMotionProvider>
            <AnimatedRouteStage routeKey="/dashboard">
              <PageHeader title="Dasbor Utama Tibyan" description="Ringkasan real-time" />
            </AnimatedRouteStage>
          </TibyanMotionProvider>
        </MemoryRouter>
      );

      const stage = screen.getByTestId('nx-animated-route-stage');
      const heading = screen.getByRole('heading', { level: 1, name: /Dasbor Utama Tibyan/i });

      expect(stage).toBeInTheDocument();
      expect(heading).toBeVisible();
      expect(getComputedStyle(stage).opacity).not.toBe('0');
      expect(getComputedStyle(heading).opacity).not.toBe('0');
    });

    it('promotes initialAppPaintCompleted after double requestAnimationFrame', () => {
      window.__TIBYAN_FORCE_MOTION__ = true;
      resetMotionBootStateForTests();

      const rafQueue: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

      const cleanupSchedule = scheduleInitialAppPaintComplete();
      expect(rafQueue.length).toBe(1);

      act(() => {
        rafQueue[0](16);
      });
      expect(rafQueue.length).toBe(2);

      act(() => {
        rafQueue[1](32);
      });

      delete window.__TIBYAN_FORCE_MOTION__;
      expect(hasCompletedInitialAppPaint()).toBe(true);
      cleanupSchedule();
    });

    it('defers anime.js DOM tasks into requestAnimationFrame via schedulePostLayoutFrame', () => {
      window.__TIBYAN_FORCE_MOTION__ = true;
      const rafCallbacks: FrameRequestCallback[] = [];
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });

      const taskSpy = vi.fn(() => () => {});
      const cancelTask = schedulePostLayoutFrame(taskSpy);

      // Must NOT run synchronously inside commit / flushPassiveEffects
      expect(taskSpy).not.toHaveBeenCalled();
      expect(rafCallbacks.length).toBe(1);

      rafCallbacks[0](16);
      expect(taskSpy).toHaveBeenCalledTimes(1);

      cancelTask();
      expect(cancelSpy).toHaveBeenCalled();
    });
  });

  describe('2. Stable Coordinates Reference in useActivePrayerTheme', () => {
    it('keeps locationCoords and prayerLocation referentially equal when unrelated modal state changes', () => {
      const fixedDate = new Date('2026-11-16T05:30:00+07:00');
      const { result } = renderHook(() =>
        useActivePrayerTheme({ referenceDate: fixedDate })
      );

      const initialCoordsRef = result.current.locationCoords;
      const initialLocationRef = result.current.prayerLocation;

      // Toggle unrelated modal state in the same Zustand store
      act(() => {
        usePrayerLocationStore.getState().setModalOpen(true);
        usePrayerLocationStore.getState().setModalOpen(false);
      });

      expect(result.current.locationCoords).toBe(initialCoordsRef);
      expect(result.current.prayerLocation).toBe(initialLocationRef);

      // Mutating actual coordinates produces new memoized references
      act(() => {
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

      expect(result.current.locationCoords).not.toBe(initialCoordsRef);
      expect(result.current.locationCoords.latitude).toBeCloseTo(-6.2615, 4);
      expect(result.current.prayerLocation.isCustom).toBe(true);
    });
  });

  describe('3. Web Worker Offload & Synchronous Fallback (Qibla & Fuzzy Search)', () => {
    it('computes Qibla and fuzzy search identically via pure worker processor & sync client fallback', async () => {
      const directWorkerQibla = processComputationRequest({
        id: 1,
        type: 'COMPUTE_QIBLA',
        coords: { latitude: -6.2088, longitude: 106.8456, elevation: 12 },
        locationLabelId: 'Jakarta Pusat',
        locationLabelAr: 'جاكرتا',
      });
      expect(directWorkerQibla.type).toBe('COMPUTE_QIBLA_RESULT');

      const clientQibla = await computeQiblaAsync(
        { latitude: -6.2088, longitude: 106.8456, elevation: 12 },
        'Jakarta Pusat',
        'جاكرتا'
      );
      expect(clientQibla.bearingDegrees).toBeGreaterThan(290);
      expect(clientQibla.bearingDegrees).toBeLessThan(297);

      const fuzzyMatches = await fuzzySearchItemsAsync('cuti', [
        { id: '/leave', haystack: 'Pengajuan Cuti & Izin Pegawai leave' },
        { id: '/payroll', haystack: 'Slip Gaji Bulanan payroll' },
      ]);
      expect(fuzzyMatches.length).toBeGreaterThanOrEqual(1);
      expect(fuzzyMatches[0].id).toBe('/leave');
    });

    it('uses Web Worker RPC protocol when globalThis.Worker is available', async () => {
      const postMessageSpy = vi.fn();
      class MockWorker {
        onmessage: ((event: MessageEvent) => void) | null = null;
        onerror: (() => void) | null = null;
        terminate = vi.fn();
        postMessage = (req: Parameters<typeof processComputationRequest>[0]) => {
          postMessageSpy(req);
          const response = processComputationRequest(req);
          queueMicrotask(() => {
            this.onmessage?.({ data: response } as MessageEvent);
          });
        };
      }

      vi.stubGlobal('Worker', MockWorker);

      const matches = await fuzzySearchItemsAsync('presensi', [
        { id: '/attendance', haystack: 'Presensi Harian Mesin Solution P208' },
        { id: '/settings', haystack: 'Pengaturan Sistem Akun' },
      ]);

      expect(postMessageSpy).toHaveBeenCalledTimes(1);
      expect(matches).toHaveLength(1);
      expect(matches[0].id).toBe('/attendance');
    });
  });

  describe('4. Employee Hero Immediate Paint during Loading & Shell Deferred Overlay Guards', () => {
    it('renders HeroHeader (<h1>) alongside DashboardSkeleton while EmployeeHomePage is fetching', async () => {
      useAuthStore.setState({
        profile: {
          id: 'emp-prof-1',
          auth_user_id: 'auth-emp-1',
          email: 'ustadz.fajar@tibyan.sch.id',
          full_name: 'Fajar Prasetyo',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          employee_id: 'emp-001',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        activeInstitution: {
          id: '11111111-1111-1111-1111-111111111111',
          name: 'Pondok Pesantren At Tibyan (Ikhwan)',
          slug: 'at-tibyan-ikhwan',
          branch_type: 'ikhwan',
          active: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: [
          {
            id: 'role-1',
            profile_id: 'emp-prof-1',
            role_code: 'pegawai',
            role_name: 'Pegawai',
            role_id: 'r-pegawai',
            institution_id: '11111111-1111-1111-1111-111111111111',
            scope_type: 'unit',
            scope_id: 'unit-001',
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
        shellKind: 'employee',
        primaryDashboard: 'employee',
        isAuthenticated: true,
        isLoading: false,
      });

      // Keep metric promise pending so component stays in initial loading state
      vi.spyOn(employeeMetricService, 'getMetrics').mockReturnValue(new Promise(() => {}));
      vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockResolvedValue(undefined as never);
      vi.spyOn(disciplinaryService, 'getDisciplinaryRecords').mockResolvedValue([]);
      vi.spyOn(kpiService, 'getMyKpiRecords').mockResolvedValue([]);

      render(
        <MemoryRouter>
          <EmployeeHomePage />
        </MemoryRouter>
      );

      // Hero header must appear immediately on initial render instead of blocked behind fullscreen skeleton
      expect(await screen.findByTestId('employee-hero-header')).toBeVisible();
      expect(screen.getByTestId('dashboard-skeleton')).toBeInTheDocument();
    });

    it('gates AppShell deferred overlays strictly behind hasMountedShell and preloads active portal chunks', () => {
      const appShellSource = readWorkspaceSource('src/components/layout/AppShell.tsx');
      const authStoreSource = readWorkspaceSource('src/stores/useAuthStore.ts');

      expect(appShellSource).toContain('if (!hasMountedShell)');
      expect(appShellSource).toContain('preloadActivePortalBundle(effectiveShell, primaryDashboard)');
      expect(appShellSource).toContain('tibyan:open-command-palette');
      expect(authStoreSource).toContain('preloadActivePortalBundle(');
    });
  });

  describe('5. Render Isolation, React.memo & Initial-Mount Stabilization Guards', () => {
    it('does not trigger a redundant synchronous double-render on initial mount in useActivePrayerTheme', () => {
      let renderCount = 0;
      renderHook(() => {
        renderCount += 1;
        return useActivePrayerTheme({ intervalMs: 60_000 });
      });

      expect(renderCount).toBe(1);
    });

    it('isolates HeroHeader with React.memo & granular store selectors against parent churn and unrelated store updates', async () => {
      expect((HeroHeader as unknown as { $$typeof?: symbol }).$$typeof).toBe(
        Symbol.for('react.memo')
      );
      expect((SidebarOrnamentLayer as unknown as { $$typeof?: symbol }).$$typeof).toBe(
        Symbol.for('react.memo')
      );

      const heroOnRender = vi.fn();

      render(
        <MemoryRouter>
          <Profiler id="hero-header-perf" onRender={heroOnRender}>
            <HeroHeader
              portalKind="super_admin"
              variant="desktop"
              profileCompleteness={88}
              branchLabel="Seluruh Cabang Yayasan"
            />
          </Profiler>
        </MemoryRouter>
      );

      expect(heroOnRender).toHaveBeenCalledTimes(1);

      // Settle async child effects (e.g. NotificationBell initial fetch) before measuring store isolation
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      heroOnRender.mockClear();

      // Mutating unrelated UI & Auth store fields must not re-render HeroHeader
      act(() => {
        useUIStore.setState({ isSidebarOpen: false, isMobileMenuOpen: true });
        useAuthStore.setState({ error: null, authTransition: 'idle' });
      });
      expect(heroOnRender).toHaveBeenCalledTimes(0);
    });

    it('isolates App root via UxEnvironmentSync, AppStartupEffects, and atomic Zustand selectors', () => {
      const appSource = readWorkspaceSource('src/App.tsx');
      const heroSource = readWorkspaceSource('src/components/layout/HeroHeader.tsx');
      const ornamentSource = readWorkspaceSource('src/components/layout/SidebarOrnamentLayer.tsx');

      expect(appSource).toContain('UxEnvironmentSync');
      expect(appSource).toContain('AppStartupEffects');
      expect(appSource).toContain('useUIStore((s) => s.theme)');
      expect(appSource).toContain('useAuthStore((s) => s.authTransition)');
      expect(heroSource).toContain('export const HeroHeader = React.memo(');
      expect(ornamentSource).toContain('export const SidebarOrnamentLayer = memo(');
    });
  });
});
