// src/utils/backgroundPushWorker.ts
// Unthrottled Background Ticker using Dedicated Web Worker
// Avoids Chromium/Edge Window Occlusion throttling when browser is minimized or hidden.
// Uses same-origin static worker script compatible with Vercel CSP headers (worker-src 'self').

export interface BackgroundTickerSubscription {
  stop: () => void;
}

export const NOTIFICATION_TICKER_WORKER_PATH = '/workers/notification-ticker.worker.js';

/**
 * Starts an unthrottled background interval ticker that fires a callback
 * every `intervalMs` milliseconds, even when the browser window is minimized or in the background.
 */
export function startBackgroundTicker(
  callback: () => void,
  intervalMs = 10000
): BackgroundTickerSubscription {
  if (typeof window === 'undefined') {
    return { stop: () => {} };
  }

  let worker: Worker | null = null;
  let fallbackTimer: NodeJS.Timeout | null = null;
  let isStopped = false;

  const startFallback = () => {
    if (fallbackTimer || isStopped) return;
    fallbackTimer = setInterval(() => {
      if (!isStopped) {
        callback();
      }
    }, intervalMs);
  };

  // Attempt to use static same-origin Web Worker
  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(NOTIFICATION_TICKER_WORKER_PATH);

      worker.onmessage = (event) => {
        if (!isStopped && event.data === 'TICK') {
          callback();
        }
      };

      worker.onerror = () => {
        // Fallback gracefully to setInterval if worker execution is blocked or fails
        if (worker) {
          try {
            worker.terminate();
          } catch {
            // ignore
          }
          worker = null;
        }
        startFallback();
      };

      worker.postMessage({ type: 'START', interval: intervalMs });
    } catch {
      worker = null;
    }
  }

  // If worker couldn't be constructed (e.g. JSDOM/Vitest environment or unsupported browser)
  if (!worker) {
    startFallback();
  }

  return {
    stop: () => {
      isStopped = true;
      if (worker) {
        try {
          worker.postMessage({ type: 'STOP' });
          worker.terminate();
        } catch {
          // ignore
        }
        worker = null;
      }
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    },
  };
}
