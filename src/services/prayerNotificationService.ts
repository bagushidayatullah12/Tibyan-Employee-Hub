// src/services/prayerNotificationService.ts
// Cross-role, offline-capable push notification orchestrator for the 5 obligatory prayer times
// (Subuh, Dzuhur, Ashar, Maghrib, Isya) across Web/PWA & Native Android APK.

import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { notificationService } from './notificationService';
import { capacitorPushBridge, type NativePrayerSyncConfig } from './capacitorPushBridge';
import { startBackgroundTicker } from '@/utils/backgroundPushWorker';
import { getDailyPrayerSchedule, type PrayerCoordinates } from '@/utils/prayerTimes';
import type { NotificationRecipientContext } from '@/types/notification';
import {
  buildPrayerNotificationContent,
  findDueObligatoryPrayers,
  getNextPrayerAlarmTarget,
  getSentPrayerNotificationIds,
  loadPrayerPushPrefs,
  markPrayerNotificationSent,
  type DuePrayerMatch,
  type ObligatoryPrayerId,
} from '@/utils/prayerNotificationEngine';

const MAX_SETTIMEOUT_MS = 2_147_483_000;
const TICKER_INTERVAL_MS = 15_000;

export interface CheckPrayerNotificationOptions {
  now?: Date;
  recipient?: NotificationRecipientContext;
  locale?: 'id' | 'ar';
  locationNameId?: string;
  locationNameAr?: string;
  timezoneLabel?: string;
  coords?: PrayerCoordinates;
  graceWindowMinutes?: number;
}

export function buildNativePrayerSyncConfig(): NativePrayerSyncConfig {
  const loc = usePrayerLocationStore.getState();
  const locale = useUIStore.getState().locale;
  const prefs = loadPrayerPushPrefs();

  return {
    enabled: prefs.enabled,
    latitude: loc.latitude,
    longitude: loc.longitude,
    timezoneOffset: loc.timezoneOffset,
    timezoneLabel: loc.timezoneLabel,
    locationNameId: loc.displayNameId,
    locationNameAr: loc.displayNameAr,
    locale,
    prayers: { ...prefs.prayers },
  };
}

