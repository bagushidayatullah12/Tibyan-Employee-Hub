// src/utils/notificationSound.ts
// Notification ringtone resolver & playback engine for Desktop/PC browsers and Mobile Web/PWA.
// Uses the official Ponpes At Tibyan MP3 ringtones mapped by notification category & leave approval stage.

export type NotificationSoundVariant =
  | 'leave_stage_1'
  | 'leave_stage_2'
  | 'leave_stage_3'
  | 'leave_stage_4'
  | 'announcement'
  | 'general';

export interface ResolveNotificationSoundInput {
  event_type?: string | null;
  priority?: string | null;
  id?: string | null;
  title?: string | null;
  body?: string | null;
  deduplication_key?: string | null;
  action_url?: string | null;
  soundVariant?: string | null;
  stage?: number | null;
}

export interface PlayNotificationSoundOptions {
  variant?: NotificationSoundVariant;
  notificationId?: string;
  force?: boolean;
}

export const NOTIFICATION_SOUND_PREF_KEY = 'tibyan_notification_sound_enabled_v1';
export const NOTIFICATION_SOUND_WAV_PATH = '/sounds/tibyan-notification.wav';

export const NOTIFICATION_SOUND_PATHS: Record<NotificationSoundVariant, string> = {
  leave_stage_1: '/ringtones/tahap-1-cuti.mp3',
  leave_stage_2: '/ringtones/tahap-2-cuti.mp3',
  leave_stage_3: '/ringtones/tahap-3-cuti.mp3',
  leave_stage_4: '/ringtones/tahap-4-cuti.mp3',
  announcement: '/ringtones/pengumuman.mp3',
  general: '/ringtones/notifikasi-umum.mp3',
};

export const NOTIFICATION_ANDROID_CHANNELS: Record<NotificationSoundVariant, string> = {
  leave_stage_1: 'tibyan_cuti_tahap_1_v1',
  leave_stage_2: 'tibyan_cuti_tahap_2_v1',
  leave_stage_3: 'tibyan_cuti_tahap_3_v1',
  leave_stage_4: 'tibyan_cuti_tahap_4_v1',
  announcement: 'tibyan_pengumuman_v1',
  general: 'tibyan_notifikasi_umum_v1',
};

const VALID_SOUND_VARIANTS = new Set<NotificationSoundVariant>([
  'leave_stage_1',
  'leave_stage_2',
  'leave_stage_3',
  'leave_stage_4',
  'announcement',
  'general',
]);

const SOUND_COOLDOWN_MS = 650;
const MAX_TRACKED_SOUND_IDS = 300;

interface ChimeNote {
  freq: number;
  delaySec: number;
  durationSec: number;
  gain: number;
}

const CHIME_FALLBACK_NOTES: Record<NotificationSoundVariant, readonly ChimeNote[]> = {
  leave_stage_1: [
    { freq: 523.25, delaySec: 0.0, durationSec: 0.28, gain: 0.2 },
    { freq: 659.25, delaySec: 0.1, durationSec: 0.36, gain: 0.22 },
  ],
  leave_stage_2: [
    { freq: 587.33, delaySec: 0.0, durationSec: 0.28, gain: 0.2 },
    { freq: 739.99, delaySec: 0.1, durationSec: 0.36, gain: 0.22 },
  ],
  leave_stage_3: [
    { freq: 659.25, delaySec: 0.0, durationSec: 0.28, gain: 0.2 },
    { freq: 880.0, delaySec: 0.1, durationSec: 0.36, gain: 0.22 },
  ],
  leave_stage_4: [
    { freq: 587.33, delaySec: 0.0, durationSec: 0.25, gain: 0.2 },
    { freq: 880.0, delaySec: 0.1, durationSec: 0.28, gain: 0.22 },
    { freq: 1174.66, delaySec: 0.2, durationSec: 0.42, gain: 0.24 },
  ],
  announcement: [
    { freq: 587.33, delaySec: 0.0, durationSec: 0.32, gain: 0.22 },
    { freq: 783.99, delaySec: 0.12, durationSec: 0.34, gain: 0.22 },
    { freq: 1046.5, delaySec: 0.24, durationSec: 0.48, gain: 0.24 },
  ],
  general: [
    { freq: 587.33, delaySec: 0.0, durationSec: 0.3, gain: 0.21 },
    { freq: 739.99, delaySec: 0.11, durationSec: 0.34, gain: 0.21 },
    { freq: 880.0, delaySec: 0.22, durationSec: 0.42, gain: 0.23 },
  ],
};

