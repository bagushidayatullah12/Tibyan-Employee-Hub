// src/test/devConsoleFloodAndCircuitBreaker.test.tsx
// Regression tests verifying fixes for DevTools Console/Application ERR_CONNECTION_REFUSED
// and @vite/client:1035 WebSocket reconnect storms + duplicate background sync triggers.

import fs from 'fs';
import path from 'path';
import { render, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSupabaseProxyFetch, CANONICAL_SUPABASE_PROJECT_URL, supabase } from '../lib/supabase';
import {
  createResilientRealtimeWebSocketTransport,
  getDevProxyCircuitState,
  installDevVitePingBackoff,
  isCloudTransportCircuitOpen,
  isDevProxyCircuitOpen,
  isRealtimeWebSocketBackoffOpen,
  onDevProxyUnavailable,
  resetDevProxyCircuitBreaker,
  resetGlobalProxyCircuitState,
  resetRealtimeWebSocketBackoff,
  tripDevProxyCircuitBreaker,
} from '../utils/devLocalNetworkGuard';
import { employeeService } from '../modules/employees/employeeService';
import { userManagementService } from '../services/userManagementService';
import { notificationService } from '../services/notificationService';
import { NotificationBell } from '../components/layout/NotificationBell';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { authService } from '../modules/auth/authService';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import * as supabaseModule from '../lib/supabase';

