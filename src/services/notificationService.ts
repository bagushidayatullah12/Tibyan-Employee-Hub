// src/services/notificationService.ts
// Service layer for In-App Notifications, Catalog Events, Multi-ID Resolution, Local/Cloud Sync, and PWA Web Push

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  AppNotification,
  DispatchNotificationEvent,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
  NotificationRecipientContext,
  NotificationPriority,
} from '@/types/notification';
import {
  evaluatePushRetry,
  generateDeduplicationKey,
  isDuplicateNotification,
  recordNotificationDedup,
  resetDeduplicationStore,
  buildOsNotificationPayload,
  isNotificationMatchedForUser,
  getPushPermissionStatus,
} from '@/utils/notificationEngine';
import { cloudSyncService } from './cloudSyncService';
import { webPushService } from './webPushService';
import { capacitorPushBridge } from './capacitorPushBridge';
import { ensureServiceWorkerReady } from '@/utils/pwaRegistrar';
import { isValidUuid, getDeterministicEmployeeUuid } from '@/utils/uuid';

const useLiveSupabase = () =>
  typeof import.meta !== 'undefined' &&
  import.meta.env?.MODE !== 'test' &&
  isSupabaseConfigured() &&
  (typeof navigator === 'undefined' || navigator.onLine !== false);

const STORAGE_KEY = 'tibyan_notifications_store_v1';
const READS_STORAGE_KEY = 'tibyan_notification_reads_v1';
const PUSHED_OS_STORAGE_KEY = 'tibyan_os_pushed_ids_v1';

function generateNotificationUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Initial Mock Notifications
const INITIAL_MOCK_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'a1000000-0000-4000-8000-000000000001',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'leave.approved',
    title: 'Pengajuan Cuti Disetujui',
    body: 'Izin cuti tahunan tanggal 24-25 Oktober 2026 telah disetujui oleh Kepala Unit.',
    priority: 'high',
    entity_type: 'leave_requests',
    entity_id: 'leave-req-001',
    deduplication_key: 'leave.approved:leave-req-001:emp-uuid-ikhwan-a',
    delivery_channel: 'in_app',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: null,
    action_url: '/leave',
    created_at: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
  },
  {
    id: 'a1000000-0000-4000-8000-000000000002',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'paycheck.published',
    title: 'Slip Gaji (Paycheck) Diterbitkan',
    body: 'Slip gaji periode Rabiul Awal 1448 H telah diterbitkan dan siap diunduh.',
    priority: 'high',
    entity_type: 'paychecks',
    entity_id: 'pay-001',
    deduplication_key: 'paycheck.published:pay-001:emp-uuid-ikhwan-a',
    delivery_channel: 'both',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: null,
    action_url: '/payroll',
    created_at: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
  },
  {
    id: 'a1000000-0000-4000-8000-000000000003',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'performance.released',
    title: 'Hasil Evaluasi Kinerja Dirilis',
    body: 'Hasil penilaian kinerja Triwulan III 2026 telah dirilis oleh Kepala Divisi.',
    priority: 'medium',
    entity_type: 'performance_reviews',
    entity_id: 'rev-001',
    deduplication_key: 'performance.released:rev-001:emp-uuid-ikhwan-a',
    delivery_channel: 'in_app',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: new Date(Date.now() - 3600 * 1000 * 12).toISOString(),
    action_url: '/performance',
    created_at: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
  },
];

let inMemoryNotifications: AppNotification[] = JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
const inMemoryPushSubscriptions: PushSubscriptionRecord[] = [];

// Helper functions for persistent storage
function getStoredNotifications(): AppNotification[] {
  if (typeof window === 'undefined') return inMemoryNotifications;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return inMemoryNotifications;
}

