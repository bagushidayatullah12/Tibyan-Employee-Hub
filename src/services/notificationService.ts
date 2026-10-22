// src/services/notificationService.ts
// Service layer for In-App Notifications, Catalog Events, Deduplication, and PWA Web Push Subscriptions

import { supabase } from '@/lib/supabase';
import {
  AppNotification,
  DispatchNotificationEvent,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
} from '@/types/notification';
import {
  evaluatePushRetry,
  generateDeduplicationKey,
  isDuplicateNotification,
  recordNotificationDedup,
  resetDeduplicationStore,
} from '@/utils/notificationEngine';

const useLiveSupabase = Boolean(
  typeof import.meta !== 'undefined' &&
  import.meta.env?.VITE_SUPABASE_URL &&
  !import.meta.env.VITE_SUPABASE_URL.includes('localhost') &&
  import.meta.env.MODE !== 'test'
);

// Initial Mock Notifications
const INITIAL_MOCK_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-001',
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
    id: 'notif-002',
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
    id: 'notif-003',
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

let MOCK_NOTIFICATIONS: AppNotification[] = JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
const MOCK_PUSH_SUBSCRIPTIONS: PushSubscriptionRecord[] = [];

export const notificationService = {
  /**
   * Fetch in-app notifications for recipient
   */
  async getNotifications(
    userId: string,
    filter?: { unreadOnly?: boolean; limit?: number }
  ): Promise<AppNotification[]> {
    if (useLiveSupabase && supabase) {
      try {
        let query = supabase
          .from('notifications')
          .select('*')
          .eq('recipient_id', userId)
          .order('created_at', { ascending: false });

        if (filter?.unreadOnly) {
          query = query.is('read_at', null);
        }
        if (filter?.limit) {
          query = query.limit(filter.limit);
        }

        const { data, error } = await query;
        if (!error && data) {
          return data as AppNotification[];
        }
      } catch {
        // Fallback
      }
    }

    let list = MOCK_NOTIFICATIONS.filter((n) => n.recipient_id === userId);
    if (filter?.unreadOnly) {
      list = list.filter((n) => n.read_at === null);
    }
    if (filter?.limit) {
      list = list.slice(0, filter.limit);
    }
    return list;
  },

  /**
   * Get unread notification counter
   */
  async getUnreadCount(userId: string): Promise<number> {
    const list = await this.getNotifications(userId, { unreadOnly: true });
    return list.length;
  },

  /**
   * Mark single notification as read
   */
  async markAsRead(notificationId: string, userId?: string): Promise<void> {
    const notif = MOCK_NOTIFICATIONS.find(
      (n) => n.id === notificationId && (!userId || n.recipient_id === userId)
    );
    if (notif) {
      notif.read_at = new Date().toISOString();
    }

    if (useLiveSupabase && supabase) {
      try {
        let query = supabase
          .from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', notificationId);
        if (userId) {
          query = query.eq('recipient_id', userId);
        }
        await query;
      } catch {
        // Fallback
      }
    }
  },

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(userId: string): Promise<void> {
    const now = new Date().toISOString();
    MOCK_NOTIFICATIONS.forEach((n) => {
      if (n.recipient_id === userId && !n.read_at) {
        n.read_at = now;
      }
    });

    if (useLiveSupabase && supabase) {
      try {
        await supabase
          .from('notifications')
          .update({ read_at: now })
          .eq('recipient_id', userId)
          .is('read_at', null);
      } catch {
        // Fallback
      }
    }
  },

  /**
   * Dispatch notification event with deduplication & retry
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
    // 1. Generate or use deduplication key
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

    // Record deduplication
    recordNotificationDedup(dedupKey);

    // 3. Create Notification Item
    const now = new Date().toISOString();
    const notification: AppNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      recipient_id: event.recipient_id,
      employee_id: event.employee_id,
      event_type: event.event_type,
      title: event.title.trim(),
      body: event.body.trim(),
      priority: event.priority || 'medium',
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

    MOCK_NOTIFICATIONS.unshift(notification);

    // 4. Web Push dispatch to active subscriptions if channel is 'push' or 'both'
    if (event.channel === 'push' || event.channel === 'both') {
      const activeSubs = MOCK_PUSH_SUBSCRIPTIONS.filter(
        (s) => s.user_id === event.recipient_id && s.is_active
      );

      for (const _sub of activeSubs) {
        try {
          // Push dispatch simulation
          notification.delivery_status = 'delivered';
        } catch {
          // Handle retry logic
          const retry = evaluatePushRetry(notification.retry_count);
          notification.retry_count = retry.newRetryCount;
          notification.delivery_status = retry.finalStatus;
        }
      }
    }

    // 5. Live Supabase sync
    if (useLiveSupabase && supabase) {
      try {
        await supabase.from('notifications').insert(notification);
      } catch {
        // Fallback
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

    const existing = MOCK_PUSH_SUBSCRIPTIONS.find(
      (s) => s.endpoint === effectiveEndpoint && s.user_id === effectiveUserId
    );

    const now = new Date().toISOString();
    if (existing) {
      existing.is_active = true;
      existing.updated_at = now;
      return existing;
    }

    const newSub: PushSubscriptionRecord = {
      id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      user_id: effectiveUserId,
      endpoint: effectiveEndpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    MOCK_PUSH_SUBSCRIPTIONS.push(newSub);

    if (useLiveSupabase && supabase) {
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
    const sub = MOCK_PUSH_SUBSCRIPTIONS.find(
      (s) => s.endpoint === endpoint && (!userId || s.user_id === userId)
    );
    if (sub) {
      sub.is_active = false;
      sub.updated_at = new Date().toISOString();
    }

    if (useLiveSupabase && supabase) {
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
    MOCK_NOTIFICATIONS = JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
    MOCK_PUSH_SUBSCRIPTIONS.length = 0;
    resetDeduplicationStore();
  },
};
