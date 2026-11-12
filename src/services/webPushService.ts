// src/services/webPushService.ts
// Frontend Service for Web Push Subscription, VAPID key exchange, Server-side RPC sync, and Diagnostics

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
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

function mergeDeviceRoles(newRoles?: string[]): string[] {
  const roleSet = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(DEVICE_ROLES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((r) => {
            if (typeof r === 'string' && r.trim()) roleSet.add(r.trim());
          });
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
  const merged = Array.from(roleSet);
  if (typeof window !== 'undefined' && merged.length > 0) {
    try {
      localStorage.setItem(DEVICE_ROLES_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }
  return merged;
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

export const DEFAULT_VAPID_PUBLIC_KEY =
  'BDD988HJffiAJ0S_k894ZHg22VNHDDDJxirqaAsWHVGQ5qcoIm3kdf9KzVAQa_2pEcO2WnIJqG0BckOeOveudvc';

export const webPushService = {
  /**
   * Accumulates and persists subscribed role codes on this device
   */
  mergeDeviceRoles(newRoles?: string[]): string[] {
    return mergeDeviceRoles(newRoles);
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
    const roleCodes = mergeDeviceRoles(
      typeof target === 'object' && target?.roleCodes ? target.roleCodes : []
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
      if (isSupabaseConfigured() && supabase) {
        const payload = {
          p_endpoint: endpoint,
          p_p256dh: p256dh,
          p_auth: auth,
          p_user_agent: navigator.userAgent || 'Tibyan Hub PWA',
          p_platform: detectPushPlatform(),
          p_profile_id: profileId || null,
          p_role_codes: roleCodes,
          p_institution_id: institutionId || null,
        };

        let rpcError = null;
        const res = await supabase.rpc('upsert_my_push_subscription', payload);
        rpcError = res.error;

        // Fallback to legacy 6-arg signature if DB function was not yet migrated
        if (rpcError && rpcError.message.includes('parameters')) {
          const legacyRes = await supabase.rpc('upsert_my_push_subscription', {
            p_endpoint: endpoint,
            p_p256dh: p256dh,
            p_auth: auth,
            p_user_agent: navigator.userAgent || 'Tibyan Hub PWA',
            p_platform: detectPushPlatform(),
            p_profile_id: profileId || null,
          });
          rpcError = legacyRes.error;
        }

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
    const roleCodes = mergeDeviceRoles(
      typeof target === 'object' && target?.roleCodes ? target.roleCodes : []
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

      if (isSupabaseConfigured() && supabase) {
        try {
          const res = await supabase.rpc('upsert_my_push_subscription', {
            p_endpoint: json.endpoint,
            p_p256dh: json.keys?.p256dh || '',
            p_auth: json.keys?.auth || '',
            p_user_agent: navigator.userAgent || 'Tibyan Hub PWA',
            p_platform: detectPushPlatform(),
            p_profile_id: profileId || null,
            p_role_codes: roleCodes,
            p_institution_id: institutionId || null,
          });

          if (res.error && res.error.message.includes('parameters')) {
            await supabase.rpc('upsert_my_push_subscription', {
              p_endpoint: json.endpoint,
              p_p256dh: json.keys?.p256dh || '',
              p_auth: json.keys?.auth || '',
              p_user_agent: navigator.userAgent || 'Tibyan Hub PWA',
              p_platform: detectPushPlatform(),
              p_profile_id: profileId || null,
            });
          }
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
   * Deactivates current device push subscription on user logout
   */
  async deactivateOnLogout(): Promise<void> {
    if (typeof window === 'undefined') return;
    const endpoint = localStorage.getItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY);
    if (!endpoint) return;

    try {
      if (isSupabaseConfigured() && supabase) {
        try {
          await supabase
            .from('push_subscriptions')
            .update({ is_active: false })
            .eq('endpoint', endpoint);
        } catch {
          // ignore
        }
      }
    } finally {
      localStorage.removeItem(SERVER_PUSH_ENDPOINT_STORAGE_KEY);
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
    delaySeconds = 10
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    if (!isSupabaseConfigured() || !supabase) {
      return { ok: false, error: 'Supabase client is not configured' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('push-test', {
        body: { delaySeconds },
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
    const isSupported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
    const permission = getPushPermissionStatus();
    const isStandalone = isStandaloneDisplay();
    const platform = detectPushPlatform();
    const oem = platform === 'android' ? detectAndroidOem() : undefined;
    const hasVapid = this.isConfigured();

    let hasSW = false;
    let endpointSnippet: string | undefined;

    if (isSupported) {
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
    const isSubscribedOnServer = Boolean(storedEndpoint);
    const lastPushReceivedAt = typeof window !== 'undefined' ? localStorage.getItem(LAST_PUSH_RECEIVED_STORAGE_KEY) : null;

    return {
      isPushSupported: isSupported,
      hasServiceWorker: hasSW,
      permissionStatus: permission,
      isStandalone,
      platform,
      oemBrand: oem,
      hasVapidConfigured: hasVapid,
      isSubscribedOnServer,
      endpointSnippet: endpointSnippet || (storedEndpoint ? `${storedEndpoint.slice(0, 25)}...` : undefined),
      lastPushReceivedAt,
    };
  },
};
