export type NativeBackOutcome = 'overlay' | 'dom-dialog' | 'history' | 'root';

interface OverlayEntry {
  token: string;
  priority: number;
  order: number;
  onClose: () => void;
}

const GUARD_STATE_KEY = '__tibyanOverlayDepth';

let listenersInstalled = false;
let entrySequence = 0;
let pushedGuardDepth = 0;
let pendingRewindAckCount = 0;
let rewindExpireTimer: ReturnType<typeof setTimeout> | null = null;
let historySyncScheduled = false;

const overlayStack: OverlayEntry[] = [];

function armRewindAck(): void {
  pendingRewindAckCount += 1;
  if (rewindExpireTimer !== null) {
    clearTimeout(rewindExpireTimer);
  }
  // Auto-expire in environments (such as jsdom) where history.go(-1) may not emit popstate
  rewindExpireTimer = setTimeout(() => {
    pendingRewindAckCount = 0;
    rewindExpireTimer = null;
  }, 150);
}

function clearRewindAck(): void {
  pendingRewindAckCount = 0;
  if (rewindExpireTimer !== null) {
    clearTimeout(rewindExpireTimer);
    rewindExpireTimer = null;
  }
}

declare global {
  interface Window {
    __tibyanHandleNativeBack?: () => NativeBackOutcome;
  }
}

interface BridgeHostWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
  };
}

function getHostWindow(): BridgeHostWindow | null {
  return typeof window !== 'undefined' ? (window as BridgeHostWindow) : null;
}

function isNativeAndroidHost(): boolean {
  const win = getHostWindow();
  if (!win) return false;
  try {
    if (win.TibyanNativeAndroid?.isNativeApk?.()) return true;
    if (win.TibyanNativeAndroid) return true;
    if (win.Capacitor?.isNativePlatform?.()) return true;
  } catch {
    // Ignore host inspection errors
  }
  return false;
}

function notifyNativeOverlayState(): void {
  const win = getHostWindow();
  if (!win) return;
  try {
    win.TibyanNativeAndroid?.setHasOpenOverlay?.(overlayStack.length > 0);
  } catch {
    // Ignore native bridge notification errors
  }
}

function getHistoryGuardDepth(state: unknown): number {
  if (!state || typeof state !== 'object') return 0;
  const raw = (state as Record<string, unknown>)[GUARD_STATE_KEY];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

function syncBrowserHistoryGuardNow(): void {
  historySyncScheduled = false;
  const win = getHostWindow();
  if (!win || isNativeAndroidHost()) return;
  if (typeof win.history?.pushState !== 'function' || typeof win.history?.go !== 'function') {
    return;
  }

  const targetDepth = overlayStack.length;
  const currentGuardDepth = getHistoryGuardDepth(win.history.state);

  if (targetDepth > pushedGuardDepth) {
    clearRewindAck();
    while (pushedGuardDepth < targetDepth) {
      pushedGuardDepth += 1;
      const baseState =
        win.history.state && typeof win.history.state === 'object'
          ? (win.history.state as Record<string, unknown>)
          : {};
      win.history.pushState(
        {
          ...baseState,
          [GUARD_STATE_KEY]: pushedGuardDepth,
        },
        ''
      );
    }
    return;
  }

  if (targetDepth < pushedGuardDepth) {
    if (currentGuardDepth > targetDepth) {
      const delta = currentGuardDepth - targetDepth;
      pushedGuardDepth = targetDepth;
      armRewindAck();
      win.history.go(-delta);
    } else {
      pushedGuardDepth = currentGuardDepth;
    }
  }
}

function scheduleBrowserHistorySync(): void {
  const win = getHostWindow();
  if (!win || isNativeAndroidHost() || historySyncScheduled) return;
  historySyncScheduled = true;
  queueMicrotask(syncBrowserHistoryGuardNow);
}

function sortOverlayStack(): void {
  overlayStack.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.order - b.order;
  });
}

function popAndCloseTopOverlay(): boolean {
  if (overlayStack.length === 0) return false;
  const top = overlayStack.pop();
  notifyNativeOverlayState();
  if (top) {
    top.onClose();
  }
  return true;
}

function handleWindowPopState(event: PopStateEvent): void {
  const win = getHostWindow();
  if (!win) return;

  if (pendingRewindAckCount > 0) {
    pendingRewindAckCount -= 1;
    if (pendingRewindAckCount === 0) {
      clearRewindAck();
    }
    event.stopImmediatePropagation();
    return;
  }

  if (overlayStack.length === 0) return;

  event.stopImmediatePropagation();
  const stateDepth = getHistoryGuardDepth(win.history.state);
  pushedGuardDepth = Math.min(Math.max(0, pushedGuardDepth - 1), stateDepth);
  popAndCloseTopOverlay();
}

function handleWindowKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  if (overlayStack.length === 0) return;

  event.preventDefault();
  event.stopPropagation();
  popAndCloseTopOverlay();
  scheduleBrowserHistorySync();
}

function hasVisibleDomDialogFallback(): boolean {
  if (typeof document === 'undefined') return false;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  for (let i = dialogs.length - 1; i >= 0; i -= 1) {
    const el = dialogs[i];
    if (el.offsetParent !== null || el.getClientRects().length > 0 || el.dataset.open !== 'false') {
      return true;
    }
  }
  return false;
}

/**
 * Invoked by Android MainActivity OnBackPressedCallback (or tests) to resolve
 * system back navigation in deterministic LIFO priority order:
 * 1. Top-most registered modal/overlay (`PrayerLocationModal` -> `PrayerScheduleModal`, etc.)
 * 2. Fallback open `aria-modal` DOM dialog via Escape event
 * 3. Client-side React Router history (`idx > 0`)
 * 4. True root `'root'` when safe for the host OS to background/exit
 */
export function handleNativeBackRequest(): NativeBackOutcome {
  installOverlayBackListeners();
  const win = getHostWindow();

  if (popAndCloseTopOverlay()) {
    scheduleBrowserHistorySync();
    return 'overlay';
  }

  if (win && hasVisibleDomDialogFallback()) {
    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    win.dispatchEvent(escEvent);
    return 'dom-dialog';
  }

  if (win) {
    const historyState = win.history.state as { idx?: unknown } | null | undefined;
    const routerIdx = typeof historyState?.idx === 'number' ? historyState.idx : 0;
    if (routerIdx > 0) {
      win.history.back();
      return 'history';
    }
  }

  return 'root';
}

/**
 * Registers global popstate capture, top-most Escape handling, and the native Android
 * `window.__tibyanHandleNativeBack` entry point before router initialization.
 */
export function installOverlayBackListeners(): void {
  const win = getHostWindow();
  if (!win) return;

  win.__tibyanHandleNativeBack = handleNativeBackRequest;

  if (listenersInstalled) return;
  listenersInstalled = true;

  win.addEventListener('popstate', handleWindowPopState, true);
  win.addEventListener('keydown', handleWindowKeyDown, true);
}

/**
 * Registers an open overlay in the LIFO hardware-back / Escape / popstate guard stack.
 */
export function registerOverlayBackHandler(
  token: string,
  onClose: () => void,
  priority = 10
): () => void {
  installOverlayBackListeners();

  const existingIdx = overlayStack.findIndex((entry) => entry.token === token);
  if (existingIdx >= 0) {
    overlayStack[existingIdx].onClose = onClose;
    overlayStack[existingIdx].priority = priority;
  } else {
    entrySequence += 1;
    overlayStack.push({
      token,
      priority,
      order: entrySequence,
      onClose,
    });
  }

  sortOverlayStack();
  notifyNativeOverlayState();
  scheduleBrowserHistorySync();

  return () => {
    unregisterOverlayBackHandler(token);
  };
}

/**
 * Updates an already-registered overlay's close callback without mutating stack order.
 */
export function updateOverlayBackCloser(token: string, onClose: () => void): void {
  const entry = overlayStack.find((item) => item.token === token);
  if (entry) {
    entry.onClose = onClose;
  }
}

/**
 * Removes an overlay from the LIFO stack when closed via UI controls or unmount.
 */
export function unregisterOverlayBackHandler(token: string): void {
  const idx = overlayStack.findIndex((entry) => entry.token === token);
  if (idx >= 0) {
    overlayStack.splice(idx, 1);
    notifyNativeOverlayState();
  }
  scheduleBrowserHistorySync();
}

export function getActiveOverlayIds(): string[] {
  return overlayStack.map((entry) => entry.token);
}

export function resetOverlayBackStackForTests(): void {
  overlayStack.length = 0;
  pushedGuardDepth = 0;
  clearRewindAck();
  historySyncScheduled = false;
  notifyNativeOverlayState();

  const win = getHostWindow();
  if (win && win.history?.state && typeof win.history.state === 'object') {
    const stateObj = win.history.state as Record<string, unknown>;
    if (GUARD_STATE_KEY in stateObj) {
      const rest = { ...stateObj };
      delete rest[GUARD_STATE_KEY];
      try {
        win.history.replaceState(rest, '');
      } catch {
        // Ignore replaceState failure in restricted test envs
      }
    }
  }
}

if (typeof window !== 'undefined') {
  installOverlayBackListeners();
}
