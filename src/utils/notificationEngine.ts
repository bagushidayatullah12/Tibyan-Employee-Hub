// src/utils/notificationEngine.ts
// Pure utility engine for Announcement targeting, notification deduplication, retry tracking, and permission-safe PWA Web Push

import { Announcement, AnnouncementTargetScope } from '@/types/announcement';
import { NotificationEventType, DeliveryStatus } from '@/types/notification';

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
 * Permission-safe Web Push Utility
 */
export type PushPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export function getPushPermissionStatus(): PushPermissionStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  return Notification.permission as PushPermissionStatus;
}

export function isPushSupported(): boolean {
  return getPushPermissionStatus() !== 'unsupported';
}
