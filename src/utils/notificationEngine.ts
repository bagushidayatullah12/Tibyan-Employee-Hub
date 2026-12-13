// src/utils/notificationEngine.ts
// Pure utility engine for Announcement targeting, notification deduplication, retry tracking, and permission-safe PWA Web Push

import { Announcement, AnnouncementTargetScope } from '@/types/announcement';
import {
  NotificationEventType,
  DeliveryStatus,
  NotificationCategory,
  AppNotification,
  NotificationRecipientContext,
} from '@/types/notification';

export interface UserTargetContext {
  institutionId?: string | null;
  institution_id?: string | null;
  divisionId?: string | null;
  division_id?: string | null;
  unitId?: string | null;
  unit_id?: string | null;
  positionId?: string | null;
  position_id?: string | null;
  employeeId?: string | null;
  employee_id?: string | null;
  userId?: string | null;
  user_id?: string | null;
}

/**
 * Checks whether an announcement targets a specific user based on scope hierarchy
 */
export function isAnnouncementTargetMatched(
  announcement: Announcement & {
    target_institution_id?: string | null;
    target_division_id?: string | null;
    target_unit_id?: string | null;
    target_position_id?: string | null;
    target_employee_id?: string | null;
    published_at?: string | null;
    expires_at?: string | null;
  },
  user?: UserTargetContext,
  options?: { ignoreDates?: boolean }
): boolean {
  // Check active publishing status if set
  if (announcement.status && announcement.status !== 'published') return false;

  if (!options?.ignoreDates) {
    const now = new Date().toISOString();
    const startsAt = announcement.starts_at || announcement.published_at;
    const endsAt = announcement.ends_at || announcement.expires_at;

    if (startsAt && startsAt > now) return false;
    if (endsAt && endsAt < now) return false;
  }

  // 1. Yayasan-wide (Global across all institutions, branches, and roles)
  if (announcement.target_scope === 'yayasan') {
    return true;
  }

  if (!user) return false;

  const userInstId = user.institutionId || user.institution_id;
  const userDivId = user.divisionId || user.division_id;
  const userUnitId = user.unitId || user.unit_id;
  const userPosId = user.positionId || user.position_id;
  const userEmpId = user.employeeId || user.employee_id;
  const uId = user.userId || user.user_id;

  // 2. Institution / Branch scope (Ikhwan or Akhwat)
  if (announcement.target_scope === 'institution') {
    const targetInst =
      announcement.institution_id ||
      announcement.target_id ||
      announcement.target_institution_id;
    return Boolean(targetInst && userInstId && targetInst === userInstId);
  }

  // 3. Division scope
  if (announcement.target_scope === 'division') {
    const targetDiv = announcement.target_id || announcement.target_division_id;
    return Boolean(targetDiv && userDivId && targetDiv === userDivId);
  }

  // 4. Unit scope
  if (announcement.target_scope === 'unit') {
    const targetUnit = announcement.target_id || announcement.target_unit_id;
    return Boolean(targetUnit && userUnitId && targetUnit === userUnitId);
  }

  // 5. Position / Jabatan scope
  if (announcement.target_scope === 'position') {
    const targetPos = announcement.target_id || announcement.target_position_id;
    return Boolean(targetPos && userPosId && targetPos === userPosId);
  }

  // 6. Direct Employee scope
  if (announcement.target_scope === 'employee') {
    const targetEmp = announcement.target_id || announcement.target_employee_id;
    return Boolean(
      targetEmp &&
        ((userEmpId && targetEmp === userEmpId) || (uId && targetEmp === uId))
    );
  }

  return false;
}

/**
 * Returns human-readable label in Indonesian and Arabic for announcement target scopes
 */
export function getScopeLabel(scope: AnnouncementTargetScope): { id: string; ar: string } {
  switch (scope) {
    case 'yayasan':
      return { id: 'Seluruh Yayasan (Global)', ar: 'جميع المؤسسة' };
    case 'institution':
      return { id: 'Satu Cabang (Ikhwan/Akhwat)', ar: 'فرع محدد' };
    case 'division':
      return { id: 'Tingkat Divisi', ar: 'مستوى القسم' };
    case 'unit':
      return { id: 'Tingkat Unit / Asrama', ar: 'مستوى الوحدة' };
    case 'position':
      return { id: 'Jabatan Tertentu', ar: 'منصب محدد' };
    case 'employee':
      return { id: 'Pegawai Tertentu', ar: 'موظف محدد' };
  }
}

