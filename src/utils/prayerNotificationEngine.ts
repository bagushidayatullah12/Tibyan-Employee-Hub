// src/utils/prayerNotificationEngine.ts
// Pure calculation, localization, deduplication, and alarm scheduling helpers
// for the 5 daily obligatory prayer push notifications across all user roles.

import type { PrayerCoordinates } from './prayerAstronomy';
import { getDailyPrayerSchedule, type PrayerTimeEntry } from './prayerTimes';

export const OBLIGATORY_PRAYER_IDS = [
  'subuh',
  'dzuhur',
  'ashar',
  'maghrib',
  'isya',
] as const;

export type ObligatoryPrayerId = (typeof OBLIGATORY_PRAYER_IDS)[number];

export interface PrayerPushPrefs {
  enabled: boolean;
  prayers: Record<ObligatoryPrayerId, boolean>;
}

export interface DuePrayerMatch {
  prayer: PrayerTimeEntry & { id: ObligatoryPrayerId };
  notificationId: string;
  dedupKey: string;
  dateKey: string;
  elapsedSeconds: number;
}

export interface NextPrayerAlarmTarget {
  prayer: PrayerTimeEntry & { id: ObligatoryPrayerId };
  triggerAtMs: number;
  delayMs: number;
  notificationId: string;
  dateKey: string;
}

export const PRAYER_PUSH_ENABLED_STORAGE_KEY = 'tibyan:prayer-push-enabled';
export const PRAYER_AUDIO_PREFS_STORAGE_KEY = 'tibyan:prayer-audio-prefs';
export const PRAYER_SENT_IDS_STORAGE_KEY = 'tibyan:prayer-push-sent-ids-v1';
export const DEFAULT_PRAYER_GRACE_WINDOW_MINUTES = 5;

const DEFAULT_PRAYER_TOGGLES: Record<ObligatoryPrayerId, boolean> = {
  subuh: true,
  dzuhur: true,
  ashar: true,
  maghrib: true,
  isya: true,
};

export function isObligatoryPrayerId(id: string): id is ObligatoryPrayerId {
  return (OBLIGATORY_PRAYER_IDS as readonly string[]).includes(id);
}

/**
 * Formats a Date into local YYYY-MM-DD calendar date key (no UTC drift).
 */
export function formatLocalDateKey(date: Date): string {
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  const yyyy = safe.getFullYear();
  const mm = String(safe.getMonth() + 1).padStart(2, '0');
  const dd = String(safe.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Deterministic notification ID shared between Web/PWA JS and Android Native APK Java
 * so neither side double-notifies the user on the same prayer occurrence.
 */
export function buildPrayerNotificationId(
  prayerId: ObligatoryPrayerId,
  date: Date = new Date()
): string {
  return `prayer-${prayerId}-${formatLocalDateKey(date)}`;
}

/**
 * Deterministic event deduplication key per obligatory prayer per calendar day.
 */
export function buildPrayerDeduplicationKey(
  prayerId: ObligatoryPrayerId,
  date: Date = new Date()
): string {
  return `prayer.time_entered:${prayerId}:${formatLocalDateKey(date)}`;
}

/**
 * Loads user prayer push preferences (defaults enabled for all 5 obligatory prayers
 * for every user and role).
 */
export function loadPrayerPushPrefs(): PrayerPushPrefs {
  let enabled = true;
  const prayers: Record<ObligatoryPrayerId, boolean> = { ...DEFAULT_PRAYER_TOGGLES };

  if (typeof window === 'undefined') {
    return { enabled, prayers };
  }

  try {
    const rawMaster = localStorage.getItem(PRAYER_PUSH_ENABLED_STORAGE_KEY);
    if (rawMaster === 'false' || rawMaster === '0') {
      enabled = false;
    }
  } catch {
    // ignore storage read error
  }

  try {
    const rawAudio = localStorage.getItem(PRAYER_AUDIO_PREFS_STORAGE_KEY);
    if (rawAudio) {
      const parsed = JSON.parse(rawAudio) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const id of OBLIGATORY_PRAYER_IDS) {
          if (typeof parsed[id] === 'boolean') {
            prayers[id] = parsed[id] as boolean;
          }
        }
      }
    }
  } catch {
    // ignore parse error
  }

  return { enabled, prayers };
}

