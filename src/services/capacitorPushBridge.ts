// src/services/capacitorPushBridge.ts
// Native Android APK Bridge for High-Importance Heads-Up Pop-Up Banners & Background Push Service

import { LocalNotifications } from '@capacitor/local-notifications';
import { AppNotification } from '@/types/notification';
import { extractEmployeeSequenceNumber, isSameEmployeeIdentifier } from '@/utils/notificationEngine';
import {
  getAndroidNotificationChannelId,
  resolveNotificationSoundVariant,
} from '@/utils/notificationSound';
import { getStoredEmployeesReadonly } from '@/modules/employees/initialEmployees';
import { isValidUuid } from '@/utils/uuid';
import { supabase, isSupabaseConfigured, getActiveSupabaseConfig } from '@/lib/supabase';
import {
  CANONICAL_SUPABASE_PROJECT_URL,
  SUPABASE_AUTH_STORAGE_KEY,
} from '@/lib/supabaseConstants';
import { webPushService } from './webPushService';

function computeNotificationNumericId(notifId: string): number {
  let hash = 0;
  for (let i = 0; i < notifId.length; i += 1) {
    hash = (Math.imul(31, hash) + notifId.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash);
  return positive === 0 ? 1001 : positive;
}

let lastBridgeSyncFn: ((jsonContext: string) => void) | null = null;
let lastBridgeSyncSignature = '';
let lastBridgeSyncAtMs = 0;

export interface NativePrayerSyncConfig {
  enabled: boolean;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  timezoneLabel: string;
  locationNameId: string;
  locationNameAr: string;
  locale: 'id' | 'ar';
  prayers: Record<'subuh' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya', boolean>;
}

export interface TibyanNativeAndroidBridge {
  showHeadsUp: (id: string, title: string, body: string, url: string) => void;
  showHeadsUpWithSound?: (
    id: string,
    title: string,
    body: string,
    url: string,
    soundVariant: string,
    eventType: string
  ) => void;
  areNotificationsEnabled?: () => boolean;
  requestNotificationPermission?: () => void;
  syncUserContext: (jsonContext: string) => void;
  syncPrayerConfig?: (jsonConfig: string) => void;
  clearUserContext?: () => void;
  markNotificationSeen: (id: string) => void;
  markNotificationsSeenBatch?: (jsonArrayIds: string) => void;
  isNotificationSeen?: (id: string) => boolean;
  openNotificationSettings: () => void;
  isIgnoringBatteryOptimizations?: () => boolean;
  isBackgroundSetupAcknowledged?: () => boolean;
  setBackgroundSetupAcknowledged?: (acknowledged: boolean) => void;
  requestIgnoreBatteryOptimizations?: () => void;
  openIgnoreBatteryOptimizationList?: () => void;
  canUseFullScreenIntent?: () => boolean;
  openFullScreenIntentSettings?: () => void;
  openLockscreenWakeSettings?: () => void;
  openOemAutoStartSettings?: () => void;
  scheduleNativeDelayedTestPush?: (delaySeconds: number, title: string, body: string) => void;
  isNativeApk: () => boolean;
  getStatusBarHeightDp?: () => number;
  getNavigationBarHeightDp?: () => number;
  setStatusBarTheme?: (isDark: boolean) => void;
  hasNativeCompassSensor?: () => boolean;
  startCompass?: (lat: number, lng: number, elev: number) => void;
  stopCompass?: () => void;
  setHasOpenOverlay?: (hasOpen: boolean) => void;
  saveAndOpenDocument?: (base64Content: string, fileName: string, mimeType: string) => boolean;
  getInstalledApkVersionCode?: () => number;
  getInstalledApkVersionName?: () => string;
  openExternalApkDownload?: (url: string) => boolean;
  canAuthenticateBiometric?: () => boolean;
  authenticateBiometric?: (title: string, subtitle: string) => boolean;
  getNativePushDiagnostics?: () => string;
  triggerImmediatePoll?: () => void;
}

export interface NativePushDiagnostics {
  foregroundServiceRunning: boolean;
  fgsType: string;
  realtimeSocketConnected: boolean;
  lastWakeupAtMs: number;
  isIgnoringBattery: boolean;
  notificationsEnabled: boolean;
  canUseFullScreenIntent?: boolean;
  directBootReady?: boolean;
  lastBootRecoveryAtMs?: number;
  firstSyncedAtMs?: number;
  hasUserContext: boolean;
  hasDevicePollToken: boolean;
  devicePollTokenCount: number;
  hasUserAccessToken: boolean;
  lastPollAtMs: number;
  lastPollOk: boolean;
  lastPollTier: string;
  lastPollStatusCode: number;
  lastPollError: string;
}

/** profileId -> raw device poll token (returned once by register_native_push_device) */
const DEVICE_TOKENS_KEY = 'tibyan_native_device_tokens_v1';

function readDeviceTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DEVICE_TOKENS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDeviceTokens(tokens: Record<string, string>): void {
  try {
    localStorage.setItem(DEVICE_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // ignore
  }
}


declare global {
  interface Window {
    TibyanNativeAndroid?: TibyanNativeAndroidBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export interface NativeUserPushContext {
  userId?: string | null;
  profileId?: string | null;
  authUserId?: string | null;
  email?: string | null;
  employeeId?: string | null;
  employeeCode?: string | null;
  institutionId?: string | null;
  divisionId?: string | null;
  unitId?: string | null;
  positionId?: string | null;
  roleCodes?: string[];
  prayerSettings?: NativePrayerSyncConfig;
}

function readJwtClaims(token: string): { sub?: string; email?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded = atob(base64 + pad);
    const parsed = JSON.parse(decoded) as { sub?: unknown; email?: unknown };
    return {
      sub: typeof parsed.sub === 'string' ? parsed.sub : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
    };
  } catch {
    return null;
  }
}

const OFFICIAL_EMAIL_DOMAINS = new Set(['tibyan.sch.id', 'attibyan.sch.id', 'tibyan.id']);

function findMatchingEmployee(
  employeeId?: string | null,
  employeeCode?: string | null,
  email?: string | null
) {
  try {
    const stored = getStoredEmployeesReadonly();
    if (!Array.isArray(stored) || stored.length === 0) return undefined;
    const cleanEmpId = (employeeId || '').trim().toLowerCase();
    const cleanCode = (employeeCode || '').trim().toLowerCase();
    const cleanEmail = (email || '').trim().toLowerCase();

    return stored.find((e) => {
      if (cleanEmpId && (e.id.toLowerCase() === cleanEmpId || isSameEmployeeIdentifier(e.id, cleanEmpId))) {
        return true;
      }
      if (cleanCode && e.employee_code?.trim().toLowerCase() === cleanCode) {
        return true;
      }
      if (cleanEmail && e.email?.trim().toLowerCase() === cleanEmail) {
        return true;
      }
      return false;
    });
  } catch {
    return undefined;
  }
}

function isSamePersonEmailAlias(
  tokenEmail: string,
  expectedEmail: string,
  expectedEmployeeId?: string | null,
  expectedEmployeeCode?: string | null
): boolean {
  if (!tokenEmail || !expectedEmail) return false;
  if (tokenEmail === expectedEmail) return true;

  const [tokLocal, tokDomain] = tokenEmail.split('@');
  const [expLocal, expDomain] = expectedEmail.split('@');
  if (
    tokLocal &&
    expLocal &&
    tokLocal === expLocal &&
    tokDomain &&
    expDomain &&
    OFFICIAL_EMAIL_DOMAINS.has(tokDomain) &&
    OFFICIAL_EMAIL_DOMAINS.has(expDomain)
  ) {
    return true;
  }

  const matchedEmp = findMatchingEmployee(expectedEmployeeId, expectedEmployeeCode, expectedEmail);
  if (matchedEmp) {
    if (matchedEmp.email?.trim().toLowerCase() === tokenEmail) {
      return true;
    }
    const empCodeNorm = matchedEmp.employee_code?.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const tokLocalNorm = tokLocal?.replace(/[^a-z0-9]/g, '');
    if (
      empCodeNorm &&
      tokLocalNorm &&
      tokLocalNorm === empCodeNorm &&
      tokDomain &&
      OFFICIAL_EMAIL_DOMAINS.has(tokDomain)
    ) {
      return true;
    }
  }

  return false;
}

function enrichNativeUserContext(context: NativeUserPushContext): NativeUserPushContext {
  const enriched: NativeUserPushContext = { ...context };
  const targetKey = (enriched.profileId || enriched.userId || '').trim().toLowerCase();

  if (typeof window !== 'undefined' && targetKey) {
    try {
      const rawLive =
        sessionStorage.getItem('tibyan_live_session_v1') ||
        localStorage.getItem('tibyan_live_session_v1');
      if (rawLive) {
        const parsed = JSON.parse(rawLive) as {
          profile?: {
            id?: string;
            auth_user_id?: string;
            email?: string;
            employee_id?: string | null;
            institution_id?: string | null;
          };
        };
        if (parsed?.profile?.id && parsed.profile.id.trim().toLowerCase() === targetKey) {
          enriched.authUserId = enriched.authUserId || parsed.profile.auth_user_id;
          enriched.email = enriched.email || parsed.profile.email;
          enriched.employeeId = enriched.employeeId || parsed.profile.employee_id;
          enriched.institutionId = enriched.institutionId || parsed.profile.institution_id;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  const matchedEmp = findMatchingEmployee(
    enriched.employeeId,
    enriched.employeeCode,
    enriched.email
  );
  if (matchedEmp) {
    enriched.employeeId = enriched.employeeId || matchedEmp.id;
    enriched.employeeCode = enriched.employeeCode || matchedEmp.employee_code;
    enriched.divisionId = enriched.divisionId || matchedEmp.primary_assignment?.division?.id;
    enriched.unitId = enriched.unitId || matchedEmp.primary_assignment?.unit?.id;
    enriched.positionId = enriched.positionId || matchedEmp.primary_assignment?.position?.id;
  }

  return enriched;
}

function matchesExpectedSupabaseUser(
  tokenSub: string,
  tokenEmail: string,
  expectedAuthUserId?: string | null,
  expectedEmail?: string | null,
  expectedEmployeeId?: string | null,
  expectedEmployeeCode?: string | null
): boolean {
  const cleanExpectedEmail = (expectedEmail || '').trim().toLowerCase();
  const cleanExpectedAuthId = (expectedAuthUserId || '').trim().toLowerCase();
  const cleanTokenEmail = tokenEmail.trim().toLowerCase();
  const cleanTokenSub = tokenSub.trim().toLowerCase();

  const authIdMatches =
    Boolean(cleanExpectedAuthId) &&
    Boolean(cleanTokenSub) &&
    isValidUuid(cleanExpectedAuthId) &&
    isValidUuid(cleanTokenSub) &&
    cleanExpectedAuthId === cleanTokenSub;

  const emailMatchesOrAlias =
    Boolean(cleanExpectedEmail) &&
    Boolean(cleanTokenEmail) &&
    isSamePersonEmailAlias(
      cleanTokenEmail,
      cleanExpectedEmail,
      expectedEmployeeId,
      expectedEmployeeCode
    );

  if (cleanExpectedEmail && cleanTokenEmail && !emailMatchesOrAlias && !authIdMatches) {
    return false;
  }
  if (
    cleanExpectedAuthId &&
    isValidUuid(cleanExpectedAuthId) &&
    cleanTokenSub &&
    isValidUuid(cleanTokenSub) &&
    cleanTokenSub !== cleanExpectedAuthId &&
    !emailMatchesOrAlias
  ) {
    return false;
  }

  return true;
}

function readSupabaseAuthTokensForUser(
  expectedAuthUserId?: string | null,
  expectedEmail?: string | null,
  expectedEmployeeId?: string | null,
  expectedEmployeeCode?: string | null
): { accessToken: string; refreshToken: string } {
  if (typeof window === 'undefined') return { accessToken: '', refreshToken: '' };
  try {
    const raw = localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
    if (!raw) return { accessToken: '', refreshToken: '' };
    const parsed = JSON.parse(raw) as {
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string; email?: string };
      currentSession?: {
        access_token?: string;
        refresh_token?: string;
        user?: { id?: string; email?: string };
      };
    };
    const accessToken = String(parsed?.access_token || parsed?.currentSession?.access_token || '');
    const refreshToken = String(parsed?.refresh_token || parsed?.currentSession?.refresh_token || '');
    if (!accessToken) return { accessToken: '', refreshToken: '' };

    const claims = readJwtClaims(accessToken);
    const tokenEmail = (
      parsed?.user?.email ||
      parsed?.currentSession?.user?.email ||
      claims?.email ||
      ''
    )
      .trim()
      .toLowerCase();
    const tokenSub = (
      parsed?.user?.id ||
      parsed?.currentSession?.user?.id ||
      claims?.sub ||
      ''
    )
      .trim()
      .toLowerCase();

    if (
      !matchesExpectedSupabaseUser(
        tokenSub,
        tokenEmail,
        expectedAuthUserId,
        expectedEmail,
        expectedEmployeeId,
        expectedEmployeeCode
      )
    ) {
      return { accessToken: '', refreshToken: '' };
    }

    return { accessToken, refreshToken };
  } catch {
    return { accessToken: '', refreshToken: '' };
  }
}

async function readSupabaseAuthTokensAsync(
  expectedAuthUserId?: string | null,
  expectedEmail?: string | null,
  expectedEmployeeId?: string | null,
  expectedEmployeeCode?: string | null
): Promise<{ accessToken: string; refreshToken: string }> {
  const fromStorage = readSupabaseAuthTokensForUser(
    expectedAuthUserId,
    expectedEmail,
    expectedEmployeeId,
    expectedEmployeeCode
  );
  if (fromStorage.accessToken) {
    return fromStorage;
  }
  if (
    typeof window === 'undefined' ||
    !isSupabaseConfigured() ||
    import.meta.env?.MODE === 'test' ||
    typeof supabase?.auth?.getSession !== 'function'
  ) {
    return fromStorage;
  }
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    const accessToken = String(session?.access_token || '').trim();
    const refreshToken = String(session?.refresh_token || '').trim();
    if (!accessToken) {
      return { accessToken: '', refreshToken: '' };
    }
    const claims = readJwtClaims(accessToken);
    const tokenSub = String(session?.user?.id || claims?.sub || '').trim().toLowerCase();
    const tokenEmail = String(session?.user?.email || claims?.email || '').trim().toLowerCase();
    if (
      !matchesExpectedSupabaseUser(
        tokenSub,
        tokenEmail,
        expectedAuthUserId,
        expectedEmail,
        expectedEmployeeId,
        expectedEmployeeCode
      )
    ) {
      return { accessToken: '', refreshToken: '' };
    }
    return { accessToken, refreshToken };
  } catch {
    return { accessToken: '', refreshToken: '' };
  }
}

function pruneOtherDeviceTokens(activeProfileId?: string | null): void {
  if (typeof window === 'undefined' || !activeProfileId) return;
  const tokens = readDeviceTokens();
  const staleTokens: string[] = [];
  const retained: Record<string, string> = {};

  for (const [key, token] of Object.entries(tokens)) {
    if (key === activeProfileId) {
      retained[key] = token;
    } else if (token) {
      staleTokens.push(token);
    }
  }

  if (staleTokens.length > 0) {
    writeDeviceTokens(retained);
    if (isSupabaseConfigured() && import.meta.env?.MODE !== 'test') {
      for (const stale of staleTokens) {
        void supabase.rpc('revoke_native_push_device', { p_token: stale }).then(
          () => undefined,
          () => undefined
        );
      }
    }
  }
}

/**
 * Builds all canonical employee/profile alias strings for a user so the native Android
 * background service can match notifications regardless of UUID vs 'emp-XXX' format.
 */
export function buildEmployeeAliases(
  userId?: string | null,
  profileId?: string | null,
  employeeId?: string | null,
  employeeCode?: string | null
): string[] {
  const aliases = new Set<string>();

  const addIfPresent = (val?: string | null) => {
    if (val && typeof val === 'string' && val.trim()) {
      aliases.add(val.trim());
    }
  };

  addIfPresent(userId);
  addIfPresent(profileId);
  addIfPresent(employeeId);
  addIfPresent(employeeCode);

  const seq =
    extractEmployeeSequenceNumber(employeeId) ??
    extractEmployeeSequenceNumber(userId) ??
    extractEmployeeSequenceNumber(profileId);

  if (seq !== null && seq > 0 && seq <= 9999) {
    const seqPad3 = String(seq).padStart(3, '0');
    const seqPad4 = String(seq).padStart(4, '0');
    const hexPad = seq.toString(16).padStart(12, '0');
    const decPad = String(seq).padStart(12, '0');

    aliases.add(`emp-${seqPad3}`);
    aliases.add(`emp-${seq}`);
    aliases.add(`bbbbbbbb-${seqPad4}-0000-0000-${hexPad}`);
    aliases.add(`bbbbbbbb-${seqPad4}-0000-0000-${decPad}`);

    if (import.meta.env.DEV && seq === 95) {
      aliases.add('40b8df02-7c20-4270-b385-76c7d2c8dd1d');
    }
  }

  return Array.from(aliases);
}

export const capacitorPushBridge = {
  /**
   * Detects whether the web app is currently running inside the wrapped Tibyan Android APK
   */
  isNativeAndroidApk(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (window.TibyanNativeAndroid && typeof window.TibyanNativeAndroid.isNativeApk === 'function') {
        return Boolean(window.TibyanNativeAndroid.isNativeApk());
      }
      if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') {
        return Boolean(window.Capacitor.isNativePlatform());
      }
      if (typeof navigator !== 'undefined' && /TibyanAndroidAPK/i.test(navigator.userAgent)) {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },

  /**
   * Ensures this device has a poll token for the given profile (registered once via RPC,
   * stored locally). Returns null if the RPC is unavailable (migration 036 not applied yet);
   * the native service then falls back to the shared-config source.
   */
  async ensureDevicePollToken(
    profileId?: string | null,
    expectedAuth?: {
      authUserId?: string | null;
      email?: string | null;
      employeeId?: string | null;
      employeeCode?: string | null;
    }
  ): Promise<string | null> {
    if (typeof window === 'undefined' || !profileId || !isValidUuid(profileId)) return null;
    pruneOtherDeviceTokens(profileId);
    const tokens = readDeviceTokens();
    if (tokens[profileId]) return tokens[profileId];
    if (!isSupabaseConfigured() || import.meta.env?.MODE === 'test') return null;

    const { accessToken } = await readSupabaseAuthTokensAsync(
      expectedAuth?.authUserId,
      expectedAuth?.email,
      expectedAuth?.employeeId,
      expectedAuth?.employeeCode
    );
    const hasVerifiedUserJwt = Boolean(accessToken);
    if ((expectedAuth?.authUserId || expectedAuth?.email) && !hasVerifiedUserJwt) {
      return null;
    }

    try {
      let { data, error } = await supabase.rpc('register_native_push_device', {
        p_device_label: 'android-apk',
        p_profile_id: profileId,
      });

      // Only when caller JWT is already verified as belonging to this employee, allow binding to
      // current_profile_id() in case the canonical active profile differs from an alias auth profile row.
      if (
        (error || typeof data !== 'string' || !/^[0-9a-f]{64}$/i.test(data)) &&
        hasVerifiedUserJwt
      ) {
        const retryRes = await supabase.rpc('register_native_push_device', {
          p_device_label: 'android-apk',
        });
        data = retryRes.data;
        error = retryRes.error;
      }

      if (error || typeof data !== 'string' || !/^[0-9a-f]{64}$/i.test(data)) return null;
      tokens[profileId] = data;
      writeDeviceTokens(tokens);
      return data;
    } catch {
      return null;
    }
  },

  /**
   * Synchronizes ONLY the active user's profile, employee aliases, roles, and verified
   * device poll token to the native Android background service and Web Service Worker.
   */
  async syncNativeUserContext(rawContext: NativeUserPushContext): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const context = enrichNativeUserContext(rawContext);
      const activeProfileKey = context.profileId || context.userId || '';
      pruneOtherDeviceTokens(activeProfileKey);

      const scopedRoles = webPushService.setDeviceRoles(
        context.roleCodes || [],
        activeProfileKey || null
      );
      const employeeAliases = buildEmployeeAliases(
        context.userId,
        context.profileId,
        context.employeeId,
        context.employeeCode
      );
      if (context.email && context.email.trim()) {
        employeeAliases.push(context.email.trim().toLowerCase());
      }

      void webPushService.syncActiveUserWithServiceWorker({
        profileId: activeProfileKey || null,
        aliases: employeeAliases,
        roleCodes: scopedRoles,
        institutionId: context.institutionId || null,
        divisionId: context.divisionId || null,
        unitId: context.unitId || null,
        positionId: context.positionId || null,
      });

      if (!window.TibyanNativeAndroid?.syncUserContext) return;

      const supabaseUrl =
        (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
        CANONICAL_SUPABASE_PROJECT_URL;
      const supabaseAnonKey =
        (typeof import.meta !== 'undefined' &&
          (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
            import.meta.env?.VITE_SUPABASE_ANON_KEY)) ||
        (isSupabaseConfigured() ? getActiveSupabaseConfig().anonKey : '') ||
        '';
      const { accessToken, refreshToken } = readSupabaseAuthTokensForUser(
        context.authUserId,
        context.email,
        context.employeeId,
        context.employeeCode
      );

      const buildPayload = (resolvedAuth?: { accessToken: string; refreshToken: string }) => {
        const allTokens = readDeviceTokens();
        const activeToken = activeProfileKey ? allTokens[activeProfileKey] : undefined;
        const freshAuth =
          resolvedAuth && resolvedAuth.accessToken
            ? resolvedAuth
            : readSupabaseAuthTokensForUser(
                context.authUserId,
                context.email,
                context.employeeId,
                context.employeeCode
              );
        return {
          userId: context.userId || context.profileId || '',
          profileId: context.profileId || context.userId || '',
          employeeId: context.employeeId || '',
          employeeCode: context.employeeCode || '',
          institutionId: context.institutionId || '',
          divisionId: context.divisionId || '',
          unitId: context.unitId || '',
          positionId: context.positionId || '',
          roleCodes: scopedRoles,
          employeeAliases,
          devicePollTokens: activeToken ? [activeToken] : [],
          userAccessToken: freshAuth.accessToken || accessToken,
          userRefreshToken: freshAuth.refreshToken || refreshToken,
          supabaseUrl,
          supabaseAnonKey,
          syncedAt: Date.now(),
          ...(context.prayerSettings ? { prayerSettings: context.prayerSettings } : {}),
        };
      };

      const dispatchBridgeSync = (payloadObj: Record<string, unknown>) => {
        const syncFn = window.TibyanNativeAndroid?.syncUserContext;
        if (typeof syncFn !== 'function') return;
        const { syncedAt: _ignoredSyncedAt, ...stableFields } = payloadObj;
        const stableSignature = JSON.stringify(stableFields);
        const nowMs = Date.now();
        if (
          syncFn === lastBridgeSyncFn &&
          stableSignature === lastBridgeSyncSignature &&
          nowMs - lastBridgeSyncAtMs < 1_000
        ) {
          return;
        }
        lastBridgeSyncFn = syncFn;
        lastBridgeSyncSignature = stableSignature;
        lastBridgeSyncAtMs = nowMs;
        syncFn(JSON.stringify(payloadObj));
      };

      // Immediately persist context synchronously before any async RPC call
      const initialPayload = buildPayload();
      dispatchBridgeSync(initialPayload);

      const asyncAuth = await readSupabaseAuthTokensAsync(
        context.authUserId,
        context.email,
        context.employeeId,
        context.employeeCode
      );
      const token = await this.ensureDevicePollToken(context.profileId || context.userId, {
        authUserId: context.authUserId,
        email: context.email,
        employeeId: context.employeeId,
        employeeCode: context.employeeCode,
      });
      const gainedToken = Boolean(token && !initialPayload.devicePollTokens.includes(token));
      const gainedAuth = Boolean(
        (asyncAuth.accessToken && asyncAuth.accessToken !== initialPayload.userAccessToken) ||
          (asyncAuth.refreshToken && asyncAuth.refreshToken !== initialPayload.userRefreshToken)
      );
      if (
        (gainedToken || gainedAuth) &&
        typeof window.TibyanNativeAndroid?.syncUserContext === 'function'
      ) {
        dispatchBridgeSync(buildPayload(asyncAuth));
      }
    } catch {
      // ignore bridge errors
    }
  },

  /**
   * Logout: revokes device tokens on the server (best effort), forgets them locally,
   * clears SW active user state, and tells the native layer to stop the background service.
   */
  async clearNativeUserContext(profileId?: string | null): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const tokens = readDeviceTokens();
      const revokeList = new Set<string>();
      if (profileId && tokens[profileId]) {
        revokeList.add(tokens[profileId]);
      }
      for (const token of Object.values(tokens)) {
        if (token) revokeList.add(token);
      }

      writeDeviceTokens({});
      if (isSupabaseConfigured() && import.meta.env?.MODE !== 'test') {
        for (const token of revokeList) {
          await supabase.rpc('revoke_native_push_device', { p_token: token }).then(
            () => undefined,
            () => undefined
          );
        }
      }
      await webPushService.clearActiveUserInServiceWorker().catch(() => {});
      window.TibyanNativeAndroid?.clearUserContext?.();
    } catch {
      // ignore
    }
  },

  isIgnoringBatteryOptimizations(): boolean {
    try {
      return window.TibyanNativeAndroid?.isIgnoringBatteryOptimizations?.() ?? true;
    } catch {
      return true;
    }
  },

  isBackgroundSetupAcknowledged(): boolean {
    if (!this.isNativeAndroidApk()) return true;
    if (this.isIgnoringBatteryOptimizations()) return true;
    try {
      if (window.TibyanNativeAndroid?.isBackgroundSetupAcknowledged?.() === true) {
        return true;
      }
      if (typeof localStorage !== 'undefined' && localStorage.getItem('tibyan_native_bg_ack_v1') === '1') {
        return true;
      }
    } catch {
      // ignore storage errors
    }
    return false;
  },

  markBackgroundSetupAcknowledged(acknowledged = true): void {
    try {
      if (typeof localStorage !== 'undefined') {
        if (acknowledged) {
          localStorage.setItem('tibyan_native_bg_ack_v1', '1');
        } else {
          localStorage.removeItem('tibyan_native_bg_ack_v1');
        }
      }
    } catch {
      // ignore storage errors
    }
    try {
      window.TibyanNativeAndroid?.setBackgroundSetupAcknowledged?.(acknowledged);
    } catch {
      // ignore bridge errors
    }
  },

  requestIgnoreBatteryOptimizations(): void {
    this.markBackgroundSetupAcknowledged(true);
    try {
      window.TibyanNativeAndroid?.requestIgnoreBatteryOptimizations?.();
    } catch {
      // ignore
    }
  },

  canUseFullScreenIntent(): boolean {
    try {
      if (typeof window.TibyanNativeAndroid?.canUseFullScreenIntent === 'function') {
        return Boolean(window.TibyanNativeAndroid.canUseFullScreenIntent());
      }
      return true;
    } catch {
      return true;
    }
  },

  openFullScreenIntentSettings(): void {
    try {
      if (typeof window.TibyanNativeAndroid?.openFullScreenIntentSettings === 'function') {
        window.TibyanNativeAndroid.openFullScreenIntentSettings();
        return;
      }
      window.TibyanNativeAndroid?.openNotificationSettings?.();
    } catch {
      // ignore
    }
  },

  openLockscreenWakeSettings(): void {
    try {
      if (typeof window.TibyanNativeAndroid?.openLockscreenWakeSettings === 'function') {
        window.TibyanNativeAndroid.openLockscreenWakeSettings();
        return;
      }
      this.openFullScreenIntentSettings();
    } catch {
      // ignore
    }
  },

  openOemAutoStartSettings(): void {
    this.markBackgroundSetupAcknowledged(true);
    try {
      if (typeof window.TibyanNativeAndroid?.openOemAutoStartSettings === 'function') {
        window.TibyanNativeAndroid.openOemAutoStartSettings();
        return;
      }
      window.TibyanNativeAndroid?.requestIgnoreBatteryOptimizations?.();
    } catch {
      // ignore
    }
  },

  openIgnoreBatteryOptimizationList(): void {
    this.markBackgroundSetupAcknowledged(true);
    try {
      if (typeof window.TibyanNativeAndroid?.openIgnoreBatteryOptimizationList === 'function') {
        window.TibyanNativeAndroid.openIgnoreBatteryOptimizationList();
        return;
      }
      window.TibyanNativeAndroid?.requestIgnoreBatteryOptimizations?.();
    } catch {
      // ignore
    }
  },

  scheduleNativeDelayedTestPush(delaySeconds: number, title: string, body: string): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (typeof window.TibyanNativeAndroid?.scheduleNativeDelayedTestPush === 'function') {
        window.TibyanNativeAndroid.scheduleNativeDelayedTestPush(
          Math.max(3, Math.min(60, Math.round(delaySeconds))),
          title,
          body
        );
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },

  getNativePushDiagnostics(): NativePushDiagnostics | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.TibyanNativeAndroid?.getNativePushDiagnostics?.();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<NativePushDiagnostics>;
      return {
        foregroundServiceRunning: Boolean(parsed.foregroundServiceRunning),
        fgsType: String(parsed.fgsType || (parsed.foregroundServiceRunning ? 'remoteMessaging' : 'none')),
        realtimeSocketConnected: Boolean(parsed.realtimeSocketConnected),
        lastWakeupAtMs: Number(parsed.lastWakeupAtMs || 0),
        isIgnoringBattery: Boolean(parsed.isIgnoringBattery),
        notificationsEnabled: Boolean(parsed.notificationsEnabled),
        canUseFullScreenIntent: parsed.canUseFullScreenIntent !== false,
        directBootReady: Boolean(parsed.directBootReady),
        lastBootRecoveryAtMs: Number(parsed.lastBootRecoveryAtMs || 0),
        firstSyncedAtMs: Number(parsed.firstSyncedAtMs || 0),
        hasUserContext: Boolean(parsed.hasUserContext),
        hasDevicePollToken: Boolean(parsed.hasDevicePollToken),
        devicePollTokenCount: Number(parsed.devicePollTokenCount || (parsed.hasDevicePollToken ? 1 : 0)),
        hasUserAccessToken: Boolean(parsed.hasUserAccessToken),
        lastPollAtMs: Number(parsed.lastPollAtMs || 0),
        lastPollOk: Boolean(parsed.lastPollOk),
        lastPollTier: String(parsed.lastPollTier || 'none'),
        lastPollStatusCode: Number(parsed.lastPollStatusCode || 0),
        lastPollError: String(parsed.lastPollError || ''),
      };
    } catch {
      return null;
    }
  },

  triggerNativeImmediatePoll(): void {
    if (typeof window === 'undefined') return;
    try {
      window.TibyanNativeAndroid?.triggerImmediatePoll?.();
    } catch {
      // ignore
    }
  },


  areNativeNotificationsEnabled(): boolean {
    if (typeof window === 'undefined') return true;
    try {
      if (typeof window.TibyanNativeAndroid?.areNotificationsEnabled === 'function') {
        return Boolean(window.TibyanNativeAndroid.areNotificationsEnabled());
      }
    } catch {
      // ignore
    }
    return true;
  },

  requestNativeNotificationPermission(): void {
    if (typeof window === 'undefined') return;
    try {
      window.TibyanNativeAndroid?.requestNotificationPermission?.();
    } catch {
      // ignore
    }
    if (this.isNativeAndroidApk()) {
      void LocalNotifications.requestPermissions().catch(() => {
        // ignore Capacitor fallback errors in non-Capacitor environments
      });
    }
  },

  /**
   * Triggers a native Android IMPORTANCE_HIGH + PRIORITY_MAX Heads-Up Pop-Up Banner
   * that drops down from the top of the screen with sound and vibration.
   */
  triggerNativeHeadsUp(notification: AppNotification): boolean {
    if (typeof window === 'undefined') return false;
    const title = notification.title || 'Tibyan Employee Hub';
    const body = notification.body || 'Anda memiliki notifikasi baru';
    const targetUrl = notification.action_url || '/';

    try {
      const soundVariant = resolveNotificationSoundVariant(notification);
      const androidChannelId = getAndroidNotificationChannelId(soundVariant);

      if (
        window.TibyanNativeAndroid &&
        (typeof window.TibyanNativeAndroid.showHeadsUpWithSound === 'function' ||
          typeof window.TibyanNativeAndroid.showHeadsUp === 'function')
      ) {
        if (window.TibyanNativeAndroid.areNotificationsEnabled?.() === false) {
          this.requestNativeNotificationPermission();
        }
        if (typeof window.TibyanNativeAndroid.showHeadsUpWithSound === 'function') {
          window.TibyanNativeAndroid.showHeadsUpWithSound(
            notification.id,
            title,
            body,
            targetUrl,
            soundVariant,
            notification.event_type || ''
          );
        } else {
          window.TibyanNativeAndroid.showHeadsUp(notification.id, title, body, targetUrl);
        }
        return true;
      }

      if (this.isNativeAndroidApk()) {
        const numericId = computeNotificationNumericId(notification.id || String(Date.now()));
        const shadeNumericId = numericId + 950_000_000;
        void LocalNotifications.createChannel?.({
          id: 'tibyan_shade_silent_v2',
          name: 'Notifikasi Riwayat (Tibyan Employee Hub)',
          description: 'Menyimpan notifikasi di laci tanpa pop-up berulang.',
          importance: 3,
          visibility: 1,
          vibration: false,
          lights: false,
        }).catch(() => {});

        void LocalNotifications.schedule({
          notifications: [
            {
              id: numericId,
              title,
              body,
              largeBody: body,
              channelId: androidChannelId,
              smallIcon: 'ic_stat_tibyan',
              isExactNotification: false,
              extra: {
                target_url: targetUrl,
                notification_id: notification.id,
              },
            },
          ],
        })
          .then(() => {
            setTimeout(() => {
              void LocalNotifications.getDeliveredNotifications?.()
                .then(async (delivered) => {
                  const stillDelivered =
                    delivered?.notifications?.some((n) => Number(n.id) === numericId) ?? false;
                  if (!stillDelivered) return;
                  await LocalNotifications.schedule({
                    notifications: [
                      {
                        id: shadeNumericId,
                        title,
                        body,
                        largeBody: body,
                        channelId: 'tibyan_shade_silent_v2',
                        smallIcon: 'ic_stat_tibyan',
                        isExactNotification: false,
                        extra: {
                          target_url: targetUrl,
                          notification_id: notification.id,
                        },
                      },
                    ],
                  });
                  await LocalNotifications.cancel?.({
                    notifications: [{ id: numericId }],
                  });
                })
                .catch(() => {});
            }, 2500);
          })
          .catch(() => {
            // ignore LocalNotifications errors in unsupported environments
          });
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },

  /**
   * Synchronizes prayer time coordinates, locale, and reminder toggles to native Android AlarmManager scheduler.
   */
  syncNativePrayerConfig(config: NativePrayerSyncConfig): void {
    if (typeof window === 'undefined') return;
    try {
      window.TibyanNativeAndroid?.syncPrayerConfig?.(JSON.stringify(config));
    } catch {
      // ignore bridge errors
    }
  },

  /**
   * Checks whether a notification ID has already been displayed/seen in the native Android APK layer.
   */
  isNativeNotificationSeen(notificationId: string): boolean {
    if (typeof window === 'undefined' || !notificationId) return false;
    try {
      return Boolean(window.TibyanNativeAndroid?.isNotificationSeen?.(notificationId));
    } catch {
      return false;
    }
  },

  /**
   * Marks a notification ID as already seen in the native Android SharedPreferences store
   * so the background service does not re-notify for it.
   */
  markNativeNotificationSeen(notificationId: string): void {
    if (typeof window === 'undefined' || !notificationId) return;
    try {
      window.TibyanNativeAndroid?.markNotificationSeen?.(notificationId);
    } catch {
      // ignore
    }
  },

  /**
   * Marks multiple notification IDs as seen natively in a single batch so re-opened APK sessions
   * silently update only the NotificationBell badge without re-popping OS banners.
   */
  markNativeNotificationsSeenBatch(notificationIds: string[]): void {
    if (typeof window === 'undefined' || !Array.isArray(notificationIds) || notificationIds.length === 0) {
      return;
    }
    const cleanIds = notificationIds.map((id) => String(id || '').trim()).filter(Boolean);
    if (cleanIds.length === 0) return;
    try {
      if (typeof window.TibyanNativeAndroid?.markNotificationsSeenBatch === 'function') {
        window.TibyanNativeAndroid.markNotificationsSeenBatch(JSON.stringify(cleanIds));
        return;
      }
      for (const id of cleanIds) {
        window.TibyanNativeAndroid?.markNotificationSeen?.(id);
      }
    } catch {
      // ignore
    }
  },

  /**
   * Opens the native Android App Notification Channel Settings screen
   */
  openNativeNotificationSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      window.TibyanNativeAndroid?.openNotificationSettings?.();
    } catch {
      // ignore
    }
  },

  /**
   * Saves a binary or UTF-8 document via Android FileProvider cache share sheet.
   * Returns true if native bridge handled it; false on normal web browser.
   */
  saveAndOpenNativeDocument(
    content: Uint8Array | string,
    fileName: string,
    mimeType: string
  ): boolean {
    if (typeof window === 'undefined') return false;
    const bridge = window.TibyanNativeAndroid;
    if (!bridge?.isNativeApk?.() || typeof bridge.saveAndOpenDocument !== 'function') {
      return false;
    }

    try {
      const bytes =
        content instanceof Uint8Array
          ? content
          : new TextEncoder().encode(content);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);
      return Boolean(bridge.saveAndOpenDocument(base64, fileName, mimeType));
    } catch {
      return false;
    }
  },

  /**
   * Reads installed APK versionCode/versionName from Android PackageManager via bridge.
   */
  getApkVersionInfo(): { isNative: boolean; versionCode: number; versionName: string } {
    if (typeof window === 'undefined') {
      return { isNative: false, versionCode: 0, versionName: '' };
    }
    const bridge = window.TibyanNativeAndroid;
    const isNative = Boolean(bridge?.isNativeApk?.());
    if (!isNative) {
      return { isNative: false, versionCode: 0, versionName: '' };
    }
    try {
      const versionCode = Number(bridge?.getInstalledApkVersionCode?.() ?? 0);
      const versionName = String(bridge?.getInstalledApkVersionName?.() ?? '');
      return { isNative: true, versionCode, versionName };
    } catch {
      return { isNative: true, versionCode: 0, versionName: '' };
    }
  },

  /**
   * Launches external system browser cleanly to download APK update (Play Protect compliant, zero REQUEST_INSTALL_PACKAGES).
   */
  openExternalApkUpdate(url: string): boolean {
    if (typeof window === 'undefined' || !url) return false;
    const bridge = window.TibyanNativeAndroid;
    if (bridge?.openExternalApkDownload) {
      try {
        return Boolean(bridge.openExternalApkDownload(url));
      } catch {
        // fallback below
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    return true;
  },

  /**
   * Checks whether device supports native Biometric / Screen-Lock verification inside APK.
   */
  canUseNativeBiometric(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const bridge = window.TibyanNativeAndroid;
      if (!bridge?.isNativeApk?.() || typeof bridge.canAuthenticateBiometric !== 'function') {
        return false;
      }
      return Boolean(bridge.canAuthenticateBiometric());
    } catch {
      return false;
    }
  },

  /**
   * Prompts native Android BiometricPrompt / device credential unlock and resolves with result.
   */
  authenticateWithNativeBiometric(
    title: string,
    subtitle: string
  ): Promise<{ authenticated: boolean; reason?: string }> {
    if (typeof window === 'undefined') {
      return Promise.resolve({ authenticated: false, reason: 'unavailable' });
    }
    const bridge = window.TibyanNativeAndroid;
    if (!bridge?.isNativeApk?.() || typeof bridge.authenticateBiometric !== 'function') {
      return Promise.resolve({ authenticated: false, reason: 'not_native' });
    }

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('tibyan:biometric-result', handleEvent as EventListener);
        window.clearTimeout(timer);
      };

      const finish = (res: { authenticated: boolean; reason?: string }) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      };

      const handleEvent = (ev: CustomEvent<{ authenticated?: boolean; reason?: string }>) => {
        finish({
          authenticated: Boolean(ev.detail?.authenticated),
          reason: ev.detail?.reason,
        });
      };

      const timer = window.setTimeout(() => {
        finish({ authenticated: false, reason: 'timeout' });
      }, 45_000);

      window.addEventListener('tibyan:biometric-result', handleEvent as EventListener);

      try {
        const started = bridge.authenticateBiometric?.(title, subtitle);
        if (!started) {
          finish({ authenticated: false, reason: 'launch_failed' });
        }
      } catch {
        finish({ authenticated: false, reason: 'bridge_error' });
      }
    });
  },
};