describe('DevTools Console Flood, Proxy Circuit Breaker & Anti-Duplicate Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDevProxyCircuitBreaker();
    notificationService._resetMockStore();
  });

  afterEach(() => {
    cleanup();
    resetDevProxyCircuitBreaker();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. Supabase Dev Proxy Circuit Breaker (supabase.ts:156)', () => {
    it('routes local Supabase requests via /supabase-api and blocks flood after ERR_CONNECTION_REFUSED', async () => {
      const mockBaseFetch = vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));

      const unavailableSpy = vi.fn();
      const unsub = onDevProxyUnavailable(unavailableSpy);

      const proxiedFetch = createSupabaseProxyFetch({
        isDevLocal: () => true,
        getOrigin: () => 'http://localhost:5173',
        baseFetch: mockBaseFetch as unknown as typeof fetch,
      });

      // First call tries native fetch once and fails cleanly
      await expect(
        proxiedFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/app_master_configs?select=key`)
      ).rejects.toThrow('Failed to fetch');

      expect(mockBaseFetch).toHaveBeenCalledTimes(1);
      expect(mockBaseFetch).toHaveBeenCalledWith(
        'http://localhost:5173/supabase-api/rest/v1/app_master_configs?select=key',
        undefined
      );
      expect(isDevProxyCircuitOpen()).toBe(true);
      expect(unavailableSpy).toHaveBeenCalledTimes(1);
      expect(getDevProxyCircuitState().consecutiveFailures).toBe(1);

      // Subsequent calls while cooldown is active MUST NOT hit native fetch
      const blocked1 = await proxiedFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/notifications?select=*`
      );
      const blocked2 = await proxiedFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/role_assignments?select=id`
      );

      expect(blocked1.status).toBe(503);
      expect(blocked2.status).toBe(503);
      expect(mockBaseFetch).toHaveBeenCalledTimes(1);

      // Recovering once dev server comes back resets failure counter
      resetDevProxyCircuitBreaker();
      const recovered = await proxiedFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/app_master_configs?select=key`
      );
      expect(recovered.status).toBe(200);
      expect(mockBaseFetch).toHaveBeenCalledTimes(2);

      unsub();
    });

    it('does not trip circuit breaker on explicit AbortError cancellations', async () => {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';

      const mockBaseFetch = vi.fn().mockRejectedValueOnce(abortErr);
      const proxiedFetch = createSupabaseProxyFetch({
        isDevLocal: () => true,
        getOrigin: () => 'http://localhost:5173',
        baseFetch: mockBaseFetch as unknown as typeof fetch,
      });

      await expect(
        proxiedFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/leave_requests`)
      ).rejects.toThrow('Aborted');

      expect(isDevProxyCircuitOpen()).toBe(false);
    });
  });

  describe('2. Vite @vite/client vite-ping WebSocket Backoff (client:1035)', () => {
    it('backs off vite-ping probes after failure while leaving non-ping WebSockets untouched', async () => {
      vi.useFakeTimers();

      const constructedCalls: Array<{ url: string; protocols?: string | string[] }> = [];

      class FakeWebSocket extends EventTarget {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;
        readyState = 0;
        url: string;
        constructor(url: string | URL, protocols?: string | string[]) {
          super();
          this.url = String(url);
          constructedCalls.push({ url: this.url, protocols });
        }
        close() {
          this.readyState = 3;
        }
        send() {}
      }

      const originalWs = window.WebSocket;
      Object.defineProperty(window, 'WebSocket', {
        configurable: true,
        writable: true,
        value: FakeWebSocket,
      });

      const controller = installDevVitePingBackoff(window);

      try {
        // Non-vite-ping WebSocket goes straight through
        new window.WebSocket('wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket');
        new window.WebSocket('ws://localhost:5173/', 'vite-hmr');
        expect(constructedCalls).toHaveLength(2);

        // First vite-ping attempts real WebSocket and fails
        const ping1 = new window.WebSocket('ws://localhost:5173/', 'vite-ping');
        expect(constructedCalls).toHaveLength(3);
        ping1.dispatchEvent(new Event('error'));

        // Rapid retry 1s later is served by silent cooldown stub (zero TCP connection attempts)
        vi.advanceTimersByTime(1000);
        const ping2 = new window.WebSocket('ws://localhost:5173/', 'vite-ping');
        const stubErrorSpy = vi.fn();
        ping2.addEventListener('error', stubErrorSpy);
        expect(constructedCalls).toHaveLength(3);

        vi.advanceTimersByTime(50);
        expect(stubErrorSpy).toHaveBeenCalledTimes(1);

        // After backoff expires (>=10s), one real probe runs and resets on open
        vi.advanceTimersByTime(10_500);
        const ping3 = new window.WebSocket('ws://localhost:5173/', 'vite-ping');
        expect(constructedCalls).toHaveLength(4);
        ping3.dispatchEvent(new Event('open'));
        expect(isDevProxyCircuitOpen()).toBe(false);
      } finally {
        controller.restore();
        Object.defineProperty(window, 'WebSocket', {
          configurable: true,
          writable: true,
          value: originalWs,
        });
      }
    });
  });

  describe('3. Notification Polling & Dual-Mount Deduplication', () => {
    it('syncAndTriggerUnreadPush reuses preloaded notifications without calling getNotifications again', async () => {
      const getNotifsSpy = vi.spyOn(notificationService, 'getNotifications');

      const count = await notificationService.syncAndTriggerUnreadPush(
        { userId: 'emp-1', employeeId: 'emp-1' },
        [
          {
            id: 'a1000000-0000-4000-8000-000000000099',
            recipient_id: 'emp-1',
            event_type: 'leave.approved',
            title: 'Mock seed',
            body: 'Seeded',
            priority: 'normal',
            delivery_channel: 'in_app',
            delivery_status: 'delivered',
            retry_count: 0,
            read_at: null,
            created_at: new Date().toISOString(),
          },
        ]
      );

      expect(count).toBe(0);
      expect(getNotifsSpy).not.toHaveBeenCalled();
    });

    it('runs only one background sync ticker across simultaneously mounted NotificationBell components', async () => {
      vi.useFakeTimers();
      const getNotifsSpy = vi.spyOn(notificationService, 'getNotifications').mockResolvedValue([]);
      const superAdminFixture = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
      useAuthStore
        .getState()
        .setMockSession(superAdminFixture.profile, superAdminFixture.roles, DEFAULT_INSTITUTIONS[0]);

      render(
        <MemoryRouter>
          <NotificationBell variant="on-hero" />
          <NotificationBell variant="on-hero" />
        </MemoryRouter>
      );

      // Flush initial render effects
      await act(async () => {
        await Promise.resolve();
      });

      getNotifsSpy.mockClear();

      // Advance one 30s fallback interval tick: only the single active coordinator bell polls
      await act(async () => {
        vi.advanceTimersByTime(30_500);
        await Promise.resolve();
      });

      expect(getNotifsSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('4. Role Refresh Coalescing & Offline/Proxy Cooldown Guard', () => {
    it('coalesces concurrent refreshRoles() calls and aborts when dev proxy circuit breaker is open', async () => {
      const getRolesSpy = vi
        .spyOn(authService, 'getRoleAssignments')
        .mockResolvedValue([]);
      vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

      const superAdminFixture = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
      useAuthStore.setState({
        profile: superAdminFixture.profile,
        roles: superAdminFixture.roles,
        assignedRoles: superAdminFixture.roles,
        activeInstitution: DEFAULT_INSTITUTIONS[0],
        isAuthenticated: true,
        isDemoSession: false,
        isImpersonating: false,
      });

      // Fire two concurrent refreshes (like rapid focus + visibilitychange)
      await Promise.all([
        useAuthStore.getState().refreshRoles(),
        useAuthStore.getState().refreshRoles(),
      ]);

      expect(getRolesSpy).toHaveBeenCalledTimes(1);

      // Trip dev proxy circuit breaker -> subsequent refresh skips network completely
      tripDevProxyCircuitBreaker();
      getRolesSpy.mockClear();

      await useAuthStore.getState().refreshRoles();
      expect(getRolesSpy).not.toHaveBeenCalled();
    });
  });

  describe('5. Service Worker Localhost Cache Hygiene (public/sw.js)', () => {
    it('skips shell pre-caching on localhost during install to keep DevTools Application clean', () => {
      const swContent = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf-8');
      expect(swContent).toContain('isLocalhostSw');
      expect(swContent).toContain("if (isLocalhostSw())");
    });
  });

  describe('6. Production Proxy Concurrency, 504 Endpoint Backoff & Sync Flood Prevention', () => {
    beforeEach(() => {
      resetGlobalProxyCircuitState();
      resetDevProxyCircuitBreaker();
      employeeService.resetSyncGuards();
      userManagementService.resetRemoteProfilesSyncGuards();
      localStorage.clear();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      resetGlobalProxyCircuitState();
      resetDevProxyCircuitBreaker();
      employeeService.resetSyncGuards();
      userManagementService.resetRemoteProfilesSyncGuards();
    });

    it('sheds concurrent read floods in production before browser ERR_INSUFFICIENT_RESOURCES', async () => {
      let releaseReads!: () => void;
      const pendingReads = new Promise<void>((resolve) => {
        releaseReads = resolve;
      });
      const baseFetch = vi.fn(async () => {
        await pendingReads;
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      });

      const proxyFetch = createSupabaseProxyFetch({
        baseFetch,
        isDevLocal: () => false,
        getOrigin: () => 'https://tibyan-employee-hub.vercel.app',
      });

      const requests = Array.from({ length: 10 }, () =>
        proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/employees?select=id`, { method: 'GET' }),
      );

      // Flush microtasks so queued requests hit concurrency cap
      await Promise.resolve();
      await Promise.resolve();

      releaseReads();
      const responses = await Promise.all(requests);
      const okCount = responses.filter((r) => r.status === 200).length;
      const shedCount = responses.filter((r) => r.status === 503).length;

      expect(baseFetch).toHaveBeenCalledTimes(6);
      expect(okCount).toBe(6);
      expect(shedCount).toBe(4);
    });

    it('isolates 504 backoff per endpoint without wiping cooldown on other 200s, then trips global circuit after 3 gateway failures', async () => {
      const baseFetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/rest/v1/profiles')) {
          return new Response('Gateway Timeout', { status: 504 });
        }
        if (url.includes('/rest/v1/leaves')) {
          return new Response('Bad Gateway', { status: 502 });
        }
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      });

      const proxyFetch = createSupabaseProxyFetch({
        baseFetch,
        isDevLocal: () => false,
        getOrigin: () => 'https://tibyan-employee-hub.vercel.app',
      });

      // 1st 504 on profiles opens only the profiles bucket
      const firstProfiles = await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/profiles?select=id`, { method: 'GET' });
      expect(firstProfiles.status).toBe(504);
      expect(isCloudTransportCircuitOpen('GET:/rest/v1/profiles')).toBe(true);
      expect(isCloudTransportCircuitOpen('GET:/rest/v1/notifications')).toBe(false);

      // Next profiles call is short-circuited locally without hitting network
      const secondProfiles = await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/profiles?select=id`, { method: 'GET' });
      expect(secondProfiles.status).toBe(503);
      expect(baseFetch).toHaveBeenCalledTimes(1);

      // Unrelated endpoint succeeds with 200 and does NOT wipe profiles endpoint cooldown
      const notifRes = await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/notifications?select=id`, { method: 'GET' });
      expect(notifRes.status).toBe(200);
      expect(isCloudTransportCircuitOpen('GET:/rest/v1/profiles')).toBe(true);

      // Trigger 3 gateway failures across distinct endpoints within 30s -> global circuit opens
      await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/leaves?select=id`, { method: 'GET' });
      expect(isDevProxyCircuitOpen()).toBe(false);
      await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/leaves?select=id`, { method: 'POST' });
      expect(isDevProxyCircuitOpen()).toBe(false);
      await proxyFetch(`${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/leaves?select=id`, { method: 'PATCH' });

      expect(isDevProxyCircuitOpen()).toBe(true);
      expect(isCloudTransportCircuitOpen('GET:/rest/v1/notifications')).toBe(true);
    });

    it('coalesces concurrent syncEmployeesFromRemote calls, skips select(*) fallback on 504/network failure, falls back only on PGRST200, and rate-limits warnings', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const selectCalls: string[] = [];
      let failMode: '504' | 'network' | 'pgrst200' = '504';
      let resolveFetch!: () => void;
      const gate = new Promise<void>((resolve) => {
        resolveFetch = resolve;
      });

      const makeChain = (selectArg: string) => {
        const resultPromise = (async () => {
          await gate;
          if (failMode === '504') {
            return { data: null, error: { message: 'Gateway Timeout', status: 504 }, status: 504 };
          }
          if (failMode === 'network') {
            return { data: null, error: new TypeError('Failed to fetch'), status: 0 };
          }
          if (selectArg === '*') {
            return { data: [], error: null, status: 200 };
          }
          return { data: null, error: { code: 'PGRST200', message: 'Relationship not found' }, status: 400 };
        })();

        const builder: Record<string, unknown> = {
          order: () => builder,
          limit: () => builder,
          eq: () => builder,
          then: resultPromise.then.bind(resultPromise),
          catch: resultPromise.catch.bind(resultPromise),
        };
        return builder;
      };

      const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
        if (table !== 'employees') throw new Error(`Unexpected table: ${table}`);
        return {
          select: (cols: string) => {
            selectCalls.push(cols);
            return makeChain(cols);
          },
        } as unknown as ReturnType<typeof supabase.from>;
      }) as typeof supabase.from);

      const p1 = employeeService.syncEmployeesFromRemote();
      const p2 = employeeService.syncEmployeesFromRemote();
      resolveFetch();
      const [res1, res2] = await Promise.all([p1, p2]);

      expect(fromSpy).toHaveBeenCalledTimes(1);
      expect(selectCalls).toHaveLength(1);
      expect(selectCalls[0]).not.toBe('*');
      expect(res1.success).toBe(false);
      expect(res2.success).toBe(false);

      // Subsequent immediate force:false call respects exponential failure backoff (zero extra network calls)
      const backedOff = await employeeService.syncEmployeesFromRemote();
      expect(backedOff.success).toBe(false);
      expect(backedOff.error).toContain('jeda pemulihan');
      expect(fromSpy).toHaveBeenCalledTimes(1);

      // Force a network failure and verify rate-limited warning does NOT flood console.warn
      failMode = 'network';
      await employeeService.syncEmployeesFromRemote({ force: true });
      expect(selectCalls.includes('*')).toBe(false);
      expect(warnSpy).toHaveBeenCalledTimes(1);

      // Schema error (PGRST200) legitimately triggers select('*') fallback once
      failMode = 'pgrst200';
      selectCalls.length = 0;
      const schemaFallback = await employeeService.syncEmployeesFromRemote({ force: true });
      expect(schemaFallback.success).toBe(true);
      expect(selectCalls).toContain('*');
    });

    it('coalesces fetchRemoteSupabaseProfiles, removes heavy employees() join, backs off after 504, and suppresses no-op user-accounts-updated events', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const eventListener = vi.fn();
      window.addEventListener('tibyan:user-accounts-updated', eventListener);

      try {
        let selectQuery = '';
        let returnTimeout = true;

        const mockRows = [
          {
            id: '11111111-1111-1111-1111-111111111111',
            auth_user_id: '22222222-2222-2222-2222-222222222222',
            employee_id: null,
            institution_id: '33333333-3333-3333-3333-333333333333',
            full_name: 'Pegawai Uji Coba',
            email: 'uji@example.org',
            phone: null,
            avatar_url: null,
            status: 'active',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
            institutions: { name: 'Ponpes At Tibyan Ikhwan' },
            role_assignments: [],
          },
        ];

        const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
          if (table !== 'profiles') throw new Error(`Unexpected table: ${table}`);
          return {
            select: async (cols: string) => {
              selectQuery = cols;
              if (returnTimeout) {
                return { data: null, error: { message: 'Gateway Timeout', status: 504 }, status: 504 };
              }
              return { data: mockRows, error: null, status: 200 };
            },
          } as unknown as ReturnType<typeof supabase.from>;
        }) as typeof supabase.from);

        // Concurrent calls coalesce and omit heavy employees(employee_code) join
        await Promise.all([
          userManagementService.fetchRemoteSupabaseProfiles(),
          userManagementService.fetchRemoteSupabaseProfiles(),
        ]);
        expect(fromSpy).toHaveBeenCalledTimes(1);
        expect(selectQuery).not.toContain('employees(');
        expect(warnSpy).toHaveBeenCalledTimes(1);

        // Immediate retry respects 504 backoff without hitting supabase.from('profiles') again
        await userManagementService.fetchRemoteSupabaseProfiles();
        expect(fromSpy).toHaveBeenCalledTimes(1);

        // Force first successful sync -> dispatches tibyan:user-accounts-updated once
        returnTimeout = false;
        await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
        expect(eventListener).toHaveBeenCalledTimes(1);

        // Second force sync with identical payload -> suppresses redundant event dispatch
        await userManagementService.fetchRemoteSupabaseProfiles({ force: true });
        expect(eventListener).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener('tibyan:user-accounts-updated', eventListener);
      }
    });
  });

  describe('7. Vite /supabase-api Proxy Error Guard & Resilient Realtime WebSocket Transport', () => {
    it('configures Vite /supabase-api proxy error handler returning 503 DEV_PROXY_UNREACHABLE and trips dev circuit immediately on 503/500', async () => {
      const viteCfg = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
      expect(viteCfg).toContain("proxy.on('error'");
      expect(viteCfg).toContain('DEV_PROXY_UNREACHABLE');
      expect(viteCfg).toContain('X-Tibyan-Dev-Proxy-Error');

      const mockBaseFetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: 'DEV_PROXY_UNREACHABLE' }), {
            status: 503,
            headers: {
              'Content-Type': 'application/json',
              'X-Tibyan-Dev-Proxy-Error': '1',
            },
          })
        )
        .mockResolvedValueOnce(new Response('Internal Server Error', { status: 500 }));

      const proxyFetch = createSupabaseProxyFetch({
        isDevLocal: () => true,
        getOrigin: () => 'http://localhost:5173',
        baseFetch: mockBaseFetch as unknown as typeof fetch,
      });

      const r1 = await proxyFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/app_master_configs?select=key,value`
      );
      expect(r1.status).toBe(503);
      expect(isDevProxyCircuitOpen()).toBe(true);

      // Subsequent notifications & read receipts requests are short-circuited without hitting Vite proxy
      const rBlocked = await proxyFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/notifications?order=created_at.desc&limit=200`
      );
      expect(rBlocked.status).toBe(503);
      expect(mockBaseFetch).toHaveBeenCalledTimes(1);

      // Even if a proxy returns raw HTTP 500 in local dev, global dev proxy circuit opens immediately
      resetDevProxyCircuitBreaker();
      const r500 = await proxyFetch(
        `${CANONICAL_SUPABASE_PROJECT_URL}/rest/v1/notification_read_receipts?order=read_at.desc&limit=500`
      );
      expect(r500.status).toBe(500);
      expect(isDevProxyCircuitOpen()).toBe(true);
    });

    it('blocks offline/backed-off Realtime WebSocket floods and defers close() while CONNECTING to prevent premature close console errors', () => {
      vi.useFakeTimers();

      const constructedSockets: FakeRealtimeSocket[] = [];
      const nativeCloseCalls: Array<{ code?: number; reason?: string; readyStateAtClose: number }> = [];

      class FakeRealtimeSocket extends EventTarget {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;
        readyState = 0;
        bufferedAmount = 0;
        binaryType: BinaryType = 'arraybuffer';
        extensions = '';
        protocol = '';
        url: string;
        onopen: ((this: WebSocket, ev: Event) => unknown) | null = null;
        onerror: ((this: WebSocket, ev: Event) => unknown) | null = null;
        onmessage: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null;
        onclose: ((this: WebSocket, ev: CloseEvent) => unknown) | null = null;

        constructor(url: string | URL) {
          super();
          this.url = String(url);
          constructedSockets.push(this);
        }

        close(code?: number, reason?: string) {
          nativeCloseCalls.push({ code, reason, readyStateAtClose: this.readyState });
          this.readyState = 3;
        }

        send() {}
      }

      const GuardedTransport = createResilientRealtimeWebSocketTransport(
        FakeRealtimeSocket as unknown as typeof WebSocket
      )!;

      // 1. Offline mode blocks WebSocket construction cleanly (zero ERR_INTERNET_DISCONNECTED noise)
      const origOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
      try {
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
        new GuardedTransport('wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket?vsn=2.0.0');
        expect(constructedSockets).toHaveLength(0);

        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

        // 2. First healthy attempt constructs native socket; closing while CONNECTING defers native close() until open
        const ws1 = new GuardedTransport(
          'wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket?vsn=2.0.0'
        );
        expect(constructedSockets).toHaveLength(1);
        const raw1 = constructedSockets[0];
        const callerCloseSpy = vi.fn();
        ws1.onclose = callerCloseSpy;

        // Teardown while still CONNECTING (readyState === 0)
        ws1.close(1000, 'cleanup');
        expect(ws1.readyState).toBe(3);
        expect(nativeCloseCalls).toHaveLength(0); // Never closed natively while CONNECTING!
        vi.advanceTimersByTime(5);
        expect(callerCloseSpy).toHaveBeenCalledTimes(1);

        // When native handshake completes asynchronously, deferred close fires while OPEN (1)
        raw1.readyState = 1;
        raw1.dispatchEvent(new Event('open'));
        expect(nativeCloseCalls).toEqual([{ code: 1000, reason: 'cleanup', readyStateAtClose: 1 }]);

        // 3. Handshake failure trips Realtime backoff so rapid retries do NOT flood new WebSockets
        new GuardedTransport('wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket?vsn=2.0.0');
        expect(constructedSockets).toHaveLength(2);
        const raw2 = constructedSockets[1];
        raw2.dispatchEvent(new Event('error'));
        expect(isRealtimeWebSocketBackoffOpen()).toBe(true);

        // Retry during backoff window uses silent closed stub -> zero extra native sockets
        new GuardedTransport('wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket?vsn=2.0.0');
        expect(constructedSockets).toHaveLength(2);

        // Resetting restores connection capability
        resetRealtimeWebSocketBackoff();
        new GuardedTransport('wss://gclbfgszstthdsbtwsjg.supabase.co/realtime/v1/websocket?vsn=2.0.0');
        expect(constructedSockets).toHaveLength(3);
      } finally {
        if (origOnLine) {
          Object.defineProperty(navigator, 'onLine', origOnLine);
        }
        resetRealtimeWebSocketBackoff();
      }
    });
  });
});
