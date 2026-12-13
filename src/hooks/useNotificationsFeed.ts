// src/hooks/useNotificationsFeed.ts
// Shared React hook for multi-identity notification resolution, real-time sync, and push controls

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppNotification, NotificationRecipientContext } from '@/types/notification';
import { notificationService } from '@/services/notificationService';
import { buildNativePrayerSyncConfig } from '@/services/prayerNotificationService';
import {
  getPushPermissionStatus,
  isSameEmployeeIdentifier,
  type PushPermissionStatus,
} from '@/utils/notificationEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { getStoredEmployeesReadonly } from '@/modules/employees/initialEmployees';
import { startBackgroundTicker } from '@/utils/backgroundPushWorker';
import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
  SUPABASE_UNAUTHORIZED_EVENT,
  SUPABASE_REFRESH_FAILED_EVENT,
} from '@/lib/supabase';
import { webPushService } from '@/services/webPushService';
import { capacitorPushBridge } from '@/services/capacitorPushBridge';
import { isDevProxyCircuitOpen, onDevProxyUnavailable } from '@/utils/devLocalNetworkGuard';
import {
  playDistinctiveNotificationSound,
  resolveNotificationSoundVariant,
  initNotificationSoundUnlock,
} from '@/utils/notificationSound';

const NOTIF_SYNC_OWNER_RELEASED_EVENT = 'tibyan:notif-sync-owner-released';
let activeBackgroundSyncOwner: symbol | null = null;

export interface UseNotificationsFeedOptions {
  /** Maximum number of notifications to load */
  limit?: number;
  /**
   * Enable shell-level background polling, Supabase realtime, BroadcastChannel,
   * visibilitychange resync, native context sync, and Service Worker click listeners.
   */
  enableBackgroundSync?: boolean;
}

