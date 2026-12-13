import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
  getStoredEmployees,
  getStoredEmployeesAsync,
  getStoredEmployeesReadonly,
  saveStoredEmployees,
  STORAGE_EMPLOYEES_KEY,
} from '@/modules/employees/initialEmployees';
import {
  sanitizeNameToUsername,
  resolveEmployeeForIdentity,
} from '@/services/userManagementService';
import { getTibyanQiblaInfo } from '@/utils/prayerTimes';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '@/stores/useAuthStore';
import { authService } from '@/modules/auth/authService';
import { readIsMobileViewport, useIsMobile } from '@/hooks/useIsMobile';
import {
  coalesceDashboardRequest,
  createSuccessEnvelope,
  type DashboardEnvelope,
} from '@/modules/dashboard/dashboardResult';

function UseIsMobileProbe({ breakpoint = 768 }: { breakpoint?: number }) {
  const isMobile = useIsMobile(breakpoint);
  return createElement('span', { 'data-testid': 'is-mobile-probe' }, isMobile ? 'mobile' : 'desktop');
}

describe('Performance Optimization Guards (Fase 1, Fase 2, Fase 3)', () => {
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it('Fase 1: lazy-loads dashboard views, non-critical shell overlays, prayer modals, and preconnects Supabase', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
    const adminDashboardSrc = fs.readFileSync(
      path.join(rootDir, 'src/pages/admin/AdminDashboardPage.tsx'),
      'utf-8'
    );
    const appShellSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/AppShell.tsx'),
      'utf-8'
    );
    const heroHeaderSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/HeroHeader.tsx'),
      'utf-8'
    );
    const prayerModalSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/PrayerScheduleModal.tsx'),
      'utf-8'
    );

    const preconnectMatches =
      indexHtml.match(/rel="preconnect"\s+href="https:\/\/gclbfgszstthdsbtwsjg\.supabase\.co"/g) ?? [];
    expect(preconnectMatches).toHaveLength(1);

    expect(adminDashboardSrc).toContain('const SuperAdminDashboardView = lazy(');
    expect(adminDashboardSrc).toContain('const HRDashboardView = lazy(');
    expect(adminDashboardSrc).toContain('<Suspense fallback={<DashboardSkeleton />}>');

    expect(appShellSrc).toContain('const DevRoleFixtureModal = lazy(');
    expect(appShellSrc).toContain('const CommandPalette = lazy(');
    expect(appShellSrc).toContain('{import.meta.env.DEV && (');

    expect(heroHeaderSrc).toContain("import { KaabaEmblemIcon } from './KaabaEmblemIcon'");
    expect(heroHeaderSrc).toContain('const PrayerScheduleModal = lazy(');
    expect(heroHeaderSrc.match(/<Suspense fallback=\{null\}>\s*<PrayerScheduleModal/g)?.length).toBeGreaterThanOrEqual(2);

    expect(prayerModalSrc).toContain('const PrayerLocationModal = lazy(');
    expect(prayerModalSrc).toContain('{isLocationModalOpen && (');
  });

  it('Fase 2a: memoizes getStoredEmployees() across unchanged reads and invalidates cleanly on save/clear', () => {
    localStorage.clear();
    const initial = getStoredEmployees();
    expect(initial.length).toBeGreaterThan(0);

    const parseSpy = vi.spyOn(JSON, 'parse');
    const secondRead = getStoredEmployees();
    const thirdRead = getStoredEmployees();

    expect(parseSpy).not.toHaveBeenCalled();
    expect(secondRead.length).toBe(initial.length);
    expect(thirdRead.length).toBe(initial.length);

    // Defensive shallow clone: mutating returned items/array must not poison cache
    const originalFirstName = secondRead[0].full_name;
    secondRead[0].full_name = 'MUTATED_NAME';
    secondRead.pop();
    const cleanRead = getStoredEmployees();
    expect(cleanRead.length).toBe(initial.length);
    expect(cleanRead[0].full_name).toBe(originalFirstName);

    // Updating via saveStoredEmployees invalidates and updates cache immediately
    const subset = cleanRead.slice(0, 2).map((e) => ({ ...e }));
    saveStoredEmployees(subset);
    const updatedRead = getStoredEmployees();
    expect(updatedRead).toHaveLength(2);

    // Direct localStorage override invalidates via raw string check
    localStorage.setItem(STORAGE_EMPLOYEES_KEY, JSON.stringify(cleanRead.slice(0, 1)));
    expect(getStoredEmployees()).toHaveLength(1);
  });

  it('Fase 2b: useIsMobile prefers matchMedia listener and updates only on breakpoint crossings', () => {
    let matches = true;
    let changeListener: ((ev: MediaQueryListEvent) => void) | null = null;
    const addEventListener = vi.fn((event: string, cb: (ev: MediaQueryListEvent) => void) => {
      if (event === 'change') changeListener = cb;
    });
    const removeEventListener = vi.fn();

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener,
      removeEventListener,
      dispatchEvent: vi.fn(),
    }));

    expect(readIsMobileViewport(768)).toBe(true);
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 767px)');

    render(createElement(UseIsMobileProbe, { breakpoint: 768 }));
    expect(screen.getByTestId('is-mobile-probe')).toHaveTextContent('mobile');

    act(() => {
      matches = false;
      changeListener?.({ matches: false } as MediaQueryListEvent);
    });
    expect(screen.getByTestId('is-mobile-probe')).toHaveTextContent('desktop');
  });

  it('Fase 3: coalesceDashboardRequest deduplicates concurrent calls per key and clears on settle', async () => {
    const inFlightMap = new Map<string, Promise<DashboardEnvelope<{ count: number }>>>();
    let callCount = 0;

    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const factory = vi.fn(async () => {
      callCount += 1;
      await gate;
      return createSuccessEnvelope({ count: callCount });
    });

    const p1 = coalesceDashboardRequest(inFlightMap, 'branch-1', factory);
    const p2 = coalesceDashboardRequest(inFlightMap, 'branch-1', factory);
    expect(p1).toBe(p2);
    expect(factory).toHaveBeenCalledTimes(1);

    releaseFirst();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.data.count).toBe(1);
    expect(r2.data.count).toBe(1);
    expect(inFlightMap.size).toBe(0);

    // After settle, next call starts fresh request (no stale resolved cache)
    const p3 = coalesceDashboardRequest(inFlightMap, 'branch-1', factory);
    const r3 = await p3;
    expect(factory).toHaveBeenCalledTimes(2);
    expect(r3.data.count).toBe(2);
  });

  it('Fase 4 (Code Splitting & Layout Thrash): lazy-loads AdminShell/EmployeeShell, defers secondary chrome, and avoids synchronous viewport.offsetHeight reflow', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const appShellSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/AppShell.tsx'),
      'utf-8'
    );
    const heroHeaderSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/HeroHeader.tsx'),
      'utf-8'
    );
    const heroContextSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/EmployeeHeroContext.tsx'),
      'utf-8'
    );

    expect(appShellSrc).toContain('const AdminShell = lazy(');
    expect(appShellSrc).toContain('const EmployeeShell = lazy(');
    expect(appShellSrc).toContain(
      '<Suspense fallback={hasMountedShell ? <PageLoadingSkeleton /> : <AppAuthLoader />}>'
    );
    expect(appShellSrc).toContain('mountDeferredOverlays');

    expect(heroHeaderSrc).toContain('enabled: needsOwnCompleteness');
    expect(heroHeaderSrc).not.toContain('void viewport.offsetHeight;');
    expect(heroContextSrc).toContain('useMemo(');
  });

  it('Fase 4 (Storage & Computation): provides zero-clone readonly + async employee helpers and memoized Qibla / username resolution', async () => {
    localStorage.clear();
    const first = getStoredEmployees();
    expect(first.length).toBeGreaterThan(0);

    const roA = getStoredEmployeesReadonly();
    const roB = getStoredEmployeesReadonly();
    expect(roA).toBe(roB);

    const asyncList = await getStoredEmployeesAsync();
    expect(asyncList).toHaveLength(first.length);

    // Memoized Qibla metadata reuses cached instance across repeated identical lookups
    const customCoords = { latitude: -6.2088, longitude: 106.8456, elevation: 12 };
    const q1 = getTibyanQiblaInfo(customCoords, 'Jakarta Pusat', 'جاكرتا');
    const q2 = getTibyanQiblaInfo(customCoords, 'Jakarta Pusat', 'جاكرتا');
    expect(q1).toBe(q2);

    // Indexed resolveEmployeeForIdentity preserves multi-key matching semantics
    expect(sanitizeNameToUsername('Dr. H. Ahmad Fauzi, M.Pd.', 'full')).toBe('ahmad.fauzi');
    const sample = first[0];
    expect(resolveEmployeeForIdentity({ employee_code: sample.employee_code })?.id).toBe(sample.id);
    expect(resolveEmployeeForIdentity({ full_name: sample.full_name })?.id).toBe(sample.id);
  });

  it('Fase 4 (Waterfall Elimination): fetches profile and role assignments concurrently when cached auth_user_id matches', async () => {
    localStorage.clear();
    sessionStorage.clear();

    const cachedProfile = {
      id: 'usr-live-001',
      auth_user_id: 'auth-live-001',
      institution_id: DEFAULT_INSTITUTIONS[0].id,
      employee_id: 'emp-001',
      full_name: 'Cached Pegawai Live',
      email: 'cached.live@attibyan.sch.id',
      status: 'active' as const,
      preferred_language: 'id' as const,
      preferred_theme: 'light' as const,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };

    const cachedRoles = [
      {
        id: 'role-asg-live-1',
        profile_id: cachedProfile.id,
        role_id: 'role-admin_hr',
        role_code: 'admin_hr' as const,
        role_name: 'Admin HR',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
        scope_type: 'institution' as const,
        scope_id: DEFAULT_INSTITUTIONS[0].id,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    localStorage.setItem(
      'tibyan_live_session_v1',
      JSON.stringify({
        profile: cachedProfile,
        roles: cachedRoles,
        activeInstitution: DEFAULT_INSTITUTIONS[0],
        updatedAt: new Date().toISOString(),
      })
    );

    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: true,
    });

    const callOrder: string[] = [];
    let releaseProfile!: () => void;
    const profileGate = new Promise<void>((resolve) => {
      releaseProfile = resolve;
    });

    vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
    vi.spyOn(authService, 'getSession').mockResolvedValue({
      user: { id: 'auth-live-001', email: cachedProfile.email },
    } as Awaited<ReturnType<typeof authService.getSession>>);
    vi.spyOn(authService, 'getProfileByAuthId').mockImplementation(async () => {
      callOrder.push('getProfileByAuthId:start');
      await profileGate;
      callOrder.push('getProfileByAuthId:end');
      return cachedProfile;
    });
    const roleSpy = vi.spyOn(authService, 'getRoleAssignments').mockImplementation(async () => {
      callOrder.push('getRoleAssignments:start');
      return cachedRoles;
    });

    const initPromise = useAuthStore.getState().initializeAuth();
    // Wait a tick for getSession to resolve and start concurrent profile + roles calls
    await new Promise((r) => setTimeout(r, 15));

    // getRoleAssignments must already have been triggered concurrently BEFORE getProfileByAuthId finishes
    expect(roleSpy).toHaveBeenCalledTimes(1);
    expect(roleSpy).toHaveBeenCalledWith(cachedProfile.id);
    expect(callOrder).toEqual(['getProfileByAuthId:start', 'getRoleAssignments:start']);

    releaseProfile();
    await initPromise;

    // Must not call getRoleAssignments a second time when profile.id matches speculative cache
    expect(roleSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().activeRoleCode).toBe('admin_hr');
  });
});
