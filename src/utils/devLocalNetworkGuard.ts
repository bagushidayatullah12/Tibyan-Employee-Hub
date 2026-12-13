// src/utils/devLocalNetworkGuard.ts
// Unified network resilience helpers for BOTH Production and Local Development:
// - Prevents net::ERR_INSUFFICIENT_RESOURCES, HTTP 502/503/504 storm cascades,
//   and ERR_CONNECTION_REFUSED console floods across dev proxy & live Supabase cloud.

const DEV_PROXY_BASE_COOLDOWN_MS = 15_000;
const DEV_PROXY_MAX_COOLDOWN_MS = 120_000;
const ENDPOINT_SERVER_OUTAGE_WINDOW_MS = 30_000;
const ENDPOINT_GLOBAL_TRIP_THRESHOLD = 3;
const VITE_PING_BASE_COOLDOWN_MS = 10_000;
const VITE_PING_MAX_COOLDOWN_MS = 60_000;
const REALTIME_WS_BASE_COOLDOWN_MS = 10_000;
const REALTIME_WS_MAX_COOLDOWN_MS = 60_000;

let proxyCooldownUntil = 0;
let proxyConsecutiveFailures = 0;
const proxyUnavailableListeners = new Set<() => void>();

const endpointCooldownMap = new Map<
  string,
  { cooldownUntil: number; consecutiveFailures: number }
>();
let recentServerOutageTimestamps: number[] = [];
const warningLogTimestamps = new Map<string, number>();

let vitePingCooldownUntil = 0;
let vitePingConsecutiveFailures = 0;
let realtimeWsCooldownUntil = 0;
let realtimeWsConsecutiveFailures = 0;
let guardsInstalled = false;
let viteDisconnectHooked = false;

function isTestEnv(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
  );
}

export interface CloudErrorMeta {
  code: string;
  message: string;
  status: number | null;
}

/**
 * Extracts normalized status/code/message metadata from Supabase/fetch errors.
 */
export function extractCloudErrorMeta(err: unknown): CloudErrorMeta {
  if (!err || typeof err !== 'object') {
    return { code: '', message: String(err ?? ''), status: null };
  }
  const obj = err as Record<string, unknown>;
  const code = typeof obj.code === 'string' ? obj.code : '';
  const message =
    typeof obj.message === 'string'
      ? obj.message
      : typeof obj.error_description === 'string'
      ? obj.error_description
      : String(err);
  const rawStatus = obj.status ?? obj.statusCode;
  const status =
    typeof rawStatus === 'number' && Number.isFinite(rawStatus)
      ? rawStatus
      : typeof rawStatus === 'string' && /^\d+$/.test(rawStatus)
      ? Number(rawStatus)
      : null;
  return { code, message, status };
}

/**
 * Identifies transient network, gateway-timeout (502/503/504), or resource exhaustion errors.
 */
export function isTransientCloudTransportError(
  err: unknown,
  httpStatus?: number | null
): boolean {
  const { code, message, status } = extractCloudErrorMeta(err);
  const resolvedStatus = typeof httpStatus === 'number' ? httpStatus : status;
  const upperCode = code.toUpperCase();
  const upper = message.toUpperCase();
  return (
    resolvedStatus === 0 ||
    resolvedStatus === 429 ||
    resolvedStatus === 502 ||
    resolvedStatus === 503 ||
    resolvedStatus === 504 ||
    upperCode === '57014' ||
    upperCode === 'PGRST002' ||
    upperCode === 'PGRST003' ||
    upperCode === 'DEV_PROXY_UNREACHABLE' ||
    upper.includes('FAILED TO FETCH') ||
    upper.includes('ERR_INSUFFICIENT_RESOURCES') ||
    upper.includes('ERR_CONNECTION_CLOSED') ||
    upper.includes('ERR_INTERNET_DISCONNECTED') ||
    upper.includes('NETWORKERROR') ||
    upper.includes('LOAD FAILED') ||
    upper.includes('DEV PROXY UNAVAILABLE') ||
    upper.includes('DEV_PROXY_UNREACHABLE') ||
    upper.includes('GATEWAY TIMEOUT') ||
    upper.includes('STATEMENT TIMEOUT') ||
    upper.includes('504') ||
    upper.includes('ABORT')
  );
}

/**
 * Identifies authentication (401/JWT) or PostgREST/RLS permission (403/42501) errors
 * so cloud sync layers trip a session/permission cooldown instead of storming retries.
 */