function persistNotifications(list: AppNotification[]): void {
  inMemoryNotifications = list;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    // Ping storage timestamp to wake up sibling windows/tabs immediately
    localStorage.setItem('tibyan_last_notif_ping', String(Date.now()));
    window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
  } catch {
    // ignore
  }

  // Background sync with cloud
  cloudSyncService.setCloudConfig('shared_notifications_v1', list.slice(0, 100)).catch(() => {});
}

function getPerUserReads(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(READS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePerUserReads(reads: Record<string, string[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(READS_STORAGE_KEY, JSON.stringify(reads));
  } catch {
    // ignore
  }
}

function getPushedOsIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PUSHED_OS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {
    // ignore
  }
  return new Set();
}

function markPushedToOs(id: string): void {
  if (typeof window === 'undefined' || !id) return;
  try {
    const set = getPushedOsIds();
    set.add(id);
    localStorage.setItem(PUSHED_OS_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-500)));
    capacitorPushBridge.markNativeNotificationSeen(id);
  } catch {
    // ignore
  }
}

export const notificationService = {
  /**
   * Triggers native OS / Browser push notification safely and dispatches foreground heads-up event
   */
  async triggerOsNotification(
    notification: AppNotification,
    options?: { force?: boolean }
  ): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    // Do not auto-trigger mock IDs unless explicitly forced
    if (notification.id.startsWith('a1000000-') && !options?.force) {
      return false;
    }

    const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    // Native OS Notification / Notification Shade (In-app HTML overlay is removed per user request):
    // Check if notification has already been triggered on this device OS
    const pushedSet = getPushedOsIds();
    if (pushedSet.has(notification.id) && !options?.force) {
      return false;
    }

    // If running inside the Native Android APK, trigger the native IMPORTANCE_HIGH Heads-Up Banner directly
    if (capacitorPushBridge.isNativeAndroidApk()) {
      const nativeShown = capacitorPushBridge.triggerNativeHeadsUp(notification);
      if (nativeShown) {
        markPushedToOs(notification.id);
        return true;
      }
    }

    // If server-side Web Push is active on this device and screen is hidden,
    // allow the Service Worker push event to handle OS wake-up to prevent duplicate toasts
    if (isHidden && webPushService.isServerPushActiveOnDevice() && !options?.force) {
      markPushedToOs(notification.id);
      return true;
    }

    const { title, options: osOptions } = buildOsNotificationPayload(notification);
    let osDispatched = false;

    if (getPushPermissionStatus() === 'granted') {
      try {
        // 1. Service Worker Registration showNotification (Preferred for PWA on Android, iOS, and Desktop)
        if ('serviceWorker' in navigator) {
          const registration = await ensureServiceWorkerReady(3000);
          if (registration && registration.showNotification) {
            try {
              await registration.showNotification(title, osOptions);
              osDispatched = true;
            } catch {
              // Retry with minimal options for strict mobile OEM skins (MIUI, ColorOS, OneUI)
              await registration.showNotification(title, {
                body: osOptions.body,
                icon: osOptions.icon,
              });
              osDispatched = true;
            }
          }

          // Alternative: post message to active service worker controller
          if (!osDispatched && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'SHOW_OS_NOTIFICATION',
              payload: { title, options: osOptions },
            });
            osDispatched = true;
          }
        }

        // 2. Direct Window Notification fallback (Desktop Safari / Chrome)
        if (!osDispatched && 'Notification' in window) {
          new Notification(title, osOptions);
          osDispatched = true;
        }

        // 3. Broadcast to BroadcastChannel for background service workers & sibling windows if not already dispatched
        if (!osDispatched && typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('tibyan_push_channel_v1');
            bc.postMessage({
              type: 'TRIGGER_PUSH',
              payload: { title, options: osOptions, notificationId: notification.id },
            });
            bc.close();
          } catch {
            // ignore
          }
        }
      } catch {
        // Ignore background notification exceptions
      }
    }

    // Mark as pushed only after attempting display and if successfully dispatched or forced
    if (osDispatched || options?.force) {
      markPushedToOs(notification.id);
    }
    return osDispatched || Boolean(options?.force);
  },

  /**
   * Sync unread notifications for recipient and trigger push / in-app notification on mobile
   */
  async syncAndTriggerUnreadPush(
    recipient: string | NotificationRecipientContext
  ): Promise<number> {
    if (typeof window === 'undefined') return 0;
    try {
      const notifications = await this.getNotifications(recipient, { unreadOnly: true, limit: 10 });
      const pushedSet = getPushedOsIds();
      let triggeredCount = 0;

      // Filter unread notifications that haven't been pushed on this device yet,
      // exclude initial mock IDs, and limit to recent (within 48 hours)
      const now = Date.now();
      const unpushed = notifications.filter((n) => {
        if (n.id.startsWith('a1000000-')) return false; // Skip mock seeds
        const age = now - new Date(n.created_at).getTime();
        if (age < 0 || age > 48 * 3600 * 1000) return false;

        return !pushedSet.has(n.id);
      });

      // Show top 3 recent unpushed notifications
      for (const item of unpushed.slice(0, 3)) {
        const success = await this.triggerOsNotification(item);
        if (success) triggeredCount++;
      }
      return triggeredCount;
    } catch {
      return 0;
    }
  },

  /**
   * Request browser permission and activate PWA Web Push
   */
  async requestPushPermissionAndSubscribe(
    context?: NotificationRecipientContext
  ): Promise<{ status: 'granted' | 'denied' | 'default' | 'unsupported'; record?: PushSubscriptionRecord }> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return { status: 'unsupported' };
    }

    try {
      const permission = await Notification.requestPermission();
      const status = permission as 'granted' | 'denied' | 'default';

      if (status === 'granted') {
        const userId = context?.userId || context?.employeeId || 'user-current';
        let subRecord: PushSubscriptionRecord | undefined;

        // 1. Attempt genuine PushManager subscription with configured VAPID key
        if (webPushService.isConfigured()) {
          const subscribeResult = await webPushService.subscribeCurrentDevice(
            context?.userId || undefined
          );
          if (subscribeResult.ok && subscribeResult.endpoint) {
            subRecord = {
              id: generateNotificationUuid(),
              user_id: userId,
              endpoint: subscribeResult.endpoint,
              p256dh: '',
              auth: '',
              user_agent: navigator.userAgent,
              is_active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
          }
        }

        // 2. Fallback for test / offline / unconfigured VAPID environments
        if (!subRecord) {
          subRecord = await this.savePushSubscription(
            {
              endpoint: `https://push.tibyan.local/sub/${Date.now()}`,
              keys: {
                p256dh: 'test-p256dh-key',
                auth: 'test-auth-token',
              },
              userAgent: navigator.userAgent,
            },
            userId
          );
        }

        // Trigger welcome / confirmation OS notification
        const welcomeNotif: AppNotification = {
          id: generateNotificationUuid(),
          recipient_id: userId,
          event_type: 'announcement.published',
          title: 'Notifikasi Tibyan Hub Aktif',
          body: 'Alhamdulillah, Anda sekarang akan menerima pembaruan status Cuti, Izin, Slip Gaji, dan Pengumuman.',
          priority: 'normal',
          delivery_channel: 'both',
          delivery_status: 'delivered',
          retry_count: 0,
          created_at: new Date().toISOString(),
          action_url: '/',
        };
        await this.triggerOsNotification(welcomeNotif);

        window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed', { detail: { status: 'granted' } }));
        return { status: 'granted', record: subRecord };
      }

      window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed', { detail: { status } }));
      return { status };
    } catch {
      return { status: 'denied' };
    }
  },

  /**
   * Fetch in-app notifications for recipient or multi-identity context
   */
  async getNotifications(
    recipient: string | NotificationRecipientContext,
    filter?: { unreadOnly?: boolean; limit?: number }
  ): Promise<AppNotification[]> {
    const context: NotificationRecipientContext =
      typeof recipient === 'string'
        ? { userId: recipient, employeeId: recipient }
        : recipient;

    const currentUserId = context.userId || context.profileId || context.employeeId || '';
    const userReads = getPerUserReads()[currentUserId] || [];
    const readSet = new Set(userReads);

    // 1. Collect local storage notifications
    const idMap = new Map<string, AppNotification>();
    const localNotifications = getStoredNotifications();
    localNotifications.forEach((n) => idMap.set(n.id, n));

    // 2. Fetch & merge cloud shared configs (shared_notifications_v1)
    try {
      const cloudShared = await cloudSyncService.getCloudConfig<AppNotification[]>('shared_notifications_v1', []);
      if (Array.isArray(cloudShared) && cloudShared.length > 0) {
        cloudShared.forEach((n) => {
          if (!idMap.has(n.id)) {
            idMap.set(n.id, n);
          }
        });
      }
    } catch {
      // ignore
    }

    // 3. Query Supabase Cloud notifications table if online
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase
          .from('notifications')
          .select('*')
          .order('created_at', { ascending: false });

        if (filter?.limit) {
          query = query.limit(filter.limit * 2);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          data.forEach((row: Record<string, unknown>) => {
            const rawRecipient = (row.recipient_id as string) || '';
            const rawTargetRole = (row.target_role as string) || '';
            const rawTargetScope = (row.target_scope as string) || '';

            // Normalize DB representation back to domain AppNotification
            let normalizedRecipient = rawRecipient;
            if (!normalizedRecipient) {
              if (rawTargetRole) {
                normalizedRecipient = `role:${rawTargetRole}`;
              } else if (rawTargetScope === 'broadcast') {
                normalizedRecipient = 'broadcast-target';
              } else {
                normalizedRecipient = 'broadcast-target';
              }
            }

            const appNotif: AppNotification = {
              id: String(row.id),
              recipient_id: normalizedRecipient,
              employee_id: (row.employee_id as string) || null,
              institution_id: (row.institution_id as string) || null,
              target_scope: (row.target_scope as string) || null,
              target_id: (row.target_id as string) || null,
              target_role: (row.target_role as string) || null,
              event_type: row.event_type as AppNotification['event_type'],
              title: String(row.title || ''),
              body: String(row.body || ''),
              priority: (row.priority as AppNotification['priority']) || 'normal',
              entity_type: (row.entity_type as string) || null,
              entity_id: (row.entity_id as string) || null,
              deduplication_key: (row.deduplication_key as string) || null,
              delivery_channel: (row.delivery_channel as AppNotification['delivery_channel']) || 'in_app',
              delivery_status: (row.delivery_status as AppNotification['delivery_status']) || 'delivered',
              retry_count: Number(row.retry_count || 0),
              read_at: (row.read_at as string) || null,
              action_url: (row.action_url as string) || null,
              created_at: String(row.created_at || new Date().toISOString()),
            };

            idMap.set(appNotif.id, appNotif);
          });
        }
      } catch {
        // Fallback
      }
    }

    const all = Array.from(idMap.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const matched = all
      .filter((n) => isNotificationMatchedForUser(n, context))
      .map((n) => {
        const isBroadcast = n.recipient_id === 'broadcast-target' || n.recipient_id.startsWith('role:');
        const isRead = isBroadcast ? readSet.has(n.id) : (readSet.has(n.id) || Boolean(n.read_at));
        return {
          ...n,
          read_at: isRead ? (n.read_at || new Date().toISOString()) : null,
        };
      });

    let list = matched;
    if (filter?.unreadOnly) {
      list = list.filter((n) => !n.read_at);
    }
    if (filter?.limit) {
      list = list.slice(0, filter.limit);
    }
    return list;
  },

  /**
   * Get unread notification counter
   */
  async getUnreadCount(recipient: string | NotificationRecipientContext): Promise<number> {
    const list = await this.getNotifications(recipient, { unreadOnly: true });
    return list.length;
  },

  /**
   * Mark single notification as read
   */
  async markAsRead(
    notificationId: string,
    recipient?: string | NotificationRecipientContext
  ): Promise<void> {
    const all = getStoredNotifications();
    const target = all.find((n) => n.id === notificationId);

    const effectiveUserId =
      typeof recipient === 'object' && recipient !== null
        ? recipient.userId || recipient.profileId || recipient.employeeId || 'user-current'
        : recipient || target?.recipient_id || target?.employee_id || 'user-current';

    const reads = getPerUserReads();
    const userList = reads[effectiveUserId] || [];
    if (!userList.includes(notificationId)) {
      reads[effectiveUserId] = [...userList, notificationId];
      savePerUserReads(reads);
    }

    if (target && target.recipient_id !== 'broadcast-target' && !target.recipient_id.startsWith('role:')) {
      target.read_at = new Date().toISOString();
      persistNotifications(all);
    } else {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    if (useLiveSupabase() && supabase) {
      try {
        await supabase
          .from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', notificationId);
      } catch {
        // Fallback
      }
    }
  },

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(recipient: string | NotificationRecipientContext): Promise<void> {
    const context: NotificationRecipientContext =
      typeof recipient === 'string'
        ? { userId: recipient, employeeId: recipient }
        : recipient;

    const currentUserId = context.userId || context.profileId || context.employeeId || 'user-current';
    const unreadList = await this.getNotifications(context, { unreadOnly: true });
    const unreadIds = unreadList.map((n) => n.id);

    const reads = getPerUserReads();
    const currentReads = new Set(reads[currentUserId] || []);
    unreadIds.forEach((id) => currentReads.add(id));
    reads[currentUserId] = Array.from(currentReads);
    savePerUserReads(reads);

    const all = getStoredNotifications();
    const now = new Date().toISOString();
    let changed = false;
    all.forEach((n) => {
      if (unreadIds.includes(n.id) && (n.recipient_id === currentUserId || n.employee_id === currentUserId)) {
        n.read_at = now;
        changed = true;
      }
    });

    if (changed) {
      persistNotifications(all);
    } else {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    if (useLiveSupabase() && supabase && unreadIds.length > 0) {
      try {
        await supabase
          .from('notifications')
          .update({ read_at: now })
          .in('id', unreadIds);
      } catch {
        // Fallback
      }
    }
  },

  /**
   * Dispatch notification event with deduplication, persistence, and PWA push trigger
   */
  async dispatchNotification(
    event: DispatchNotificationEvent
  ): Promise<{
    success: boolean;
    dispatched: boolean;
    notification_id?: string;
    notificationId?: string;
    deduplicated: boolean;
    isDuplicate: boolean;
  }> {
    // 1. Generate deduplication key
    const dedupKey =
      event.deduplication_key ||
      generateDeduplicationKey(
        event.event_type,
        event.entity_id || 'general',
        event.recipient_id
      );

    // 2. Deduplication check
    if (isDuplicateNotification(dedupKey)) {
      return {
        success: true,
        dispatched: false,
        deduplicated: true,
        isDuplicate: true,
      };
    }

    recordNotificationDedup(dedupKey);

    // 3. Create Notification Item with valid UUID
    const now = new Date().toISOString();
    const id = generateNotificationUuid();
    const priority: NotificationPriority = event.priority || 'normal';

    const notification: AppNotification = {
      id,
      recipient_id: event.recipient_id,
      employee_id: event.employee_id,
      institution_id: event.institution_id || null,
      target_scope: event.target_scope || 'user',
      target_id: event.target_id || null,
      target_role: event.target_role || null,
      event_type: event.event_type,
      title: event.title.trim(),
      body: event.body.trim(),
      priority,
      entity_type: event.entity_type,
      entity_id: event.entity_id,
      deduplication_key: dedupKey,
      delivery_channel: event.channel || 'in_app',
      delivery_status: 'delivered',
      retry_count: 0,
      read_at: null,
      action_url: event.action_url,
      created_at: now,
    };

    // 4. Save to storage & memory
    const currentList = getStoredNotifications();
    const updatedList = [notification, ...currentList.filter((n) => n.id !== id)];
    persistNotifications(updatedList);

    // 5. Trigger Web Push / OS Notification if channel is 'push' or 'both'
    if (event.channel === 'push' || event.channel === 'both') {
      const activeSubs = inMemoryPushSubscriptions.filter(
        (s) => (s.user_id === event.recipient_id || s.user_id === event.employee_id) && s.is_active
      );

      for (const _sub of activeSubs) {
        try {
          notification.delivery_status = 'delivered';
        } catch {
          const retry = evaluatePushRetry(notification.retry_count);
          notification.retry_count = retry.newRetryCount;
          notification.delivery_status = retry.finalStatus;
        }
      }

      // Trigger OS browser notification
      this.triggerOsNotification(notification).catch(() => {});
    }

    // 6. Sync with Supabase Cloud
    if (useLiveSupabase() && supabase) {
      try {
        let dbRecipientId: string | null = null;
        let dbTargetRole: string | null = notification.target_role || null;
        let dbTargetScope: string = notification.target_scope || 'user';

        if (notification.recipient_id.startsWith('role:')) {
          dbRecipientId = null;
          dbTargetRole = notification.recipient_id.slice(5).trim();
          dbTargetScope = 'role';
        } else if (notification.recipient_id === 'broadcast-target' || notification.recipient_id === 'all') {
          dbRecipientId = null;
          dbTargetScope = 'broadcast';
        } else if (isValidUuid(notification.recipient_id)) {
          dbRecipientId = notification.recipient_id;
        } else {
          dbRecipientId = null;
        }

        let dbEmployeeId: string | null = null;
        let candidateEmpId =
          notification.employee_id ||
          (notification.recipient_id.startsWith('emp-') ? notification.recipient_id : null);

        if (candidateEmpId === 'emp-current' && typeof window !== 'undefined') {
          try {
            const rawAuth = localStorage.getItem('tibyan-auth-storage');
            if (rawAuth) {
              const parsedAuth = JSON.parse(rawAuth);
              const stateEmpId = parsedAuth?.state?.profile?.employee_id;
              if (stateEmpId && stateEmpId !== 'emp-current') {
                candidateEmpId = stateEmpId;
              } else {
                candidateEmpId = 'emp-095';
              }
            }
          } catch {
            candidateEmpId = 'emp-095';
          }
        }

        if (candidateEmpId) {
          dbEmployeeId = isValidUuid(candidateEmpId)
            ? candidateEmpId
            : getDeterministicEmployeeUuid(candidateEmpId);
        }

        if (dbEmployeeId === 'bbbbbbbb-0095-0000-0000-000000000095' && !dbRecipientId) {
          dbRecipientId = '40b8df02-7c20-4270-b385-76c7d2c8dd1d';
        }

        const rowPayload = {
          id: notification.id,
          recipient_id: dbRecipientId,
          employee_id: dbEmployeeId,
          institution_id: isValidUuid(notification.institution_id || '') ? notification.institution_id : null,
          target_scope: dbTargetScope,
          target_id: notification.target_id || candidateEmpId || null,
          target_role: dbTargetRole,
          event_type: notification.event_type,
          title: notification.title,
          body: notification.body,
          priority: notification.priority,
          entity_type: notification.entity_type || null,
          entity_id: notification.entity_id || null,
          deduplication_key: notification.deduplication_key || null,
          delivery_channel: notification.delivery_channel,
          delivery_status: notification.delivery_status,
          retry_count: notification.retry_count,
          read_at: notification.read_at,
          action_url: notification.action_url || null,
          created_at: notification.created_at,
        };

        const { error: insertError } = await supabase.from('notifications').insert(rowPayload);

        if (insertError) {
          // Resilient fallback: if employee_id or recipient_id violates FK constraint, insert with target_id
          const { error: retryError } = await supabase.from('notifications').insert({
            ...rowPayload,
            recipient_id: null,
            employee_id: null,
            target_id: candidateEmpId || notification.recipient_id || rowPayload.target_id,
          });
          if (retryError) {
            console.warn('[NotificationService] Supabase insert warning:', retryError.message);
          }
        }
      } catch (err) {
        console.warn('[NotificationService] Supabase insert failed:', err);
      }
    }

    // 7. Instant Zero-Latency Wakeup via BroadcastChannel & LocalStorage Event
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('tibyan_last_notif_ping', String(Date.now()));
        window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('tibyan_push_channel_v1');
          bc.postMessage({
            type: 'NOTIFICATIONS_UPDATED',
            payload: { id: notification.id, recipient_id: notification.recipient_id },
          });
          bc.close();
        }
      } catch {
        // ignore
      }
    }

    return {
      success: true,
      dispatched: true,
      notification_id: notification.id,
      notificationId: notification.id,
      deduplicated: false,
      isDuplicate: false,
    };
  },

  /**
   * Save or reactivate PWA push subscription
   */
  async savePushSubscription(
    payload:
      | PushSubscriptionPayload
      | {
          endpoint: string;
          p256dh?: string;
          auth?: string;
          user_id?: string;
          device_label?: string;
          keys?: { p256dh: string; auth: string };
          userAgent?: string;
        },
    userId?: string
  ): Promise<PushSubscriptionRecord> {
    const effectiveUserId =
      userId || ('user_id' in payload ? payload.user_id : undefined) || 'user-current';
    const effectiveEndpoint = payload.endpoint;
    const p256dh =
      payload.keys?.p256dh || ('p256dh' in payload ? payload.p256dh : '') || '';
    const auth =
      payload.keys?.auth || ('auth' in payload ? payload.auth : '') || '';
    const userAgent =
      payload.userAgent ||
      ('device_label' in payload ? payload.device_label : undefined) ||
      'Mozilla/5.0 PWA';

    const existing = inMemoryPushSubscriptions.find(
      (s) => s.endpoint === effectiveEndpoint && s.user_id === effectiveUserId
    );

    const now = new Date().toISOString();
    if (existing) {
      existing.is_active = true;
      existing.updated_at = now;
      return existing;
    }

    const newSub: PushSubscriptionRecord = {
      id: generateNotificationUuid(),
      user_id: effectiveUserId,
      endpoint: effectiveEndpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    inMemoryPushSubscriptions.push(newSub);

    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('push_subscriptions').upsert(newSub);
      } catch {
        // Fallback
      }
    }

    return newSub;
  },

  /**
   * Unsubscribe from PWA push notifications
   */
  async unsubscribePush(
    endpoint: string,
    userId?: string
  ): Promise<{ success: boolean }> {
    const sub = inMemoryPushSubscriptions.find(
      (s) => s.endpoint === endpoint && (!userId || s.user_id === userId)
    );
    if (sub) {
      sub.is_active = false;
      sub.updated_at = new Date().toISOString();
    }

    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase
          .from('push_subscriptions')
          .update({ is_active: false })
          .eq('endpoint', endpoint);
        if (userId) {
          query = query.eq('user_id', userId);
        }
        await query;
      } catch {
        // Fallback
      }
    }

    return { success: true };
  },

  /**
   * Reset mock store for test runs
   */
  _resetMockStore(): void {
    inMemoryNotifications = JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
    inMemoryPushSubscriptions.length = 0;
    resetDeduplicationStore();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(READS_STORAGE_KEY);
        localStorage.removeItem(PUSHED_OS_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  },
};
