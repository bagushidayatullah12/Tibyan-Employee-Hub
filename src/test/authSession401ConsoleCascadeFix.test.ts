import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as supabaseModule from '../lib/supabase';
import {
  supabase,
  _setEnforceAuthSessionGuardInTests,
  createSupabaseProxyFetch,
  isDeadRefreshTokenBlocked,
  resetDeadRefreshTokenCache,
  SUPABASE_UNAUTHORIZED_EVENT,
  SUPABASE_REFRESH_FAILED_EVENT,
  testSupabaseConnection,
} from '../lib/supabase';
import { notificationService } from '../services/notificationService';
import { authService } from '../modules/auth/authService';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { cloudSyncService } from '../services/cloudSyncService';
import { employeeService } from '../modules/employees/employeeService';
import { userManagementService } from '../services/userManagementService';
import { permissionService } from '../services/permissionService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import { kpiService } from '../services/kpiService';
import { sopService } from '../services/sopService';
import { disciplinaryService } from '../services/disciplinaryService';
import { announcementService } from '../services/announcementService';
import { leaveService } from '../modules/leave/leaveService';
import { documentService } from '../modules/documents/documentService';
import { verificationService } from '../services/verificationService';
import { contractService } from '../modules/contracts/contractService';
import { auditService } from '../modules/audit/auditService';
import { resetDevProxyCircuitBreaker } from '../utils/devLocalNetworkGuard';
import type { Profile, RoleAssignment } from '../types/auth';

const AUTH_TOKEN_KEY = 'sb-gclbfgszstthdsbtwsjg-auth-token';