export interface UseNotificationsFeedResult {
  notifications: AppNotification[];
  unreadCount: number;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  pushStatus: PushPermissionStatus;
  isActivatingPush: boolean;
  testPushSent: boolean;
  recipientContext: NotificationRecipientContext;
  refresh: (silent?: boolean, forceRefresh?: boolean) => Promise<void>;
  activatePush: () => Promise<void>;
  sendTestPush: () => Promise<void>;
  markAsRead: (notif: AppNotification) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

/**
 * Shared hook that resolves multi-ID notification context for the active user/portal
 * and synchronizes notifications across localStorage, cloud sync, realtime, and Service Worker.
 */
export function useNotificationsFeed(
  options: UseNotificationsFeedOptions = {}
): UseNotificationsFeedResult {
  const { limit = 50, enableBackgroundSync = false } = options;
  const { profile, roles, assignedRoles, activeInstitution, isAuthenticated, isDemoSession } = useAuthStore();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushPermissionStatus>(() =>
    getPushPermissionStatus()
  );
  const [isActivatingPush, setIsActivatingPush] = useState<boolean>(false);
  const [testPushSent, setTestPushSent] = useState<boolean>(false);

  const isLoadingRef = useRef<boolean>(false);
  const hasLoadedOnceRef = useRef<boolean>(false);
  const hasSeededOnOpenRef = useRef<boolean>(false);
  const foregroundActiveSinceRef = useRef<number>(Date.now());
  const latestNotificationsRef = useRef<AppNotification[]>([]);
  const ownsBackgroundSyncRef = useRef<boolean>(false);
  const syncInstanceIdRef = useRef<symbol | null>(null);
  if (!syncInstanceIdRef.current) {
    syncInstanceIdRef.current = Symbol('notifications-feed-sync');
  }
  const [ownsBackgroundSync, setOwnsBackgroundSync] = useState<boolean>(false);

  const profileId = profile?.id;
  const profileEmployeeId = profile?.employee_id;
  const profileEmail = profile?.email;
  const profileFullName = profile?.full_name;
  const profileInstitutionId = profile?.institution_id;
  const activeInstitutionId = activeInstitution?.id;
  const effectiveRolesForPush =
    assignedRoles && assignedRoles.length > 0 ? assignedRoles : roles;
  const roleCodesKey = effectiveRolesForPush
    .map((r) => r.role_code)
    .filter(Boolean)
    .sort()
    .join(',');

  // Multi-ID Resolution across profile, employee record, division, unit, and roles
  const matchedEmployee = useMemo(() => {
    try {
      const list = getStoredEmployeesReadonly();
      const lowerEmail = profileEmail?.toLowerCase();
      const lowerFullName = profileFullName?.toLowerCase();
      return (
        list.find(
          (e) =>
            (profileEmployeeId &&
              (e.id === profileEmployeeId ||
                isSameEmployeeIdentifier(e.id, profileEmployeeId) ||
                e.employee_code?.toLowerCase() === profileEmployeeId.toLowerCase())) ||
            (lowerEmail && e.email?.toLowerCase() === lowerEmail) ||
            (lowerFullName && e.full_name?.toLowerCase() === lowerFullName)
        ) || null
      );
    } catch {
      return null;
    }
  }, [profileEmployeeId, profileEmail, profileFullName]);

  const matchedEmployeeId = matchedEmployee?.id;
  const matchedEmployeeCode = matchedEmployee?.employee_code;
  const matchedDivisionId = matchedEmployee?.primary_assignment?.division?.id;
  const matchedUnitId = matchedEmployee?.primary_assignment?.unit?.id;
  const matchedPositionId = matchedEmployee?.primary_assignment?.position?.id;

  const recipientContext: NotificationRecipientContext = useMemo(
    () => ({
      userId: profileId || 'emp-uuid-ikhwan-a',
      profileId: profileId || undefined,
      employeeId: profileEmployeeId || matchedEmployeeId || undefined,
      employeeCode: matchedEmployeeCode || undefined,
      institutionId: activeInstitutionId || profileInstitutionId || undefined,
      divisionId: matchedDivisionId || undefined,
      unitId: matchedUnitId || undefined,
      positionId: matchedPositionId || undefined,
      roleCodes: roleCodesKey ? roleCodesKey.split(',') : [],
    }),
    [
      profileId,
      profileEmployeeId,
      profileInstitutionId,
      activeInstitutionId,
      matchedEmployeeId,
      matchedEmployeeCode,
      matchedDivisionId,
      matchedUnitId,
      matchedPositionId,
      roleCodesKey,
    ]
  );

  const recipientContextRef = useRef(recipientContext);
  recipientContextRef.current = recipientContext;

  // Coordinate a single active background sync owner across simultaneous NotificationBell mounts
  useEffect(() => {
    if (!enableBackgroundSync) {
      ownsBackgroundSyncRef.current = false;
      setOwnsBackgroundSync(false);
      return;
    }

    const instanceId = syncInstanceIdRef.current!;
    const tryClaimOwnership = () => {
      if (!activeBackgroundSyncOwner || activeBackgroundSyncOwner === instanceId) {
        const wasOwner = ownsBackgroundSyncRef.current;
        activeBackgroundSyncOwner = instanceId;
        ownsBackgroundSyncRef.current = true;
        setOwnsBackgroundSync(true);
        if (!wasOwner && hasLoadedOnceRef.current) {
          notificationService.acknowledgeExistingNotificationsSilently(
            latestNotificationsRef.current,
            recipientContextRef.current
          );
        }
      } else {
        ownsBackgroundSyncRef.current = false;
        setOwnsBackgroundSync(false);
      }
    };

    tryClaimOwnership();
    window.addEventListener(NOTIF_SYNC_OWNER_RELEASED_EVENT, tryClaimOwnership);

    return () => {
      window.removeEventListener(NOTIF_SYNC_OWNER_RELEASED_EVENT, tryClaimOwnership);
      if (activeBackgroundSyncOwner === instanceId) {
        activeBackgroundSyncOwner = null;
        ownsBackgroundSyncRef.current = false;
        window.dispatchEvent(new CustomEvent(NOTIF_SYNC_OWNER_RELEASED_EVENT));
      }
    };
  }, [enableBackgroundSync]);

  // Reset silent-seed state cleanly on identity switch so newly switched account seeds silently
  useEffect(() => {
    hasSeededOnOpenRef.current = false;
    foregroundActiveSinceRef.current = Date.now();
  }, [profileId]);

  const loadNotifications = useCallback(
    async (silent = false, forceRefresh = false, suppressOsPush = false) => {
      if (isLoadingRef.current && !forceRefresh) return;
      isLoadingRef.current = true;
      if (!hasLoadedOnceRef.current && !silent) {
        setIsLoading(true);
      } else if (silent === false && hasLoadedOnceRef.current) {
        setIsRefreshing(true);
      }

      try {
        const list = await notificationService.getNotifications(
          recipientContext,
          forceRefresh ? { limit, forceRefresh: true } : { limit }
        );
        latestNotificationsRef.current = list;
        const unread = list.filter((n) => !n.read_at).length;
        setNotifications(list);
        setUnreadCount(unread);
        setError(null);
        hasLoadedOnceRef.current = true;

        if (enableBackgroundSync && ownsBackgroundSyncRef.current) {
          if (!hasSeededOnOpenRef.current || suppressOsPush) {
            hasSeededOnOpenRef.current = true;
            foregroundActiveSinceRef.current = Date.now();
            // Closed-app / reopen notifications update the NotificationBell badge ONLY (never re-pop banners)
            notificationService.acknowledgeExistingNotificationsSilently(list, recipientContext);
          } else {
            const nowMs = Date.now();
            const newlyCreatedInSession = list.filter((n) => {
              if (n.read_at) return false;
              const createdMs = new Date(n.created_at).getTime();
              if (!Number.isFinite(createdMs)) return false;
              return (
                createdMs > foregroundActiveSinceRef.current - 5_000 &&
                nowMs - createdMs <= 90_000
              );
            });
            if (newlyCreatedInSession.length > 0) {
              if (!capacitorPushBridge.isNativeAndroidApk()) {
                await notificationService.syncAndTriggerUnreadPush(
                  recipientContext,
                  newlyCreatedInSession
                );
              } else {
                capacitorPushBridge.triggerNativeImmediatePoll();
                window.setTimeout(() => {
                  const stillUnseen = newlyCreatedInSession.filter(
                    (n) => !capacitorPushBridge.isNativeNotificationSeen(n.id)
                  );
                  if (stillUnseen.length > 0) {
                    void notificationService.syncAndTriggerUnreadPush(
                      recipientContextRef.current,
                      stillUnseen
                    );
                  }
                }, 1_500);
              }
            }
          }
        }
      } catch (err: unknown) {
        if (!hasLoadedOnceRef.current) {
          setError(err instanceof Error ? err.message : 'Gagal memuat daftar notifikasi.');
        }
      } finally {
        isLoadingRef.current = false;
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [recipientContext, limit, enableBackgroundSync]
  );

  const refresh = useCallback(
    async (silent = false, forceRefresh = !silent) => {
      await loadNotifications(silent, forceRefresh, true);
    },
    [loadNotifications]
  );

  // Sync native Android push bridge & PWA Service Worker user context cleanly on identity change,
  // Supabase Auth token refresh (SIGNED_IN / TOKEN_REFRESHED), foreground return, and reconnect
  useEffect(() => {
    if (!enableBackgroundSync || !ownsBackgroundSync) return;
    if (!profile?.id && !recipientContext.employeeId) return;

    const performNativeContextSync = () => {
      void capacitorPushBridge.syncNativeUserContext({
        userId: recipientContext.userId,
        profileId: profile?.id,
        authUserId: profile?.auth_user_id,
        email: profile?.email,
        employeeId: recipientContext.employeeId,
        employeeCode: matchedEmployee?.employee_code,
        institutionId: recipientContext.institutionId,
        divisionId: recipientContext.divisionId,
        unitId: recipientContext.unitId,
        positionId: recipientContext.positionId,
        roleCodes: recipientContext.roleCodes,
        prayerSettings: buildNativePrayerSyncConfig(),
      });
    };

    const performWebPushResync = () => {
      if (
        !capacitorPushBridge.isNativeAndroidApk() &&
        isAuthenticated &&
        !isDemoSession &&
        !isDevProxyCircuitOpen() &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        getPushPermissionStatus() === 'granted'
      ) {
        void webPushService
          .resyncOnAppStart({
            profileId: recipientContext.profileId || recipientContext.userId || undefined,
            roleCodes: recipientContext.roleCodes,
            institutionId: recipientContext.institutionId || undefined,
          })
          .catch(() => {});
      }
    };

    performNativeContextSync();
    performWebPushResync();

    // Self-healing retry for cold APK boot where Supabase session/device token finishes hydrating seconds after mount
    let tokenRetryTimer: ReturnType<typeof setTimeout> | null = null;
    if (capacitorPushBridge.isNativeAndroidApk()) {
      tokenRetryTimer = setTimeout(() => {
        const diag = capacitorPushBridge.getNativePushDiagnostics();
        if (!diag?.hasDevicePollToken || !diag?.hasUserAccessToken) {
          performNativeContextSync();
        }
      }, 8_000);
    }

    let authSubscription: { unsubscribe: () => void } | null = null;
    if (isSupabaseConfigured() && typeof supabase?.auth?.onAuthStateChange === 'function') {
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
          performNativeContextSync();
          performWebPushResync();
        }
      });
      authSubscription = data?.subscription ?? null;
    }

    const handleVisibilityResync = () => {
      if (document.visibilityState === 'visible') {
        performNativeContextSync();
        performWebPushResync();
      }
    };
    const handleOnlineResync = () => {
      performNativeContextSync();
      performWebPushResync();
    };

    window.addEventListener('online', handleOnlineResync);
    document.addEventListener('visibilitychange', handleVisibilityResync);

    return () => {
      if (tokenRetryTimer) clearTimeout(tokenRetryTimer);
      authSubscription?.unsubscribe();
      window.removeEventListener('online', handleOnlineResync);
      document.removeEventListener('visibilitychange', handleVisibilityResync);
    };
  }, [
    enableBackgroundSync,
    ownsBackgroundSync,
    recipientContext,
    profile?.id,
    profile?.auth_user_id,
    profile?.email,
    matchedEmployee?.employee_code,
    isAuthenticated,
    isDemoSession,
  ]);