interface BrowserAudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

interface NavigatorWithUserActivation {
  userActivation?: {
    hasBeenActive?: boolean;
    isActive?: boolean;
  };
}

let sharedAudioContext: AudioContext | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let unlockListenersAttached = false;
let userGestureUnlocked = false;
let lastChimePlayedAtMs = 0;
const playedSoundIds = new Set<string>();

function isUserAudioActivationPending(): boolean {
  if (userGestureUnlocked) return false;
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as NavigatorWithUserActivation;
  if (nav.userActivation && typeof nav.userActivation.hasBeenActive === 'boolean') {
    return !nav.userActivation.hasBeenActive;
  }
  return false;
}

function isAutoplayBlockedError(err: unknown): boolean {
  if (!err) return false;
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  if (name === 'NotAllowedError') return true;
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
  return /not allowed|user gesture|autoplay|didn't interact/i.test(msg);
}

function resolveAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as BrowserAudioWindow;
  if (typeof win.AudioContext === 'function') {
    return win.AudioContext;
  }
  if (typeof win.webkitAudioContext === 'function') {
    return win.webkitAudioContext;
  }
  return null;
}

function getOrCreateAudioContext(): AudioContext | null {
  // Never instantiate AudioContext before a user gesture when UserActivation API reports inactive;
  // creating AudioContext prematurely causes Chrome to log autoplay policy warnings in DevTools.
  if ((!sharedAudioContext || sharedAudioContext.state !== 'running') && isUserAudioActivationPending()) {
    return null;
  }
  const Ctor = resolveAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    try {
      sharedAudioContext = new Ctor();
    } catch {
      sharedAudioContext = null;
      return null;
    }
  }
  return sharedAudioContext;
}

function trackPlayedSoundId(notificationId: string): void {
  if (playedSoundIds.has(notificationId)) return;
  playedSoundIds.add(notificationId);
  while (playedSoundIds.size > MAX_TRACKED_SOUND_IDS) {
    const oldest = playedSoundIds.values().next().value;
    if (!oldest) break;
    playedSoundIds.delete(oldest);
  }
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFICATION_SOUND_PREF_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(
      new CustomEvent('tibyan:notification-sound-pref-changed', { detail: { enabled } })
    );
  } catch {
    // ignore storage errors
  }
}

function extractLeaveApprovalStage(
  stage: number | null | undefined,
  dedupKey: string,
  title: string,
  body: string
): 1 | 2 | 3 | 4 | null {
  if (typeof stage === 'number' && Number.isInteger(stage) && stage >= 1 && stage <= 4) {
    return stage as 1 | 2 | 3 | 4;
  }
  const dedupStepMatch = dedupKey.match(/:step-([1-4])(?::|$)/);
  if (dedupStepMatch) {
    return Number(dedupStepMatch[1]) as 1 | 2 | 3 | 4;
  }
  const titleStageMatch = title.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i);
  if (titleStageMatch) {
    return Number(titleStageMatch[1]) as 1 | 2 | 3 | 4;
  }
  const bodyStageMatch = body.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i);
  if (bodyStageMatch) {
    return Number(bodyStageMatch[1]) as 1 | 2 | 3 | 4;
  }
  return null;
}

export function getNotificationSoundUrl(variant: NotificationSoundVariant): string {
  return NOTIFICATION_SOUND_PATHS[variant] || NOTIFICATION_SOUND_PATHS.general;
}

export function getAndroidNotificationChannelId(variant: NotificationSoundVariant): string {
  return NOTIFICATION_ANDROID_CHANNELS[variant] || NOTIFICATION_ANDROID_CHANNELS.general;
}

