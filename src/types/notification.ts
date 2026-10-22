// src/types/notification.ts
// Domain Types for In-App Notifications, Catalog Events, and PWA Web Push Subscriptions

export type NotificationEventType =
  | 'leave.submitted'
  | 'leave.approved'
  | 'leave.rejected'
  | 'document.expiring'
  | 'contract.expiring'
  | 'paycheck.published'
  | 'performance.released'
  | 'fingerprint.sync_failed'
  | 'announcement.published'
  | 'recruitment.new_application'
  | 'approval.delegated';

export type NotificationPriority = 'low' | 'medium' | 'normal' | 'high' | 'urgent';
export type DeliveryChannel = 'in_app' | 'push' | 'both';
export type DeliveryStatus = 'pending' | 'delivered' | 'failed';

export interface AppNotification {
  id: string;
  recipient_id: string;
  employee_id?: string | null;
  event_type: NotificationEventType;
  title: string;
  body: string;
  priority: NotificationPriority;
  entity_type?: string | null;
  entity_id?: string | null;
  deduplication_key?: string | null;
  delivery_channel: DeliveryChannel;
  delivery_status: DeliveryStatus;
  retry_count: number;
  read_at?: string | null;
  action_url?: string | null;
  created_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface DispatchNotificationEvent {
  recipient_id: string;
  employee_id?: string;
  event_type: NotificationEventType;
  title: string;
  body: string;
  priority?: NotificationPriority;
  entity_type?: string;
  entity_id?: string;
  deduplication_key?: string;
  action_url?: string;
  channel?: DeliveryChannel;
}
