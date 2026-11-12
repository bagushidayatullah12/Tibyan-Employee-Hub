// src/services/capacitorPushBridge.ts
// Native Android APK Bridge for High-Importance Heads-Up Pop-Up Banners & Background Push Service

import { AppNotification } from '@/types/notification';
import { extractEmployeeSequenceNumber } from '@/utils/notificationEngine';
import { isValidUuid } from '@/utils/uuid';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { webPushService } from './webPushService';

export interface TibyanNativeAndroidBridge {
  showHeadsUp: (id: string, title: string, body: string, url: string) => void;
  syncUserContext: (jsonContext: string) => void;
  clearUserContext?: () => void;
  markNotificationSeen: (id: string) => void;
  openNotificationSettings: () => void;
  isIgnoringBatteryOptimizations?: () => boolean;
  requestIgnoreBatteryOptimizations?: () => void;
  isNativeApk: () => boolean;
  getStatusBarHeightDp?: () => number;
  getNavigationBarHeightDp?: () => number;
  setStatusBarTheme?: (isDark: boolean) => void;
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
  employeeId?: string | null;
  employeeCode?: string | null;
  institutionId?: string | null;
  roleCodes?: string[];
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

    if (seq === 95) {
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
  async ensureDevicePollToken(profileId?: string | null): Promise<string | null> {
    if (typeof window === 'undefined' || !profileId || !isValidUuid(profileId)) return null;
    const tokens = readDeviceTokens();
    if (tokens[profileId]) return tokens[profileId];
    if (!isSupabaseConfigured() || import.meta.env?.MODE === 'test') return null;
    try {
      const { data, error } = await supabase.rpc('register_native_push_device', {
        p_device_label: 'android-apk',
        p_profile_id: profileId,
      });
      if (error || typeof data !== 'string' || !/^[0-9a-f]{64}$/i.test(data)) return null;
      tokens[profileId] = data;
      writeDeviceTokens(tokens);
      return data;
    } catch {
      return null;
    }
  },

  /**
   * Synchronizes the active user's profile, employee aliases, merged device roles, and Supabase
   * credentials to the native Android background service (SharedPreferences -> TibyanPushService).
   */
  async syncNativeUserContext(context: NativeUserPushContext): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if (!window.TibyanNativeAndroid?.syncUserContext) return;

      const mergedRoles = webPushService.mergeDeviceRoles(context.roleCodes || []);
      const employeeAliases = buildEmployeeAliases(
        context.userId,
        context.profileId,
        context.employeeId,
        context.employeeCode
      );

      const supabaseUrl =
        (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
        'https://bijibaewmhlbnzgnyuoe.supabase.co';
      const supabaseAnonKey =
        (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || '';

      const buildPayload = () => ({
        userId: context.userId || context.profileId || '',
        profileId: context.profileId || context.userId || '',
        employeeId: context.employeeId || '',
        institutionId: context.institutionId || '',
        roleCodes: mergedRoles,
        employeeAliases,
        devicePollTokens: Object.values(readDeviceTokens()),
        supabaseUrl,
        supabaseAnonKey,
        syncedAt: Date.now(),
      });

      // Immediately persist context synchronously before any async RPC call
      window.TibyanNativeAndroid.syncUserContext(JSON.stringify(buildPayload()));

      const token = await this.ensureDevicePollToken(context.profileId || context.userId);
      if (token && window.TibyanNativeAndroid?.syncUserContext) {
        window.TibyanNativeAndroid.syncUserContext(JSON.stringify(buildPayload()));
      }
    } catch {
      // ignore bridge errors
    }
  },

  /**
   * Logout: revokes this profile's device token on the server (best effort), forgets it locally,
   * and tells the native layer to stop the background service when no tokens remain.
   */
  async clearNativeUserContext(profileId?: string | null): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const tokens = readDeviceTokens();
      const token = profileId ? tokens[profileId] : undefined;
      if (token) {
        delete tokens[profileId as string];
        writeDeviceTokens(tokens);
        if (isSupabaseConfigured() && import.meta.env?.MODE !== 'test') {
          await supabase.rpc('revoke_native_push_device', { p_token: token }).then(
            () => undefined,
            () => undefined
          );
        }
      }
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

  requestIgnoreBatteryOptimizations(): void {
    try {
      window.TibyanNativeAndroid?.requestIgnoreBatteryOptimizations?.();
    } catch {
      // ignore
    }
  },


  /**
   * Triggers a native Android IMPORTANCE_HIGH + PRIORITY_MAX Heads-Up Pop-Up Banner
   * that drops down from the top of the screen with sound and vibration.
   */
  triggerNativeHeadsUp(notification: AppNotification): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (window.TibyanNativeAndroid && typeof window.TibyanNativeAndroid.showHeadsUp === 'function') {
        window.TibyanNativeAndroid.showHeadsUp(
          notification.id,
          notification.title || 'Tibyan Employee Hub',
          notification.body || 'Anda memiliki notifikasi baru',
          notification.action_url || '/'
        );
        return true;
      }
    } catch {
      // ignore
    }
    return false;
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
};
