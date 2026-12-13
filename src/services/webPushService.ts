// src/services/webPushService.ts
// Frontend Service for Web Push Subscription, VAPID key exchange, Server-side RPC sync, and Diagnostics

import { supabase, isSupabaseConfigured, hasAuthenticatedSupabaseSession } from '@/lib/supabase';
import { isDevProxyCircuitOpen } from '@/utils/devLocalNetworkGuard';
import { ensureServiceWorkerReady } from '@/utils/pwaRegistrar';
import { urlBase64ToUint8Array, getPushPermissionStatus } from '@/utils/notificationEngine';
import {
  detectPushPlatform,
  detectAndroidOem,
  isStandaloneDisplay,
  canUseWebPush,
} from '@/utils/pushPlatform';
import type { PushDiagnostics } from '@/types/notification';

const SERVER_PUSH_ENDPOINT_STORAGE_KEY = 'tibyan_server_push_active_v1';
const LAST_PUSH_RECEIVED_STORAGE_KEY = 'tibyan_last_push_received_at_v1';
const DEVICE_ROLES_STORAGE_KEY = 'tibyan_device_subscribed_roles_v1';
const DEVICE_PROFILE_ID_STORAGE_KEY = 'tibyan_web_push_profile_id_v1';

function syncStoredDeviceRoles(
  newRoles?: string[],
  profileId?: string | null,
  replaceExisting = false
): string[] {
  const roleSet = new Set<string>();
  const cleanProfileId = typeof profileId === 'string' && profileId.trim() ? profileId.trim() : null;
  let profileSwitched = false;

  if (typeof window !== 'undefined') {
    try {
      const prevProfileId = localStorage.getItem(DEVICE_PROFILE_ID_STORAGE_KEY);
      if (cleanProfileId && prevProfileId && prevProfileId !== cleanProfileId) {
        profileSwitched = true;
        localStorage.removeItem(DEVICE_ROLES_STORAGE_KEY);
      }
      if (cleanProfileId) {
        localStorage.setItem(DEVICE_PROFILE_ID_STORAGE_KEY, cleanProfileId);
      }

      if (!replaceExisting && !profileSwitched) {
        const raw = localStorage.getItem(DEVICE_ROLES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed.forEach((r) => {
              if (typeof r === 'string' && r.trim()) roleSet.add(r.trim());
            });
          }
        }
      }
    } catch {
      // ignore
    }
  }
  if (Array.isArray(newRoles)) {
    newRoles.forEach((r) => {
      if (typeof r === 'string' && r.trim()) roleSet.add(r.trim());
    });
  }
  const resolved = Array.from(roleSet);
  if (typeof window !== 'undefined') {
    try {
      if (resolved.length > 0) {
        localStorage.setItem(DEVICE_ROLES_STORAGE_KEY, JSON.stringify(resolved));
      } else if (replaceExisting || profileSwitched) {
        localStorage.removeItem(DEVICE_ROLES_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }
  return resolved;
}

export interface ServiceWorkerActiveUserPayload {
  profileId?: string | null;
  aliases: string[];
  roleCodes: string[];
  institutionId?: string | null;
  divisionId?: string | null;
  unitId?: string | null;
  positionId?: string | null;
  vapidPublicKey?: string | null;
}

async function postMessageToServiceWorkers(message: Record<string, unknown>): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(message);
    }
    const reg = await Promise.race([
      navigator.serviceWorker.ready.catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (reg?.active && reg.active !== navigator.serviceWorker.controller) {
      reg.active.postMessage(message);
    }
  } catch {
    // Non-blocking fallback
  }
}

export interface WebPushSyncOptions {
  profileId?: string | null;
  roleCodes?: string[];
  institutionId?: string | null;
  email?: string;
}

export interface WebPushSubscribeResult {
  ok: boolean;
  reason?: 'unsupported' | 'permission_denied' | 'missing_vapid_key' | 'sw_not_ready' | 'server_rejected' | 'subscribe_failed';
  endpoint?: string;
  errorMessage?: string;
}

/**
 * Checks if two ArrayBuffer / Uint8Array keys match
 */
function isSameKey(buffer: ArrayBuffer | null, keyBytes: Uint8Array): boolean {
  if (!buffer) return false;
  const existingBytes = new Uint8Array(buffer);
  if (existingBytes.length !== keyBytes.length) return false;
  for (let i = 0; i < existingBytes.length; i++) {
    if (existingBytes[i] !== keyBytes[i]) return false;
  }
  return true;
}

async function upsertPushSubscriptionWithFallback(params: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  platform: string;
  profileId: string | null;
  roleCodes: string[];
  institutionId: string | null;
}): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: null };

  const fullPayload = {
    p_endpoint: params.endpoint,
    p_p256dh: params.p256dh,
    p_auth: params.auth,
    p_user_agent: params.userAgent,
    p_platform: params.platform,
    p_profile_id: params.profileId,
    p_role_codes: params.roleCodes,
    p_institution_id: params.institutionId,
  };

  let res = await supabase.rpc('upsert_my_push_subscription', fullPayload);

  // Never retry with p_profile_id: null on FORBIDDEN_SCOPE — doing so would hijack the push
  // subscription endpoint onto a stale previous user's JWT.

  // Fallback to legacy 6-arg signature if DB function was not yet migrated
  if (res.error && res.error.message.includes('parameters')) {
    res = await supabase.rpc('upsert_my_push_subscription', {
      p_endpoint: params.endpoint,
      p_p256dh: params.p256dh,
      p_auth: params.auth,
      p_user_agent: params.userAgent,
      p_platform: params.platform,
      p_profile_id: params.profileId,
    });
  }

  return { error: res.error };
}

