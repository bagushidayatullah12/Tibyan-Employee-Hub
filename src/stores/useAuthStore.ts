import { create } from 'zustand';
import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
  SUPABASE_UNAUTHORIZED_EVENT,
  SUPABASE_REFRESH_FAILED_EVENT,
} from '../lib/supabase';
import { SUPABASE_AUTH_STORAGE_KEY } from '../lib/supabaseConstants';
import {
  isAuthPermissionError,
  isDevProxyCircuitOpen,
  onDevProxyUnavailable,
} from '../utils/devLocalNetworkGuard';
import { authService } from '../modules/auth/authService';
import { normalizeInstitutionRecord } from '../utils/institutionFormat';
import {
  analyzeLoginIdentifier,
  buildProductionCandidateEmails,
  classifyAuthFailure,
} from '../utils/loginIdentifier';
import {
  canAccessInstitution,
  getPrimaryDashboard,
  getShellForRoles,
  isSuperAdmin,
  ROLE_HIERARCHY,
  buildRoleLens,
  resolveActiveRoleCode,
  getAssignedRoleCodes,
} from '../modules/auth/scopeResolver';
import { useUIStore } from './useUIStore';
import {
  userManagementService,
  ROLE_DISPLAY_NAMES,
  detectRoleFromPosition,
  isCanonicalMultiRoleSuperAdmin,
  isCanonicalMultiRoleAdminHR,
  isValidRoleCode,
  resolveEmployeeForIdentity,
} from '../services/userManagementService';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { getStoredEmployeesReadonly } from '../modules/employees/initialEmployees';
import { isValidUuid, registerLiveEmployeeUuidAliases } from '../utils/uuid';

const DEMO_EMAIL_SET = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
import { cloudSyncService } from '../services/cloudSyncService';
import { webPushService } from '../services/webPushService';
import { notificationService } from '../services/notificationService';
import { preloadActivePortalBundle } from '../utils/routePreloader';
import type {
  Profile,
  RoleAssignment,
  Institution,
  DashboardKind,
  ShellKind,
  RoleCode,
  ImpersonatedAccountMeta,
} from '../types/auth';
import type { Employee } from '../types/employee';
import type { UserAccount } from '../types/userManagement';

interface AuthState {
  profile: Profile | null;
  /**
   * Active role lens assignments (used by nav, route guards, shells, dashboards).
   * For single-role accounts, equals assignedRoles.
   * For multi-role accounts, scoped strictly to the currently selected activeRoleCode.
   */
  roles: RoleAssignment[];
  /**
   * Complete set of role assignments owned by the account in Supabase / Demo.
   */
  assignedRoles: RoleAssignment[];
  /**
   * Currently active role code lens.
   */
  activeRoleCode: RoleCode | null;
  institutions: Institution[];
  activeInstitution: Institution | null;
  primaryDashboard: DashboardKind;
  shellKind: ShellKind;
  isAuthenticated: boolean;
  isDemoSession: boolean;
  isLoading: boolean;
  authTransition: 'idle' | 'logging_in' | 'logging_out';
  error: string | null;

  // Portal Jumper / Impersonation State
  originalAdminSession: {
    profile: Profile;
    roles: RoleAssignment[];
    assignedRoles?: RoleAssignment[];
    activeRoleCode?: RoleCode | null;
    activeInstitution: Institution;
  } | null;
  isImpersonating: boolean;
  impersonatedAccount: ImpersonatedAccountMeta | null;

  // Actions
  initializeAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchInstitution: (institutionId: string) => boolean;
  switchActiveRole: (roleCode: RoleCode) => boolean;
  setMockSession: (
    profile: Profile,
    roles: RoleAssignment[],
    activeInstitution: Institution
  ) => void;
  jumpToAccount: (target: {
    profile: Profile;
    roles: RoleAssignment[];
    activeInstitution: Institution;
    accountMeta?: ImpersonatedAccountMeta;
  }) => boolean;
  jumpToEmployeeOrAccount: (target: UserAccount | Employee) => boolean;
  revertToAdmin: () => boolean;
  refreshRoles: () => Promise<void>;
  syncSessionWithSupabase: () => Promise<boolean>;
  clearError: () => void;
}

// Initial default institutions (Ikhwan & Akhwat)
export const DEFAULT_INSTITUTIONS: Institution[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Ponpes At Tibyan Ikhwan',
    slug: 'ikhwan',
    branch_type: 'ikhwan',
    address: 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan',
    phone: '+62 812-1111-2222',
    email: 'ikhwan@tibyan.sch.id',
    active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Ponpes At Tibyan Akhwat',
    slug: 'akhwat',
    branch_type: 'akhwat',
    address: 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan',
    phone: '+62 812-3333-4444',
    email: 'akhwat@tibyan.sch.id',
    active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
];

const DEMO_STORAGE_KEY = 'tibyan_demo_session';
const LIVE_SESSION_STORAGE_KEY = 'tibyan_live_session_v1';
const AUTH_NOTIFICATION_SNAPSHOT_KEY = 'tibyan-auth-storage';
const SUPABASE_AUTH_TOKEN_STORAGE_KEY = SUPABASE_AUTH_STORAGE_KEY;

function syncActiveAuthNotificationSnapshot(state: {
  isAuthenticated: boolean;
  profile: Profile | null;
  roles: RoleAssignment[];
  assignedRoles?: RoleAssignment[];
  activeInstitution: Institution | null;
}): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state.isAuthenticated || !state.profile) {
      localStorage.removeItem(AUTH_NOTIFICATION_SNAPSHOT_KEY);
      return;
    }
    const effectiveRoles =
      state.assignedRoles && state.assignedRoles.length > 0
        ? state.assignedRoles
        : state.roles;
    localStorage.setItem(
      AUTH_NOTIFICATION_SNAPSHOT_KEY,
      JSON.stringify({
        state: {
          isAuthenticated: true,
          profile: state.profile,
          roles: effectiveRoles,
          activeInstitution: state.activeInstitution,
        },
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

function normalizeEmailAliasKey(rawEmail: string | null | undefined): string {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email.includes('@')) return email;
  const [localPart, domain] = email.split('@');
  if (domain === 'attibyan.sch.id' || domain === 'tibyan.sch.id' || domain === 'tibyan.id') {
    return `${localPart}@tibyan`;
  }
  return email;
}

function decodeJwtSub(accessToken: unknown): string {
  if (typeof accessToken !== 'string') return '';
  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[1]) return '';
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
    const payload = JSON.parse(json) as { sub?: unknown };
    return typeof payload.sub === 'string' ? payload.sub.trim() : '';
  } catch {
    return '';
  }
}

function isSameLiveSupabaseIdentity(
  expectedProfile: Profile | null | undefined,
  liveUser: { id?: string | null; email?: string | null }
): boolean {
  if (!expectedProfile) return false;

  const expectedAuthId = (expectedProfile.auth_user_id || '').trim();
  const liveAuthId = (liveUser.id || '').trim();
  if (expectedAuthId && liveAuthId && expectedAuthId === liveAuthId) {
    return true;
  }

  const expectedEmail = (expectedProfile.email || '').trim().toLowerCase();
  const liveEmail = (liveUser.email || '').trim().toLowerCase();
  if (!expectedEmail || !liveEmail) return false;
  if (expectedEmail === liveEmail) return true;
  if (normalizeEmailAliasKey(expectedEmail) === normalizeEmailAliasKey(liveEmail)) {
    return true;
  }

  const empFromExpected = resolveEmployeeForIdentity({
    employee_id: expectedProfile.employee_id,
    email: expectedProfile.email,
    full_name: expectedProfile.full_name,
  });
  const empFromLive = resolveEmployeeForIdentity({
    email: liveEmail,
  });
  if (empFromExpected && empFromLive && empFromExpected.id === empFromLive.id) {
    return true;
  }
  if (expectedProfile.employee_id && empFromLive?.id === expectedProfile.employee_id) {
    return true;
  }

  return false;
}