/**
 * Resolves notification module category, color classes, and bilingual labels
 */
export function resolveNotificationCategory(eventType: NotificationEventType): {
  category: NotificationCategory;
  labelId: string;
  labelAr: string;
  colorClass: string;
  badgeBg: string;
} {
  if (eventType.startsWith('leave.')) {
    return {
      category: 'leave',
      labelId: 'Cuti',
      labelAr: 'الإجازة',
      colorClass: 'text-emerald-700 dark:text-emerald-400',
      badgeBg: 'bg-transparent border-emerald-500/30',
    };
  }
  if (eventType.startsWith('permission.')) {
    return {
      category: 'permission',
      labelId: 'Izin',
      labelAr: 'الاستئذان',
      colorClass: 'text-amber-700 dark:text-amber-400',
      badgeBg: 'bg-transparent border-amber-500/30',
    };
  }
  if (eventType.startsWith('paycheck.')) {
    return {
      category: 'payroll',
      labelId: 'Slip Gaji',
      labelAr: 'الراتب',
      colorClass: 'text-cyan-700 dark:text-cyan-400',
      badgeBg: 'bg-transparent border-cyan-500/30',
    };
  }
  if (eventType.startsWith('announcement.')) {
    return {
      category: 'announcement',
      labelId: 'Pengumuman',
      labelAr: 'الإعلانات',
      colorClass: 'text-purple-700 dark:text-purple-400',
      badgeBg: 'bg-transparent border-purple-500/30',
    };
  }
  if (eventType.startsWith('fingerprint.')) {
    return {
      category: 'attendance',
      labelId: 'Presensi',
      labelAr: 'الحضور',
      colorClass: 'text-rose-700 dark:text-rose-400',
      badgeBg: 'bg-transparent border-rose-500/30',
    };
  }
  if (eventType.startsWith('prayer.')) {
    return {
      category: 'prayer',
      labelId: 'Jadwal Sholat',
      labelAr: 'مواقيت الصلاة',
      colorClass: 'text-emerald-700 dark:text-emerald-400',
      badgeBg: 'bg-transparent border-emerald-500/30',
    };
  }
  return {
    category: 'system',
    labelId: 'Sistem',
    labelAr: 'النظام',
    colorClass: 'text-slate-700 dark:text-slate-300',
    badgeBg: 'bg-transparent border-slate-500/30',
  };
}

/**
 * Extracts canonical numeric sequence from employee IDs like 'emp-095' or 'bbbbbbbb-0095-0000-0000-...'
 */
