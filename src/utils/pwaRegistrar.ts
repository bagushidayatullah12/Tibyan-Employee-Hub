// src/utils/pwaRegistrar.ts
// Service worker registrar with safe update prompt listener (non-blocking)

export interface PWAUpdateState {
  hasUpdate: boolean;
  registration: ServiceWorkerRegistration | null;
}

let updateListeners: ((state: PWAUpdateState) => void)[] = [];
let currentUpdateState: PWAUpdateState = {
  hasUpdate: false,
  registration: null,
};
let isReloadingForUpdate = false;

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // Register service worker for both production and localhost development
  // In development, sw.js bypasses caching to protect Vite HMR while enabling full Web Push & Background Notifications
  const startRegistration = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Check for updates
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;

          installingWorker.addEventListener('statechange', () => {
            if (
              installingWorker.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              // New update available! Notify listeners
              currentUpdateState = {
                hasUpdate: true,
                registration,
              };
              updateListeners.forEach((fn) => fn(currentUpdateState));
            }
          });
        });
      })
      .catch(() => {
        // Graceful fallback
      });
  };

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    startRegistration();
  } else {
    window.addEventListener('load', startRegistration, { once: true });
  }
}

/**
 * Ensures Service Worker is registered and ready without infinite hanging
 */
export async function ensureServiceWorkerReady(
  timeoutMs = 4000
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  // 1. Fast check existing active registration
  try {
    const existingReg = await navigator.serviceWorker.getRegistration('/').catch(() => null);
    if (existingReg && existingReg.active && typeof existingReg.showNotification === 'function') {
      return existingReg;
    }
  } catch {
    // Continue to race
  }

  // 2. Race navigator.serviceWorker.ready with timeout
  const readyPromise = navigator.serviceWorker.ready.catch(() => null);
  const timeoutPromise = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), timeoutMs);
  });

  const reg = await Promise.race([readyPromise, timeoutPromise]);
  if (reg && typeof reg.showNotification === 'function') {
    return reg;
  }

  // 3. Proactive on-demand registration fallback
  try {
    const newReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
    if (newReg && typeof newReg.showNotification === 'function') {
      return newReg;
    }
  } catch {
    // fallback
  }

  return null;
}

export function onPwaUpdateAvailable(callback: (state: PWAUpdateState) => void): () => void {
  updateListeners.push(callback);
  if (currentUpdateState.hasUpdate) {
    callback(currentUpdateState);
  }
  return () => {
    updateListeners = updateListeners.filter((fn) => fn !== callback);
  };
}

export function applyPwaUpdate(registration: ServiceWorkerRegistration | null): void {
  if (registration && registration.waiting) {
    // Listen for controllerchange to reload safely once new worker is active
    if (!isReloadingForUpdate && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!isReloadingForUpdate) {
          isReloadingForUpdate = true;
          window.location.reload();
        }
      });
    }

    registration.waiting.postMessage({ type: 'SKIP_WAITING' });

    // Fallback reload if controllerchange doesn't fire within 800ms
    setTimeout(() => {
      if (!isReloadingForUpdate) {
        isReloadingForUpdate = true;
        window.location.reload();
      }
    }, 800);
  }
}

/**
 * Sends a message payload directly to the active Service Worker
 */
export function postMessageToServiceWorker(message: unknown): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(message);
    } else {
      navigator.serviceWorker.ready.then((reg) => {
        reg.active?.postMessage(message);
      }).catch(() => {});
    }
  } catch {
    // ignore
  }
}