export function isAuthPermissionError(
  err: unknown,
  httpStatus?: number | null
): boolean {
  const { code, message, status } = extractCloudErrorMeta(err);
  const resolvedStatus = typeof httpStatus === 'number' ? httpStatus : status;
  const upperCode = code.toUpperCase();
  const upper = message.toUpperCase();
  return (
    resolvedStatus === 401 ||
    resolvedStatus === 403 ||
    upperCode === '42501' ||
    upperCode === 'PGRST301' ||
    upperCode === 'PGRST302' ||
    upper.includes('PERMISSION DENIED') ||
    upper.includes('UNAUTHORIZED') ||
    upper.includes('JWT EXPIRED') ||
    upper.includes('INVALID JWT') ||
    upper.includes('ROW-LEVEL SECURITY')
  );
}

/**
 * Returns true strictly for PostgREST schema/relationship/column mismatch errors
 * where falling back from a joined select to a flat column query makes sense.
 * Never returns true for 5xx/504/401/403 or network exhaustion errors.
 */
export function isSchemaRelationshipError(
  err: unknown,
  httpStatus?: number | null
): boolean {
  if (!err || isTransientCloudTransportError(err, httpStatus)) return false;
  const { code, message, status } = extractCloudErrorMeta(err);
  const resolvedStatus = typeof httpStatus === 'number' ? httpStatus : status;
  if (
    resolvedStatus === 401 ||
    resolvedStatus === 403 ||
    (resolvedStatus !== null && resolvedStatus >= 500)
  ) {
    return false;
  }
  const upperCode = code.toUpperCase();
  const upper = message.toUpperCase();
  return (
    upperCode === 'PGRST200' ||
    upperCode === 'PGRST204' ||
    upperCode === '42703' ||
    upperCode === '42P01' ||
    ((resolvedStatus === 400 || upperCode.startsWith('PGRST2')) &&
      (upper.includes('RELATIONSHIP') ||
        upper.includes('SCHEMA CACHE') ||
        upper.includes('COLUMN') ||
        upper.includes('DOES NOT EXIST')))
  );
}

/**
 * Returns true if the global cloud/dev-proxy circuit breaker is currently in cooldown.
 */
export function isDevProxyCircuitOpen(now = Date.now()): boolean {
  return now < proxyCooldownUntil;
}

/**
 * Returns true if either the global circuit breaker or a specific endpoint bucket
 * is currently in cooldown.
 */
export function isCloudTransportCircuitOpen(bucket?: string, now = Date.now()): boolean {
  if (isDevProxyCircuitOpen(now)) return true;
  if (!bucket) return false;
  const entry = endpointCooldownMap.get(bucket);
  return Boolean(entry && now < entry.cooldownUntil);
}

/**
 * Trips the global cloud/dev-proxy circuit breaker using exponential backoff (15s -> 120s)
 * and notifies subscribers (e.g. Supabase Realtime) to pause reconnect loops.
 */
export function tripDevProxyCircuitBreaker(now = Date.now()): number {
  proxyConsecutiveFailures += 1;
  const backoff = Math.min(
    DEV_PROXY_MAX_COOLDOWN_MS,
    DEV_PROXY_BASE_COOLDOWN_MS * Math.pow(2, Math.max(0, proxyConsecutiveFailures - 1))
  );
  proxyCooldownUntil = Math.max(proxyCooldownUntil, now + backoff);

  proxyUnavailableListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener cleanup errors
    }
  });

  return backoff;
}

/**
 * Trips a per-endpoint circuit breaker on gateway/upstream 502/503/504 responses.
 * If repeated gateway failures occur across endpoints within 30s, trips global circuit too.
 */
export function tripEndpointCircuitBreaker(bucket: string, now = Date.now()): number {
  const prev = endpointCooldownMap.get(bucket);
  const nextFailures = (prev?.consecutiveFailures ?? 0) + 1;
  const backoff = Math.min(
    DEV_PROXY_MAX_COOLDOWN_MS,
    DEV_PROXY_BASE_COOLDOWN_MS * Math.pow(2, Math.max(0, nextFailures - 1))
  );
  endpointCooldownMap.set(bucket, {
    consecutiveFailures: nextFailures,
    cooldownUntil: Math.max(prev?.cooldownUntil ?? 0, now + backoff),
  });

  recentServerOutageTimestamps = recentServerOutageTimestamps.filter(
    (ts) => now - ts < ENDPOINT_SERVER_OUTAGE_WINDOW_MS
  );
  recentServerOutageTimestamps.push(now);

  if (recentServerOutageTimestamps.length >= ENDPOINT_GLOBAL_TRIP_THRESHOLD) {
    tripDevProxyCircuitBreaker(now);
  }

  return backoff;
}