export function resolveNotificationSoundVariant(
  input?: ResolveNotificationSoundInput
): NotificationSoundVariant {
  if (!input) return 'general';

  const explicitVariant = String(input.soundVariant || '')
    .trim()
    .toLowerCase() as NotificationSoundVariant;
  if (VALID_SOUND_VARIANTS.has(explicitVariant)) {
    return explicitVariant;
  }

  const eventType = String(input.event_type || '').trim().toLowerCase();
  const dedupKey = String(input.deduplication_key || '').trim().toLowerCase();
  const title = String(input.title || '').trim().toLowerCase();
  const body = String(input.body || '').trim().toLowerCase();
  const combinedText = `${title} ${body}`;

  const isNonApprovalLeaveText =
    /\b(ditolak|tidak disetujui|antrean|menunggu persetujuan|permohonan cuti terkirim|pengajuan cuti baru)\b/i.test(
      combinedText
    );

  // 1. Approved leave stage ringtones (Tahap 1..4)
  if (eventType !== 'leave.submitted' && eventType !== 'leave.rejected' && !isNonApprovalLeaveText) {
    const isLeaveApproval =
      eventType === 'leave.approved' ||
      dedupKey.startsWith('leave.approved:') ||
      (combinedText.includes('cuti') && combinedText.includes('disetujui'));

    if (isLeaveApproval) {
      const stageNum = extractLeaveApprovalStage(input.stage, dedupKey, title, body);
      if (stageNum === 1) return 'leave_stage_1';
      if (stageNum === 2) return 'leave_stage_2';
      if (stageNum === 3) return 'leave_stage_3';
      if (stageNum === 4) return 'leave_stage_4';
    }
  }

  // 2. Announcement notifications
  if (
    eventType === 'announcement.published' ||
    eventType.startsWith('announcement.') ||
    dedupKey.startsWith('announcement.') ||
    title.startsWith('pengumuman') ||
    /\bpengumuman\s+baru\b/i.test(title)
  ) {
    return 'announcement';
  }

  // 3. All other notifications (permission, payroll, leave submitted/rejected, prayer, general)
  return 'general';
}

export function initNotificationSoundUnlock(): void {
  if (typeof window === 'undefined' || unlockListenersAttached) return;
  unlockListenersAttached = true;

  const detachUnlockListeners = () => {
    window.removeEventListener('click', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
    window.removeEventListener('touchend', unlockHandler);
    unlockListenersAttached = false;
  };

  const unlockHandler = () => {
    if (isUserAudioActivationPending()) {
      return;
    }
    userGestureUnlocked = true;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            detachUnlockListeners();
          }
        })
        .catch(() => {});
      return;
    }
    if (ctx.state === 'running') {
      detachUnlockListeners();
    }
  };

  // Use Chromium-blessed user activation gestures (click, keydown, touchend) rather than
  // pointerdown/touchstart so AudioContext is never constructed before gesture activation completes.
  window.addEventListener('click', unlockHandler, { passive: true });
  window.addEventListener('keydown', unlockHandler, { passive: true });
  window.addEventListener('touchend', unlockHandler, { passive: true });
}

function playWebAudioChimeFallback(variant: NotificationSoundVariant): boolean {
  if (isUserAudioActivationPending() && sharedAudioContext?.state !== 'running') {
    return false;
  }
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    if (isUserAudioActivationPending()) {
      return false;
    }
    void ctx.resume().catch(() => {});
  }

  if (ctx.state === 'suspended') {
    return false;
  }

  try {
    const notes = CHIME_FALLBACK_NOTES[variant] || CHIME_FALLBACK_NOTES.general;
    const baseTime = ctx.currentTime + 0.015;

    for (const note of notes) {
      const startTime = baseTime + note.delaySec;
      const stopTime = startTime + note.durationSec;

      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, startTime + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, stopTime);
      gainNode.connect(ctx.destination);

      const fundamentalOsc = ctx.createOscillator();
      fundamentalOsc.type = 'sine';
      fundamentalOsc.frequency.setValueAtTime(note.freq, startTime);
      fundamentalOsc.connect(gainNode);
      fundamentalOsc.start(startTime);
      fundamentalOsc.stop(stopTime + 0.02);
      fundamentalOsc.onended = () => {
        try {
          fundamentalOsc.disconnect();
          gainNode.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.0001, startTime);
      overtoneGain.gain.exponentialRampToValueAtTime(note.gain * 0.26, startTime + 0.01);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + note.durationSec * 0.72);
      overtoneGain.connect(ctx.destination);

      const overtoneOsc = ctx.createOscillator();
      overtoneOsc.type = 'triangle';
      overtoneOsc.frequency.setValueAtTime(note.freq * 2, startTime);
      overtoneOsc.connect(overtoneGain);
      overtoneOsc.start(startTime);
      overtoneOsc.stop(startTime + note.durationSec * 0.75);
      overtoneOsc.onended = () => {
        try {
          overtoneOsc.disconnect();
          overtoneGain.disconnect();
        } catch {
          // ignore cleanup errors
        }
      };
    }

    return true;
  } catch {
    return false;
  }
}