/**
 * Persists prayer push preferences and emits a change notification event.
 */
export function savePrayerPushPrefs(next: PrayerPushPrefs): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(PRAYER_PUSH_ENABLED_STORAGE_KEY, next.enabled ? 'true' : 'false');
  } catch {
    // ignore
  }

  try {
    let existingAudio: Record<string, boolean> = {};
    const raw = localStorage.getItem(PRAYER_AUDIO_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      if (parsed && typeof parsed === 'object') {
        existingAudio = { ...parsed };
      }
    }
    for (const id of OBLIGATORY_PRAYER_IDS) {
      existingAudio[id] = Boolean(next.prayers[id]);
    }
    localStorage.setItem(PRAYER_AUDIO_PREFS_STORAGE_KEY, JSON.stringify(existingAudio));
  } catch {
    // ignore
  }

  try {
    window.dispatchEvent(
      new CustomEvent('tibyan:prayer-push-prefs-changed', { detail: next })
    );
  } catch {
    // ignore
  }
}

export function setPrayerPushEnabled(enabled: boolean): PrayerPushPrefs {
  const current = loadPrayerPushPrefs();
  const updated: PrayerPushPrefs = { ...current, enabled };
  savePrayerPushPrefs(updated);
  return updated;
}

export function setSinglePrayerPushEnabled(
  prayerId: ObligatoryPrayerId,
  enabled: boolean
): PrayerPushPrefs {
  const current = loadPrayerPushPrefs();
  const updated: PrayerPushPrefs = {
    ...current,
    prayers: {
      ...current.prayers,
      [prayerId]: enabled,
    },
  };
  savePrayerPushPrefs(updated);
  return updated;
}

export function getSentPrayerNotificationIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PRAYER_SENT_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function markPrayerNotificationSent(notificationId: string): void {
  if (typeof window === 'undefined' || !notificationId) return;
  try {
    const existing = Array.from(getSentPrayerNotificationIds());
    if (!existing.includes(notificationId)) {
      existing.push(notificationId);
      localStorage.setItem(
        PRAYER_SENT_IDS_STORAGE_KEY,
        JSON.stringify(existing.slice(-120))
      );
    }
  } catch {
    // ignore
  }
}

