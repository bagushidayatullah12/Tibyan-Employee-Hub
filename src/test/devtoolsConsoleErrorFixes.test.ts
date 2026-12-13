import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHUNK_RECOVERY_STORAGE_KEY,
  canAttemptChunkRecovery,
  installRuntimeChunkRecovery,
  isChunkLoadErrorMessage,
  resetChunkRecoveryForTests,
  triggerStaleChunkRecovery,
} from '../utils/chunkRecovery';
import {
  initNotificationSoundUnlock,
  playDistinctiveNotificationSound,
  resetNotificationSoundStateForTests,
} from '../utils/notificationSound';

const rootDir = path.resolve(__dirname, '../..');

describe('DevTools Console Fixes — Module Script MIME & AudioContext Autoplay Policy', () => {
  describe('1. Vercel SPA Rewrite & Cache-Control Configuration (vercel.json)', () => {
    const vercel = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf-8')
    ) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites: Array<{ source: string; destination: string }>;
    };

    it('never rewrites hashed /assets/* or static JS/CSS/Wasm/media files to /index.html', () => {
      const spaRewrite = vercel.rewrites.find((r) => r.destination === '/index.html');
      expect(spaRewrite).toBeDefined();

      const regex = new RegExp(`^${spaRewrite!.source}$`);

      // Real SPA routes MUST still rewrite to /index.html
      const spaRoutes = [
        '/',
        '/login',
        '/employees',
        '/leave',
        '/permissions',
        '/notifications',
        '/careers',
        '/verify',
        '/verify/paycheck/SLIP-2026-01',
        '/verify/letter/SK.2026.01',
      ];
      for (const route of spaRoutes) {
        expect(regex.test(route), `SPA route ${route} should match /index.html rewrite`).toBe(true);
      }

      // Missing/stale module scripts and static assets MUST NOT rewrite to text/html
      const staticAssets = [
        '/assets/motion-2g3su04l.js',
        '/assets/index-C_CufAPS.js',
        '/assets/index-abc123.css',
        '/assets/module.wasm',
        '/sw.js',
        '/manifest.webmanifest',
        '/fonts/plus-jakarta-sans-latin-var.woff2',
        '/ringtones/tahap-1-cuti.mp3',
        '/sounds/tibyan-notification.wav',
        '/workers/notification-ticker.worker.js',
        '/tibyan-employee-hub.apk',
        '/version.json',
        '/favicon.ico',
      ];
      for (const asset of staticAssets) {
        expect(
          regex.test(asset),
          `Static asset ${asset} must NEVER be rewritten to /index.html (prevents text/html MIME error)`
        ).toBe(false);
      }
    });

    it('enforces no-cache on / and /index.html while keeping immutable caching on /assets/*', () => {
      const rootHeader = vercel.headers.find((h) => h.source === '/');
      const indexHeader = vercel.headers.find((h) => h.source === '/index.html');
      const assetsHeader = vercel.headers.find((h) => h.source === '/assets/(.*)');

      expect(rootHeader?.headers.find((h) => h.key === 'Cache-Control')?.value).toContain('no-cache');
      expect(indexHeader?.headers.find((h) => h.key === 'Cache-Control')?.value).toContain('no-cache');
      expect(assetsHeader?.headers.find((h) => h.key === 'Cache-Control')?.value).toContain('immutable');
    });
  });

  describe('2. Service Worker (public/sw.js) MIME Poisoning Guard & Push Preservation', () => {
    const sw = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');

    it('bumps shell cache version, fetches navigations with no-cache, and rejects text/html for JS/CSS assets', () => {
      expect(sw).toContain("const CACHE_NAME = 'tibyan-hub-shell-v13'");
      expect(sw).toContain("fetch(event.request, { cache: 'no-cache' })");
      expect(sw).toContain('isCodeOrImmutableAssetPath');
      expect(sw).toContain('isHtmlContentType');
      expect(sw).toContain('status: 404');
    });

    it('preserves SW push notification user-state isolation and ringtone dispatch invariants', () => {
      expect(sw).toContain("const SW_USER_STATE_CACHE = 'tibyan-sw-state-v1'");
      expect(sw).toContain('TIBYAN_SYNC_ACTIVE_USER');
      expect(sw).toContain('TIBYAN_CLEAR_ACTIVE_USER');
      expect(sw).toContain('resolveSwNotificationSoundVariant');
      expect(sw).toContain('scheduleSwMobileShadeRetract');
    });
  });

  describe('3. Pre-React (index.html) & Runtime Stale Chunk Self-Healing Recovery', () => {
    beforeEach(() => {
      sessionStorage.clear();
      resetChunkRecoveryForTests();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      resetChunkRecoveryForTests();
    });

    it('embeds pre-React module/modulepreload recovery guard via external CSP-safe boot-recovery.js without touching push SW state cache', () => {
      const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
      const bootRecoveryJs = fs.readFileSync(path.join(rootDir, 'public', 'boot-recovery.js'), 'utf-8');
      expect(indexHtml).toContain('<script src="/boot-recovery.js" defer></script>');
      expect(bootRecoveryJs).toContain('tibyan_chunk_recovery_ts');
      expect(bootRecoveryJs).toContain('__TIBYAN_APP_MOUNTED__');
      expect(bootRecoveryJs).toContain("k.indexOf('tibyan-hub-shell-') === 0");
      expect(bootRecoveryJs).not.toContain("caches.delete('tibyan-sw-state-v1')");
    });

    it('detects MIME mismatch and dynamic import chunk errors accurately', () => {
      expect(
        isChunkLoadErrorMessage(
          'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".'
        )
      ).toBe(true);
      expect(
        isChunkLoadErrorMessage('Failed to fetch dynamically imported module: /assets/motion-2g3su04l.js')
      ).toBe(true);
      expect(isChunkLoadErrorMessage('Network timeout while saving form')).toBe(false);
    });

    it('purges only tibyan-hub-shell-* caches, throttles reload cooldown, and preserves push state cache', async () => {
      const deletedKeys: string[] = [];
      const origCaches = (globalThis as unknown as { caches?: unknown }).caches;
      Object.defineProperty(globalThis, 'caches', {
        value: {
          keys: vi.fn().mockResolvedValue(['tibyan-hub-shell-v10', 'tibyan-sw-state-v1', 'tibyan-fonts-v1']),
          delete: vi.fn().mockImplementation(async (k: string) => {
            deletedKeys.push(k);
            return true;
          }),
        },
        configurable: true,
        writable: true,
      });

      const reloadMock = vi.fn();
      try {
        expect(canAttemptChunkRecovery(100_000)).toBe(true);
        const first = await triggerStaleChunkRecovery({ reload: reloadMock, nowMs: 100_000 });
        expect(first).toBe(true);
        expect(reloadMock).toHaveBeenCalledTimes(1);
        expect(deletedKeys).toEqual(['tibyan-hub-shell-v10']);
        expect(sessionStorage.getItem(CHUNK_RECOVERY_STORAGE_KEY)).toBe('100000');

        // Within 30s cooldown, must NOT loop-reload
        const second = await triggerStaleChunkRecovery({ reload: reloadMock, nowMs: 110_000 });
        expect(second).toBe(false);
        expect(reloadMock).toHaveBeenCalledTimes(1);

        // After 30s cooldown, recovery is allowed again
        const third = await triggerStaleChunkRecovery({ reload: reloadMock, nowMs: 135_000 });
        expect(third).toBe(true);
        expect(reloadMock).toHaveBeenCalledTimes(2);
      } finally {
        Object.defineProperty(globalThis, 'caches', {
          value: origCaches,
          configurable: true,
          writable: true,
        });
      }
    });

    it('handles vite:preloadError runtime events cleanly', async () => {
      const reloadMock = vi.fn();
      const cleanup = installRuntimeChunkRecovery({ reload: reloadMock });
      try {
        const evt = new Event('vite:preloadError', { cancelable: true });
        window.dispatchEvent(evt);
        expect(evt.defaultPrevented).toBe(true);
        await vi.waitFor(() => {
          expect(reloadMock).toHaveBeenCalledTimes(1);
        });
      } finally {
        cleanup();
      }
    });
  });

  describe('4. AudioContext Autoplay Policy Compliance (Zero DevTools Warnings Before User Gesture)', () => {
    beforeEach(() => {
      resetNotificationSoundStateForTests();
    });

    afterEach(() => {
      resetNotificationSoundStateForTests();
      vi.restoreAllMocks();
    });

    it('never constructs AudioContext or calls resume() before user activation when audio.play() rejects with NotAllowedError', async () => {
      const audioContextCtorSpy = vi.fn();
      class SpyAudioContext {
        state: AudioContextState = 'suspended';
        resume = vi.fn().mockResolvedValue(undefined);
        constructor() {
          audioContextCtorSpy();
        }
      }

      const notAllowedErr = Object.assign(
        new Error("play() failed because the user didn't interact with the document first."),
        { name: 'NotAllowedError' }
      );
      const audioPlayMock = vi.fn().mockRejectedValue(notAllowedErr);
      const audioCtorMock = vi.fn().mockImplementation(() => ({
        loop: false,
        volume: 0.9,
        preload: 'auto',
        currentTime: 0,
        pause: vi.fn(),
        onended: null,
        play: audioPlayMock,
      }));

      const origAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;
      const origAudio = (window as unknown as { Audio?: unknown }).Audio;
      const origUserActivation = Object.getOwnPropertyDescriptor(navigator, 'userActivation');

      Object.defineProperty(window, 'AudioContext', { value: SpyAudioContext, configurable: true, writable: true });
      Object.defineProperty(window, 'Audio', { value: audioCtorMock, configurable: true, writable: true });
      Object.defineProperty(navigator, 'userActivation', {
        value: { hasBeenActive: false, isActive: false },
        configurable: true,
      });

      try {
        // Trigger sound before any user gesture (simulating initial page load notification sync)
        playDistinctiveNotificationSound({
          variant: 'general',
          notificationId: 'boot-notif-before-gesture-1',
        });
        await Promise.resolve();
        await Promise.resolve();

        // Must NOT instantiate AudioContext when user activation is inactive or NotAllowedError occurred
        expect(audioContextCtorSpy).not.toHaveBeenCalled();

        // Even if HTML5 Audio is unavailable, WebAudio fallback must stay silent before user gesture
        Object.defineProperty(window, 'Audio', { value: undefined, configurable: true, writable: true });
        const fallbackBeforeGesture = playDistinctiveNotificationSound({
          variant: 'announcement',
          notificationId: 'boot-notif-before-gesture-2',
          force: true,
        });
        expect(fallbackBeforeGesture).toBe(false);
        expect(audioContextCtorSpy).not.toHaveBeenCalled();

        // Once user clicks (activation becomes true), AudioContext unlocks cleanly
        Object.defineProperty(navigator, 'userActivation', {
          value: { hasBeenActive: true, isActive: true },
          configurable: true,
        });
        initNotificationSoundUnlock();
        window.dispatchEvent(new MouseEvent('click'));
        expect(audioContextCtorSpy).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(window, 'AudioContext', { value: origAudioContext, configurable: true, writable: true });
        Object.defineProperty(window, 'Audio', { value: origAudio, configurable: true, writable: true });
        if (origUserActivation) {
          Object.defineProperty(navigator, 'userActivation', origUserActivation);
        } else {
          delete (navigator as unknown as { userActivation?: unknown }).userActivation;
        }
      }
    });
  });
});