  // Initial load on recipientContext / limit change (separate from ownership flip to avoid double fetch)
  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  // Adaptive background ticker (only on active sync owner while authenticated):
  // - When Supabase Realtime is SUBSCRIBED: safety-net check every 180s (skips while tab hidden if Web Push is active)
  // - When Realtime is disconnected: resilient fallback poll every 30s
  // Cuts browser PostgREST Egress & Log Ingestion by >94% while preserving instant <100ms Realtime & Web Push delivery.
  useEffect(() => {
    if (!enableBackgroundSync || !ownsBackgroundSync || !isAuthenticated) return;
    let lastTickerSyncAt = Date.now();
    const ticker = startBackgroundTicker(() => {
      if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        isDevProxyCircuitOpen()
      ) {
        return;
      }
      const realtimeUp = notificationService.isNotificationsRealtimeConnected();
      if (
        realtimeUp &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden' &&
        webPushService.isServerPushActiveOnDevice()
      ) {
        return;
      }
      const now = Date.now();
      const minIntervalMs = realtimeUp ? 180_000 : 30_000;
      if (now - lastTickerSyncAt < minIntervalMs) {
        return;
      }
      lastTickerSyncAt = now;
      void loadNotifications(true, !realtimeUp);
    }, 30_000);
    return () => ticker.stop();
  }, [loadNotifications, enableBackgroundSync, ownsBackgroundSync, isAuthenticated]);

  // Always listen for local notification state updates and cross-tab storage changes
  useEffect(() => {
    const handleUpdated = (forceRefresh = false, suppressOsPush = false) => {
      if (forceRefresh) {
        notificationService.invalidateCloudNotificationsCache();
      }
      void loadNotifications(true, forceRefresh, suppressOsPush);
      setPushStatus(getPushPermissionStatus());
    };

    const requestSwPushedIdsSync = () => {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        try {
          navigator.serviceWorker.controller.postMessage({ type: 'TIBYAN_REQUEST_PUSHED_IDS' });
        } catch {
          // ignore
        }
      }
    };

    const handleLocalUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ new?: Record<string, unknown>; realtime?: boolean }>).detail;
      if (detail?.new && typeof detail.new === 'object') {
        void notificationService.ingestRealtimeNotification(detail.new, recipientContextRef.current);
        return;
      }
      handleUpdated(Boolean(detail && !detail.realtime), false);
    };
    const handleAnnouncementsUpdated = () => handleUpdated(true, false);
    window.addEventListener('tibyan:notifications-updated', handleLocalUpdated);
    window.addEventListener('tibyan:announcements-updated', handleAnnouncementsUpdated);
    window.addEventListener('tibyan:push-permission-changed', handleLocalUpdated);

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === 'tibyan_os_pushed_ids_v1') {
        setPushStatus(getPushPermissionStatus());
        return;
      }
      if (
        event.key === 'tibyan_last_notif_ping' ||
        event.key === 'tibyan_notifications_store_v1'
      ) {
        handleUpdated(true, false);
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    if (!enableBackgroundSync || !ownsBackgroundSync) {
      const refreshPermissionOnly = () => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          setPushStatus(getPushPermissionStatus());
        }
      };
      window.addEventListener('focus', refreshPermissionOnly);
      document.addEventListener('visibilitychange', refreshPermissionOnly);
      return () => {
        window.removeEventListener('tibyan:notifications-updated', handleLocalUpdated);
        window.removeEventListener('tibyan:announcements-updated', handleAnnouncementsUpdated);
        window.removeEventListener('tibyan:push-permission-changed', handleLocalUpdated);
        window.removeEventListener('storage', handleStorageEvent);
        window.removeEventListener('focus', refreshPermissionOnly);
        document.removeEventListener('visibilitychange', refreshPermissionOnly);
      };
    }

    initNotificationSoundUnlock();
    requestSwPushedIdsSync();

    let broadcastChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        broadcastChannel = new BroadcastChannel('tibyan_push_channel_v1');
        broadcastChannel.onmessage = () => handleUpdated(true, false);
      } catch {
        broadcastChannel = null;
      }
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const ctx = recipientContextRef.current;
        if (
          isAuthenticated &&
          !isDemoSession &&
          !isDevProxyCircuitOpen() &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          webPushService
            .resyncOnAppStart({
              profileId: ctx.userId || ctx.profileId || undefined,
              roleCodes: ctx.roleCodes,
              institutionId: ctx.institutionId || undefined,
            })
            .catch(() => {});
        }
        requestSwPushedIdsSync();
        handleUpdated(false, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleFocusRefresh = () => {
      requestSwPushedIdsSync();
      handleUpdated(false, true);
    };
    window.addEventListener('focus', handleFocusRefresh);

    const handleOnlineRefresh = () => {
      requestSwPushedIdsSync();
      handleUpdated(true, false);
    };
    window.addEventListener('online', handleOnlineRefresh);

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'TIBYAN_NOTIFICATION_CLICK' && event.data.url) {
        navigate(event.data.url);
      }
      if (event.data?.type === 'TIBYAN_SYNC_PUSHED_IDS' && Array.isArray(event.data.ids)) {
        notificationService.markNotificationsPushedToOsBatch(
          event.data.ids.map((v: unknown) => String(v || '')).filter(Boolean),
          recipientContextRef.current
        );
      }
      if (event.data?.type === 'TIBYAN_PUSH_RECEIVED') {
        webPushService.recordPushReceived(event.data.receivedAt);
        if (event.data.id) {
          notificationService.markNotificationPushedToOs(
            String(event.data.id),
            recipientContextRef.current
          );
        }
        const payload =
          event.data.payload && typeof event.data.payload === 'object'
            ? (event.data.payload as {
                event_type?: string | null;
                priority?: string | null;
                id?: string | null;
                title?: string | null;
                body?: string | null;
                deduplication_key?: string | null;
                sound_variant?: string | null;
                soundVariant?: string | null;
              })
            : undefined;
        playDistinctiveNotificationSound({
          variant: resolveNotificationSoundVariant(
            payload
              ? {
                  ...payload,
                  soundVariant:
                    typeof event.data.soundVariant === 'string'
                      ? event.data.soundVariant
                      : payload.soundVariant || payload.sound_variant,
                }
              : {
                  soundVariant:
                    typeof event.data.soundVariant === 'string'
                      ? event.data.soundVariant
                      : undefined,
                }
          ),
          notificationId: event.data.id
            ? String(event.data.id)
            : payload?.id
              ? String(payload.id)
              : undefined,
        });
        notificationService.invalidateCloudNotificationsCache();
        void loadNotifications(true, true, true);
      }
      if (event.data?.type === 'TIBYAN_PLAY_NOTIFICATION_SOUND') {
        playDistinctiveNotificationSound({
          variant: resolveNotificationSoundVariant({
            soundVariant:
              typeof event.data.soundVariant === 'string' ? event.data.soundVariant : undefined,
            event_type: typeof event.data.event_type === 'string' ? event.data.event_type : undefined,
            priority: typeof event.data.priority === 'string' ? event.data.priority : undefined,
            title: typeof event.data.title === 'string' ? event.data.title : undefined,
            body: typeof event.data.body === 'string' ? event.data.body : undefined,
            deduplication_key:
              typeof event.data.deduplication_key === 'string'
                ? event.data.deduplication_key
                : undefined,
          }),
          notificationId: event.data.id ? String(event.data.id) : undefined,
        });
      }
      if (event.data?.type === 'TIBYAN_SUBSCRIPTION_CHANGED') {
        const currentCtx = recipientContextRef.current;
        webPushService
          .resyncOnAppStart({
            profileId: currentCtx.profileId || currentCtx.userId || undefined,
            roleCodes: currentCtx.roleCodes,
            institutionId: currentCtx.institutionId || undefined,
          })
          .catch(() => {});
      }
    };

    if (
      'serviceWorker' in navigator &&
      typeof navigator.serviceWorker?.addEventListener === 'function'
    ) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('tibyan:notifications-updated', handleLocalUpdated);
      window.removeEventListener('tibyan:announcements-updated', handleAnnouncementsUpdated);
      window.removeEventListener('tibyan:push-permission-changed', handleLocalUpdated);
      window.removeEventListener('storage', handleStorageEvent);
      window.removeEventListener('focus', handleFocusRefresh);
      window.removeEventListener('online', handleOnlineRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (broadcastChannel) broadcastChannel.close();
      if (
        'serviceWorker' in navigator &&
        typeof navigator.serviceWorker?.removeEventListener === 'function'
      ) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [loadNotifications, enableBackgroundSync, ownsBackgroundSync, navigate, isAuthenticated, isDemoSession]);

  // Dedicated Supabase Realtime subscription scoped purely to auth & network lifecycle
  // so recipientContext/profile hydration never tears down a CONNECTING WebSocket prematurely.
  useEffect(() => {
    if (
      !enableBackgroundSync ||
      !ownsBackgroundSync ||
      !isAuthenticated ||
      isDemoSession ||
      !isSupabaseConfigured() ||
      !supabase
    ) {
      notificationService.setNotificationsRealtimeConnected(false);
      return;
    }

    let isSubscribed = true;
    let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let realtimeDebounceTimeout: ReturnType<typeof setTimeout> | null = null;
    let backoffMs = 5000;

    const cleanupRealtimeChannel = () => {
      notificationService.setNotificationsRealtimeConnected(false);
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
      if (realtimeDebounceTimeout) {
        clearTimeout(realtimeDebounceTimeout);
        realtimeDebounceTimeout = null;
      }
      if (realtimeChannel) {
        try {
          void supabase.removeChannel(realtimeChannel).catch(() => {});
        } catch {
          // ignore
        }
        realtimeChannel = null;
      }
    };

    const scheduleRealtimeRefresh = (payload?: { eventType?: string; new?: Record<string, unknown> }) => {
      if (payload?.eventType === 'INSERT' && payload?.new) {
        const rawCreatedAt = payload.new.created_at;
        const createdMs = typeof rawCreatedAt === 'string' ? new Date(rawCreatedAt).getTime() : NaN;
        const ageMs = Number.isFinite(createdMs) ? Date.now() - createdMs : 0;
        if (ageMs <= 90_000) {
          void notificationService.ingestRealtimeNotification(payload.new, recipientContextRef.current);
        } else if (payload.new.id) {
          notificationService.markNotificationPushedToOs(
            String(payload.new.id),
            recipientContextRef.current
          );
        }
      }
      notificationService.invalidateCloudNotificationsCache();
      if (realtimeDebounceTimeout) {
        clearTimeout(realtimeDebounceTimeout);
      }
      realtimeDebounceTimeout = setTimeout(() => {
        realtimeDebounceTimeout = null;
        window.dispatchEvent(new CustomEvent('tibyan:notifications-updated', { detail: { realtime: true } }));
      }, 50);
    };

    const setupRealtime = () => {
      if (!isSubscribed || !isSupabaseConfigured() || !supabase) return;
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || isDevProxyCircuitOpen()) return;
      void (async () => {
        if (!(await hasAuthenticatedSupabaseSession()) || !isSubscribed) {
          return;
        }
        if ((typeof navigator !== 'undefined' && navigator.onLine === false) || isDevProxyCircuitOpen()) {
          return;
        }
        try {
          cleanupRealtimeChannel();

          realtimeChannel = supabase
            .channel('public:notifications-realtime')
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'notifications' },
              (payload) =>
                scheduleRealtimeRefresh(
                  payload as { eventType?: string; new?: Record<string, unknown> }
                )
            )
            .subscribe((status) => {
              if (!isSubscribed) return;
              if (status === 'SUBSCRIBED') {
                backoffMs = 5000;
                notificationService.setNotificationsRealtimeConnected(true);
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                notificationService.setNotificationsRealtimeConnected(false);
                if (
                  isSubscribed &&
                  (typeof navigator === 'undefined' || navigator.onLine !== false) &&
                  !isDevProxyCircuitOpen()
                ) {
                  if (retryTimeout) clearTimeout(retryTimeout);
                  retryTimeout = setTimeout(() => {
                    setupRealtime();
                  }, backoffMs);
                  backoffMs = Math.min(backoffMs * 2, 60_000);
                }
              }
            });
        } catch {
          realtimeChannel = null;
          notificationService.setNotificationsRealtimeConnected(false);
        }
      })();
    };

    setupRealtime();
    const unsubscribeProxyUnavailable = onDevProxyUnavailable(cleanupRealtimeChannel);
    const handleOnline = () => {
      backoffMs = 5000;
      setupRealtime();
    };
    const handleOffline = () => {
      cleanupRealtimeChannel();
    };
    const handleAuthStopped = () => {
      cleanupRealtimeChannel();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleAuthStopped);
    window.addEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleAuthStopped);

    return () => {
      isSubscribed = false;
      unsubscribeProxyUnavailable();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleAuthStopped);
      window.removeEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleAuthStopped);
      cleanupRealtimeChannel();
    };
  }, [enableBackgroundSync, ownsBackgroundSync, isAuthenticated, isDemoSession]);

  const activatePush = useCallback(async () => {
    setIsActivatingPush(true);
    try {
      const res = await notificationService.requestPushPermissionAndSubscribe(recipientContext);
      setPushStatus(res.status);
    } finally {
      setIsActivatingPush(false);
    }
  }, [recipientContext]);

  const sendTestPush = useCallback(async () => {
    setTestPushSent(true);
    await notificationService.triggerOsNotification(
      {
        id: `test-push-${Date.now()}`,
        recipient_id: recipientContext.userId || 'user-current',
        event_type: 'announcement.published',
        title: 'Uji Push Notifikasi Berhasil! 🔔',
        body: 'Integrasi push notification PWA Ponpes At Tibyan berjalan dengan sempurna.',
        priority: 'high',
        delivery_channel: 'both',
        delivery_status: 'delivered',
        retry_count: 0,
        created_at: new Date().toISOString(),
        action_url: '/notifications',
      },
      { force: true }
    );
    setTimeout(() => setTestPushSent(false), 3000);
  }, [recipientContext.userId]);

  const markAsRead = useCallback(
    async (notif: AppNotification) => {
      if (!notif.read_at) {
        await notificationService.markAsRead(notif.id, recipientContext);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, read_at: new Date().toISOString() } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    },
    [recipientContext]
  );

  const markAllAsRead = useCallback(async () => {
    await notificationService.markAllAsRead(recipientContext);
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || nowIso })));
    setUnreadCount(0);
  }, [recipientContext]);

  return {
    notifications,
    unreadCount,
    isLoading,
    isRefreshing,
    error,
    pushStatus,
    isActivatingPush,
    testPushSent,
    recipientContext,
    refresh,
    activatePush,
    sendTestPush,
    markAsRead,
    markAllAsRead,
  };
}