export function extractEmployeeSequenceNumber(id?: string | null): number | null {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  const empMatch = trimmed.match(/^emp[-_]?(\d+)$/i);
  if (empMatch) {
    const n = parseInt(empMatch[1], 10);
    return Number.isNaN(n) ? null : n;
  }
  const uuidMatch = trimmed.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
  if (uuidMatch) {
    const n = parseInt(uuidMatch[1], 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

/**
 * Checks whether two employee/recipient identifiers refer to the same employee
 * (e.g. 'emp-095' vs 'bbbbbbbb-0095-0000-0000-000000000095' vs 'bbbbbbbb-0095-0000-0000-00000000005f')
 */
export function isSameEmployeeIdentifier(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;

  const seqA = extractEmployeeSequenceNumber(cleanA);
  const seqB = extractEmployeeSequenceNumber(cleanB);
  if (seqA !== null && seqB !== null && seqA === seqB) {
    return true;
  }
  return false;
}

/**
 * Checks whether an AppNotification is addressed to the specified user context
 * (supporting Profile ID, Employee ID, Role-based targeting, and Broadcast scope).
 */
export function isNotificationMatchedForUser(
  notification: AppNotification,
  context?: NotificationRecipientContext
): boolean {
  if (!context) return true;

  const userId = context.userId || context.profileId;
  const profileId = context.profileId || context.userId;
  const employeeId = context.employeeId;
  const employeeCode = context.employeeCode?.trim().toLowerCase() || '';
  const institutionId = context.institutionId;
  const divisionId = context.divisionId;
  const unitId = context.unitId;
  const positionId = context.positionId;
  const roleCodes = context.roleCodes || context.roles;

  const matchesEmployeeCode = (rawVal?: string | null): boolean =>
    Boolean(employeeCode && rawVal && rawVal.trim().toLowerCase() === employeeCode);

  // Direct recipient match (including cross-format employee sequence resolution & employee code)
  if (userId && isSameEmployeeIdentifier(notification.recipient_id, userId)) return true;
  if (profileId && isSameEmployeeIdentifier(notification.recipient_id, profileId)) return true;
  if (userId && notification.employee_id && isSameEmployeeIdentifier(notification.employee_id, userId)) return true;
  if (employeeId && isSameEmployeeIdentifier(notification.recipient_id, employeeId)) return true;
  if (employeeId && notification.employee_id && isSameEmployeeIdentifier(notification.employee_id, employeeId)) return true;
  if (employeeId && notification.target_id && isSameEmployeeIdentifier(notification.target_id, employeeId)) return true;
  if (
    matchesEmployeeCode(notification.recipient_id) ||
    matchesEmployeeCode(notification.employee_id) ||
    matchesEmployeeCode(notification.target_id)
  ) {
    return true;
  }

  // Role-targeted match (e.g. recipient_id is 'role:admin_hr' or 'role:kepala_divisi')
  const isCrossBranchRole = (role: string): boolean =>
    role === 'super_admin' || role === 'pembina_yayasan' || role === 'admin_hr';

  if (notification.recipient_id?.startsWith('role:')) {
    const requiredRole = notification.recipient_id.replace(/^role:/, '');
    if (roleCodes?.includes(requiredRole)) {
      // If scoped by institution, verify matching institution (except cross-branch HR & Yayasan roles)
      if (
        !notification.institution_id ||
        !institutionId ||
        notification.institution_id === institutionId ||
        isCrossBranchRole(requiredRole)
      ) {
        return true;
      }
    }
  }

  if (notification.target_role && roleCodes?.includes(notification.target_role)) {
    if (
      !notification.institution_id ||
      !institutionId ||
      notification.institution_id === institutionId ||
      isCrossBranchRole(notification.target_role)
    ) {
      return true;
    }
  }

  // Broadcast targeting (only when explicitly targeted at broadcast/all/non-user broadcast scopes)
  const explicitScope = (notification.target_scope || '').trim().toLowerCase();
  const isPersonalTarget = explicitScope === 'user' || explicitScope === 'personal';
  if (
    !isPersonalTarget &&
    (notification.recipient_id === 'broadcast-target' ||
      notification.recipient_id === 'all' ||
      explicitScope === 'broadcast' ||
      explicitScope === 'all')
  ) {
    const scope = explicitScope || 'yayasan';
    if (scope === 'yayasan' || scope === 'broadcast' || scope === 'all') return true;

    if (scope === 'institution') {
      return !notification.institution_id || !institutionId || notification.institution_id === institutionId;
    }
    if (scope === 'division') {
      return Boolean(notification.target_id && divisionId && notification.target_id === divisionId);
    }
    if (scope === 'unit') {
      return Boolean(notification.target_id && unitId && notification.target_id === unitId);
    }
    if (scope === 'position') {
      return Boolean(notification.target_id && positionId && notification.target_id === positionId);
    }
    if (scope === 'employee') {
      return Boolean(
        notification.target_id &&
          ((employeeId && isSameEmployeeIdentifier(notification.target_id, employeeId)) ||
            (userId && isSameEmployeeIdentifier(notification.target_id, userId)) ||
            matchesEmployeeCode(notification.target_id))
      );
    }
  }

  return false;
}

/**
 * Generates deterministic deduplication key for event notifications
 * Format: {eventType}:{entityId}:{recipientId}[:dateWindow]
 */
export function generateDeduplicationKey(
  eventType: NotificationEventType,
  entityId: string,
  recipientId: string,
  dateWindow?: string
): string {
  const windowStr = dateWindow ? `:${dateWindow}` : '';
  return `${eventType}:${entityId}:${recipientId}${windowStr}`;
}

// In-Memory Deduplication Store (with timestamp)
const dedupStore: Map<string, number> = new Map();

/**
 * Checks if a notification with this deduplication key was already dispatched recently
 */
export function isDuplicateNotification(
  dedupKey: string,
  windowMs: number = 24 * 60 * 60 * 1000
): boolean {
  if (!dedupKey) return false;
  const recordedAt = dedupStore.get(dedupKey);
  if (!recordedAt) return false;

  const now = Date.now();
  if (now - recordedAt > windowMs) {
    dedupStore.delete(dedupKey);
    return false;
  }

  return true;
}

/**
 * Records notification deduplication key
 */
export function recordNotificationDedup(dedupKey: string): void {
  if (!dedupKey) return;
  dedupStore.set(dedupKey, Date.now());
}

/**
 * Clears deduplication store (for testing)
 */
export function resetDeduplicationStore(): void {
  dedupStore.clear();
}

/**
 * Retry and Delivery Tracking Engine
 */
export interface RetryEvaluation {
  shouldRetry: boolean;
  nextDelayMs: number;
  delayMs: number;
  newRetryCount: number;
  finalStatus: DeliveryStatus;
}

export function evaluatePushRetry(
  currentRetryCount: number,
  maxRetries: number = 5
): RetryEvaluation {
  if (currentRetryCount < maxRetries) {
    const newRetryCount = currentRetryCount + 1;
    // Exponential backoff: attempt 1 = 2000ms, attempt 2 = 4000ms, attempt 3 = 8000ms...
    const delay = Math.pow(2, currentRetryCount) * 1000;
    return {
      shouldRetry: true,
      nextDelayMs: delay,
      delayMs: delay,
      newRetryCount,
      finalStatus: 'pending',
    };
  }

  return {
    shouldRetry: false,
    nextDelayMs: 0,
    delayMs: 0,
    newRetryCount: currentRetryCount,
    finalStatus: 'failed',
  };
}

/**
 * Converts a base64 string to a Uint8Array (for VAPID applicationServerKey)
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Constructs a standardized OS Notification options object with Ponpes At Tibyan branding
 * Optimized for Desktop (Windows 11 / Chrome / Edge) when browser is minimized or in background.
 */
export function buildOsNotificationPayload(notification: AppNotification): {
  title: string;
  options: NotificationOptions;
} {
  return {
    title: notification.title || 'Tibyan Employee Hub',
    options: {
      body: notification.body,
      icon: '/tibyan-icon-192.png',
      badge: '/tibyan-badge-96.png',
      // Unique tag per notification ID ensures Realtime & Server Web Push share the exact same OS tag
      tag: notification.id
        ? `tibyan-${notification.id}`
        : notification.deduplication_key || `tibyan-${Date.now()}`,
      renotify: true,
      requireInteraction: false,
      silent: false,
      vibrate: [300, 100, 300, 100, 300],
      timestamp: notification.created_at ? new Date(notification.created_at).getTime() : Date.now(),
      data: {
        url: notification.action_url || '/',
        id: notification.id,
        event_type: notification.event_type,
        title: notification.title,
        body: notification.body,
        deduplication_key: notification.deduplication_key || null,
        priority: notification.priority || 'normal',
      },
    } as NotificationOptions,
  };
}

/**
 * Permission-safe Web Push Utility
 */
export type PushPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export function getPushPermissionStatus(): PushPermissionStatus {
  if (typeof window === 'undefined') return 'unsupported';
  const win = window as unknown as {
    TibyanNativeAndroid?: {
      isNativeApk?: () => boolean;
      areNotificationsEnabled?: () => boolean;
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
  };
  const nativeBridge = win.TibyanNativeAndroid;
  const isNativeAndroidApk =
    Boolean(nativeBridge?.isNativeApk?.()) ||
    Boolean(win.Capacitor?.isNativePlatform?.()) ||
    (typeof navigator !== 'undefined' && /TibyanAndroidAPK/i.test(navigator.userAgent || ''));
  if (isNativeAndroidApk) {
    try {
      if (typeof nativeBridge?.areNotificationsEnabled === 'function') {
        return nativeBridge.areNotificationsEnabled() ? 'granted' : 'denied';
      }
      return 'granted';
    } catch {
      return 'granted';
    }
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  return Notification.permission as PushPermissionStatus;
}

export function isPushSupported(): boolean {
  return getPushPermissionStatus() !== 'unsupported';
}
