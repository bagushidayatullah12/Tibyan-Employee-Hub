import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, cleanup } from '@testing-library/react';
import {
  getStoredEmployees,
  saveStoredEmployees,
  STORAGE_EMPLOYEES_KEY,
  STORAGE_DELETED_EMPLOYEES_KEY,
} from '../modules/employees/initialEmployees';
import * as supabaseModule from '../lib/supabase';
import {
  supabase,
  saveActiveSupabaseConfig,
  clearActiveSupabaseConfig,
  CANONICAL_SUPABASE_PROJECT_URL,
} from '../lib/supabase';
import { authService } from '../modules/auth/authService';
import { userManagementService } from '../services/userManagementService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { hrMetricService } from '../modules/dashboard/services/hrMetricService';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import type { Profile, RoleAssignment } from '../types/auth';

const rootDir = path.resolve(__dirname, '../../');

const SAMPLE_VALID_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpamlYmFld21obGJuemdueXVvZSIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjIwMDAwMDAwMDB9.' +
  'signature_padding_for_valid_jwt_length_verification_1234567890';

function createChainableMockResult(result: unknown) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    neq: () => builder,
    in: () => builder,
    gte: () => builder,
    lte: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: () => Promise.resolve(result),
    then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

describe('Performance Optimization Regressions (LCP, Network Tree, Storage Cache & Code Splitting)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearActiveSupabaseConfig();
    vi.restoreAllMocks();
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    clearActiveSupabaseConfig();
    vi.restoreAllMocks();
  });

  it('1. index.html includes preconnect & dns-prefetch for Supabase Cloud without external render-blocking CSS', () => {
    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
    expect(html).toContain('<link rel="dns-prefetch" href="https://gclbfgszstthdsbtwsjg.supabase.co" />');
    expect(html).toContain(
      '<link rel="preconnect" href="https://gclbfgszstthdsbtwsjg.supabase.co" crossorigin />'
    );
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet["'][^>]+https?:\/\//i);
  });

  it('2. getStoredEmployees() uses raw-keyed in-memory cache, isolates mutations, and invalidates on updates/clear', () => {
    const initial = getStoredEmployees();
    expect(initial.length).toBeGreaterThan(0);

    const parseSpy = vi.spyOn(JSON, 'parse');
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem');

    // Repeated reads when storage is unchanged must not re-parse or call removeItem
    const second = getStoredEmployees();
    const third = getStoredEmployees();
    expect(second.length).toBe(initial.length);
    expect(third.length).toBe(initial.length);
    expect(parseSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    // Mutating returned array or top-level property must not corrupt subsequent reads
    const originalFirstName = second[0].full_name;
    second[0].full_name = 'CORRUPTED NAME';
    second.pop();
    const fourth = getStoredEmployees();
    expect(fourth.length).toBe(initial.length);
    expect(fourth[0].full_name).toBe(originalFirstName);

    // Tombstone invalidation via external localStorage write must be reflected immediately
    const removedCode = fourth[0].employee_code;
    localStorage.setItem(STORAGE_DELETED_EMPLOYEES_KEY, JSON.stringify([removedCode]));
    const afterTombstone = getStoredEmployees();
    expect(afterTombstone.some((e) => e.employee_code === removedCode)).toBe(false);

    // Explicit saveStoredEmployees updates cache cleanly
    const updatedList = afterTombstone.slice(0, 3);
    saveStoredEmployees(updatedList);
    expect(getStoredEmployees()).toHaveLength(3);

    // Clearing raw key forces re-init cleanly
    localStorage.removeItem(STORAGE_EMPLOYEES_KEY);
    expect(getStoredEmployees().length).toBe(afterTombstone.length);
  });

  it('3. initializeAuth() resolves session & unblocks isLoading without waiting for 243-row fetchRemoteSupabaseProfiles()', async () => {
    saveActiveSupabaseConfig(CANONICAL_SUPABASE_PROJECT_URL, SAMPLE_VALID_JWT);

    const liveProfile: Profile = {
      id: '57627797-ae28-44ef-b9d0-9877c61d7a0b',
      auth_user_id: 'c0000000-0000-0000-0000-000000000062',
      institution_id: '11111111-1111-1111-1111-111111111111',
      employee_id: 'bbbbbbbb-0098-0000-0000-000000000062',
      full_name: 'USTADZ ADMIN HR, S.Pd.',
      email: 'hr.test@attibyan.sch.id',
      phone: null,
      avatar_url: null,
      status: 'active',
      preferred_language: 'id',
      preferred_theme: 'light',
      created_at: '2026-10-29T00:00:00.000Z',
      updated_at: '2026-10-29T00:00:00.000Z',
    };

    const hrRoles: RoleAssignment[] = [
      {
        id: 'ra-hr-test',
        profile_id: liveProfile.id,
        role_id: 'role-hr',
        role_code: 'admin_hr',
        role_name: 'Admin HR',
        institution_id: liveProfile.institution_id,
        scope_type: 'institution',
        scope_id: liveProfile.institution_id,
        created_at: '2026-10-29T00:00:00.000Z',
      },
    ];

    let resolveSlowProfiles!: () => void;
    const slowProfilesPromise = new Promise<ReturnType<typeof userManagementService.getUserAccounts>>(
      (resolve) => {
        resolveSlowProfiles = () => resolve([]);
      }
    );

    vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
    vi.spyOn(authService, 'getSession').mockResolvedValue({
      user: {
        id: liveProfile.auth_user_id,
        email: liveProfile.email,
      },
    } as never);
    vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(liveProfile);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue(hrRoles);
    const profilesFetchSpy = vi
      .spyOn(userManagementService, 'fetchRemoteSupabaseProfiles')
      .mockReturnValue(slowProfilesPromise);

    try {
      await useAuthStore.getState().initializeAuth();

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.isLoading).toBe(false);
      expect(state.primaryDashboard).toBe('hr');
      expect(profilesFetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      resolveSlowProfiles();
    }
  });

  it('4. AdminDashboardPage & AppShell use lazy code-splitting for role views and secondary overlays', async () => {
    const adminPageSource = fs.readFileSync(
      path.join(rootDir, 'src/pages/admin/AdminDashboardPage.tsx'),
      'utf-8'
    );
    const appShellSource = fs.readFileSync(
      path.join(rootDir, 'src/components/layout/AppShell.tsx'),
      'utf-8'
    );

    expect(adminPageSource).toContain('lazy(() =>');
    expect(adminPageSource).toContain('<Suspense fallback={<DashboardSkeleton />}>');
    expect(appShellSource).toContain('lazy(() =>');
    expect(appShellSource).toContain('import.meta.env.DEV');

    const fixture = DEMO_USERS.find((item) => item.roleCode === 'admin_hr');
    expect(fixture).toBeDefined();
    if (!fixture) {
      throw new Error('Fixture admin_hr harus tersedia');
    }
    useAuthStore
      .getState()
      .setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(
      await screen.findByText('Dashboard Operasional HR', {}, { timeout: 10000 })
    ).toBeInTheDocument();
  });

  it('5. hrMetricService coalesces concurrent duplicate calls into one parallel query burst', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const tablesCalled: string[] = [];
    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      tablesCalled.push(table);
      if (table === 'leave_requests') {
        return createChainableMockResult({ count: 3, error: null }) as never;
      }
      return createChainableMockResult({ data: [], error: null }) as never;
    }) as never);

    const [r1, r2] = await Promise.all([
      hrMetricService.getMetrics('11111111-1111-1111-1111-111111111111', false),
      hrMetricService.getMetrics('11111111-1111-1111-1111-111111111111', false),
    ]);

    expect(r1.data.pendingLeaveApprovals).toBe(3);
    expect(r2.data.pendingLeaveApprovals).toBe(3);
    expect(tablesCalled).toHaveLength(4);
    expect(tablesCalled).toContain('employees');
    expect(tablesCalled).toContain('employee_documents');
    expect(tablesCalled).toContain('employment_contracts');
    expect(tablesCalled).toContain('leave_requests');
  });
});
