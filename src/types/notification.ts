// src/types/notification.ts
// Domain Types for In-App Notifications, Catalog Events, Multi-ID Resolution, and PWA Web Push Subscriptions

export type NotificationEventType =
  | 'leave.submitted'
  | 'leave.approved'
  | 'leave.rejected'
  | 'permission.submitted'
  | 'permission.approved'
  | 'permission.rejected'
  | 'document.expiring'
  | 'contract.expiring'
  | 'paycheck.published'
  | 'paycheck.reissued'
  | 'performance.released'
  | 'fingerprint.sync_failed'
  | 'announcement.published'
  | 'recruitment.new_application'
  | 'approval.delegated'
  | 'prayer.time_entered';

export type NotificationPriority = 'low' | 'medium' | 'normal' | 'high' | 'urgent';
export type DeliveryChannel = 'in_app' | 'push' | 'both';
export type DeliveryStatus = 'pending' | 'delivered' | 'failed';

export type NotificationCategory =
  | 'leave'
  | 'permission'
  | 'announcement'
  | 'payroll'
  | 'attendance'
  | 'prayer'
  | 'system';

export interface AppNotification {
  id: string;
  recipient_id: string;
  employee_id?: string | null;
  institution_id?: string | null;
  target_scope?: 'yayasan' | 'institution' | 'division' | 'unit' | 'position' | 'employee' | 'role' | 'user' | string | null;
  target_id?: string | null;
  target_role?: string | null;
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

export type PushPlatform = 'android' | 'ios' | 'desktop' | 'unknown';

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
  platform?: PushPlatform;
  last_success_at?: string | null;
  last_failure_at?: string | null;
  failure_count?: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebPushPayload {
  id: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  recipient_id?: string | null;
  employee_id?: string | null;
  target_id?: string | null;
  target_role?: string | null;
  target_scope?: string | null;
  institution_id?: string | null;
  event_type?: NotificationEventType | string;
  priority?: NotificationPriority;
  created_at?: string;
}

export interface PushDiagnostics {
  isPushSupported: boolean;
  hasServiceWorker: boolean;
  permissionStatus: 'granted' | 'denied' | 'default' | 'unsupported';
  isStandalone: boolean;
  platform: PushPlatform;
  oemBrand?: string;
  hasVapidConfigured: boolean;
  isSubscribedOnServer: boolean;
  endpointSnippet?: string;
  lastPushReceivedAt?: string | null;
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
  institution_id?: string | null;
  target_scope?: 'yayasan' | 'institution' | 'division' | 'unit' | 'position' | 'employee' | 'role' | 'user' | string | null;
  target_id?: string | null;
  target_role?: string | null;
  event_type: NotificationEventType;
  title: string;
  body: string;
  priority?: NotificationPriority;
  entity_type?: string;
  entity_id?: string;
  deduplication_key?: string;
  action_url?: string;
  channel?: DeliveryChannel;
  customId?: string;
  skipCloudSync?: boolean;
  allowHiddenLocalDispatch?: boolean;
}

export interface NotificationRecipientContext {
  userId?: string | null;
  profileId?: string | null;
  employeeId?: string | null;
  employeeCode?: string | null;
  institutionId?: string | null;
  divisionId?: string | null;
  unitId?: string | null;
  positionId?: string | null;
  roleCodes?: string[];
  roles?: string[];
}

export interface NotificationDbRow {
  id: string;
  recipient_id: string | null;
  employee_id: string | null;
  institution_id: string | null;
  target_scope: string | null;
  target_id: string | null;
  target_role: string | null;
  event_type: NotificationEventType;
  title: string;
  body: string;
  priority: NotificationPriority;
  entity_type: string | null;
  entity_id: string | null;
  deduplication_key: string | null;
  delivery_channel: DeliveryChannel;
  delivery_status: DeliveryStatus;
  retry_count: number;
  read_at: string | null;
  action_url: string | null;
  created_at: string;
}