export const DEFAULT_VAPID_PUBLIC_KEY =
  'BDD988HJffiAJ0S_k894ZHg22VNHDDDJxirqaAsWHVGQ5qcoIm3kdf9KzVAQa_2pEcO2WnIJqG0BckOeOveudvc';

export const webPushService = {
  /**
   * Synchronizes subscribed role codes scoped strictly to the active profile ID
   * (resets stored roles whenever switching to a different account)
   */
  mergeDeviceRoles(newRoles?: string[], profileId?: string | null): string[] {
    return syncStoredDeviceRoles(newRoles, profileId, false);
  },

  /**
   * Replaces device subscribed role codes strictly with the active user's own roles
   */
  setDeviceRoles(newRoles?: string[], profileId?: string | null): string[] {
    return syncStoredDeviceRoles(newRoles, profileId, true);
  },

  /**
   * Shares the active user's notification aliases/roles with the active PWA Service Worker
   * so cross-account Web Push notifications are dropped before display
   */
  async syncActiveUserWithServiceWorker(context: ServiceWorkerActiveUserPayload): Promise<void> {
    await postMessageToServiceWorkers({
      type: 'TIBYAN_SYNC_ACTIVE_USER',
      payload: {
        profileId: context.profileId || null,
        aliases: Array.from(new Set(context.aliases.map((a) => a.trim().toLowerCase()).filter(Boolean))),
        roleCodes: Array.from(new Set(context.roleCodes.map((r) => r.trim().toLowerCase()).filter(Boolean))),
        institutionId: context.institutionId || null,
        divisionId: context.divisionId || null,
        unitId: context.unitId || null,
        positionId: context.positionId || null,
        vapidPublicKey: context.vapidPublicKey || this.getVapidPublicKey(),
      },
    });
  },

  /**
   * Clears the active user context in the Service Worker on logout
   */
  async clearActiveUserInServiceWorker(): Promise<void> {
    await postMessageToServiceWorkers({ type: 'TIBYAN_CLEAR_ACTIVE_USER' });
  },

  /**
   * Checks if VAPID Public Key is configured (via environment or official fallback)
   */
  isConfigured(): boolean {
    return Boolean(this.getVapidPublicKey());
  },

  /**
   * Retrieves configured VAPID Public Key string
   * Supports VITE_VAPID_PUBLIC_KEY, VITEVAPIDPUBLICKEY, or the official production default key
   */
  getVapidPublicKey(): string {
    const fromEnv =
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_VAPID_PUBLIC_KEY : undefined) ||
      (typeof import.meta !== 'undefined' ? (import.meta.env as Record<string, string | undefined>)?.VITEVAPIDPUBLICKEY : undefined);
    return (fromEnv || DEFAULT_VAPID_PUBLIC_KEY).trim();
  },

  /**
   * Subscribes the current device to Web Push using standard PushManager and registers it via RPC
   */
  async subscribeCurrentDevice(target?: string | WebPushSyncOptions): Promise<WebPushSubscribeResult> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return { ok: false, reason: 'unsupported' };
    }

    if (!canUseWebPush()) {
      return { ok: false, reason: 'unsupported' };
    }

    const permission = getPushPermissionStatus();
    if (permission !== 'granted') {
      return { ok: false, reason: 'permission_denied' };
    }

    const rawVapidKey = this.getVapidPublicKey();
    if (!rawVapidKey) {
      return { ok: false, reason: 'missing_vapid_key' };
    }

    const rawProfileId = typeof target === 'string' ? target : target?.profileId;
    const profileId =
      rawProfileId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawProfileId)
        ? rawProfileId
        : null;
    const incomingRoles = typeof target === 'object' && target?.roleCodes ? target.roleCodes : [];
    const roleCodes = syncStoredDeviceRoles(
      incomingRoles,
      profileId || rawProfileId,
      Boolean(profileId && incomingRoles.length > 0)
    );
    const institutionId = typeof target === 'object' ? target?.institutionId : undefined;

    try {
      const reg = await ensureServiceWorkerReady(8000);
      if (!reg || !('pushManager' in reg)) {
        return { ok: false, reason: 'sw_not_ready' };
      }

      const vapidKeyBytes = urlBase64ToUint8Array(rawVapidKey);

      // Check existing subscription
      let sub = await reg.pushManager.getSubscription();

      // If existing subscription uses a different VAPID applicationServerKey, unsubscribe and recreate
      if (sub && sub.options?.applicationServerKey) {
        if (!isSameKey(sub.options.applicationServerKey, vapidKeyBytes)) {
          await sub.unsubscribe().catch(() => {});
          sub = null;
        }
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyBytes as unknown as BufferSource,
        });
      }

      const json = sub.toJSON();
      const endpoint = json.endpoint || sub.endpoint;
      const p256dh = json.keys?.p256dh || '';
      const auth = json.keys?.auth || '';

      if (!endpoint) {
        return { ok: false, reason: 'subscribe_failed', errorMessage: 'Endpoint is empty' };
      }

      // Upsert subscription to Supabase via server-side profile and role bound RPC
      if (
        isSupabaseConfigured() &&
        supabase &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        !isDevProxyCircuitOpen() &&
        (await hasAuthenticatedSupabaseSession())
      ) {
        const { error: rpcError } = await upsertPushSubscriptionWithFallback({
          endpoint,
          p256dh,
          auth,
          userAgent: navigator.userAgent || 'Tibyan Employee Hub PWA',
          platform: detectPushPlatform(),
          profileId: profileId || null,
          roleCodes,
          institutionId: institutionId || null,
        });

        if (rpcError) {
          console.warn('[webPushService] RPC upsert_my_push_subscription warning:', rpcError.message);
          return { ok: false, reason: 'server_rejected', errorMessage: rpcError.message };
        }
      }

      localStorage.setItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY, endpoint);
      return { ok: true, endpoint };
    } catch (err: unknown) {
      const message = String((err as { message?: string })?.message || err);
      console.warn('[webPushService] PushManager subscribe error:', message);
      return { ok: false, reason: 'subscribe_failed', errorMessage: message };
    }
  },

  /**
   * Re-syncs existing push subscription when user returns, switches accounts, or logs in
   * If permission is already granted but device subscription is missing, automatically subscribes!
   */
  async resyncOnAppStart(target?: string | WebPushSyncOptions): Promise<void> {
    if (typeof window === 'undefined' || !this.isConfigured()) return;
    if (getPushPermissionStatus() !== 'granted') return;

    const rawProfileId = typeof target === 'string' ? target : target?.profileId;
    const profileId =
      rawProfileId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawProfileId)
        ? rawProfileId
        : null;
    const incomingRoles = typeof target === 'object' && target?.roleCodes ? target.roleCodes : [];
    const roleCodes = syncStoredDeviceRoles(
      incomingRoles,
      profileId || rawProfileId,
      Boolean(profileId && incomingRoles.length > 0)
    );
    const institutionId = typeof target === 'object' ? target?.institutionId : undefined;

    try {
      const reg = await ensureServiceWorkerReady(4000);
      if (!reg || !('pushManager' in reg)) return;

      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        // Permission was already granted by user, but device subscription was not yet registered
        // Automatically complete registration now!
        await this.subscribeCurrentDevice(target);
        return;
      }

      const json = sub.toJSON();
      if (!json.endpoint) return;

      if (
        isSupabaseConfigured() &&
        supabase &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        !isDevProxyCircuitOpen() &&
        (await hasAuthenticatedSupabaseSession())
      ) {
        try {
          await upsertPushSubscriptionWithFallback({
            endpoint: json.endpoint,
            p256dh: json.keys?.p256dh || '',
            auth: json.keys?.auth || '',
            userAgent: navigator.userAgent || 'Tibyan Employee Hub PWA',
            platform: detectPushPlatform(),
            profileId: profileId || null,
            roleCodes,
            institutionId: institutionId || null,
          });
        } catch {
          // ignore
        }
      }

      localStorage.setItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY, json.endpoint);
    } catch {
      // Non-blocking
    }
  },

  /**
   * Deactivates current device push subscription on user logout and wipes active role/user state
   */
  async deactivateOnLogout(): Promise<void> {
    if (typeof window === 'undefined') return;
    const endpoint = localStorage.getItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY);

    try {
      await this.clearActiveUserInServiceWorker();
      if (
        endpoint &&
        isSupabaseConfigured() &&
        supabase &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        !isDevProxyCircuitOpen() &&
        (await hasAuthenticatedSupabaseSession())
      ) {
        try {
          const { error: rpcErr } = await supabase.rpc('deactivate_my_push_subscription', {
            p_endpoint: endpoint,
          });
          if (rpcErr) {
            await supabase
              .from('push_subscriptions')
              .update({ is_active: false })
              .eq('endpoint', endpoint);
          }
        } catch {
          // ignore
        }
      }
    } finally {
      localStorage.removeItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY);
      localStorage.removeItem(DEVICE_ROLES_STORAGE_KEY);
      localStorage.removeItem(DEVICE_PROFILE_ID_STORAGE_KEY);
    }
  },

  /**
   * Checks if this device currently has an active server-side push registration
   */
  isServerPushActiveOnDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(localStorage.getItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY));
  },

  /**
   * Records receipt of a push notification on this device
   */
  recordPushReceived(timestamp = new Date().toISOString()): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(LAST_PUSH_RECEIVED_STORAGE_KEY, timestamp);
    } catch {
      // ignore
    }
  },

  /**
   * Sends a test push notification from Supabase Edge Function to caller device
   */
  async sendServerTest(
    delaySeconds = 10,
    options?: { includeNativeNotification?: boolean }
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    if (!isSupabaseConfigured() || !supabase) {
      return { ok: false, error: 'Supabase client is not configured' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('push-test', {
        body: {
          delaySeconds,
          includeNativeNotification: options?.includeNativeNotification !== false,
        },
      });

      if (error) {
        return { ok: false, error: error.message };
      }

      return {
        ok: true,
        message: data?.message || `Uji push berhasil dikirim dengan jeda ${delaySeconds} detik.`,
      };
    } catch (err: unknown) {
      return { ok: false, error: String((err as { message?: string })?.message || err) };
    }
  },

  /**
   * Aggregates comprehensive diagnostics for UI panel
   */
  async getDiagnostics(): Promise<PushDiagnostics> {
    const nativeBridge =
      typeof window !== 'undefined'
        ? (
            window as unknown as {
              TibyanNativeAndroid?: {
                isNativeApk?: () => boolean;
                getNativePushDiagnostics?: () => string;
              };
            }
          ).TibyanNativeAndroid
        : undefined;
    const isNativeApk = Boolean(nativeBridge?.isNativeApk?.());
    let hasNativeToken = false;
    let hasNativeSessionAuth = false;
    if (isNativeApk && typeof nativeBridge?.getNativePushDiagnostics === 'function') {
      try {
        const parsed = JSON.parse(nativeBridge.getNativePushDiagnostics() || '{}') as {
          hasDevicePollToken?: boolean;
          hasUserAccessToken?: boolean;
        };
        hasNativeToken = Boolean(parsed.hasDevicePollToken);
        hasNativeSessionAuth = Boolean(parsed.hasUserAccessToken);
      } catch {
        hasNativeToken = false;
        hasNativeSessionAuth = false;
      }
    }

    const isSupported =
      isNativeApk ||
      (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window);
    const permission = getPushPermissionStatus();
    const isStandalone = isStandaloneDisplay() || isNativeApk;
    const platform = detectPushPlatform();
    const oem = platform === 'android' ? detectAndroidOem() : undefined;
    const hasVapid = this.isConfigured();

    let hasSW = false;
    let endpointSnippet: string | undefined;

    if (!isNativeApk && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
      try {
        const reg = await ensureServiceWorkerReady(2000);
        hasSW = Boolean(reg);
        if (reg && 'pushManager' in reg) {
          const sub = await reg.pushManager.getSubscription();
          if (sub?.endpoint) {
            endpointSnippet = `${sub.endpoint.slice(0, 30)}...${sub.endpoint.slice(-8)}`;
          }
        }
      } catch {
        // ignore
      }
    }

    const storedEndpoint = typeof window !== 'undefined' ? localStorage.getItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY) : null;
    const isSubscribedOnServer = Boolean(storedEndpoint || hasNativeToken || hasNativeSessionAuth);
    const lastPushReceivedAt = typeof window !== 'undefined' ? localStorage.getItem(LAST_PUSH_RECEIVED_STORAGE_KEY) : null;

    return {
      isPushSupported: isSupported,
      hasServiceWorker: hasSW || isNativeApk,
      permissionStatus: permission,
      isStandalone,
      platform,
      oemBrand: oem,
      hasVapidConfigured: hasVapid,
      isSubscribedOnServer,
      endpointSnippet:
        endpointSnippet ||
        (storedEndpoint
          ? `${storedEndpoint.slice(0, 25)}...`
          : hasNativeToken
            ? 'android-apk://native-device-token'
            : undefined),
      lastPushReceivedAt,
    };
  },
};