export const prayerNotificationService = {
  /**
   * Synchronizes prayer coordinates & notification toggles with the native Android APK scheduler.
   */
  syncNativePrayerBridge(): void {
    if (typeof window === 'undefined') return;
    try {
      const config = buildNativePrayerSyncConfig();
      capacitorPushBridge.syncNativePrayerConfig(config);

      const authState = useAuthStore.getState();
      if (authState.isAuthenticated || authState.profile?.id) {
        const effectiveRoles =
          authState.assignedRoles && authState.assignedRoles.length > 0
            ? authState.assignedRoles
            : authState.roles || [];
        const roleCodes = effectiveRoles.map((r) => r.role_code).filter(Boolean);
        if (roleCodes.length === 0 && authState.activeRoleCode) {
          roleCodes.push(authState.activeRoleCode);
        }
        void capacitorPushBridge.syncNativeUserContext({
          userId: authState.profile?.id || authState.profile?.auth_user_id,
          profileId: authState.profile?.id,
          authUserId: authState.profile?.auth_user_id,
          email: authState.profile?.email,
          employeeId: authState.profile?.employee_id || null,
          institutionId: authState.activeInstitution?.id || authState.profile?.institution_id || null,
          roleCodes,
          prayerSettings: config,
        });
      }
    } catch {
      // ignore non-native bridge errors
    }
  },

  /**
   * Checks current time against the 5 daily obligatory prayer times and dispatches
   * OS push + in-app Notification Bell entry for ANY authenticated user regardless of role.
   */
  async checkAndDispatchPrayerNotifications(
    options?: CheckPrayerNotificationOptions
  ): Promise<DuePrayerMatch[]> {
    const authState = useAuthStore.getState();
    const isActiveUser =
      Boolean(options?.recipient) ||
      authState.isAuthenticated ||
      Boolean(authState.profile?.id);

    if (!isActiveUser) {
      return [];
    }

    const now = options?.now || new Date();
    const prefs = loadPrayerPushPrefs();
    if (!prefs.enabled) {
      return [];
    }

    const locState = usePrayerLocationStore.getState();
    const coords = options?.coords || locState.getActiveCoordinates();
    const locale = options?.locale || useUIStore.getState().locale;
    const timezoneLabel = options?.timezoneLabel || locState.timezoneLabel || 'WIB';
    const locationName =
      locale === 'ar'
        ? options?.locationNameAr || locState.displayNameAr
        : options?.locationNameId || locState.displayNameId;

    const sentIds = getSentPrayerNotificationIds();
    const dueMatches = findDueObligatoryPrayers(now, coords, {
      graceWindowMinutes: options?.graceWindowMinutes,
      prefs,
      sentIds,
    });

    if (dueMatches.length === 0) {
      return [];
    }

    const dispatched: DuePrayerMatch[] = [];
    const recipient = options?.recipient;
    const employeeId = recipient?.employeeId || authState.profile?.employee_id || undefined;
    const institutionId =
      recipient?.institutionId ||
      authState.activeInstitution?.id ||
      authState.profile?.institution_id ||
      undefined;

    for (const match of dueMatches) {
      // Check native Android seen registry so an already-fired AlarmManager heads-up isn't repeated
      if (capacitorPushBridge.isNativeNotificationSeen(match.notificationId)) {
        markPrayerNotificationSent(match.notificationId);
        continue;
      }

      // Mark before async dispatch to prevent concurrent timer race duplicates
      markPrayerNotificationSent(match.notificationId);

      const content = buildPrayerNotificationContent(match.prayer, {
        locale,
        locationName,
        timezoneLabel,
        date: now,
      });

      const res = await notificationService.dispatchNotification({
        recipient_id: 'broadcast-target',
        target_scope: 'broadcast',
        employee_id: employeeId,
        institution_id: institutionId,
        event_type: 'prayer.time_entered',
        title: content.title,
        body: content.body,
        priority: 'high',
        entity_type: 'prayer_times',
        entity_id: `${match.prayer.id}:${match.dateKey}`,
        deduplication_key: content.dedupKey,
        action_url: '/',
        channel: 'both',
        customId: content.notificationId,
        skipCloudSync: true,
        allowHiddenLocalDispatch: true,
      });

      if (res.dispatched) {
        dispatched.push(match);
      }
    }

    return dispatched;
  },

  /**
   * Dispatches an immediate sample obligatory prayer OS push notification so any role
   * can verify pop-up sound, lockscreen alert, and localization on their device.
   */
  async sendTestPrayerNotification(prayerId: ObligatoryPrayerId = 'dzuhur'): Promise<boolean> {
    const authState = useAuthStore.getState();
    const locState = usePrayerLocationStore.getState();
    const locale = useUIStore.getState().locale;
    const isAr = locale === 'ar';
    const now = new Date();
    const schedule = getDailyPrayerSchedule(now, locState.getActiveCoordinates());
    const target =
      schedule.mainPrayers.find((p) => p.id === prayerId) ||
      schedule.mainPrayers.find((p) => p.isObligatory)!;

    const locationName = isAr ? locState.displayNameAr : locState.displayNameId;
    const prayerLabel = isAr ? target.labelAr : target.labelId;
    const title = isAr
      ? `اختبار تنبيه صلاة ${prayerLabel} (${target.time})`
      : `Uji Notifikasi Sholat ${prayerLabel} (${target.time} ${locState.timezoneLabel})`;
    const body = isAr
      ? `تنبيه دخول وقت صلاة ${prayerLabel} نشط لجميع الحسابات حسب توقيت ${locationName}.`
      : `Pengingat waktu sholat fardhu ${prayerLabel} aktif untuk akun Anda (${locationName}).`;

    if (capacitorPushBridge.isNativeAndroidApk()) {
      capacitorPushBridge.requestNativeNotificationPermission();
      this.syncNativePrayerBridge();
    }

    return notificationService.triggerOsNotification(
      {
        id: `test-prayer-${prayerId}-${Date.now()}`,
        recipient_id: authState.profile?.id || 'user-current',
        event_type: 'prayer.time_entered',
        title,
        body,
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        action_url: '/',
        created_at: now.toISOString(),
      },
      { force: true, allowHiddenLocalDispatch: true }
    );
  },

  /**
   * Starts global background monitoring (unthrottled Web Worker ticker + precision next-prayer timer
   * + native Android alarm sync) across all roles and portals.
   */
  startScheduler(): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    let stopped = false;
    let nextAlarmTimer: ReturnType<typeof setTimeout> | null = null;

    const armNextTimeout = () => {
      if (nextAlarmTimer !== null) {
        clearTimeout(nextAlarmTimer);
        nextAlarmTimer = null;
      }
      if (stopped) return;

      const authState = useAuthStore.getState();
      if (!authState.isAuthenticated && !authState.profile?.id) return;

      const prefs = loadPrayerPushPrefs();
      if (!prefs.enabled) return;

      const coords = usePrayerLocationStore.getState().getActiveCoordinates();
      const target = getNextPrayerAlarmTarget(new Date(), coords, prefs);
      if (!target) return;

      const clampedDelay = Math.min(Math.max(1000, target.delayMs + 300), MAX_SETTIMEOUT_MS);
      nextAlarmTimer = setTimeout(() => {
        if (stopped) return;
        void runCycle();
      }, clampedDelay);
    };

    const runCycle = async () => {
      if (stopped) return;
      try {
        await this.checkAndDispatchPrayerNotifications();
      } catch {
        // ignore cycle errors to keep scheduler alive
      } finally {
        armNextTimeout();
      }
    };

    // Initial check & native alarm sync
    this.syncNativePrayerBridge();
    void runCycle();

    const ticker = startBackgroundTicker(() => {
      void this.checkAndDispatchPrayerNotifications();
    }, TICKER_INTERVAL_MS);

    const handleWakeup = () => {
      void runCycle();
    };

    const handlePrefsOrConfigChange = () => {
      this.syncNativePrayerBridge();
      armNextTimeout();
    };

    window.addEventListener('tibyan:prayer-push-prefs-changed', handlePrefsOrConfigChange);
    window.addEventListener('focus', handleWakeup);
    window.addEventListener('online', handleWakeup);
    document.addEventListener('visibilitychange', handleWakeup);

    const unsubLocation = usePrayerLocationStore.subscribe(() => {
      handlePrefsOrConfigChange();
      void runCycle();
    });

    const unsubUi = useUIStore.subscribe((state, prevState) => {
      if (state.locale !== prevState.locale) {
        this.syncNativePrayerBridge();
      }
    });

    const unsubAuth = useAuthStore.subscribe((state, prevState) => {
      if (
        state.isAuthenticated !== prevState.isAuthenticated ||
        state.profile?.id !== prevState.profile?.id ||
        state.activeRoleCode !== prevState.activeRoleCode
      ) {
        if (state.isAuthenticated || state.profile?.id) {
          this.syncNativePrayerBridge();
          void runCycle();
        } else if (nextAlarmTimer !== null) {
          clearTimeout(nextAlarmTimer);
          nextAlarmTimer = null;
        }
      }
    });

    return () => {
      stopped = true;
      ticker.stop();
      if (nextAlarmTimer !== null) {
        clearTimeout(nextAlarmTimer);
        nextAlarmTimer = null;
      }
      window.removeEventListener('tibyan:prayer-push-prefs-changed', handlePrefsOrConfigChange);
      window.removeEventListener('focus', handleWakeup);
      window.removeEventListener('online', handleWakeup);
      document.removeEventListener('visibilitychange', handleWakeup);
      unsubLocation();
      unsubUi();
      unsubAuth();
    };
  },
};