function isUnmockedJsdomAudioEnv(audio?: HTMLAudioElement | null): boolean {
  const isJsdomOrVitest =
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) ||
    (typeof process !== 'undefined' && Boolean(process.env?.VITEST));
  if (!isJsdomOrVitest) return false;
  const playMocked = Boolean(audio && typeof audio.play === 'function' && 'mock' in audio.play);
  const pauseMocked = Boolean(audio && typeof audio.pause === 'function' && 'mock' in audio.pause);
  const ctorMocked = typeof Audio === 'function' && 'mock' in Audio;
  return !(ctorMocked || playMocked || pauseMocked);
}

function playRingtoneAudioFile(variant: NotificationSoundVariant): boolean {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return playWebAudioChimeFallback(variant);
  }

  try {
    if (activeHtmlAudio) {
      if (!isUnmockedJsdomAudioEnv(activeHtmlAudio)) {
        try {
          activeHtmlAudio.pause();
          activeHtmlAudio.currentTime = 0;
        } catch {
          // ignore reset errors on previous audio
        }
      }
      activeHtmlAudio = null;
    }

    const audio = new Audio(getNotificationSoundUrl(variant));
    audio.loop = false;
    audio.volume = 0.9;
    audio.preload = 'auto';

    if (isUnmockedJsdomAudioEnv(audio)) {
      return true;
    }

    activeHtmlAudio = audio;
    audio.onended = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
    };

    if (typeof audio.play === 'function') {
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (activeHtmlAudio === audio) {
            activeHtmlAudio = null;
          }
          // When browser autoplay policy blocks HTML5 audio before user gesture, do not escalate
          // to new AudioContext() — WebAudio obeys the same policy and only emits DevTools warnings.
          if (isAutoplayBlockedError(err) || isUserAudioActivationPending()) {
            return;
          }
          playWebAudioChimeFallback(variant);
        });
      }
    }
    return true;
  } catch {
    return playWebAudioChimeFallback(variant);
  }
}

/**
 * Plays the configured Ponpes At Tibyan MP3 ringtone once (never looping), deduplicated per notificationId
 * and protected by a short cooldown to prevent overlapping bursts across batch syncs.
 */
export function playDistinctiveNotificationSound(
  options?: PlayNotificationSoundOptions
): boolean {
  if (typeof window === 'undefined') return false;

  const force = Boolean(options?.force);
  if (!isNotificationSoundEnabled() && !force) {
    return false;
  }

  const notificationId = options?.notificationId?.trim();
  if (notificationId && playedSoundIds.has(notificationId) && !force) {
    return false;
  }

  const nowMs = Date.now();
  if (!force && nowMs - lastChimePlayedAtMs < SOUND_COOLDOWN_MS) {
    if (notificationId) {
      trackPlayedSoundId(notificationId);
    }
    return false;
  }

  const variant: NotificationSoundVariant = options?.variant || 'general';
  const played = playRingtoneAudioFile(variant) || playWebAudioChimeFallback(variant);
  if (played) {
    lastChimePlayedAtMs = nowMs;
    if (notificationId) {
      trackPlayedSoundId(notificationId);
    }
  }
  return played;
}

export function resetNotificationSoundStateForTests(): void {
  lastChimePlayedAtMs = 0;
  playedSoundIds.clear();
  sharedAudioContext = null;
  userGestureUnlocked = false;
  if (activeHtmlAudio) {
    if (!isUnmockedJsdomAudioEnv(activeHtmlAudio)) {
      try {
        activeHtmlAudio.pause();
      } catch {
        // ignore
      }
    }
    activeHtmlAudio = null;
  }
}

if (typeof window !== 'undefined') {
  initNotificationSoundUnlock();
}