/**
 * Clears per-endpoint cooldown after a non-5xx response succeeds.
 */
export function resetEndpointCircuitBreaker(bucket: string): void {
  endpointCooldownMap.delete(bucket);
}

/**
 * Clears only global proxy cooldown counters without erasing another endpoint's
 * active 5xx backoff entry.
 */
export function resetGlobalProxyCircuitState(): void {
  proxyConsecutiveFailures = 0;
  proxyCooldownUntil = 0;
  recentServerOutageTimestamps = [];
}

/**
 * Resets the cloud/dev-proxy circuit breakers after a successful network response or reconnect.
 */
export function resetDevProxyCircuitBreaker(): void {
  resetGlobalProxyCircuitState();
  endpointCooldownMap.clear();
  warningLogTimestamps.clear();
  resetRealtimeWebSocketBackoff();
}

export function isSupabaseRealtimeWebSocketUrl(url: string | URL): boolean {
  return String(url).toLowerCase().includes('/realtime/v1/websocket');
}

export function isRealtimeWebSocketBackoffOpen(now = Date.now()): boolean {
  return now < realtimeWsCooldownUntil;
}

export function tripRealtimeWebSocketBackoff(now = Date.now()): number {
  realtimeWsConsecutiveFailures += 1;
  const backoff = Math.min(
    REALTIME_WS_MAX_COOLDOWN_MS,
    REALTIME_WS_BASE_COOLDOWN_MS * Math.pow(2, Math.max(0, realtimeWsConsecutiveFailures - 1))
  );
  realtimeWsCooldownUntil = Math.max(realtimeWsCooldownUntil, now + backoff);
  return backoff;
}

export function resetRealtimeWebSocketBackoff(): void {
  realtimeWsConsecutiveFailures = 0;
  realtimeWsCooldownUntil = 0;
}

/**
 * Rate-limits repeated warning logs to prevent DevTools console spam during network outages.
 */
export function shouldLogRateLimitedWarning(
  key: string,
  cooldownMs = 30_000,
  now = Date.now()
): boolean {
  const lastLoggedAt = warningLogTimestamps.get(key) ?? 0;
  if (now - lastLoggedAt < cooldownMs) {
    return false;
  }
  warningLogTimestamps.set(key, now);
  return true;
}

export function getDevProxyCircuitState(now = Date.now()): {
  isOpen: boolean;
  consecutiveFailures: number;
  cooldownUntil: number;
} {
  return {
    isOpen: isDevProxyCircuitOpen(now),
    consecutiveFailures: proxyConsecutiveFailures,
    cooldownUntil: proxyCooldownUntil,
  };
}

/**
 * Subscribes a callback invoked whenever the cloud/dev-proxy circuit breaker trips.
 */
export function onDevProxyUnavailable(listener: () => void): () => void {
  proxyUnavailableListeners.add(listener);
  return () => {
    proxyUnavailableListeners.delete(listener);
  };
}

/**
 * Identifies explicit AbortError cancellations so caller-driven timeouts/aborts
 * do not falsely trip the circuit breaker.
 */
export function isAbortNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  return name === 'AbortError';
}

/**
 * Builds a synthetic 503 Response returned locally while a circuit breaker
 * is open, avoiding native browser fetch() floods (504 / ERR_INSUFFICIENT_RESOURCES / ERR_CONNECTION_REFUSED).
 */
export function buildDevProxyUnavailableResponse(): Response {
  return new Response(
    JSON.stringify({
      message: 'Cloud transport / Supabase proxy unavailable (circuit breaker active)',
      code: 'DEV_PROXY_UNREACHABLE',
    }),
    {
      status: 503,
      statusText: 'Service Unavailable (Circuit Breaker Active)',
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );
}

export function isVitePingProtocol(protocols?: string | string[]): boolean {
  if (typeof protocols === 'string') {
    return protocols === 'vite-ping';
  }
  if (Array.isArray(protocols)) {
    return protocols.includes('vite-ping');
  }
  return false;
}

function shouldBlockRealtimeWebSocketAttempt(now = Date.now()): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  return isDevProxyCircuitOpen(now) || isRealtimeWebSocketBackoffOpen(now);
}