function clearMismatchedSupabaseAuthToken(expectedProfile: Profile | null | undefined): void {
  if (typeof window === 'undefined' || !expectedProfile?.email) return;
  try {
    const raw = localStorage.getItem(SUPABASE_AUTH_TOKEN_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      access_token?: string;
      user?: { email?: string; id?: string };
      currentSession?: {
        access_token?: string;
        user?: { email?: string; id?: string };
      };
    };
    const tokenEmail = (
      parsed?.user?.email ||
      parsed?.currentSession?.user?.email ||
      ''
    )
      .trim()
      .toLowerCase();
    const tokenSub = (
      parsed?.user?.id ||
      parsed?.currentSession?.user?.id ||
      decodeJwtSub(parsed?.access_token) ||
      decodeJwtSub(parsed?.currentSession?.access_token) ||
      ''
    ).trim();

    if (
      isSameLiveSupabaseIdentity(expectedProfile, {
        id: tokenSub || null,
        email: tokenEmail || null,
      })
    ) {
      return;
    }

    if (tokenSub || tokenEmail) {
      localStorage.removeItem(SUPABASE_AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore parse errors
  }
}

interface StoredDemoSession {
  profile: Profile;
  roles: RoleAssignment[];
  activeInstitution: Institution;
  originalAdminSession?: {
    profile: Profile;
    roles: RoleAssignment[];
    activeInstitution: Institution;
  } | null;
  isImpersonating?: boolean;
  impersonatedAccount?: ImpersonatedAccountMeta | null;
  isExplicitMockFixture?: boolean;
}

interface StoredLiveSession {
  profile: Profile;
  roles: RoleAssignment[];
  activeInstitution: Institution;
  updatedAt: string;
}

type AuthStoreSetter = (
  partial: Partial<AuthState> | ((state: AuthState) => Partial<AuthState>)
) => void;
type AuthStoreGetter = () => AuthState;

let authStateSubscription: { unsubscribe: () => void } | null = null;
let unauthorizedEventCleanup: (() => void) | null = null;
let roleRealtimeChannel: { unsubscribe: () => void } | null = null;
let roleFocusCleanup: (() => void) | null = null;
let isInitializingPromise: Promise<void> | null = null;
let inFlightRefreshRolesPromise: Promise<void> | null = null;
let inFlightSyncSessionPromise: Promise<boolean> | null = null;
let lastSessionSyncAt = 0;
let lastSessionSyncEpoch = -1;
let lastSessionSyncProfileId = '';
let authSessionEpoch = 0;
const ROLE_FOCUS_REFRESH_THROTTLE_MS = 15_000;
const SESSION_SYNC_COOLDOWN_MS = 15_000;

function cleanupAuthStateChangeSubscription(): void {
  if (authStateSubscription) {
    authStateSubscription.unsubscribe();
    authStateSubscription = null;
  }
  if (unauthorizedEventCleanup) {
    unauthorizedEventCleanup();
    unauthorizedEventCleanup = null;
  }
}

function clearGhostAuthenticatedSession(set: AuthStoreSetter): void {
  cleanupAuthStateChangeSubscription();
  cleanupLiveRoleSyncSubscription();
  if (!isTestEnvironment()) {
    try {
      void supabase?.realtime?.disconnect?.();
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
    try {
      localStorage.removeItem(AUTH_NOTIFICATION_SNAPSHOT_KEY);
      localStorage.removeItem(SUPABASE_AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  clearStoredLiveSession();
  notificationService.invalidateCloudNotificationsCache();
  useUIStore.getState().setActiveViewMode('employee');
  set({
    profile: null,
    roles: [],
    assignedRoles: [],
    activeRoleCode: null,
    primaryDashboard: 'employee',
    shellKind: 'employee',
    originalAdminSession: null,
    isImpersonating: false,
    impersonatedAccount: null,
    isAuthenticated: false,
    isDemoSession: false,
    isLoading: false,
    authTransition: 'idle',
    error: null,
  });
}

function ensureAuthStateChangeSubscription(
  set: AuthStoreSetter,
  get: AuthStoreGetter
): void {
  cleanupAuthStateChangeSubscription();

  const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
    // Guard: never let null Supabase background events destroy an active demo session!
    if (get().isDemoSession) {
      return;
    }

    if (!newSession && (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED')) {
      clearGhostAuthenticatedSession(set);
    }
  });
  authStateSubscription = data?.subscription || null;

  if (typeof window !== 'undefined') {
    const handleUnauthorized = () => {
      const current = get();
      if (!current.isAuthenticated || current.isDemoSession) {
        return;
      }
      lastSessionSyncAt = 0;
      void current.syncSessionWithSupabase().catch(() => {});
    };
    window.addEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleUnauthorized);
    unauthorizedEventCleanup = () => {
      window.removeEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleUnauthorized);
    };
  }
}

function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env.MODE === 'test'
  );
}

let isEnsuringAuthPromise: Promise<boolean> | null = null;

/**
 * Ensures an authenticated Supabase session exists so PostgREST RLS allows querying
 * data (employees, profiles, configs) seamlessly on localhost / development.
 */
export async function ensureSupabaseAuthenticatedSession(_preferredEmail?: string | null): Promise<boolean> {
  if (!import.meta.env.DEV || isTestEnvironment() || !isSupabaseConfigured()) {
    return false;
  }
  if (isEnsuringAuthPromise) {
    return isEnsuringAuthPromise;
  }

  isEnsuringAuthPromise = (async () => {
    try {
      const existingSession = await authService.getSession().catch(() => null);
      if (existingSession?.user) {
        return true;
      }
    } catch {
      // ignore transient session lookup errors
    }
    return false;
  })();

  try {
    return await isEnsuringAuthPromise;
  } finally {
    isEnsuringAuthPromise = null;
  }
}

function saveStoredLiveSession(session: StoredLiveSession): void {
  if (typeof window === 'undefined') return;
  try {
    const normalizedSession: StoredLiveSession = session.activeInstitution
      ? {
          ...session,
          activeInstitution: normalizeInstitutionRecord(session.activeInstitution),
        }
      : session;
    const serialized = JSON.stringify(normalizedSession);
    sessionStorage.setItem(LIVE_SESSION_STORAGE_KEY, serialized);
    localStorage.setItem(LIVE_SESSION_STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
}

function clearStoredLiveSession(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(LIVE_SESSION_STORAGE_KEY);
    localStorage.removeItem(LIVE_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readStoredLiveSessionRaw(): StoredLiveSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      sessionStorage.getItem(LIVE_SESSION_STORAGE_KEY) ||
      localStorage.getItem(LIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLiveSession;
    if (!parsed?.profile || !Array.isArray(parsed.roles) || parsed.roles.length === 0) {
      return null;
    }
    return parsed.activeInstitution
      ? {
          ...parsed,
          activeInstitution: normalizeInstitutionRecord(parsed.activeInstitution),
        }
      : parsed;
  } catch {
    return null;
  }
}

function readStoredLiveSessionForAuthUser(
  authUserId: string,
  email?: string | null
): StoredLiveSession | null {
  const parsed = readStoredLiveSessionRaw();
  if (!parsed) return null;
  if (parsed.profile.auth_user_id && parsed.profile.auth_user_id === authUserId) {
    return parsed;
  }
  if (
    email &&
    parsed.profile.email &&
    parsed.profile.email.toLowerCase() === email.trim().toLowerCase()
  ) {
    return parsed;
  }
  return null;
}

function readStoredLiveSessionForProfile(profile: Profile): StoredLiveSession | null {
  const parsed = readStoredLiveSessionRaw();
  if (!parsed) return null;

  const sameProfileId = parsed.profile.id === profile.id;
  const sameAuthId =
    Boolean(parsed.profile.auth_user_id) && parsed.profile.auth_user_id === profile.auth_user_id;
  const sameEmail =
    Boolean(parsed.profile.email) &&
    Boolean(profile.email) &&
    parsed.profile.email.toLowerCase() === profile.email.toLowerCase();

  // Fast-path short-circuit avoids redundant employee identity resolution scans
  if (sameProfileId || sameAuthId || sameEmail) {
    return parsed;
  }

  const storedEmp = resolveEmployeeForIdentity({
    employee_id: parsed.profile.employee_id,
    email: parsed.profile.email,
    full_name: parsed.profile.full_name,
  });
  const currentEmp = resolveEmployeeForIdentity({
    employee_id: profile.employee_id,
    email: profile.email,
    full_name: profile.full_name,
  });
  if (storedEmp && currentEmp && storedEmp.id === currentEmp.id) {
    return parsed;
  }

  return null;
}

async function fetchProfileAndRolesConcurrently(
  authUserId: string,
  email?: string | null
): Promise<{
  rawProfile: Profile | null;
  profile: Profile | null;
  dbRoles: RoleAssignment[];
}> {
  const speculativeSession = readStoredLiveSessionForAuthUser(authUserId, email);
  const speculativeProfileId = speculativeSession?.profile?.id || null;

  const profilePromise = authService.getProfileByAuthId(authUserId, email);
  const speculativeRolesPromise = speculativeProfileId
    ? authService.getRoleAssignments(speculativeProfileId).catch(() => null)
    : Promise.resolve<RoleAssignment[] | null>(null);

  const [rawProfile, speculativeRoles] = await Promise.all([
    profilePromise,
    speculativeRolesPromise,
  ]);

  if (!rawProfile || rawProfile.status !== 'active') {
    return { rawProfile, profile: null, dbRoles: [] };
  }

  const profile = enrichProfileEmployeeLink(rawProfile);
  if (speculativeRoles !== null && profile.id === speculativeProfileId) {
    return { rawProfile, profile, dbRoles: speculativeRoles };
  }

  let dbRoles: RoleAssignment[] = [];
  try {
    dbRoles = await authService.getRoleAssignments(profile.id);
  } catch {
    // Fallback to verified roles if transient error occurs during hard refresh
  }

  return { rawProfile, profile, dbRoles };
}

function cleanupLiveRoleSyncSubscription(): void {
  if (roleRealtimeChannel) {
    try {
      roleRealtimeChannel.unsubscribe();
    } catch {
      // ignore
    }
    roleRealtimeChannel = null;
  }
  if (roleFocusCleanup) {
    try {
      roleFocusCleanup();
    } catch {
      // ignore
    }
    roleFocusCleanup = null;
  }
}

function setupLiveRoleSyncSubscription(profileId: string, onRefresh: () => void): void {
  cleanupLiveRoleSyncSubscription();
  if (!isSupabaseConfigured() || isTestEnvironment()) return;

  let disposed = false;

  const deferUntilOnline = () => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      window.removeEventListener('online', handleOnline);
      if (!disposed) {
        setupLiveRoleSyncSubscription(profileId, onRefresh);
      }
    };
    window.addEventListener('online', handleOnline);
    const prevCleanup = roleFocusCleanup;
    roleFocusCleanup = () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      prevCleanup?.();
    };
  };

  if ((typeof navigator !== 'undefined' && !navigator.onLine) || isDevProxyCircuitOpen()) {
    deferUntilOnline();
    return;
  }

  void (async () => {
    const hasSession = await hasAuthenticatedSupabaseSession().catch(() => false);
    if (disposed || !hasSession || isDevProxyCircuitOpen()) {
      return;
    }
    try {
      if (typeof supabase.channel === 'function') {
        const channel = supabase
          .channel(`roles:${profileId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'role_assignments',
              filter: `profile_id=eq.${profileId}`,
            },
            () => {
              onRefresh();
            }
          )
          .subscribe();

        roleRealtimeChannel = {
          unsubscribe: () => {
            try {
              if (typeof supabase.removeChannel === 'function') {
                void supabase.removeChannel(channel).catch(() => {});
              } else {
                void channel.unsubscribe();
              }
            } catch {
              // ignore
            }
          },
        };
      }
    } catch {
      // Realtime channel optional if offline
    }
  })();

  if (typeof window !== 'undefined') {
    let lastFocusRefreshAt = 0;
    const triggerThrottledRefresh = () => {
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || isDevProxyCircuitOpen()) {
        return;
      }
      const now = Date.now();
      if (now - lastFocusRefreshAt < ROLE_FOCUS_REFRESH_THROTTLE_MS) {
        return;
      }
      lastFocusRefreshAt = now;
      onRefresh();
    };

    const handleFocus = () => {
      triggerThrottledRefresh();
    };
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerThrottledRefresh();
      }
    };
    const teardownRoleChannelOnly = () => {
      if (roleRealtimeChannel) {
        try {
          roleRealtimeChannel.unsubscribe();
        } catch {
          // ignore
        }
        roleRealtimeChannel = null;
      }
    };
    const handleOnlineReconnect = () => {
      if (!disposed && !roleRealtimeChannel) {
        setupLiveRoleSyncSubscription(profileId, onRefresh);
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('offline', teardownRoleChannelOnly);
    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener(SUPABASE_UNAUTHORIZED_EVENT, teardownRoleChannelOnly);
    window.addEventListener(SUPABASE_REFRESH_FAILED_EVENT, teardownRoleChannelOnly);
    const unsubProxy = onDevProxyUnavailable(teardownRoleChannelOnly);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    roleFocusCleanup = () => {
      disposed = true;
      unsubProxy();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('offline', teardownRoleChannelOnly);
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener(SUPABASE_UNAUTHORIZED_EVENT, teardownRoleChannelOnly);
      window.removeEventListener(SUPABASE_REFRESH_FAILED_EVENT, teardownRoleChannelOnly);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }
}

/**
 * Links profile.employee_id from stored employees if missing so employee-scoped
 * portals and completeness metrics always resolve cleanly.
 */
function enrichProfileEmployeeLink(profile: Profile): Profile {
  if (profile.employee_id) return profile;
  if (DEMO_EMAIL_SET.has((profile.email || '').toLowerCase())) {
    return profile;
  }
  const matched = resolveEmployeeForIdentity({
    employee_id: profile.employee_id,
    email: profile.email,
    full_name: profile.full_name,
  });
  if (matched) {
    return { ...profile, employee_id: matched.id };
  }
  return profile;
}

/**
 * Unifies, normalizes, and sorts a list of RoleAssignments strictly by ROLE_HIERARCHY.
 * Ensures that hard reset (Ctrl+Shift+R), normal reload, and Logout -> Login always
 * resolve the exact same multi-role assignments for the same employee/account,
 * even when an alias profile in Supabase only returned a single default 'pegawai' role.
 */
function resolveSessionRoles(
  profile: Profile,
  baseRoles: RoleAssignment[],
  activeInstitutionId: string,
  options?: {
    previousVerifiedRoles?: RoleAssignment[] | null;
    authoritativeDbOverride?: boolean;
  }
): RoleAssignment[] {
  const byCode = new Map<RoleCode, RoleAssignment>();
  for (const r of baseRoles) {
    if (isValidRoleCode(r.role_code) && !byCode.has(r.role_code)) {
      byCode.set(r.role_code, r);
    }
  }

  const addRoleCode = (rCode: unknown, existingAssignment?: RoleAssignment) => {
    if (!isValidRoleCode(rCode)) return;
    if (byCode.has(rCode)) return;
    if (existingAssignment && existingAssignment.role_code === rCode) {
      byCode.set(rCode, {
        ...existingAssignment,
        profile_id: profile.id,
      });
      return;
    }
    const instId = profile.institution_id || activeInstitutionId;
    const isGlobal = ['super_admin', 'pembina_yayasan'].includes(rCode);
    byCode.set(rCode, {
      id: `role-asg-${profile.id}-${rCode}`,
      profile_id: profile.id,
      role_id: `role-${rCode}`,
      role_code: rCode,
      role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
      institution_id: isGlobal ? null : instId,
      scope_type: isGlobal ? 'global' : 'institution',
      scope_id: isGlobal ? null : instId,
      created_at: new Date().toISOString(),
    });
  };

  const hasNonDefaultDbRole = Array.from(byCode.keys()).some((code) => code !== 'pegawai');

  // When database roles are empty or only returned default 'pegawai' (e.g. on Ctrl+Shift+R when an
  // alias profile is loaded or RLS hid sibling global roles), reconcile with verified multi-role sources:
  if (!options?.authoritativeDbOverride || !hasNonDefaultDbRole) {
    // 1. Reconcile from previously verified live session (DEV/test fallback only)
    if (import.meta.env.DEV && options?.previousVerifiedRoles && options.previousVerifiedRoles.length > 0) {
      for (const prev of options.previousVerifiedRoles) {
        addRoleCode(prev.role_code, prev);
      }
    }

    // Security: NEVER elevate roles from unverified client user_metadata.

    // 3. Reconcile from local/remote synced UserAccount records belonging to the same employee (DEV/test only)
    if (import.meta.env.DEV && !options?.authoritativeDbOverride) {
      try {
        const accounts = userManagementService.getUserAccounts();
        const profileEmp = resolveEmployeeForIdentity({
          employee_id: profile.employee_id,
          email: profile.email,
          full_name: profile.full_name,
        });
        for (const acc of accounts) {
          const emailMatch =
            Boolean(acc.email) &&
            Boolean(profile.email) &&
            acc.email.toLowerCase() === profile.email.toLowerCase();
          const profileMatch = Boolean(acc.profile_id) && acc.profile_id === profile.id;
          const accEmp = profileEmp ? resolveEmployeeForIdentity(acc) : null;
          const empMatch = Boolean(profileEmp && accEmp && profileEmp.id === accEmp.id);

          if (emailMatch || profileMatch || empMatch) {
            const accRoles =
              acc.role_codes && acc.role_codes.length > 0 ? acc.role_codes : [acc.role_code];
            for (const rc of accRoles) {
              addRoleCode(rc);
            }
          }
        }
      } catch {
        // ignore storage access issues
      }
    }
  }

  // 4. Canonical multi-role Super Admin + Pegawai guarantee (DEV/test only)
  if (
    import.meta.env.DEV &&
    isCanonicalMultiRoleSuperAdmin({
      employee_id: profile.employee_id,
      email: profile.email,
      full_name: profile.full_name,
    }) &&
    !options?.authoritativeDbOverride
  ) {
    addRoleCode('super_admin');
    addRoleCode('pegawai');
  } else if (
    import.meta.env.DEV &&
    isCanonicalMultiRoleSuperAdmin({
      employee_id: profile.employee_id,
      email: profile.email,
      full_name: profile.full_name,
    }) &&
    byCode.has('super_admin')
  ) {
    addRoleCode('pegawai');
  }

  // 4b. Canonical multi-role guarantee for Fattah Alisyahputra Harahap (DEV/test only)
  if (
    import.meta.env.DEV &&
    isCanonicalMultiRoleAdminHR({
      employee_id: profile.employee_id,
      email: profile.email,
      full_name: profile.full_name,
    }) &&
    !options?.authoritativeDbOverride
  ) {
    addRoleCode('admin_hr');
    addRoleCode('admin_payroll');
    addRoleCode('recruiter');
    addRoleCode('pegawai');
  }

  // 5. For any @attibyan.sch.id employee account holding an administrative role, preserve their base 'pegawai' role
  const isAttibyanEmployeeEmail = Boolean(
    profile.email && profile.email.toLowerCase().endsWith('@attibyan.sch.id')
  );
  if (isAttibyanEmployeeEmail && Array.from(byCode.keys()).some((c) => c !== 'pegawai')) {
    addRoleCode('pegawai');
  }

  if (byCode.size === 0) {
    addRoleCode('pegawai');
  }

  const result = Array.from(byCode.values());
  result.sort((a, b) => (ROLE_HIERARCHY[a.role_code] ?? 99) - (ROLE_HIERARCHY[b.role_code] ?? 99));
  return result;
}

function getInitialStoredSession(): StoredDemoSession | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDemoSession;
    if (parsed.profile && parsed.profile.status === 'active' && parsed.roles) {
      const normalizedActiveInstitution = parsed.activeInstitution
        ? normalizeInstitutionRecord(parsed.activeInstitution)
        : parsed.activeInstitution;
      if (!parsed.isImpersonating && !parsed.isExplicitMockFixture) {
        const enrichedProfile = enrichProfileEmployeeLink(parsed.profile);
        const targetInstId =
          normalizedActiveInstitution?.id ||
          enrichedProfile.institution_id ||
          DEFAULT_INSTITUTIONS[0].id;
        return {
          ...parsed,
          activeInstitution: normalizedActiveInstitution,
          profile: enrichedProfile,
          roles: resolveSessionRoles(enrichedProfile, parsed.roles, targetInstId),
        };
      }
      return {
        ...parsed,
        activeInstitution: normalizedActiveInstitution,
      };
    }
  } catch {
    // Graceful fallback
  }
  return null;
}

const ACTIVE_ROLE_STORAGE_PREFIX = 'tibyan_active_role_v1:';

function getStoredActiveRoleForProfile(profileId?: string | null): RoleCode | null {
  if (typeof window === 'undefined' || !profileId) return null;
  try {
    const val = localStorage.getItem(`${ACTIVE_ROLE_STORAGE_PREFIX}${profileId}`);
    return isValidRoleCode(val as string) ? (val as RoleCode) : null;
  } catch {
    return null;
  }
}

function saveStoredActiveRoleForProfile(
  profileId: string | null | undefined,
  roleCode: RoleCode
): void {
  if (typeof window === 'undefined' || !profileId) return;
  try {
    localStorage.setItem(`${ACTIVE_ROLE_STORAGE_PREFIX}${profileId}`, roleCode);
  } catch {
    // ignore
  }
}

function clearStoredActiveRoleForProfile(profileId?: string | null): void {
  if (typeof window === 'undefined' || !profileId) return;
  try {
    localStorage.removeItem(`${ACTIVE_ROLE_STORAGE_PREFIX}${profileId}`);
  } catch {
    // ignore
  }
}

export function applyRoleLens(
  assignedRoles: RoleAssignment[],
  preferredRoleCode?: RoleCode | null,
  profileId?: string | null
): {
  assignedRoles: RoleAssignment[];
  roles: RoleAssignment[];
  activeRoleCode: RoleCode;
  primaryDashboard: DashboardKind;
  shellKind: ShellKind;
} {
  if (!assignedRoles || assignedRoles.length === 0) {
    const defaultAssignment: RoleAssignment = {
      id: 'default-pegawai',
      profile_id: profileId || 'default',
      role_id: 'default',
      role_code: 'pegawai',
      role_name: 'Pegawai',
      scope_type: 'institution',
      created_at: new Date().toISOString(),
    };
    return {
      assignedRoles: [defaultAssignment],
      roles: [defaultAssignment],
      activeRoleCode: 'pegawai',
      primaryDashboard: 'employee',
      shellKind: 'employee',
    };
  }

  const storedRole = preferredRoleCode || getStoredActiveRoleForProfile(profileId);
  const activeRoleCode = resolveActiveRoleCode(assignedRoles, storedRole);
  const roles = buildRoleLens(assignedRoles, activeRoleCode);
  const primaryDashboard = getPrimaryDashboard(roles);
  const shellKind = getShellForRoles(roles);

  if (profileId) {
    saveStoredActiveRoleForProfile(profileId, activeRoleCode);
  }

  return {
    assignedRoles,
    roles,
    activeRoleCode,
    primaryDashboard,
    shellKind,
  };
}

const initialDemo = getInitialStoredSession();
const initialLens = initialDemo
  ? applyRoleLens(initialDemo.roles, undefined, initialDemo.profile?.id)
  : null;

export const useAuthStore = create<AuthState>((set, get) => ({
  profile: initialDemo?.profile || null,
  roles: initialLens?.roles || initialDemo?.roles || [],
  assignedRoles: initialLens?.assignedRoles || initialDemo?.roles || [],
  activeRoleCode: initialLens?.activeRoleCode || null,
  institutions: DEFAULT_INSTITUTIONS,
  activeInstitution: initialDemo?.activeInstitution || DEFAULT_INSTITUTIONS[0],
  primaryDashboard: initialLens?.primaryDashboard || (initialDemo ? getPrimaryDashboard(initialDemo.roles, initialDemo.profile) : 'employee'),
  shellKind: initialLens?.shellKind || (initialDemo ? getShellForRoles(initialDemo.roles) : 'employee'),
  originalAdminSession: initialDemo?.originalAdminSession || null,
  isImpersonating: Boolean(initialDemo?.isImpersonating),
  impersonatedAccount: initialDemo?.impersonatedAccount || null,
  isAuthenticated: Boolean(initialDemo),
  isDemoSession: Boolean(initialDemo),
  isLoading: !initialDemo,
  authTransition: 'idle',
  error: null,

  initializeAuth: async () => {
    // Concurrency defense: if already authenticated with active session, avoid flickering isLoading: true
    const currentState = get();
    if (currentState.isAuthenticated && currentState.profile) {
      if (!currentState.isImpersonating) {
        let isExplicitMock = false;
        if (typeof window !== 'undefined' && currentState.isDemoSession) {
          try {
            const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as StoredDemoSession;
              isExplicitMock = Boolean(parsed.isExplicitMockFixture);
            }
          } catch {
            // ignore
          }
        }

        if (!isExplicitMock) {
          const enrichedProfile = enrichProfileEmployeeLink(currentState.profile);
          const instId = currentState.activeInstitution?.id || DEFAULT_INSTITUTIONS[0].id;
          const sourceRoles =
            currentState.assignedRoles && currentState.assignedRoles.length > 0
              ? currentState.assignedRoles
              : currentState.roles;
          const storedLive = readStoredLiveSessionForProfile(enrichedProfile);
          const normalizedRoles = resolveSessionRoles(
            enrichedProfile,
            sourceRoles,
            instId,
            {
              previousVerifiedRoles: storedLive?.roles || sourceRoles,
            }
          );
          const lens = applyRoleLens(
            normalizedRoles,
            currentState.activeRoleCode,
            enrichedProfile.id
          );
          const targetViewMode = lens.shellKind === 'employee' ? 'employee' : 'admin';
          if (useUIStore.getState().activeViewMode !== targetViewMode) {
            useUIStore.getState().setActiveViewMode(targetViewMode);
          }

          const currentRoleKey = currentState.roles.map((r) => `${r.role_code}:${r.institution_id || ''}`).join(',');
          const nextRoleKey = lens.roles.map((r) => `${r.role_code}:${r.institution_id || ''}`).join(',');
          const assignedKey = currentState.assignedRoles.map((r) => `${r.role_code}:${r.institution_id || ''}`).join(',');
          const nextAssignedKey = lens.assignedRoles.map((r) => `${r.role_code}:${r.institution_id || ''}`).join(',');

          if (
            currentState.profile.id !== enrichedProfile.id ||
            currentState.profile.employee_id !== enrichedProfile.employee_id ||
            currentState.activeRoleCode !== lens.activeRoleCode ||
            currentState.primaryDashboard !== lens.primaryDashboard ||
            currentState.shellKind !== lens.shellKind ||
            currentRoleKey !== nextRoleKey ||
            assignedKey !== nextAssignedKey
          ) {
            set({
              profile: enrichedProfile,
              roles: lens.roles,
              assignedRoles: lens.assignedRoles,
              activeRoleCode: lens.activeRoleCode,
              primaryDashboard: lens.primaryDashboard,
              shellKind: lens.shellKind,
            });
          }

          if (isSupabaseConfigured() && !isTestEnvironment()) {
            const runSessionSync = () => {
              get().syncSessionWithSupabase().catch(() => {});
            };
            if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
              window.requestIdleCallback(runSessionSync, { timeout: 2000 });
            } else if (typeof window !== 'undefined') {
              window.setTimeout(runSessionSync, 500);
            }
          }
        }
      }
      return;
    }

    if (isInitializingPromise) {
      return isInitializingPromise;
    }

    isInitializingPromise = (async () => {
      // 1. Check persistent demo/local session ONLY in development / test
      if (typeof window !== 'undefined') {
        if (!import.meta.env.DEV) {
          sessionStorage.removeItem(DEMO_STORAGE_KEY);
        }
        const stored = import.meta.env.DEV ? sessionStorage.getItem(DEMO_STORAGE_KEY) : null;
        if (stored) {
          try {
            const parsed = JSON.parse(stored) as StoredDemoSession;
            if (parsed.profile && parsed.profile.status === 'active' && parsed.roles) {
              // Mulai preload bundle shell & dashboard aktif sejak dini tanpa menunggu jaringan
              preloadActivePortalBundle(
                getShellForRoles(parsed.roles),
                getPrimaryDashboard(parsed.roles, parsed.profile)
              );

              // If Supabase is configured and a real Supabase Auth session already exists,
              // prefer the live Supabase session over a stale non-impersonated demo session!
              let preferLiveSupabase = false;
              if (
                !parsed.isImpersonating &&
                !parsed.isExplicitMockFixture &&
                isSupabaseConfigured() &&
                !isTestEnvironment()
              ) {
                try {
                  const liveSession = await authService.getSession();
                  if (liveSession?.user) {
                    preferLiveSupabase = true;
                    sessionStorage.removeItem(DEMO_STORAGE_KEY);
                  }
                } catch {
                  // keep local session fallback
                }
              }

              if (!preferLiveSupabase) {
                const enrichedProfile =
                  parsed.isImpersonating || parsed.isExplicitMockFixture
                    ? parsed.profile
                    : enrichProfileEmployeeLink(parsed.profile);
                const targetInst = normalizeInstitutionRecord(
                  parsed.activeInstitution || DEFAULT_INSTITUTIONS[0]
                );
                const effectiveRoles =
                  parsed.isImpersonating || parsed.isExplicitMockFixture
                    ? parsed.roles
                    : resolveSessionRoles(enrichedProfile, parsed.roles, targetInst.id);

                if (!parsed.isImpersonating && !parsed.isExplicitMockFixture) {
                  sessionStorage.setItem(
                    DEMO_STORAGE_KEY,
                    JSON.stringify({
                      ...parsed,
                      profile: enrichedProfile,
                      roles: effectiveRoles,
                    })
                  );
                }

                const lens = applyRoleLens(
                  effectiveRoles,
                  undefined,
                  enrichedProfile.id
                );

                preloadActivePortalBundle(lens.shellKind, lens.primaryDashboard);

                useUIStore
                  .getState()
                  .setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

                set({
                  profile: enrichedProfile,
                  roles: lens.roles,
                  assignedRoles: lens.assignedRoles,
                  activeRoleCode: lens.activeRoleCode,
                  institutions: currentState.institutions || DEFAULT_INSTITUTIONS,
                  activeInstitution: targetInst,
                  primaryDashboard: lens.primaryDashboard,
                  shellKind: lens.shellKind,
                  originalAdminSession: parsed.originalAdminSession || null,
                  isImpersonating: Boolean(parsed.isImpersonating),
                  impersonatedAccount: parsed.impersonatedAccount || null,
                  isAuthenticated: true,
                  isDemoSession: true,
                  isLoading: false,
                  error: null,
                });

                // Sync Web Push subscription & background Supabase check non-blockingly after initial paint
                const runDemoIdleWarmup = () => {
                  webPushService
                    .resyncOnAppStart({
                      profileId: enrichedProfile.id,
                      roleCodes: lens.roles.map((r) => r.role_code),
                      institutionId: targetInst?.id,
                    })
                    .catch(() => {});

                  if (
                    !parsed.isImpersonating &&
                    isSupabaseConfigured() &&
                    !isTestEnvironment()
                  ) {
                    ensureSupabaseAuthenticatedSession(parsed.profile?.email)
                      .then(() => get().syncSessionWithSupabase().catch(() => {}))
                      .catch(() => {});
                  }
                };

                if (isTestEnvironment() || typeof window === 'undefined') {
                  runDemoIdleWarmup();
                } else if (typeof window.requestIdleCallback === 'function') {
                  window.requestIdleCallback(runDemoIdleWarmup, { timeout: 2000 });
                } else {
                  window.setTimeout(runDemoIdleWarmup, 500);
                }
                return;
              }
            }
          } catch {
            sessionStorage.removeItem(DEMO_STORAGE_KEY);
          }
        }
      }

      set({ isLoading: true, error: null });

      try {
        // 2. Check current auth session first, while preloading shell & primary dashboard chunks
        // from last live session hint (non-authoritative fetch hint).
        const storedSessionHint = readStoredLiveSessionRaw();
        if (storedSessionHint?.roles?.length) {
          preloadActivePortalBundle(
            getShellForRoles(storedSessionHint.roles),
            getPrimaryDashboard(storedSessionHint.roles, storedSessionHint.profile)
          );
        }

        let session = null;
        try {
          session = await authService.getSession();
        } catch {
          // Supabase might not be reachable or configured
        }

        // 4. Process Supabase user session (Single Source of Truth: public.profiles + public.role_assignments)
        // Fetch public.institutions only when an authenticated session exists (migration 039 revokes anon SELECT).
        if (session?.user) {
          const [fetchedInstitutions, { rawProfile, profile, dbRoles }] = await Promise.all([
            authService.getInstitutions().catch((): Institution[] => []),
            fetchProfileAndRolesConcurrently(session.user.id, session.user.email),
          ]);
          const institutions: Institution[] =
            fetchedInstitutions.length > 0
              ? fetchedInstitutions.map((inst) => normalizeInstitutionRecord<Institution>(inst))
              : DEFAULT_INSTITUTIONS;

          // Inactive / suspended defense
          if (!rawProfile || !profile || rawProfile.status !== 'active') {
            try {
              await authService.signOut();
            } catch {
              // ignore
            }
            clearStoredLiveSession();
            set({
              profile: null,
              roles: [],
              institutions,
              activeInstitution: institutions[0],
              primaryDashboard: 'employee',
              shellKind: 'employee',
              isAuthenticated: false,
              isLoading: false,
              error: rawProfile
                ? 'Akun Anda sedang dinonaktifkan. Hubungi Admin HR.'
                : 'Profil pegawai tidak ditemukan.',
            });
            return;
          }

          const activeInst =
            institutions.find((i) => i.id === profile.institution_id) || institutions[0];

          const storedLive = readStoredLiveSessionForProfile(profile);
          const effectiveRoles = resolveSessionRoles(profile, dbRoles, activeInst.id, {
            previousVerifiedRoles: storedLive?.roles || null,
          });

          if (typeof window !== 'undefined') {
            sessionStorage.removeItem(DEMO_STORAGE_KEY);
          }

          saveStoredLiveSession({
            profile,
            roles: effectiveRoles,
            activeInstitution: activeInst,
            updatedAt: new Date().toISOString(),
          });

          const lens = applyRoleLens(effectiveRoles, undefined, profile.id);

          // Sync UI presentation mode with user's verified role
          useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

          set({
            profile,
            roles: lens.roles,
            assignedRoles: lens.assignedRoles,
            activeRoleCode: lens.activeRoleCode,
            institutions,
            activeInstitution: activeInst,
            primaryDashboard: lens.primaryDashboard,
            shellKind: lens.shellKind,
            isAuthenticated: true,
            isDemoSession: false,
            isLoading: false,
            error: null,
          });

          // Warm remote profile directory, live role realtime channel, & Web Push subscription non-blockingly after unblocking UI
          const warmBackgroundServices = () => {
            if (
              isSupabaseConfigured() &&
              !isDevProxyCircuitOpen() &&
              (typeof navigator === 'undefined' || navigator.onLine !== false)
            ) {
              void userManagementService.fetchRemoteSupabaseProfiles().catch(() => {});
            }

            webPushService
              .resyncOnAppStart({
                profileId: profile.id,
                roleCodes: lens.roles.map((r) => r.role_code),
                institutionId: activeInst?.id,
              })
              .catch(() => {});

            setupLiveRoleSyncSubscription(profile.id, () => {
              get().refreshRoles().catch(() => {});
            });
          };

          if (isTestEnvironment() || typeof window === 'undefined') {
            warmBackgroundServices();
          } else if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(warmBackgroundServices, { timeout: 2000 });
          } else {
            setTimeout(warmBackgroundServices, 1200);
          }

          // Setup Auth State Change & Unauthorized Event Listeners (single-subscription management)
          ensureAuthStateChangeSubscription(set, get);

          return;
        }

        // 5. Unauthenticated fallback (use normalized default branches without hitting authenticated-only REST tables)
        const institutions: Institution[] = DEFAULT_INSTITUTIONS.map((inst) =>
          normalizeInstitutionRecord<Institution>(inst)
        );
        set({
          profile: null,
          roles: [],
          institutions,
          activeInstitution: institutions[0],
          primaryDashboard: 'employee',
          shellKind: 'employee',
          isAuthenticated: false,
          isLoading: false,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Gagal memuat sesi autentikasi';
        set({
          isLoading: false,
          error: message,
        });
      }
    })();

    try {
      await isInitializingPromise;
    } finally {
      isInitializingPromise = null;
    }
  },

  login: async (email, password) => {
    authSessionEpoch += 1;
    set({ isLoading: true, authTransition: 'logging_in', error: null });
    try {
      // Helper to establish a local demo session
      const applyLocalAuthSession = (
        localAuth: NonNullable<ReturnType<typeof userManagementService.authenticateLocalUser>>
      ) => {
        const { account, employee } = localAuth;
        const institutions = get().institutions || DEFAULT_INSTITUTIONS;
        const activeInst =
          institutions.find((i) => i.id === account.institution_id) || institutions[0];

        const profile: Profile = enrichProfileEmployeeLink({
          id: account.profile_id,
          auth_user_id: account.auth_user_id || `auth-${account.id}`,
          institution_id: account.institution_id || activeInst.id,
          employee_id: account.employee_id || (employee ? employee.id : null),
          full_name: account.full_name,
          email: account.email,
          phone: account.phone || (employee ? employee.phone : null),
          avatar_url: account.avatar_url || null,
          status: account.status,
          preferred_language: 'id',
          preferred_theme: 'system',
          created_at: account.created_at,
          updated_at: account.updated_at,
        });

        const baseRoleCodes =
          account.role_codes && account.role_codes.length > 0
            ? account.role_codes
            : [account.role_code];

        const baseRoles: RoleAssignment[] = baseRoleCodes.map((rCode, idx) => ({
          id: `role-asg-${account.id}-${idx}`,
          profile_id: account.profile_id,
          role_id: `role-${rCode}`,
          role_code: rCode,
          role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
          institution_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
            ? null
            : account.institution_id || activeInst.id,
          scope_type: ['super_admin', 'pembina_yayasan'].includes(rCode)
            ? 'global'
            : 'institution',
          scope_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
            ? null
            : account.institution_id || activeInst.id,
          created_at: account.created_at,
        }));

        const effectiveRoles = resolveSessionRoles(profile, baseRoles, activeInst.id);
        const lens = applyRoleLens(effectiveRoles, undefined, profile.id);

        // Store session for persistent browser refresh (saves complete assignedRoles)
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(
            DEMO_STORAGE_KEY,
            JSON.stringify({
              profile,
              roles: lens.assignedRoles,
              activeInstitution: activeInst,
              isExplicitMockFixture: false,
            })
          );
        }

        useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

        cleanupAuthStateChangeSubscription();
        clearMismatchedSupabaseAuthToken(profile);
        notificationService.invalidateCloudNotificationsCache();

        set({
          profile,
          roles: lens.roles,
          assignedRoles: lens.assignedRoles,
          activeRoleCode: lens.activeRoleCode,
          activeInstitution: activeInst,
          primaryDashboard: lens.primaryDashboard,
          shellKind: lens.shellKind,
          isAuthenticated: true,
          isDemoSession: true,
          isLoading: false,
          authTransition: 'idle',
          error: null,
        });

        webPushService
          .resyncOnAppStart({
            profileId: profile.id,
            roleCodes: lens.assignedRoles.map((r) => r.role_code),
            institutionId: activeInst?.id,
          })
          .catch(() => {});
      };

      const identifierAnalysis = analyzeLoginIdentifier(email);
      const cleanEmail = identifierAnalysis.cleaned;
      const cleanPassword = password;

      // 1. If Supabase is configured, prioritize real Supabase Auth
      // Also resolve candidate emails (e.g. if user entered employee code or alternate alias)
      let user = null;
      let lastSupabaseAuthError: unknown = null;

      if (isSupabaseConfigured()) {
        const candidateEmails: string[] = [];
        const addCandidateEmail = (val?: string | null) => {
          const v = (val || '').trim().toLowerCase();
          if (v && v.includes('@') && !candidateEmails.includes(v)) {
            candidateEmails.push(v);
          }
        };

        const resolvedEmp = resolveEmployeeForIdentity({
          employee_code: cleanEmail,
          email: cleanEmail,
        });

        // Canonical multi-role Super Admin aliases: always try canonical email first
        // so legacy aliases (bagus.hidayatullah.s.pd@tibyan.sch.id / tyb.ikh.260040@tibyan.sch.id)
        // seamlessly authenticate against the active canonical account after migration 019
        if (
          import.meta.env.DEV &&
          isCanonicalMultiRoleSuperAdmin({
            employee_id: resolvedEmp?.id,
            employee_code: resolvedEmp?.employee_code || cleanEmail,
            email: cleanEmail,
            full_name: resolvedEmp?.full_name,
          })
        ) {
          addCandidateEmail('bagus.hidayatullah.040@attibyan.sch.id');
        }

        const configuredDomain = userManagementService.getEmailDomainConfig().domain;
        const productionCandidates = buildProductionCandidateEmails(cleanEmail, configuredDomain);

        if (identifierAnalysis.incompleteDomainIssue === 'incomplete_institute_domain') {
          for (const candidate of productionCandidates) {
            addCandidateEmail(candidate);
          }
        } else {
          addCandidateEmail(cleanEmail);
        }

        // Resolve local account/employee aliases so login via code/username or alternate email still hits live Supabase
        const localAccounts = userManagementService.getUserAccounts();
        if (resolvedEmp?.email) {
          addCandidateEmail(resolvedEmp.email);
        }
        for (const acc of localAccounts) {
          const accLower = acc.email.toLowerCase();
          const accPrefix = accLower.split('@')[0];
          const inputLower = cleanEmail.toLowerCase();
          const inputPrefix = inputLower.includes('@') ? inputLower.split('@')[0] : inputLower;
          const accEmp = resolvedEmp ? resolveEmployeeForIdentity(acc) : null;
          if (
            accLower === inputLower ||
            accPrefix === inputPrefix ||
            (acc.employee_code && acc.employee_code.toLowerCase() === inputLower) ||
            (resolvedEmp && (acc.employee_id === resolvedEmp.id || accEmp?.id === resolvedEmp.id))
          ) {
            addCandidateEmail(acc.email);
          }
        }

        // Expand candidate emails for pure usernames, separator typos, and alternate official Yayasan domain
        for (const candidate of productionCandidates) {
          addCandidateEmail(candidate);
        }

        if (
          import.meta.env.DEV &&
          isCanonicalMultiRoleSuperAdmin({
            employee_id: resolvedEmp?.id,
            employee_code: resolvedEmp?.employee_code || cleanEmail,
            email: cleanEmail,
            full_name: resolvedEmp?.full_name,
          })
        ) {
          addCandidateEmail('bagus.hidayatullah.s.pd@tibyan.sch.id');
          addCandidateEmail('tyb.ikh.260040@tibyan.sch.id');
        }

        for (const targetEmail of candidateEmails) {
          try {
            const authData = await authService.signInWithEmail(targetEmail, cleanPassword);
            if (authData?.user) {
              user = authData.user;
              lastSupabaseAuthError = null;
              break;
            }
          } catch (authErr: unknown) {
            lastSupabaseAuthError = authErr;
            const classified = classifyAuthFailure(
              authErr,
              identifierAnalysis,
              useUIStore.getState().locale
            );
            console.info(
              `Supabase sign-in attempt did not succeed (${classified.category}), checking next candidate:`,
              authErr
            );
            if (classified.isFatalStopLoop) {
              break;
            }
          }
        }
      }

      if (user) {
        const rawProfile = await authService.getProfileByAuthId(user.id, user.email);
        if (!rawProfile) {
          throw new Error('Profil pegawai belum terdaftar di sistem HR.');
        }

        // Reject inactive or suspended accounts
        if (rawProfile.status !== 'active') {
          await authService.signOut();
          throw new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin HR.');
        }

        const profile = enrichProfileEmployeeLink(rawProfile);
        let dbRoles: RoleAssignment[] = [];
        try {
          dbRoles = await authService.getRoleAssignments(profile.id);
        } catch {
          // Fallback to verified roles if transient error occurs
        }

        const institutions = (get().institutions || DEFAULT_INSTITUTIONS).map((inst) =>
          normalizeInstitutionRecord(inst)
        );
        const activeInst = normalizeInstitutionRecord(
          institutions.find((i) => i.id === profile.institution_id) || institutions[0]
        );

        const storedLive = readStoredLiveSessionForProfile(profile);
        const effectiveRoles = resolveSessionRoles(profile, dbRoles, activeInst.id, {
          previousVerifiedRoles: storedLive?.roles || null,
        });

        // Purge any stale demo session so page reloads stay on Database Live
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem(DEMO_STORAGE_KEY);
        }

        saveStoredLiveSession({
          profile,
          roles: effectiveRoles,
          activeInstitution: activeInst,
          updatedAt: new Date().toISOString(),
        });

        const lens = applyRoleLens(effectiveRoles, undefined, profile.id);

        // Clean presentation mode and sync with verified role
        useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');
        notificationService.invalidateCloudNotificationsCache();

        set({
          profile,
          roles: lens.roles,
          assignedRoles: lens.assignedRoles,
          activeRoleCode: lens.activeRoleCode,
          activeInstitution: activeInst,
          primaryDashboard: lens.primaryDashboard,
          shellKind: lens.shellKind,
          isAuthenticated: true,
          isDemoSession: false,
          isLoading: false,
          authTransition: 'idle',
          error: null,
        });

        ensureAuthStateChangeSubscription(set, get);
        setupLiveRoleSyncSubscription(profile.id, () => {
          get().refreshRoles().catch(() => {});
        });

        // Record audit login
        await authService.logAudit({
          actor_id: profile.id,
          action: 'LOGIN_SUCCESS',
          entity_type: 'profile',
          entity_id: profile.id,
          reason: 'Pengguna berhasil masuk ke sistem',
        });

        // Warm remote profile directory & Web Push subscription non-blockingly after UI transition
        if (
          !isDevProxyCircuitOpen() &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          void userManagementService.fetchRemoteSupabaseProfiles().catch(() => {});
        }
        webPushService
          .resyncOnAppStart({
            profileId: profile.id,
            roleCodes: lens.assignedRoles.map((r) => r.role_code),
            institutionId: activeInst?.id,
          })
          .catch(() => {});
        return;
      }

      // 2. High-priority local check (Dev mode, offline fallback, or locally managed accounts):
      // 2. Fallback to Local User Accounts & Master Employee Database ONLY in DEV/test
      let localAuth = null;
      if (import.meta.env.DEV) {
        try {
          localAuth = userManagementService.authenticateLocalUser(cleanEmail, cleanPassword);
        } catch (localErr: unknown) {
          const msg = localErr instanceof Error ? localErr.message : String(localErr);
          if (msg.includes('dinonaktifkan') || msg.includes('suspended') || msg.includes('Kata sandi')) {
            throw localErr;
          }
        }
      }

      if (localAuth) {
        applyLocalAuthSession(localAuth);
        return;
      }

      // 3. Surface accurate classified error when neither Supabase nor local credentials succeed
      const currentLocale = useUIStore.getState().locale;
      const classifiedFailure = classifyAuthFailure(
        lastSupabaseAuthError,
        identifierAnalysis,
        currentLocale
      );
      throw new Error(classifiedFailure.userMessage);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal melakukan login. Periksa email dan kata sandi Anda.';
      set({
        isLoading: false,
        authTransition: 'idle',
        error: message,
      });
      throw err;
    }
  },

  logout: async () => {
    const logoutEpoch = ++authSessionEpoch;
    const { profile } = get();

    cleanupAuthStateChangeSubscription();
    cleanupLiveRoleSyncSubscription();
    if (!isTestEnvironment()) {
      try {
        void supabase?.realtime?.disconnect?.();
      } catch {
        // ignore
      }
    }

    clearStoredActiveRoleForProfile(profile?.id);

    // Clean session storage and purge cached domain PII from localStorage synchronously so shared workstations
    // and rapid re-logins never expose previous user/admin employee records, salaries, or HR queues
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_STORAGE_KEY);
      try {
        localStorage.removeItem(AUTH_NOTIFICATION_SNAPSHOT_KEY);
        const piiCachePrefixes = [
          'tibyan_employees',
          'tibyan_user_accounts',
          'tibyan_paychecks',
          'tibyan_local_paychecks',
          'tibyan_payroll',
          'tibyan_leave',
          'tibyan_permission',
          'tibyan_kpi',
          'tibyan_employee_kpi',
          'tibyan_disciplinary',
          'tibyan_contracts',
          'tibyan_documents',
          'tibyan_notifications',
          'tibyan_cloud_config_',
          'tibyan_audit',
          'tibyan_attendance',
          'tibyan_performance',
          'tibyan_draft_',
          'tibyan_deleted_',
          'tibyan_official_letters',
          'tibyan_explicit_role_overrides',
          'tibyan_bootstrap_password',
        ];
        const keysToPurge: string[] = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && piiCachePrefixes.some((prefix) => k.startsWith(prefix))) {
            keysToPurge.push(k);
          }
        }
        for (const k of keysToPurge) {
          localStorage.removeItem(k);
        }
      } catch {
        // ignore
      }
    }
    clearStoredLiveSession();
    notificationService.invalidateCloudNotificationsCache();
    useUIStore.getState().setActiveViewMode('employee');

    set({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      originalAdminSession: null,
      isImpersonating: false,
      impersonatedAccount: null,
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      authTransition: 'logging_out',
      error: null,
    });

    try {
      // Deactivate push subscription ownership for this device on logout
      await webPushService.deactivateOnLogout().catch(() => {});
      if (logoutEpoch !== authSessionEpoch) return;

      // Native APK: revoke this profile's device poll token and stop the background service
      try {
        const { capacitorPushBridge } = await import('../services/capacitorPushBridge');
        await capacitorPushBridge.clearNativeUserContext(profile?.id).catch(() => {});
      } catch {
        // ignore dynamic import errors on shutdown
      }
      if (logoutEpoch !== authSessionEpoch) return;

      if (profile) {
        await authService.logAudit({
          actor_id: profile.id,
          action: 'LOGOUT',
          entity_type: 'profile',
          entity_id: profile.id,
          reason: 'Pengguna keluar dari aplikasi',
        });
        if (logoutEpoch !== authSessionEpoch) return;
      }

      try {
        await authService.signOut();
      } catch {
        // Ignore network errors during signout
      }
    } finally {
      if (logoutEpoch === authSessionEpoch) {
        set({ authTransition: 'idle' });
      }
    }
  },

  switchInstitution: (institutionId) => {
    const { profile, roles, institutions } = get();
    if (!profile) return false;

    // Verify tenant permission with scopeResolver
    const hasAccess = canAccessInstitution(roles, profile.institution_id, institutionId);
    if (!hasAccess) {
      set({ error: 'Akses ditolak: Anda tidak memiliki wewenang pada cabang ini.' });
      return false;
    }

    const target = institutions.find((i) => i.id === institutionId);
    if (target) {
      set({ activeInstitution: normalizeInstitutionRecord(target), error: null });
      return true;
    }
    return false;
  },

  setMockSession: (profile, roles, activeInstitution) => {
    if (!import.meta.env.DEV) {
      set({ error: 'Mode simulasi demo dinonaktifkan di build produksi.' });
      return;
    }

    // Defense: Validate profile status
    if (profile.status !== 'active') {
      set({ error: 'Akun fixture demo sedang tidak aktif.' });
      return;
    }

    const normalizedInstitution = normalizeInstitutionRecord(activeInstitution);

    let resolvedProfile = profile;
    if (!resolvedProfile.employee_id) {
      const matched = resolveEmployeeForIdentity(
        {
          employee_id: profile.employee_id,
          email: profile.email,
          full_name: profile.full_name,
        },
        getStoredEmployeesReadonly() as Employee[]
      );
      if (matched) {
        resolvedProfile = { ...profile, employee_id: matched.id };
      }
    }

    const effectiveRoles = resolveSessionRoles(resolvedProfile, roles, normalizedInstitution.id);
    const lens = applyRoleLens(effectiveRoles, undefined, resolvedProfile.id);

    // Sync presentation view mode with user's verified role
    useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

    // Store in sessionStorage for seamless refresh during development
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({
          profile: resolvedProfile,
          roles: lens.assignedRoles,
          activeInstitution: normalizedInstitution,
          isExplicitMockFixture: true,
        })
      );
    }

    set({
      profile: resolvedProfile,
      roles: lens.roles,
      assignedRoles: lens.assignedRoles,
      activeRoleCode: lens.activeRoleCode,
      activeInstitution: normalizedInstitution,
      primaryDashboard: lens.primaryDashboard,
      shellKind: lens.shellKind,
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
      error: null,
    });

    if (!isTestEnvironment() && isSupabaseConfigured()) {
      ensureSupabaseAuthenticatedSession(resolvedProfile.email)
        .then(() => cloudSyncService.pullAllCloudData().catch(() => {}))
        .catch(() => {});
    }
  },

  jumpToAccount: (target) => {
    const currentState = get();
    // Verification: actor must either be Super Admin or currently impersonating (which originated from Super Admin)
    const isAllowed = isSuperAdmin(currentState.roles) || currentState.isImpersonating;
    if (!isAllowed) {
      set({ error: 'Akses ditolak: Hanya Super Admin yang memiliki hak akses Portal Jumpers.' });
      return false;
    }

    if (target.profile.status !== 'active') {
      set({ error: 'Tidak dapat melompat ke akun yang sedang nonaktif.' });
      return false;
    }

    const sourceAssigned =
      currentState.assignedRoles &&
      currentState.assignedRoles.length > 0 &&
      currentState.assignedRoles.some((ar) =>
        currentState.roles.some((r) => r.role_code === ar.role_code)
      )
        ? currentState.assignedRoles
        : currentState.roles;

    // Preserve the original Super Admin session if starting first impersonation
    const originalAdminSession =
      currentState.isImpersonating && currentState.originalAdminSession
        ? currentState.originalAdminSession
        : currentState.profile && currentState.activeInstitution
          ? {
              profile: currentState.profile,
              roles: currentState.roles,
              assignedRoles: sourceAssigned,
              activeRoleCode:
                currentState.activeRoleCode || sourceAssigned[0]?.role_code || 'super_admin',
              activeInstitution: currentState.activeInstitution,
            }
          : null;

    let targetProfile = target.profile;
    if (!targetProfile.employee_id) {
      const storedEmps = getStoredEmployeesReadonly();
      const matched =
        storedEmps.find((e) => e.email?.toLowerCase() === targetProfile.email.toLowerCase()) ||
        storedEmps.find((e) => e.full_name.toLowerCase() === targetProfile.full_name.toLowerCase());
      if (matched) {
        targetProfile = { ...targetProfile, employee_id: matched.id };
      }
    }

    const lens = applyRoleLens(target.roles, undefined, targetProfile.id);

    // Synchronize UI view mode
    useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

    const normalizedTargetInstitution = normalizeInstitutionRecord(target.activeInstitution);
    const meta: ImpersonatedAccountMeta = target.accountMeta || {
      fullName: targetProfile.full_name,
      roleCode: target.roles[0]?.role_code || 'pegawai',
      roleName: target.roles[0]?.role_name || 'Pegawai',
      branchName: normalizedTargetInstitution.name,
      employeeCode: targetProfile.employee_id || undefined,
      avatarUrl: targetProfile.avatar_url,
    };

    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({
          profile: targetProfile,
          roles: lens.assignedRoles,
          activeInstitution: normalizedTargetInstitution,
          originalAdminSession,
          isImpersonating: true,
          impersonatedAccount: meta,
        })
      );
    }

    set({
      profile: targetProfile,
      roles: lens.roles,
      assignedRoles: lens.assignedRoles,
      activeRoleCode: lens.activeRoleCode,
      activeInstitution: normalizedTargetInstitution,
      primaryDashboard: lens.primaryDashboard,
      shellKind: lens.shellKind,
      originalAdminSession,
      isImpersonating: true,
      impersonatedAccount: meta,
      error: null,
    });

    notificationService.invalidateCloudNotificationsCache();

    // Re-bind Web Push subscription to target account roles non-blockingly
    webPushService
      .resyncOnAppStart({
        profileId: targetProfile.id,
        roleCodes: lens.assignedRoles.map((r) => r.role_code),
        institutionId: target.activeInstitution?.id,
      })
      .catch(() => {});

    return true;
  },

  jumpToEmployeeOrAccount: (target: UserAccount | Employee) => {
    const institutions = get().institutions || DEFAULT_INSTITUTIONS;

    // Case 1: Target is UserAccount
    if ('role_code' in target && 'profile_id' in target) {
      const account = target as UserAccount;
      const targetInst = institutions.find((i) => i.id === account.institution_id) || institutions[0];

      const profile: Profile = {
        id: account.profile_id || `prof-${account.id}`,
        auth_user_id: account.auth_user_id || `auth-${account.id}`,
        institution_id: account.institution_id || targetInst.id,
        employee_id: account.employee_id || null,
        full_name: account.full_name,
        email: account.email,
        phone: account.phone || null,
        avatar_url: account.avatar_url || null,
        status: account.status || 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: account.created_at || new Date().toISOString(),
        updated_at: account.updated_at || new Date().toISOString(),
      };

      const roleCodes =
        account.role_codes && account.role_codes.length > 0
          ? account.role_codes
          : [account.role_code];

      const roles: RoleAssignment[] = roleCodes.map((rCode, idx) => ({
        id: `role-asg-${account.id}-${idx}`,
        profile_id: profile.id,
        role_id: `role-${rCode}`,
        role_code: rCode,
        role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
        institution_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
          ? null
          : account.institution_id || targetInst.id,
        scope_type: ['super_admin', 'pembina_yayasan'].includes(rCode)
          ? 'global'
          : 'institution',
        scope_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
          ? null
          : account.institution_id || targetInst.id,
        created_at: account.created_at || new Date().toISOString(),
      }));

      return get().jumpToAccount({
        profile,
        roles,
        activeInstitution: targetInst,
        accountMeta: {
          fullName: account.full_name,
          roleCode: account.role_code,
          roleName: account.role_name || ROLE_DISPLAY_NAMES[account.role_code] || account.role_code,
          branchName: account.branch_name || targetInst.name,
          employeeCode: account.employee_code,
          avatarUrl: account.avatar_url,
        },
      });
    }

    // Case 2: Target is Employee
    const employee = target as Employee;
    const targetInst = institutions.find((i) => i.id === employee.institution_id) || institutions[0];

    const accounts = userManagementService.getUserAccounts();
    const matchedAccount = accounts.find(
      (a) => a.employee_id === employee.id || (a.email && a.email.toLowerCase() === employee.email?.toLowerCase())
    );
    const roleCode: RoleCode =
      matchedAccount?.role_code ||
      detectRoleFromPosition(employee.primary_assignment?.position?.name) ||
      'pegawai';

    const profile: Profile = {
      id: matchedAccount?.profile_id || `prof-emp-${employee.id}`,
      auth_user_id: matchedAccount?.auth_user_id || `auth-emp-${employee.id}`,
      institution_id: employee.institution_id || targetInst.id,
      employee_id: employee.id,
      full_name: employee.full_name,
      email: matchedAccount?.email || employee.email || `${employee.employee_code?.toLowerCase() || 'pegawai'}@tibyan.sch.id`,
      phone: employee.phone || null,
      avatar_url: matchedAccount?.avatar_url || null,
      status: employee.active === false ? 'suspended' : 'active',
      preferred_language: 'id',
      preferred_theme: 'system',
      created_at: employee.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const roles: RoleAssignment[] = [
      {
        id: `role-asg-${employee.id}`,
        profile_id: profile.id,
        role_id: `role-${roleCode}`,
        role_code: roleCode,
        role_name: matchedAccount?.role_name || ROLE_DISPLAY_NAMES[roleCode] || roleCode,
        institution_id: roleCode === 'super_admin' ? null : (employee.institution_id || targetInst.id),
        scope_type: roleCode === 'super_admin' ? 'global' : 'institution',
        scope_id: employee.institution_id || targetInst.id,
        created_at: employee.created_at || new Date().toISOString(),
      },
    ];

    return get().jumpToAccount({
      profile,
      roles,
      activeInstitution: targetInst,
      accountMeta: {
        fullName: employee.full_name,
        roleCode,
        roleName: matchedAccount?.role_name || ROLE_DISPLAY_NAMES[roleCode] || roleCode,
        branchName: targetInst.name,
        employeeCode: employee.employee_code,
      },
    });
  },

  revertToAdmin: () => {
    const currentState = get();
    if (!currentState.isImpersonating || !currentState.originalAdminSession) {
      return false;
    }

    const { profile, roles, assignedRoles, activeRoleCode, activeInstitution } =
      currentState.originalAdminSession;
    const adminAssigned = assignedRoles && assignedRoles.length > 0 ? assignedRoles : roles;
    const lens = applyRoleLens(adminAssigned, activeRoleCode, profile.id);

    useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({
          profile,
          roles: lens.assignedRoles,
          activeInstitution,
          originalAdminSession: null,
          isImpersonating: false,
          impersonatedAccount: null,
        })
      );
    }

    set({
      profile,
      roles: lens.roles,
      assignedRoles: lens.assignedRoles,
      activeRoleCode: lens.activeRoleCode,
      activeInstitution,
      primaryDashboard: lens.primaryDashboard,
      shellKind: lens.shellKind,
      originalAdminSession: null,
      isImpersonating: false,
      impersonatedAccount: null,
      error: null,
    });

    notificationService.invalidateCloudNotificationsCache();

    // Re-bind Web Push subscription back to original admin session
    webPushService
      .resyncOnAppStart({
        profileId: profile.id,
        roleCodes: lens.assignedRoles.map((r) => r.role_code),
        institutionId: activeInstitution?.id,
      })
      .catch(() => {});

    return true;
  },

  switchActiveRole: (roleCode: RoleCode) => {
    const currentState = get();
    const assigned =
      currentState.assignedRoles && currentState.assignedRoles.length > 0
        ? currentState.assignedRoles
        : currentState.roles;
    const availableCodes = getAssignedRoleCodes(assigned);
    if (!availableCodes.includes(roleCode)) {
      return false;
    }
    const lens = applyRoleLens(assigned, roleCode, currentState.profile?.id);
    useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');
    set({
      roles: lens.roles,
      assignedRoles: lens.assignedRoles,
      activeRoleCode: lens.activeRoleCode,
      primaryDashboard: lens.primaryDashboard,
      shellKind: lens.shellKind,
    });

    // Re-bind Web Push subscription with user's assigned roles cleanly
    if (currentState.profile?.id) {
      webPushService
        .resyncOnAppStart({
          profileId: currentState.profile.id,
          roleCodes: assigned.map((r) => r.role_code),
          institutionId: currentState.activeInstitution?.id,
        })
        .catch(() => {});
    }

    return true;
  },

  refreshRoles: async () => {
    if (inFlightRefreshRolesPromise) {
      return inFlightRefreshRolesPromise;
    }

    const executeRefresh = async (): Promise<void> => {
      const state = get();
      if (!state.isAuthenticated || !state.profile || state.isImpersonating) {
        return;
      }

      const activeInstId =
        state.activeInstitution?.id || state.profile.institution_id || DEFAULT_INSTITUTIONS[0].id;

      // Live Supabase session: fetch fresh role_assignments directly from PostgreSQL
      if (
        !state.isDemoSession &&
        isSupabaseConfigured() &&
        !isDevProxyCircuitOpen() &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        try {
          if (!(await hasAuthenticatedSupabaseSession())) {
            return;
          }
          const dbRoles = await authService.getRoleAssignments(state.profile.id);
          const storedLive = readStoredLiveSessionForProfile(state.profile);
          const sourceRoles =
            state.assignedRoles && state.assignedRoles.length > 0
              ? state.assignedRoles
              : state.roles;
          const effectiveRoles = resolveSessionRoles(state.profile, dbRoles, activeInstId, {
            previousVerifiedRoles: storedLive?.roles || sourceRoles,
            authoritativeDbOverride: dbRoles.length > 0 && dbRoles.some((r) => r.role_code !== 'pegawai'),
          });

          saveStoredLiveSession({
            profile: state.profile,
            roles: effectiveRoles,
            activeInstitution: state.activeInstitution || DEFAULT_INSTITUTIONS[0],
            updatedAt: new Date().toISOString(),
          });

          const availableCodes = getAssignedRoleCodes(effectiveRoles);
          let revokedNotice: string | null = null;
          if (state.activeRoleCode && !availableCodes.includes(state.activeRoleCode)) {
            revokedNotice = `Peran Anda telah diperbarui oleh administrator.`;
          }

          const lens = applyRoleLens(effectiveRoles, state.activeRoleCode, state.profile.id);
          const currentRoleSig = state.roles
            .map((r) => `${r.role_code}:${r.institution_id || ''}`)
            .sort()
            .join('|');
          const nextRoleSig = lens.roles
            .map((r) => `${r.role_code}:${r.institution_id || ''}`)
            .sort()
            .join('|');
          const currentAssignedSig = state.assignedRoles
            .map((r) => `${r.role_code}:${r.institution_id || ''}`)
            .sort()
            .join('|');
          const nextAssignedSig = lens.assignedRoles
            .map((r) => `${r.role_code}:${r.institution_id || ''}`)
            .sort()
            .join('|');

          const roleLensChanged =
            currentRoleSig !== nextRoleSig ||
            currentAssignedSig !== nextAssignedSig ||
            state.activeRoleCode !== lens.activeRoleCode ||
            state.primaryDashboard !== lens.primaryDashboard ||
            state.shellKind !== lens.shellKind ||
            Boolean(revokedNotice);

          if (roleLensChanged) {
            const targetViewMode = lens.shellKind === 'employee' ? 'employee' : 'admin';
            if (useUIStore.getState().activeViewMode !== targetViewMode) {
              useUIStore.getState().setActiveViewMode(targetViewMode);
            }

            set({
              roles: lens.roles,
              assignedRoles: lens.assignedRoles,
              activeRoleCode: lens.activeRoleCode,
              primaryDashboard: lens.primaryDashboard,
              shellKind: lens.shellKind,
              ...(revokedNotice ? { error: revokedNotice } : {}),
            });
          }

          // Keep local user accounts table cache aligned with refreshed live roles
          const roleCodes = effectiveRoles.map((r) => r.role_code);
          const primaryRole = roleCodes[0] || 'pegawai';
          const roleName = roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');
          const accounts = userManagementService.getUserAccounts();
          let changed = false;
          const nextAccounts = accounts.map((acc) => {
            if (
              acc.profile_id === state.profile?.id ||
              acc.email.toLowerCase() === state.profile?.email.toLowerCase()
            ) {
              changed = true;
              return {
                ...acc,
                role_code: primaryRole,
                role_codes: roleCodes,
                role_name: roleName,
                synced_with_supabase: true,
              };
            }
            return acc;
          });
          if (changed) {
            userManagementService.saveUserAccounts(nextAccounts);
          }
        } catch {
          // Ignore transient network errors during background role refresh
        }
        return;
      }

      // Local / Demo session (or offline/proxy-cooldown fallback): refresh from local user accounts if matching
      const accounts = userManagementService.getUserAccounts();
      const matched = accounts.find(
        (a) =>
          a.profile_id === state.profile?.id ||
          a.email.toLowerCase() === state.profile?.email.toLowerCase()
      );
      if (matched) {
        const roleCodes =
          matched.role_codes && matched.role_codes.length > 0
            ? matched.role_codes
            : [matched.role_code];
        const baseRoles: RoleAssignment[] = roleCodes.map((rCode, idx) => ({
          id: `role-asg-${matched.id}-${idx}`,
          profile_id: state.profile!.id,
          role_id: `role-${rCode}`,
          role_code: rCode,
          role_name: ROLE_DISPLAY_NAMES[rCode] || rCode,
          institution_id: ['super_admin', 'pembina_yayasan'].includes(rCode)
            ? null
            : activeInstId,
          scope_type: ['super_admin', 'pembina_yayasan'].includes(rCode)
            ? 'global'
            : 'institution',
          scope_id: ['super_admin', 'pembina_yayasan'].includes(rCode) ? null : activeInstId,
          created_at: matched.updated_at || new Date().toISOString(),
        }));
        const effectiveRoles = resolveSessionRoles(state.profile, baseRoles, activeInstId);
        const lens = applyRoleLens(effectiveRoles, state.activeRoleCode, state.profile.id);
        useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');
        set({
          roles: lens.roles,
          assignedRoles: lens.assignedRoles,
          activeRoleCode: lens.activeRoleCode,
          primaryDashboard: lens.primaryDashboard,
          shellKind: lens.shellKind,
        });
      }
    };

    inFlightRefreshRolesPromise = executeRefresh().finally(() => {
      inFlightRefreshRolesPromise = null;
    });
    return inFlightRefreshRolesPromise;
  },

  syncSessionWithSupabase: async () => {
    if (!isSupabaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return false;

    const currentState = get();
    if (currentState.isImpersonating) return false;

    const currentProfileId = currentState.profile?.id || '';
    const now = Date.now();
    if (
      !isTestEnvironment() &&
      currentProfileId &&
      lastSessionSyncEpoch === authSessionEpoch &&
      lastSessionSyncProfileId === currentProfileId &&
      now - lastSessionSyncAt < SESSION_SYNC_COOLDOWN_MS
    ) {
      return true;
    }

    if (inFlightSyncSessionPromise) {
      return inFlightSyncSessionPromise;
    }

    const syncEpoch = authSessionEpoch;
    const executeSync = async (): Promise<boolean> => {
      try {
        let isExplicitMock = false;
        if (typeof window !== 'undefined' && currentState.isDemoSession) {
          try {
            const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as StoredDemoSession;
              isExplicitMock = Boolean(parsed.isExplicitMockFixture);
            }
          } catch {
            // ignore
          }
        }

        if (isExplicitMock) {
          return true;
        }

        const liveSession = await authService.getSession();
        if (syncEpoch !== authSessionEpoch) return false;
        if (liveSession?.user) {
          // Never delete valid same-identity JWTs when auth email differs from employee alias email;
          // only guard active local/demo sessions against mismatched background live tokens.
          const isSameUser = isSameLiveSupabaseIdentity(currentState.profile, liveSession.user);
          if (currentState.isDemoSession && currentState.profile && !isSameUser) {
            clearMismatchedSupabaseAuthToken(currentState.profile);
            notificationService.invalidateCloudNotificationsCache();
            webPushService
              .resyncOnAppStart({
                profileId: currentState.profile.id,
                roleCodes: (currentState.assignedRoles.length ? currentState.assignedRoles : currentState.roles).map((r) => r.role_code),
                institutionId: currentState.activeInstitution?.id,
              })
              .catch(() => {});
            return true;
          }

          const { profile, dbRoles } = await fetchProfileAndRolesConcurrently(
            liveSession.user.id,
            liveSession.user.email
          );
          if (syncEpoch !== authSessionEpoch) return false;
          if (profile && profile.status === 'active') {
            const institutions = (get().institutions || DEFAULT_INSTITUTIONS).map((inst) =>
              normalizeInstitutionRecord(inst)
            );
            const activeInst = normalizeInstitutionRecord(
              institutions.find((i) => i.id === profile.institution_id) || institutions[0]
            );
            const storedLive = readStoredLiveSessionForProfile(profile);
            const sourceRoles =
              currentState.assignedRoles && currentState.assignedRoles.length > 0
                ? currentState.assignedRoles
                : currentState.roles;
            const effectiveRoles = resolveSessionRoles(profile, dbRoles, activeInst.id, {
              previousVerifiedRoles: storedLive?.roles || sourceRoles,
            });

            if (typeof window !== 'undefined') {
              sessionStorage.removeItem(DEMO_STORAGE_KEY);
            }

            saveStoredLiveSession({
              profile,
              roles: effectiveRoles,
              activeInstitution: activeInst,
              updatedAt: new Date().toISOString(),
            });

            const lens = applyRoleLens(effectiveRoles, currentState.activeRoleCode, profile.id);
            useUIStore.getState().setActiveViewMode(lens.shellKind === 'employee' ? 'employee' : 'admin');

            const prevProfile = currentState.profile;
            const stableProfile =
              prevProfile &&
              prevProfile.id === profile.id &&
              prevProfile.employee_id === profile.employee_id &&
              prevProfile.auth_user_id === profile.auth_user_id &&
              prevProfile.institution_id === profile.institution_id &&
              prevProfile.full_name === profile.full_name &&
              prevProfile.email === profile.email &&
              prevProfile.phone === profile.phone &&
              prevProfile.avatar_url === profile.avatar_url &&
              prevProfile.status === profile.status &&
              prevProfile.preferred_language === profile.preferred_language &&
              prevProfile.preferred_theme === profile.preferred_theme &&
              prevProfile.updated_at === profile.updated_at
                ? prevProfile
                : profile;

            const prevRoles = currentState.roles;
            const rolesUnchanged =
              prevRoles.length === lens.roles.length &&
              prevRoles.every((r, idx) => r.id === lens.roles[idx]?.id && r.role_code === lens.roles[idx]?.role_code);
            const prevAssignedRoles = currentState.assignedRoles;
            const assignedUnchanged =
              prevAssignedRoles.length === lens.assignedRoles.length &&
              prevAssignedRoles.every(
                (r, idx) => r.id === lens.assignedRoles[idx]?.id && r.role_code === lens.assignedRoles[idx]?.role_code
              );
            const stableActiveInstitution =
              currentState.activeInstitution?.id === activeInst.id &&
              currentState.activeInstitution?.name === activeInst.name
                ? currentState.activeInstitution
                : activeInst;

            set({
              profile: stableProfile,
              roles: rolesUnchanged ? prevRoles : lens.roles,
              assignedRoles: assignedUnchanged ? prevAssignedRoles : lens.assignedRoles,
              activeRoleCode: lens.activeRoleCode,
              activeInstitution: stableActiveInstitution,
              primaryDashboard: lens.primaryDashboard,
              shellKind: lens.shellKind,
              isAuthenticated: true,
              isDemoSession: false,
              isLoading: false,
              error: null,
            });

            lastSessionSyncAt = Date.now();
            lastSessionSyncEpoch = syncEpoch;
            lastSessionSyncProfileId = profile.id;

            if (profile.employee_id && isValidUuid(profile.employee_id)) {
              registerLiveEmployeeUuidAliases(profile.employee_id, [profile.email]);
            }

            if (
              !isTestEnvironment() &&
              typeof navigator !== 'undefined' &&
              navigator.onLine !== false &&
              getStoredEmployeesReadonly().length === 0
            ) {
              import('../modules/employees/employeeService')
                .then(({ employeeService }) => employeeService.syncEmployeesFromRemote())
                .catch(() => {});
            }

            if (!authStateSubscription || !unauthorizedEventCleanup) {
              ensureAuthStateChangeSubscription(set, get);
            }
            setupLiveRoleSyncSubscription(profile.id, () => {
              get().refreshRoles().catch(() => {});
            });

            return true;
          }
        }

        if (!currentState.isDemoSession && currentState.profile) {
          if (!isDevProxyCircuitOpen() && !(await hasAuthenticatedSupabaseSession())) {
            clearGhostAuthenticatedSession(set);
            lastSessionSyncAt = Date.now();
            lastSessionSyncEpoch = syncEpoch;
            lastSessionSyncProfileId = '';
            return false;
          }
          await get().refreshRoles();
          lastSessionSyncAt = Date.now();
          lastSessionSyncEpoch = syncEpoch;
          lastSessionSyncProfileId = currentState.profile.id;
          return true;
        }
      } catch (err) {
        if (
          !currentState.isDemoSession &&
          currentState.profile &&
          !isDevProxyCircuitOpen() &&
          isAuthPermissionError(err)
        ) {
          try {
            await authService.signOut();
          } catch {
            // ignore signOut failure on dead token
          }
          clearGhostAuthenticatedSession(set);
          lastSessionSyncAt = Date.now();
          lastSessionSyncEpoch = syncEpoch;
          lastSessionSyncProfileId = '';
          return false;
        }
        // Ignore transient network errors
      }

      return false;
    };

    const pendingSync = executeSync().finally(() => {
      if (inFlightSyncSessionPromise === pendingSync) {
        inFlightSyncSessionPromise = null;
      }
    });
    inFlightSyncSessionPromise = pendingSync;
    return pendingSync;
  },

  clearError: () => set({ error: null }),
}));

// Keep local notification snapshot synchronized with active authenticated session
let lastSnapshotSignature = '';
useAuthStore.subscribe((state, prevState) => {
  if (typeof window === 'undefined') return;
  const effectiveRoles = state.assignedRoles?.length ? state.assignedRoles : state.roles;
  const sig = state.isAuthenticated && state.profile
    ? `${state.profile.id}|${state.profile.employee_id || ''}|${state.activeInstitution?.id || ''}|${effectiveRoles.map((r) => r.role_code).join(',')}`
    : '';

  if (state.isAuthenticated && state.profile) {
    if (sig !== lastSnapshotSignature) {
      lastSnapshotSignature = sig;
      syncActiveAuthNotificationSnapshot(state);
    }
  } else if (prevState.isAuthenticated || state.authTransition === 'logging_out') {
    lastSnapshotSignature = '';
    syncActiveAuthNotificationSnapshot(state);
  }
});