function createSyntheticLiveProfile(overrides: Partial<Profile> = {}): Profile {
  const now = '2026-11-18T00:00:00.000Z';
  return {
    id: 'aaaa1111-0000-4000-8000-000000000101',
    auth_user_id: 'bbbb2222-0000-4000-8000-000000000101',
    institution_id: DEFAULT_INSTITUTIONS[0].id,
    employee_id: null,
    full_name: 'PEGAWAI UJI SYNCHRONIZATION',
    email: 'pegawai.uji.alias@tibyan.sch.id',
    phone: null,
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function createSyntheticPegawaiRole(profileId: string): RoleAssignment {
  return {
    id: 'cccc3333-0000-4000-8000-000000000101',
    profile_id: profileId,
    role_id: 'role-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    institution_id: DEFAULT_INSTITUTIONS[0].id,
    scope_type: 'institution',
    created_at: '2026-11-18T00:00:00.000Z',
  };
}

describe('Auth Session 401 & Console Cascade Root Cause Fixes', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    _setEnforceAuthSessionGuardInTests(false);
    resetDevProxyCircuitBreaker();
    resetDeadRefreshTokenCache();
    notificationService._resetMockStore();
    cloudSyncService.resetWriteGuards();
    cloudSyncService.resetReadGuards();
    localStorage.clear();
    sessionStorage.clear();
    await useAuthStore.getState().logout().catch(() => {});
  });

  afterEach(async () => {
    _setEnforceAuthSessionGuardInTests(false);
    resetDevProxyCircuitBreaker();
    resetDeadRefreshTokenCache();
    notificationService._resetMockStore();
    cloudSyncService.resetWriteGuards();
    cloudSyncService.resetReadGuards();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('never deletes a valid Supabase JWT during syncSessionWithSupabase when auth email differs from employee alias email for the same auth_user_id', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const syntheticProfile = createSyntheticLiveProfile({
      id: 'aaaa1111-0000-4000-8000-000000000202',
      auth_user_id: 'bbbb2222-0000-4000-8000-000000000202',
      email: 'pegawai.uji.sarjana@tibyan.sch.id',
    });
    const role = createSyntheticPegawaiRole(syntheticProfile.id);

    const jwtPayload = btoa(
      JSON.stringify({ sub: 'bbbb2222-0000-4000-8000-000000000202', role: 'authenticated' })
    ).replace(/=+$/, '');
    const storedTokenPayload = JSON.stringify({
      access_token: `eyJhbGciOiJIUzI1NiJ9.${jwtPayload}.sig`,
      refresh_token: 'valid-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: {
        id: 'bbbb2222-0000-4000-8000-000000000202',
        email: 'pegawai.uji.002@tibyan.sch.id',
      },
    });
    localStorage.setItem(AUTH_TOKEN_KEY, storedTokenPayload);

    useAuthStore.setState({
      profile: syntheticProfile,
      roles: [role],
      assignedRoles: [role],
      activeRoleCode: 'pegawai',
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
    });

    vi.spyOn(authService, 'getSession').mockResolvedValue({
      user: {
        id: 'bbbb2222-0000-4000-8000-000000000202',
        email: 'pegawai.uji.002@tibyan.sch.id',
      },
    } as never);
    vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(syntheticProfile);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue([role]);

    const ok = await useAuthStore.getState().syncSessionWithSupabase();
    expect(ok).toBe(true);
    expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBe(storedTokenPayload);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('keeps blocking unprotected anon queries across all synced services and clears ghost live sessions when Supabase session is absent', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    _setEnforceAuthSessionGuardInTests(true);

    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const getSessionSpy = vi.spyOn(authService, 'getSession').mockResolvedValue(null);
    const getRolesSpy = vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue([]);
    const fromSpy = vi.spyOn(supabase, 'from');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const ghostProfile = createSyntheticLiveProfile();
    const ghostRole = createSyntheticPegawaiRole(ghostProfile.id);

    useAuthStore.setState({
      profile: ghostProfile,
      roles: [ghostRole],
      assignedRoles: [ghostRole],
      activeRoleCode: 'pegawai',
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: true,
      isDemoSession: false,
      isLoading: false,
    });

    await cloudSyncService.pullAllCloudData(true);
    await cloudSyncService.pullAllCloudConfigs(true);
    const empRes = await employeeService.syncEmployeesFromRemote({ force: true });
    await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
    await permissionService.syncFromRemote();
    await unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote();
    await kpiService.getKpiRecords();
    await sopService.getSopRecords();
    await disciplinaryService.getDisciplinaryRecords();
    await announcementService.getAnnouncements({ includeExpired: true });
    await leaveService.getLeaveRequests();

    const syncResult = await useAuthStore.getState().syncSessionWithSupabase();

    expect(empRes.success).toBe(false);
    expect(fromSpy).not.toHaveBeenCalled();
    expect(getRolesSpy).not.toHaveBeenCalled();
    expect(getSessionSpy).toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalledWith(
      'syncEmployeesFromRemote warning:',
      expect.any(String)
    );
    expect(syncResult).toBe(false);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().profile).toBeNull();
  });

  it('trips app_master_configs read cooldown after a 401/42501 response so getCloudConfig and pullAllCloudData do not loop 401s', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const fromMock = vi.fn().mockImplementation((table: string) => {
      if (table === 'app_master_configs') {
        const errorRes = {
          data: null,
          error: {
            code: '42501',
            message: 'permission denied for table app_master_configs',
            status: 401,
          },
          status: 401,
        };
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue(errorRes),
            }),
            then: (resolve: (val: typeof errorRes) => unknown) =>
              Promise.resolve(resolve(errorRes)),
          }),
        };
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null, status: 200 }),
      };
    });
    vi.spyOn(supabase, 'from').mockImplementation(fromMock as never);

    await cloudSyncService.pullAllCloudConfigs(true);
    const cfgFallback = await cloudSyncService.getCloudConfig<unknown[]>(
      'shared_permission_requests_v1',
      [],
      { force: true }
    );
    await cloudSyncService.pullAllCloudData(true);

    expect(cfgFallback).toEqual([]);
    const appMasterCalls = fromMock.mock.calls.filter(([tbl]) => tbl === 'app_master_configs');
    expect(appMasterCalls).toHaveLength(1);
  });

  it('dispatches unauthorized event for protected REST 401 while keeping public institutions testSupabaseConnection compatible', async () => {
    const unauthorizedEvents: string[] = [];
    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bucket?: string }>).detail;
      if (detail?.bucket) unauthorizedEvents.push(detail.bucket);
    };
    window.addEventListener(SUPABASE_UNAUTHORIZED_EVENT, listener);

    try {
      const mockBaseFetch: typeof fetch = vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: '42501',
              message: 'permission denied for table employees',
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          )
        )
      );

      const proxyFetch = createSupabaseProxyFetch({
        isDevLocal: () => false,
        baseFetch: mockBaseFetch,
      });

      // Exempt public/connectivity probe path must NOT fire unauthorized event
      await proxyFetch('https://gclbfgszstthdsbtwsjg.supabase.co/rest/v1/institutions?select=id&limit=1');
      expect(unauthorizedEvents).toHaveLength(0);

      // Protected table 401 MUST fire unauthorized event in browser/enforced mode
      _setEnforceAuthSessionGuardInTests(true);
      await proxyFetch('https://gclbfgszstthdsbtwsjg.supabase.co/rest/v1/employees?select=id');
      expect(unauthorizedEvents).toEqual(['GET:/rest/v1/employees']);

      // Verify testSupabaseConnection still treats 42501 on institutions as reachable
      vi.spyOn(supabase, 'from').mockReturnValue({
        select: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({
            data: null,
            error: {
              code: '42501',
              message: 'permission denied for table institutions',
            },
          }),
        }),
      } as never);
      const conn = await testSupabaseConnection();
      expect(conn.connected).toBe(true);
    } finally {
      window.removeEventListener(SUPABASE_UNAUTHORIZED_EVENT, listener);
    }
  });

  it('registers onAuthStateChange during login() so later SIGNED_OUT clears auth store cleanly', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    let authChangeHandler: ((event: string, session: unknown) => void) | null = null;
    const unsubscribeMock = vi.fn();
    vi.spyOn(supabase.auth, 'onAuthStateChange').mockImplementation((cb) => {
      authChangeHandler = cb as (event: string, session: unknown) => void;
      return {
        data: { subscription: { id: 'sub-1', callback: cb, unsubscribe: unsubscribeMock } },
      } as never;
    });

    const synthProfile = createSyntheticLiveProfile({
      id: 'aaaa1111-0000-4000-8000-000000000303',
      auth_user_id: 'bbbb2222-0000-4000-8000-000000000303',
      email: 'login.listener.uji@tibyan.sch.id',
    });
    const role = createSyntheticPegawaiRole(synthProfile.id);

    vi.spyOn(authService, 'signInWithEmail').mockResolvedValue({
      user: {
        id: synthProfile.auth_user_id,
        email: synthProfile.email,
      },
    } as never);
    vi.spyOn(authService, 'getProfileByAuthId').mockResolvedValue(synthProfile);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue([role]);
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined as never);
    vi.spyOn(userManagementService, 'fetchRemoteSupabaseProfiles').mockResolvedValue([]);

    await useAuthStore.getState().login(synthProfile.email, 'TestPassword#2026');

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().isDemoSession).toBe(false);
    expect(authChangeHandler).toBeTypeOf('function');

    authChangeHandler!('SIGNED_OUT', null);

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().profile).toBeNull();
    expect(unsubscribeMock).toHaveBeenCalled();
  });

  it('guards notificationService cloud reads/receipts against anon 401 loops and trips 401 cooldown after first rejection', async () => {
    localStorage.setItem(
      supabaseModule.STORAGE_CUSTOM_CONFIG_KEY,
      JSON.stringify({
        url: supabaseModule.CANONICAL_SUPABASE_PROJECT_URL,
        anonKey: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.mockpayload.sig',
      })
    );
    expect(supabaseModule.isSupabaseConfigured()).toBe(true);
    notificationService._setForceLiveSupabaseForTest(true);
    _setEnforceAuthSessionGuardInTests(true);

    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const fromSpy = vi.spyOn(supabase, 'from');

    const ctx = {
      userId: 'aaaa1111-0000-4000-8000-000000000404',
      profileId: 'aaaa1111-0000-4000-8000-000000000404',
      employeeId: 'bbbb2222-0000-4000-8000-000000000404',
      institutionId: DEFAULT_INSTITUTIONS[0].id,
      roleCodes: ['pegawai'],
    };

    // Unauthenticated session -> zero REST calls to notifications or notification_read_receipts
    await notificationService.getNotifications(ctx, { limit: 200, forceRefresh: true });
    expect(fromSpy).not.toHaveBeenCalled();

    // Even if getSession preserves a stale token transiently, a 401 from PostgREST trips cooldown after 1 cycle
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          access_token: 'stale-jwt-token',
          user: { id: 'bbbb2222-0000-4000-8000-000000000404', email: 'uji@tibyan.sch.id' },
        },
      } as never,
      error: null,
    });

    const err401 = {
      data: null,
      error: { code: 'PGRST301', message: 'JWT expired', status: 401 },
      status: 401,
    };
    const makeErrChain = () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        order: () => builder,
        eq: () => builder,
        limit: () => Promise.resolve(err401),
        maybeSingle: () => Promise.resolve(err401),
        then: (resolve: (val: typeof err401) => unknown) => Promise.resolve(resolve(err401)),
      };
      return builder;
    };
    fromSpy.mockImplementation(() => makeErrChain() as never);

    await notificationService.getNotifications(ctx, { limit: 200, forceRefresh: true });
    const notifCallsFirst = fromSpy.mock.calls.filter(
      ([tbl]) => tbl === 'notifications' || tbl === 'notification_read_receipts'
    ).length;
    expect(notifCallsFirst).toBe(2);

    // Next forced polls MUST be blocked by auth cooldown without hitting Supabase 401 again
    await notificationService.getNotifications(ctx, { limit: 200, forceRefresh: true });
    await notificationService.getNotifications(ctx, { limit: 200, forceRefresh: true });
    const notifCallsAfter = fromSpy.mock.calls.filter(
      ([tbl]) => tbl === 'notifications' || tbl === 'notification_read_receipts'
    ).length;
    expect(notifCallsAfter).toBe(notifCallsFirst);
  });

  it('caches dead refresh_token 400 failures, emits refresh-failed event, and clears ghost session when profile returns 401', async () => {
    const refreshFailedEvents: number[] = [];
    const onRefreshFailed = (ev: Event) => {
      const status = (ev as CustomEvent<{ status?: number }>).detail?.status;
      if (typeof status === 'number') refreshFailedEvents.push(status);
    };
    window.addEventListener(SUPABASE_REFRESH_FAILED_EVENT, onRefreshFailed);
    _setEnforceAuthSessionGuardInTests(true);

    try {
      const mockBaseFetch: typeof fetch = vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'invalid_grant' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          })
        )
      );

      const proxyFetch = createSupabaseProxyFetch({
        isDevLocal: () => false,
        baseFetch: mockBaseFetch,
      });

      const tokenEndpoint = `${supabaseModule.CANONICAL_SUPABASE_PROJECT_URL}/auth/v1/token?grant_type=refresh_token`;
      const r1 = await proxyFetch(tokenEndpoint, {
        method: 'POST',
        body: JSON.stringify({ refresh_token: 'dead-rt-1' }),
      });
      const r2 = await proxyFetch(tokenEndpoint, {
        method: 'POST',
        body: JSON.stringify({ refresh_token: 'dead-rt-1' }),
      });

      expect(r1.status).toBe(400);
      expect(r2.status).toBe(400);
      expect(mockBaseFetch).toHaveBeenCalledTimes(1);
      expect(isDeadRefreshTokenBlocked('dead-rt-1')).toBe(true);
      expect(refreshFailedEvents).toEqual([400]);

      // Resetting cache (e.g., on fresh sign-in) or using a rotated token permits network call again
      const rFresh = await proxyFetch(tokenEndpoint, {
        method: 'POST',
        body: JSON.stringify({ refresh_token: 'rotated-rt-2' }),
      });
      expect(rFresh.status).toBe(400);
      expect(mockBaseFetch).toHaveBeenCalledTimes(2);
      resetDeadRefreshTokenCache();
      expect(isDeadRefreshTokenBlocked('dead-rt-1')).toBe(false);

      // Simulate syncSessionWithSupabase catching a 401 from profiles during proactive-preserve
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
      const ghostProfile = createSyntheticLiveProfile();
      const ghostRole = createSyntheticPegawaiRole(ghostProfile.id);
      useAuthStore.setState({
        profile: ghostProfile,
        roles: [ghostRole],
        assignedRoles: [ghostRole],
        activeRoleCode: 'pegawai',
        activeInstitution: DEFAULT_INSTITUTIONS[0],
        institutions: DEFAULT_INSTITUTIONS,
        primaryDashboard: 'employee',
        shellKind: 'employee',
        isAuthenticated: true,
        isDemoSession: false,
        isLoading: false,
      });

      vi.spyOn(authService, 'getSession').mockResolvedValue({
        access_token: 'expired-jwt',
        user: { id: ghostProfile.auth_user_id!, email: ghostProfile.email },
      } as never);
      vi.spyOn(authService, 'getProfileByAuthId').mockRejectedValue({
        code: 'PGRST301',
        message: 'JWT expired',
        status: 401,
      });
      vi.spyOn(authService, 'getRoleAssignments').mockRejectedValue({
        code: 'PGRST301',
        message: 'JWT expired',
        status: 401,
      });
      const signOutSpy = vi.spyOn(authService, 'signOut').mockResolvedValue(undefined);

      const ok = await useAuthStore.getState().syncSessionWithSupabase();
      expect(ok).toBe(false);
      expect(signOutSpy).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().profile).toBeNull();
    } finally {
      window.removeEventListener(SUPABASE_REFRESH_FAILED_EVENT, onRefreshFailed);
    }
  });

  it('blocks unauthenticated protected REST calls in createSupabaseProxyFetch before baseFetch while preserving authenticated JWTs, public endpoints, and push RPCs', async () => {
    _setEnforceAuthSessionGuardInTests(true);

    const mockBaseFetch: typeof fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const proxyFetch = createSupabaseProxyFetch({
      isDevLocal: () => true,
      getOrigin: () => 'http://localhost:5173',
      baseFetch: mockBaseFetch,
    });

    const base = supabaseModule.CANONICAL_SUPABASE_PROJECT_URL;

    // 1. Unauthenticated requests (no Authorization header, as sent under sb_publishable_...) MUST be blocked locally
    const rEmp = await proxyFetch(`${base}/rest/v1/employees?select=*&order=full_name.asc`, {
      headers: { apikey: 'sb_publishable_synthetic_test_key' },
    });
    const rDoc = await proxyFetch(`${base}/rest/v1/employee_documents?select=*`, {
      headers: { apikey: 'sb_publishable_synthetic_test_key' },
    });
    const rLetter = await proxyFetch(`${base}/rest/v1/official_letters?select=*`, {
      headers: { Authorization: 'Bearer sb_publishable_synthetic_test_key' },
    });
    const anonPayload = btoa(JSON.stringify({ role: 'anon', iss: 'supabase' })).replace(/=+$/, '');
    const rDelegation = await proxyFetch(`${base}/rest/v1/approver_delegations?select=*`, {
      headers: { Authorization: `Bearer eyJhbGciOiJIUzI1NiJ9.${anonPayload}.sig` },
    });

    expect(rEmp.status).toBe(401);
    expect(rEmp.headers.get('X-Tibyan-Local-Auth-Guard')).toBe('1');
    expect(rDoc.status).toBe(401);
    expect(rLetter.status).toBe(401);
    expect(rDelegation.status).toBe(401);
    expect(mockBaseFetch).not.toHaveBeenCalled();

    // 2. Authenticated user JWT (role=authenticated) MUST pass straight through to baseFetch
    const authPayload = btoa(
      JSON.stringify({ sub: 'bbbb2222-0000-4000-8000-000000000101', role: 'authenticated' })
    ).replace(/=+$/, '');
    const userJwt = `eyJhbGciOiJIUzI1NiJ9.${authPayload}.sig`;

    const rAuthed = await proxyFetch(`${base}/rest/v1/employees?select=*`, {
      headers: {
        apikey: 'sb_publishable_synthetic_test_key',
        Authorization: `Bearer ${userJwt}`,
      },
    });
    expect(rAuthed.status).toBe(200);
    expect(mockBaseFetch).toHaveBeenCalledTimes(1);

    // 3. Public & Push Notification exempt endpoints MUST remain accessible without a user JWT
    const exemptUrls = [
      `${base}/rest/v1/institutions?select=id&limit=1`,
      `${base}/rest/v1/job_postings?select=id`,
      `${base}/rest/v1/applications`,
      `${base}/rest/v1/rpc/verify_document_authenticity`,
      `${base}/rest/v1/rpc/poll_native_push_notifications`,
      `${base}/rest/v1/rpc/revoke_native_push_device`,
      `${base}/functions/v1/push-dispatch`,
      `${base}/auth/v1/token?grant_type=password`,
    ];

    for (const url of exemptUrls) {
      const res = await proxyFetch(url, {
        headers: { apikey: 'sb_publishable_synthetic_test_key' },
      });
      expect(res.status).toBe(200);
    }
    expect(mockBaseFetch).toHaveBeenCalledTimes(1 + exemptUrls.length);
  });

  it('prevents unauthenticated 401 network calls in employee, document, official letter, leave delegation, contract, and audit services', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    _setEnforceAuthSessionGuardInTests(true);

    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const fromSpy = vi.spyOn(supabase, 'from');

    const [employees, divisions, units, positions, docs, categories, letters, delegations, leaveTypes, balances, contracts, audits] =
      await Promise.all([
        employeeService.getEmployees(),
        employeeService.getDivisions(),
        employeeService.getUnits(),
        employeeService.getPositions(),
        documentService.getDocuments(),
        documentService.getCategories(),
        verificationService.getOfficialLetters(),
        leaveService.getDelegations(),
        leaveService.getLeaveTypes(),
        leaveService.getLeaveBalances('emp-001', 2026),
        contractService.getContracts(),
        auditService.getAuditLogs(),
      ]);

    expect(fromSpy).not.toHaveBeenCalled();
    expect(Array.isArray(employees)).toBe(true);
    expect(Array.isArray(divisions)).toBe(true);
    expect(Array.isArray(units)).toBe(true);
    expect(Array.isArray(positions)).toBe(true);
    expect(Array.isArray(docs)).toBe(true);
    expect(Array.isArray(categories)).toBe(true);
    expect(Array.isArray(letters)).toBe(true);
    expect(delegations).toEqual([]);
    expect(leaveTypes.length).toBeGreaterThan(0);
    expect(balances.length).toBeGreaterThan(0);
    expect(Array.isArray(contracts)).toBe(true);
    expect(Array.isArray(audits)).toBe(true);
  });

  it('prevents employeeService.getEmployees from firing a redundant select(*) fallback on 401 auth errors while retaining PGRST200 fallback', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const selectCalls: string[] = [];
    let mode: '401' | 'pgrst200' = '401';

    const makeChain = (cols: string) => {
      const result =
        mode === '401'
          ? { data: null, error: { code: '42501', message: 'permission denied', status: 401 } }
          : cols === '*'
          ? { data: [], error: null }
          : { data: null, error: { code: 'PGRST200', message: 'Relationship not found' } };
      const builder: Record<string, unknown> = {
        order: () => builder,
        eq: () => builder,
        or: () => builder,
        then: (resolve: (v: typeof result) => unknown) => Promise.resolve(resolve(result)),
      };
      return builder;
    };

    vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      return {
        select: (cols: string) => {
          if (table === 'employees') selectCalls.push(cols);
          return makeChain(cols);
        },
      } as never;
    }) as typeof supabase.from);

    await employeeService.getEmployees();
    expect(selectCalls).toHaveLength(1);
    expect(selectCalls).not.toContain('*');

    selectCalls.length = 0;
    mode = 'pgrst200';
    await employeeService.getEmployees();
    expect(selectCalls).toHaveLength(2);
    expect(selectCalls).toContain('*');
  });
});
