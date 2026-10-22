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

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // Only register in production or when service workers are enabled
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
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
  });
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
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  }
}