function createClosedWebSocketStub(url: string, WebSocketCtor?: typeof WebSocket): WebSocket {
  const target = new EventTarget();
  let onErrorHandler: ((this: WebSocket, ev: Event) => unknown) | null = null;
  let onCloseHandler: ((this: WebSocket, ev: CloseEvent) => unknown) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const proto = WebSocketCtor?.prototype ?? (typeof WebSocket !== 'undefined' ? WebSocket.prototype : Object.prototype);
  const stub = Object.create(proto) as WebSocket;

  Object.defineProperties(stub, {
    url: { value: url, enumerable: true },
    protocol: { value: '', enumerable: true },
    extensions: { value: '', enumerable: true },
    bufferedAmount: { value: 0, enumerable: true },
    binaryType: { value: 'blob', writable: true, enumerable: true },
    readyState: {
      get: () => 3, // WebSocket.CLOSED
      enumerable: true,
    },
    onopen: { value: null, writable: true, enumerable: true },
    onmessage: { value: null, writable: true, enumerable: true },
    onerror: {
      get: () => onErrorHandler,
      set: (fn) => {
        onErrorHandler = typeof fn === 'function' ? fn : null;
      },
      enumerable: true,
    },
    onclose: {
      get: () => onCloseHandler,
      set: (fn) => {
        onCloseHandler = typeof fn === 'function' ? fn : null;
      },
      enumerable: true,
    },
    addEventListener: {
      value: target.addEventListener.bind(target),
    },
    removeEventListener: {
      value: target.removeEventListener.bind(target),
    },
    dispatchEvent: {
      value: target.dispatchEvent.bind(target),
    },
    send: {
      value: () => {},
    },
    close: {
      value: () => {
        closed = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
    },
  });

  timer = setTimeout(() => {
    timer = null;
    if (closed) return;
    const errorEvent = new Event('error');
    target.dispatchEvent(errorEvent);
    onErrorHandler?.call(stub, errorEvent);

    const closeEvent =
      typeof CloseEvent !== 'undefined'
        ? new CloseEvent('close', { wasClean: false, code: 1006 })
        : (new Event('close') as CloseEvent);
    target.dispatchEvent(closeEvent);
    onCloseHandler?.call(stub, closeEvent);
  }, 30);

  return stub;
}

/**
 * Wraps a WebSocket instance for Supabase Realtime so closing while still CONNECTING (readyState 0)
 * defers native `.close()` until handshake settles, eliminating Chrome's
 * "WebSocket is closed before the connection is established" console error, while tracking backoff.
 */
function wrapRealtimeSocket(rawSocket: WebSocket): WebSocket {
  let opened = rawSocket.readyState === 1;
  let closedWhileConnecting = false;
  let failureRecorded = false;
  let pendingCloseCode: number | undefined;
  let pendingCloseReason: string | undefined;

  const recordFailureOnce = () => {
    if (failureRecorded || opened || closedWhileConnecting) return;
    failureRecorded = true;
    tripRealtimeWebSocketBackoff();
  };

  let userOnOpen: ((this: WebSocket, ev: Event) => unknown) | null = null;
  let userOnError: ((this: WebSocket, ev: Event) => unknown) | null = null;
  let userOnMessage: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null;
  let userOnClose: ((this: WebSocket, ev: CloseEvent) => unknown) | null = null;

  const proxy = new Proxy(rawSocket, {
    get(targetObj, prop) {
      if (prop === 'readyState') {
        if (closedWhileConnecting) return 3;
        return Reflect.get(targetObj, 'readyState', targetObj);
      }
      if (prop === 'bufferedAmount') {
        return closedWhileConnecting ? 0 : Reflect.get(targetObj, 'bufferedAmount', targetObj);
      }
      if (prop === 'send') {
        return (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
          if (closedWhileConnecting) return;
          targetObj.send(data);
        };
      }
      if (prop === 'close') {
        return (code?: number, reason?: string) => {
          if (closedWhileConnecting) return;
          if (!opened && targetObj.readyState === 0) {
            closedWhileConnecting = true;
            pendingCloseCode = code;
            pendingCloseReason = reason;
            // Silence native handlers immediately so teardown settles cleanly without premature native close()
            targetObj.onopen = () => {
              try {
                targetObj.close(pendingCloseCode ?? 1000, pendingCloseReason);
              } catch {
                // ignore valid-range code issues
              }
            };
            targetObj.onerror = () => {};
            targetObj.onmessage = () => {};
            targetObj.onclose = () => {};

            setTimeout(() => {
              const closeEvent =
                typeof CloseEvent !== 'undefined'
                  ? new CloseEvent('close', { wasClean: true, code: code ?? 1000, reason: reason ?? '' })
                  : (new Event('close') as CloseEvent);
              userOnClose?.call(proxy, closeEvent);
            }, 0);
            return;
          }
          try {
            if (code !== undefined) {
              targetObj.close(code, reason);
            } else {
              targetObj.close();
            }
          } catch {
            // ignore native close error
          }
        };
      }
      if (prop === 'onopen') return userOnOpen;
      if (prop === 'onerror') return userOnError;
      if (prop === 'onmessage') return userOnMessage;
      if (prop === 'onclose') return userOnClose;

      const value = Reflect.get(targetObj, prop, targetObj);
      return typeof value === 'function' ? value.bind(targetObj) : value;
    },
    set(targetObj, prop, value) {
      if (prop === 'onopen') {
        userOnOpen = typeof value === 'function' ? value : null;
        if (!closedWhileConnecting) {
          targetObj.onopen = (ev: Event) => {
            if (closedWhileConnecting) {
              try {
                targetObj.close(pendingCloseCode ?? 1000, pendingCloseReason);
              } catch {
                // ignore
              }
              return;
            }
            opened = true;
            resetRealtimeWebSocketBackoff();
            userOnOpen?.call(proxy, ev);
          };
        }
        return true;
      }
      if (prop === 'onerror') {
        userOnError = typeof value === 'function' ? value : null;
        if (!closedWhileConnecting) {
          targetObj.onerror = (ev: Event) => {
            if (closedWhileConnecting) return;
            recordFailureOnce();
            userOnError?.call(proxy, ev);
          };
        }
        return true;
      }
      if (prop === 'onmessage') {
        userOnMessage = typeof value === 'function' ? value : null;
        if (!closedWhileConnecting) {
          targetObj.onmessage = (ev: MessageEvent) => {
            if (closedWhileConnecting) return;
            userOnMessage?.call(proxy, ev);
          };
        }
        return true;
      }
      if (prop === 'onclose') {
        userOnClose = typeof value === 'function' ? value : null;
        if (!closedWhileConnecting) {
          targetObj.onclose = (ev: CloseEvent) => {
            if (closedWhileConnecting) return;
            if (!opened && !ev.wasClean) {
              recordFailureOnce();
            }
            userOnClose?.call(proxy, ev);
          };
        }
        return true;
      }
      return Reflect.set(targetObj, prop, value, targetObj);
    },
  });

  rawSocket.addEventListener(
    'open',
    () => {
      if (closedWhileConnecting) {
        try {
          rawSocket.close(pendingCloseCode ?? 1000, pendingCloseReason);
        } catch {
          // ignore
        }
        return;
      }
      opened = true;
      resetRealtimeWebSocketBackoff();
    },
    { once: true }
  );

  rawSocket.addEventListener(
    'error',
    () => {
      recordFailureOnce();
    },
    { once: true }
  );

  return proxy;
}

/**
 * Returns a WebSocket transport constructor for Supabase Realtime in both Production and Development:
 * - Short-circuits immediately while offline, dev-proxy circuit-open, or backoff-cooled (zero TCP floods)
 * - Prevents Chrome's "WebSocket is closed before the connection is established" teardown race
 */
export function createResilientRealtimeWebSocketTransport(
  BaseWebSocket?: typeof WebSocket
): typeof WebSocket | undefined {
  const ResolvedWs = BaseWebSocket ?? (typeof WebSocket !== 'undefined' ? WebSocket : undefined);
  if (typeof ResolvedWs !== 'function') {
    return ResolvedWs;
  }

  return new Proxy(ResolvedWs, {
    construct(target, args: [string | URL, (string | string[])?], newTarget) {
      const [url] = args;
      if (shouldBlockRealtimeWebSocketAttempt()) {
        return createClosedWebSocketStub(String(url), target);
      }
      const rawSocket = Reflect.construct(target, args, newTarget) as WebSocket;
      return wrapRealtimeSocket(rawSocket);
    },
  });
}

export interface VitePingBackoffController {
  reset: () => void;
  restore: () => void;
}

/**
 * Throttles Vite @vite/client's `vite-ping` WebSocket probes (client.mjs:1035) AND
 * guards Supabase Realtime WebSockets against offline/disconnected retry floods (`devLocalNetworkGuard.ts:445`).
 * Normal HMR ('vite-hmr') and first healthy Realtime connections pass straight through untouched.
 */
export function installDevVitePingBackoff(
  targetWindow: Window & typeof globalThis = window
): VitePingBackoffController {
  const OriginalWebSocket = targetWindow.WebSocket;
  const wrappedKey = '__tibyanVitePingWrapped';

  if (
    typeof OriginalWebSocket !== 'function' ||
    (OriginalWebSocket as unknown as Record<string, boolean>)[wrappedKey]
  ) {
    return {
      reset: () => {
        vitePingConsecutiveFailures = 0;
        vitePingCooldownUntil = 0;
        resetRealtimeWebSocketBackoff();
      },
      restore: () => {},
    };
  }

  const PatchedWebSocket = new Proxy(OriginalWebSocket, {
    construct(target, args: [string | URL, (string | string[])?], newTarget) {
      const [url, protocols] = args;

      if (isVitePingProtocol(protocols)) {
        const now = Date.now();
        if (now < vitePingCooldownUntil) {
          return createClosedWebSocketStub(String(url), target);
        }

        const socket = Reflect.construct(target, args, newTarget) as WebSocket;

        const handleOpen = () => {
          vitePingConsecutiveFailures = 0;
          vitePingCooldownUntil = 0;
          resetDevProxyCircuitBreaker();
          socket.removeEventListener('open', handleOpen);
          socket.removeEventListener('error', handleError);
        };

        const handleError = () => {
          vitePingConsecutiveFailures += 1;
          const backoff = Math.min(
            VITE_PING_MAX_COOLDOWN_MS,
            VITE_PING_BASE_COOLDOWN_MS * Math.pow(2, Math.max(0, vitePingConsecutiveFailures - 1))
          );
          vitePingCooldownUntil = Date.now() + backoff;
          socket.removeEventListener('open', handleOpen);
          socket.removeEventListener('error', handleError);
        };

        socket.addEventListener('open', handleOpen);
        socket.addEventListener('error', handleError);
        return socket;
      }

      if (isSupabaseRealtimeWebSocketUrl(url)) {
        if (shouldBlockRealtimeWebSocketAttempt()) {
          return createClosedWebSocketStub(String(url), target);
        }
        const socket = Reflect.construct(target, args, newTarget) as WebSocket;
        return wrapRealtimeSocket(socket);
      }

      return Reflect.construct(target, args, newTarget);
    },
  });

  Object.defineProperty(PatchedWebSocket, wrappedKey, {
    value: true,
    configurable: false,
    enumerable: false,
  });

  targetWindow.WebSocket = PatchedWebSocket;

  return {
    reset: () => {
      vitePingConsecutiveFailures = 0;
      vitePingCooldownUntil = 0;
      resetRealtimeWebSocketBackoff();
    },
    restore: () => {
      if (targetWindow.WebSocket === PatchedWebSocket) {
        targetWindow.WebSocket = OriginalWebSocket;
      }
      vitePingConsecutiveFailures = 0;
      vitePingCooldownUntil = 0;
      resetRealtimeWebSocketBackoff();
    },
  };
}

/**
 * Installs local development guards:
 * 1) Immediately trips the dev-proxy circuit breaker when Vite HMR signals `vite:ws:disconnect`
 * 2) Applies backoff to `vite-ping` WebSocket probes while still allowing automatic HMR reconnect
 */
export function installDevLocalNetworkGuards(): void {
  if (typeof window === 'undefined' || !import.meta.env.DEV || isTestEnv()) {
    return;
  }

  if (!guardsInstalled) {
    guardsInstalled = true;
    installDevVitePingBackoff(window);
  }

  if (!viteDisconnectHooked && import.meta.hot) {
    viteDisconnectHooked = true;
    import.meta.hot.on('vite:ws:disconnect', () => {
      tripDevProxyCircuitBreaker();
    });
  }
}
