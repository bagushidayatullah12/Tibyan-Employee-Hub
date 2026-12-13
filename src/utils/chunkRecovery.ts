// src/utils/chunkRecovery.ts
// Self-healing stale-deployment chunk & MIME mismatch recovery for Vite SPA + PWA.
// Strictly preserves push notification SW user-state cache ('tibyan-sw-state-v1').

export const CHUNK_RECOVERY_STORAGE_KEY = 'tibyan_chunk_recovery_ts';
export const CHUNK_RECOVERY_COOLDOWN_MS = 30_000;

const STALE_CHUNK_ERROR_PATTERNS: readonly RegExp[] = [
  /Expected a JavaScript-or-Wasm module script/i,
  /Failed to load module script/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
  /ChunkLoadError/i,
];

let runtimeChunkRecoveryInstalled = false;

export function isChunkLoadErrorMessage(message?: string | null): boolean {
  if (!message) return false;
  return STALE_CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export function canAttemptChunkRecovery(nowMs = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const lastTs = Number(window.sessionStorage.getItem(CHUNK_RECOVERY_STORAGE_KEY) || '0');
    if (Number.isFinite(lastTs) && lastTs > 0 && nowMs - lastTs < CHUNK_RECOVERY_COOLDOWN_MS) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function markAppMounted(): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __TIBYAN_APP_MOUNTED__?: boolean }).__TIBYAN_APP_MOUNTED__ = true;
}

export async function purgeStaleShellCaches(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  try {
    const keys = await caches.keys();
    const shellKeys = keys.filter((key) => key.startsWith('tibyan-hub-shell-'));
    await Promise.all(shellKeys.map((key) => caches.delete(key)));
    return shellKeys;
  } catch {
    return [];
  }
}

export async function triggerStaleChunkRecovery(options?: {
  reload?: () => void;
  nowMs?: number;
}): Promise<boolean> {
  const nowMs = options?.nowMs ?? Date.now();
  if (!canAttemptChunkRecovery(nowMs)) {
    return false;
  }

  try {
    window.sessionStorage.setItem(CHUNK_RECOVERY_STORAGE_KEY, String(nowMs));
  } catch {
    // ignore storage errors
  }

  await purgeStaleShellCaches();

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.update().catch(() => {})));
    } catch {
      // ignore SW update failures
    }
  }

  if (typeof options?.reload === 'function') {
    options.reload();
  } else if (typeof window !== 'undefined' && window.location) {
    window.location.reload();
  }

  return true;
}

export function installRuntimeChunkRecovery(options?: { reload?: () => void }): () => void {
  if (typeof window === 'undefined' || runtimeChunkRecoveryInstalled) {
    return () => {};
  }
  runtimeChunkRecoveryInstalled = true;

  const handleVitePreloadError = (event: Event) => {
    event.preventDefault();
    void triggerStaleChunkRecovery(options);
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : String((reason as { message?: unknown })?.message || '');
    if (isChunkLoadErrorMessage(message)) {
      event.preventDefault();
      void triggerStaleChunkRecovery(options);
    }
  };

  window.addEventListener('vite:preloadError', handleVitePreloadError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);

  return () => {
    runtimeChunkRecoveryInstalled = false;
    window.removeEventListener('vite:preloadError', handleVitePreloadError);
    window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  };
}

export function resetChunkRecoveryForTests(): void {
  runtimeChunkRecoveryInstalled = false;
}