export function clearSentPrayerNotifications(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PRAYER_SENT_IDS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Generates localized Indonesian / Arabic copy for an obligatory prayer push notification.
 */
export function buildPrayerNotificationContent(
  prayer: PrayerTimeEntry & { id: ObligatoryPrayerId },
  options?: {
    locale?: 'id' | 'ar';
    locationName?: string;
    timezoneLabel?: string;
    date?: Date;
  }
): {
  notificationId: string;
  dedupKey: string;
  title: string;
  body: string;
} {
  const isAr = options?.locale === 'ar';
  const refDate = options?.date || new Date();
  const locationName =
    options?.locationName?.trim() ||
    (isAr ? 'معهد التبيان' : 'Ponpes At Tibyan');
  const tzLabel = options?.timezoneLabel?.trim() || 'WIB';

  const notificationId = buildPrayerNotificationId(prayer.id, refDate);
  const dedupKey = buildPrayerDeduplicationKey(prayer.id, refDate);

  if (isAr) {
    return {
      notificationId,
      dedupKey,
      title: `حان الآن موعد صلاة ${prayer.labelAr} (${prayer.time})`,
      body: `دخل وقت صلاة ${prayer.labelAr} المفروضة حسب توقيت ${locationName}. حيّ على الصلاة، تقبل الله طاعتكم.`,
    };
  }

  return {
    notificationId,
    dedupKey,
    title: `Masuk Waktu Sholat ${prayer.labelId} (${prayer.time} ${tzLabel})`,
    body: `Telah masuk waktu sholat fardhu ${prayer.labelId} untuk wilayah ${locationName}. Mari tunaikan sholat berjamaah tepat waktu.`,
  };
}

/**
 * Evaluates which of the 5 obligatory prayers are currently due within the grace window
 * (e.g., 0 to 5 minutes after entry time) and have not yet been sent today.
 */
export function findDueObligatoryPrayers(
  now: Date,
  coords?: PrayerCoordinates,
  options?: {
    graceWindowMinutes?: number;
    prefs?: PrayerPushPrefs;
    sentIds?: Set<string>;
  }
): DuePrayerMatch[] {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const prefs = options?.prefs || {
    enabled: true,
    prayers: { ...DEFAULT_PRAYER_TOGGLES },
  };
  if (!prefs.enabled) return [];

  const graceSeconds = Math.max(1, options?.graceWindowMinutes ?? DEFAULT_PRAYER_GRACE_WINDOW_MINUTES) * 60;
  const sentIds = options?.sentIds;
  const dateKey = formatLocalDateKey(safeNow);
  const nowTotalSeconds =
    safeNow.getHours() * 3600 + safeNow.getMinutes() * 60 + safeNow.getSeconds();

  const schedule = getDailyPrayerSchedule(safeNow, coords);
  const due: DuePrayerMatch[] = [];

  for (const entry of schedule.mainPrayers) {
    if (!entry.isObligatory || !isObligatoryPrayerId(entry.id)) continue;
    if (!prefs.prayers[entry.id]) continue;

    const prayerSeconds = entry.minutesFromMidnight * 60;
    const elapsedSeconds = nowTotalSeconds - prayerSeconds;

    if (elapsedSeconds >= 0 && elapsedSeconds < graceSeconds) {
      const notificationId = `prayer-${entry.id}-${dateKey}`;
      if (sentIds && sentIds.has(notificationId)) continue;

      due.push({
        prayer: entry as PrayerTimeEntry & { id: ObligatoryPrayerId },
        notificationId,
        dedupKey: `prayer.time_entered:${entry.id}:${dateKey}`,
        dateKey,
        elapsedSeconds,
      });
    }
  }

  return due;
}

/**
 * Computes the exact epoch timestamp of the next upcoming enabled obligatory prayer
 * (either later today or Subuh tomorrow) so a precision setTimeout / native alarm can fire on the exact second.
 */
export function getNextPrayerAlarmTarget(
  now: Date,
  coords?: PrayerCoordinates,
  prefs?: PrayerPushPrefs
): NextPrayerAlarmTarget | null {
  const effectivePrefs = prefs || {
    enabled: true,
    prayers: { ...DEFAULT_PRAYER_TOGGLES },
  };
  if (!effectivePrefs.enabled) return null;

  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const nowMs = safeNow.getTime();

  const tryDay = (dayOffset: number): NextPrayerAlarmTarget | null => {
    const targetDay = new Date(
      safeNow.getFullYear(),
      safeNow.getMonth(),
      safeNow.getDate() + dayOffset,
      12,
      0,
      0,
      0
    );
    const schedule = getDailyPrayerSchedule(targetDay, coords);
    const dateKey = formatLocalDateKey(targetDay);

    for (const entry of schedule.mainPrayers) {
      if (!entry.isObligatory || !isObligatoryPrayerId(entry.id)) continue;
      if (!effectivePrefs.prayers[entry.id]) continue;

      const hour = Math.floor(entry.minutesFromMidnight / 60);
      const minute = entry.minutesFromMidnight % 60;
      const fireAt = new Date(
        targetDay.getFullYear(),
        targetDay.getMonth(),
        targetDay.getDate(),
        hour,
        minute,
        0,
        0
      );
      const triggerAtMs = fireAt.getTime();
      if (triggerAtMs > nowMs) {
        return {
          prayer: entry as PrayerTimeEntry & { id: ObligatoryPrayerId },
          triggerAtMs,
          delayMs: triggerAtMs - nowMs,
          notificationId: `prayer-${entry.id}-${dateKey}`,
          dateKey,
        };
      }
    }
    return null;
  };

  return tryDay(0) ?? tryDay(1);
}
