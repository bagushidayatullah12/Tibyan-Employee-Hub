import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  buildDevProxyUnavailableResponse,
  createResilientRealtimeWebSocketTransport,
  installDevLocalNetworkGuards,
  isAbortNetworkError,
  isCloudTransportCircuitOpen,
  isDevProxyCircuitOpen,
  onDevProxyUnavailable,
  resetDevProxyCircuitBreaker,
  resetEndpointCircuitBreaker,
  resetGlobalProxyCircuitState,
  resetRealtimeWebSocketBackoff,
  tripDevProxyCircuitBreaker,
  tripEndpointCircuitBreaker,
} from '../utils/devLocalNetworkGuard';

import {
  CANONICAL_SUPABASE_PROJECT_REF,
  CANONICAL_SUPABASE_PROJECT_URL,
  SUPABASE_AUTH_STORAGE_KEY,
  isJwtLikeToken,
  isValidSupabasePublicKey,
} from './supabaseConstants';

export {
  CANONICAL_SUPABASE_PROJECT_REF,
  CANONICAL_SUPABASE_PROJECT_URL,
  SUPABASE_AUTH_STORAGE_KEY,
  isJwtLikeToken,
  isValidSupabasePublicKey,
};
export const STORAGE_CUSTOM_CONFIG_KEY = 'tibyan_custom_supabase_config';
export const SUPABASE_UNAUTHORIZED_EVENT = 'tibyan:supabase-unauthorized';
export const SUPABASE_REFRESH_FAILED_EVENT = 'tibyan:supabase-refresh-failed';

const PROTECTED_REST_EXEMPT_PREFIXES = [
  '/rest/v1/institutions',
  '/rest/v1/job_postings',
  '/rest/v1/applications',
  '/rest/v1/rpc/verify_',
  '/rest/v1/rpc/poll_native_push_notifications',
  '/rest/v1/rpc/revoke_native_push_device',
];

function isProtectedRestPathname(pathname: string): boolean {
  if (!pathname.startsWith('/rest/v1/')) return false;
  return !PROTECTED_REST_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isAnonJwtToken(token: string): boolean {
  if (!isJwtLikeToken(token)) return false;
  try {
    const parts = token.split('.');
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : typeof Buffer !== 'undefined'
        ? Buffer.from(padded, 'base64').toString('utf-8')
        : '';
    if (!decoded) return false;
    const payload = JSON.parse(decoded) as { role?: unknown };
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

function extractAuthorizationBearerToken(
  input: RequestInfo | URL,
  init?: RequestInit
): string | null {
  let rawHeader: string | null = null;
  const headers = init?.headers;
  if (headers) {
    if (headers instanceof Headers) {
      rawHeader = headers.get('authorization');
    } else if (Array.isArray(headers)) {
      for (const [k, v] of headers) {
        if (k.toLowerCase() === 'authorization') {
          rawHeader = v;
          break;
        }
      }
    } else {
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === 'authorization' && typeof v === 'string') {
          rawHeader = v;
          break;
        }
      }
    }
  } else if (typeof input === 'object' && input !== null && 'headers' in input && input.headers) {
    rawHeader = (input as Request).headers.get('authorization');
  }

  if (!rawHeader) return null;
  const trimmed = rawHeader.trim();
  if (!/^bearer\s+/i.test(trimmed)) return null;
  const token = trimmed.replace(/^bearer\s+/i, '').trim();
  return token || null;
}

function hasValidUserBearerToken(input: RequestInfo | URL, init?: RequestInit): boolean {
  const token = extractAuthorizationBearerToken(input, init);
  if (!token) return false;
  if (!isJwtLikeToken(token)) return false;
  const activeAnonKey = getActiveSupabaseConfig().anonKey;
  if (activeAnonKey && token === activeAnonKey) return false;
  if (isAnonJwtToken(token)) return false;
  return true;
}

function buildUnauthenticatedRestGuardResponse(pathname: string): Response {
  return new Response(
    JSON.stringify({
      code: '42501',
      message: `JWT session required for protected endpoint ${pathname} (blocked locally before network request)`,
    }),
    {
      status: 401,
      statusText: 'Unauthorized',
      headers: {
        'Content-Type': 'application/json',
        'X-Tibyan-Local-Auth-Guard': '1',
      },
    }
  );
}

let enforceAuthSessionGuardInTests = false;
let lastUnauthorizedDispatchAt = 0;
let lastRefreshFailedDispatchAt = 0;
let inFlightAuthSessionCheck: Promise<boolean> | null = null;
const DEAD_REFRESH_TOKEN_COOLDOWN_MS = 5 * 60_000;
const deadRefreshTokenCooldowns = new Map<string, number>();

/**
 * Enables or disables the async Supabase auth session guard inside Vitest environments.
 * Defaults to false in tests so existing unit tests that mock supabase.from() without
 * a live auth session continue working, while auth-lifecycle tests can opt in.
 */
export function _setEnforceAuthSessionGuardInTests(enforce: boolean): void {
  enforceAuthSessionGuardInTests = enforce;
  lastUnauthorizedDispatchAt = 0;
  lastRefreshFailedDispatchAt = 0;
  inFlightAuthSessionCheck = null;
  deadRefreshTokenCooldowns.clear();
}

export function isDeadRefreshTokenBlocked(
  refreshToken?: string | null,
  now = Date.now()
): boolean {
  const clean = typeof refreshToken === 'string' ? refreshToken.trim() : '';
  if (!clean) return false;
  const expiresAt = deadRefreshTokenCooldowns.get(clean);
  if (!expiresAt) return false;
  if (now >= expiresAt) {
    deadRefreshTokenCooldowns.delete(clean);
    return false;
  }
  return true;
}

export function recordDeadRefreshToken(refreshToken: string, now = Date.now()): void {
  const clean = refreshToken.trim();
  if (!clean) return;
  deadRefreshTokenCooldowns.set(clean, now + DEAD_REFRESH_TOKEN_COOLDOWN_MS);
}

export function resetDeadRefreshTokenCache(): void {
  deadRefreshTokenCooldowns.clear();
  lastRefreshFailedDispatchAt = 0;
}

function extractRefreshTokenFromAuthRequest(
  requestUrl: string,
  init?: RequestInit
): string | null {
  if (!requestUrl.includes('/auth/v1/token') || !requestUrl.includes('grant_type=refresh_token')) {
    return null;
  }
  const body = init?.body;
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as { refresh_token?: unknown };
      if (typeof parsed?.refresh_token === 'string' && parsed.refresh_token.trim()) {
        return parsed.refresh_token.trim();
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return null;
}

function buildInvalidRefreshTokenResponse(): Response {
  return new Response(
    JSON.stringify({
      error: 'invalid_grant',
      error_description: 'Invalid Refresh Token (cooldown active to avoid 400 retry storm)',
    }),
    {
      status: 400,
      statusText: 'Bad Request',
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );
}

export function notifySupabaseRefreshFailed(status: number): void {
  if (typeof window === 'undefined') return;
  if (isTestEnvironment() && !enforceAuthSessionGuardInTests) return;

  const now = Date.now();
  if (now - lastRefreshFailedDispatchAt < 3_000) return;
  lastRefreshFailedDispatchAt = now;

  window.dispatchEvent(
    new CustomEvent(SUPABASE_REFRESH_FAILED_EVENT, {
      detail: { status, at: now },
    })
  );
}

export function notifySupabaseUnauthorized(bucket: string): void {
  if (typeof window === 'undefined') return;
  if (isTestEnvironment() && !enforceAuthSessionGuardInTests) return;

  const colonIdx = bucket.indexOf(':');
  const pathname = colonIdx >= 0 ? bucket.slice(colonIdx + 1) : bucket;
  if (!pathname.startsWith('/rest/v1/')) return;
  if (PROTECTED_REST_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return;
  }

  const now = Date.now();
  if (now - lastUnauthorizedDispatchAt < 3_000) return;
  lastUnauthorizedDispatchAt = now;

  window.dispatchEvent(
    new CustomEvent(SUPABASE_UNAUTHORIZED_EVENT, {
      detail: { bucket, pathname, at: now },
    })
  );
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  isCustom?: boolean;
}

export function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env.MODE === 'test'
  );
}

export function isAllowedSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (host.endsWith('.supabase.co') || host.endsWith('.supabase.in'))
    ) {
      return true;
    }
    if (
      import.meta.env.DEV &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'localhost' || host === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getActiveSupabaseConfig(): SupabaseConfig {
  if (import.meta.env.DEV) {
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_CUSTOM_CONFIG_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.url && parsed.anonKey && isAllowedSupabaseUrl(String(parsed.url))) {
            return {
              url: String(parsed.url).trim(),
              anonKey: String(parsed.anonKey).trim(),
              isCustom: true,
            };
          }
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }

  const isTestEnv = isTestEnvironment();

  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = isTestEnv
    ? ''
    : (
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        import.meta.env.VITE_SUPABASE_ANON_KEY ||
        ''
      ).trim();

  return {
    url: envUrl || CANONICAL_SUPABASE_PROJECT_URL,
    anonKey: envKey || 'mock-anon-key',
    isCustom: false,
  };
}

/**
 * Checks whether Supabase has a valid, production-grade Publishable Key (`sb_publishable_...`)
 * or legacy JWT anon key configured.
 * Returns false when the app is running with placeholder/mock keys (e.g. 'mock-anon-key').
 */
export function isSupabaseConfigured(): boolean {
  const cfg = getActiveSupabaseConfig();
  return isValidSupabasePublicKey(cfg.anonKey);
}

let cachedConfigSignature = '';
let supabaseClientInstance: SupabaseClient | null = null;
let provisioningClientInstance: SupabaseClient | null = null;

export interface SupabaseProxyFetchOptions {
  isDevLocal?: () => boolean;
  getOrigin?: () => string;
  envUrl?: string;
  baseFetch?: typeof fetch;
}

/**
 * Builds the Supabase fetch adapter that applies concurrency caps, burst guards,
 * and circuit-breaker backoff uniformly in BOTH production and local development
 * (preventing ERR_INSUFFICIENT_RESOURCES, HTTP 504 cascades, and proxy storms),
 * while routing local development calls through Vite's `/supabase-api` proxy.
 */
const SUPABASE_MAX_IN_FLIGHT_TOTAL = 24;
const SUPABASE_MAX_IN_FLIGHT_WRITE = 4;
const SUPABASE_MAX_IN_FLIGHT_READ = 6;
const SUPABASE_BURST_WINDOW_MS = 3_000;
const SUPABASE_MAX_WRITE_PER_WINDOW = 12;
const SUPABASE_MAX_READ_PER_WINDOW = 30;

function extractEndpointBucket(requestUrl: string, method: string): {
  bucket: string;
  isWrite: boolean;
} {
  const normalizedMethod = (method || 'GET').toUpperCase();
  const isWrite = normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD';
  try {
    const parsed = new URL(requestUrl);
    return { bucket: `${normalizedMethod}:${parsed.pathname}`, isWrite };
  } catch {
    const pathPart = requestUrl.split('?')[0] || requestUrl;
    return { bucket: `${normalizedMethod}:${pathPart}`, isWrite };
  }
}

export function createSupabaseProxyFetch(options: SupabaseProxyFetchOptions = {}): typeof fetch {
  const resolveIsDevLocal =
    options.isDevLocal ??
    (() =>
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
      import.meta.env.DEV &&
      !isTestEnvironment());
  const resolveOrigin = options.getOrigin ?? (() => (typeof window !== 'undefined' ? window.location.origin : ''));
  const envBase = (options.envUrl ?? (import.meta.env.VITE_SUPABASE_URL || '')).trim();
  const baseFetch: typeof fetch =
    options.baseFetch ?? ((requestInput, requestInit) => fetch(requestInput, requestInit));

  let inFlightTotal = 0;
  let proxyFailureGeneration = 0;
  const inFlightByEndpoint = new Map<string, number>();
  const recentTimestampsByEndpoint = new Map<string, number[]>();

  return (input, init) => {
    const requestUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : (input as Request).url;
    const requestMethod =
      init?.method ||
      (typeof input === 'object' && input !== null && 'method' in input
        ? String((input as Request).method || 'GET')
        : 'GET');

    const canonicalBase = CANONICAL_SUPABASE_PROJECT_URL;
    let baseMatched = '';
    if (requestUrl.startsWith(canonicalBase)) {
      baseMatched = canonicalBase;
    } else if (envBase && requestUrl.startsWith(envBase)) {
      baseMatched = envBase;
    }

    if (baseMatched) {
      if (!isTestEnvironment() && typeof navigator !== 'undefined' && navigator.onLine === false) {
        return Promise.resolve(buildDevProxyUnavailableResponse());
      }

      const { bucket, isWrite } = extractEndpointBucket(requestUrl, requestMethod);
      const now = Date.now();

      const colonIdx = bucket.indexOf(':');
      const pathname = colonIdx >= 0 ? bucket.slice(colonIdx + 1) : bucket;
      if (
        (!isTestEnvironment() || enforceAuthSessionGuardInTests) &&
        isProtectedRestPathname(pathname) &&
        !hasValidUserBearerToken(input, init)
      ) {
        notifySupabaseUnauthorized(bucket);
        return Promise.resolve(buildUnauthenticatedRestGuardResponse(pathname));
      }

      const refreshTokenInBody = extractRefreshTokenFromAuthRequest(requestUrl, init);
      if (refreshTokenInBody && isDeadRefreshTokenBlocked(refreshTokenInBody, now)) {
        return Promise.resolve(buildInvalidRefreshTokenResponse());
      }

      if (isCloudTransportCircuitOpen(bucket, now)) {
        return Promise.resolve(buildDevProxyUnavailableResponse());
      }

      const endpointInFlight = inFlightByEndpoint.get(bucket) || 0;
      const maxPerEndpoint = isWrite ? SUPABASE_MAX_IN_FLIGHT_WRITE : SUPABASE_MAX_IN_FLIGHT_READ;
      const maxPerWindow = isWrite ? SUPABASE_MAX_WRITE_PER_WINDOW : SUPABASE_MAX_READ_PER_WINDOW;

      const prevTimestamps = recentTimestampsByEndpoint.get(bucket) || [];
      const activeTimestamps = prevTimestamps.filter((ts) => now - ts < SUPABASE_BURST_WINDOW_MS);

      if (
        inFlightTotal >= SUPABASE_MAX_IN_FLIGHT_TOTAL ||
        endpointInFlight >= maxPerEndpoint ||
        activeTimestamps.length >= maxPerWindow
      ) {
        proxyFailureGeneration += 1;
        tripDevProxyCircuitBreaker(now);
        recentTimestampsByEndpoint.set(bucket, activeTimestamps);
        return Promise.resolve(buildDevProxyUnavailableResponse());
      }

      activeTimestamps.push(now);
      recentTimestampsByEndpoint.set(bucket, activeTimestamps);
      inFlightTotal += 1;
      inFlightByEndpoint.set(bucket, endpointInFlight + 1);
      const requestGeneration = proxyFailureGeneration;

      const releaseCounters = () => {
        inFlightTotal = Math.max(0, inFlightTotal - 1);
        const nextEndpointCount = (inFlightByEndpoint.get(bucket) || 1) - 1;
        if (nextEndpointCount <= 0) {
          inFlightByEndpoint.delete(bucket);
        } else {
          inFlightByEndpoint.set(bucket, nextEndpointCount);
        }
      };

      let pending: Promise<Response>;
      if (resolveIsDevLocal()) {
        const proxiedUrl = requestUrl.replace(baseMatched, `${resolveOrigin()}/supabase-api`);
        pending =
          typeof input === 'string' || input instanceof URL
            ? baseFetch(proxiedUrl, init)
            : baseFetch(new Request(proxiedUrl, input));
      } else {
        pending = baseFetch(input, init);
      }

      return pending.then(
        (res) => {
          releaseCounters();
          const isDevProxyErrorHeader = res.headers?.get?.('x-tibyan-dev-proxy-error') === '1';
          if (isDevProxyErrorHeader || (resolveIsDevLocal() && res.status === 500)) {
            proxyFailureGeneration += 1;
            tripDevProxyCircuitBreaker();
          } else if (res.status === 502 || res.status === 503 || res.status === 504) {
            proxyFailureGeneration += 1;
            tripEndpointCircuitBreaker(bucket);
          } else if (res.status === 401) {
            if (refreshTokenInBody) {
              recordDeadRefreshToken(refreshTokenInBody);
              notifySupabaseRefreshFailed(res.status);
            } else {
              notifySupabaseUnauthorized(bucket);
            }
            resetEndpointCircuitBreaker(bucket);
            if (requestGeneration === proxyFailureGeneration) {
              resetGlobalProxyCircuitState();
            }
          } else if (res.status === 400 && refreshTokenInBody) {
            recordDeadRefreshToken(refreshTokenInBody);
            notifySupabaseRefreshFailed(res.status);
            resetEndpointCircuitBreaker(bucket);
            if (requestGeneration === proxyFailureGeneration) {
              resetGlobalProxyCircuitState();
            }
          } else if (res.status < 500) {
            resetEndpointCircuitBreaker(bucket);
            if (requestGeneration === proxyFailureGeneration) {
              resetGlobalProxyCircuitState();
            }
          }
          return res;
        },
        (err) => {
          releaseCounters();
          proxyFailureGeneration += 1;
          if (!isAbortNetworkError(err)) {
            tripDevProxyCircuitBreaker();
          }
          throw err;
        }
      );
    }

    return baseFetch(input, init);
  };
}

function ensureClientsInitialized(): {
  main: SupabaseClient;
  provisioning: SupabaseClient;
} {
  const cfg = getActiveSupabaseConfig();
  const signature = `${cfg.url}::${cfg.anonKey}`;

  if (!supabaseClientInstance || !provisioningClientInstance || signature !== cachedConfigSignature) {
    cachedConfigSignature = signature;

    const isBrowserWithWorker =
      typeof window !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      !isTestEnvironment();

    const resilientRealtimeTransport =
      typeof window !== 'undefined' && !isTestEnvironment()
        ? createResilientRealtimeWebSocketTransport()
        : undefined;

    const realtimeConfig =
      typeof window !== 'undefined' && !isTestEnvironment()
        ? {
            ...(isBrowserWithWorker
              ? {
                  worker: true,
                  workerUrl: '/workers/realtime-heartbeat.worker.js',
                  heartbeatIntervalMs: 30000,
                }
              : {}),
            ...(resilientRealtimeTransport ? { transport: resilientRealtimeTransport } : {}),
            reconnectAfterMs: (tries: number) =>
              Math.min(60_000, [3_000, 7_000, 15_000, 30_000][tries - 1] ?? 60_000),
          }
        : undefined;

    // Vite Dev Proxy Fetcher:
    // In local development on ANY port (5173, 5174, etc.), route Supabase REST & Auth calls through
    // Vite's /supabase-api proxy to prevent CORS policy blocks from Supabase Cloud.
    const customFetch = createSupabaseProxyFetch({
      isDevLocal: () =>
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        import.meta.env.DEV &&
        !isTestEnvironment(),
      getOrigin: () => window.location.origin,
      envUrl: (import.meta.env.VITE_SUPABASE_URL || '').trim(),
    });

    if (typeof window !== 'undefined' && import.meta.env.DEV && !isTestEnvironment()) {
      installDevLocalNetworkGuards();
    }

    supabaseClientInstance = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: SUPABASE_AUTH_STORAGE_KEY,
      },
      global: {
        fetch: customFetch,
      },
      ...(realtimeConfig ? { realtime: realtimeConfig } : {}),
    });

    // Offline Resilience Circuit Breaker:
    // If the browser is currently offline or local dev proxy is in cooldown, disconnect Realtime
    // immediately to prevent spamming connection attempts and flooding the console.
    if (typeof window !== 'undefined' && !isTestEnvironment()) {
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || isDevProxyCircuitOpen()) {
        try {
          supabaseClientInstance.realtime.disconnect();
        } catch {
          // ignore
        }
      }

      const globalScope = window as unknown as { __tibyan_realtime_network_listeners?: boolean };
      if (!globalScope.__tibyan_realtime_network_listeners) {
        globalScope.__tibyan_realtime_network_listeners = true;
        onDevProxyUnavailable(() => {
          try {
            if (supabaseClientInstance) {
              supabaseClientInstance.realtime.disconnect();
            }
          } catch {
            // ignore
          }
        });
        window.addEventListener('offline', () => {
          try {
            if (supabaseClientInstance) {
              supabaseClientInstance.realtime.disconnect();
            }
          } catch {
            // ignore
          }
        });
        window.addEventListener('online', () => {
          resetDevProxyCircuitBreaker();
          resetRealtimeWebSocketBackoff();
          try {
            if (
              supabaseClientInstance &&
              supabaseClientInstance.realtime.getChannels().length > 0
            ) {
              supabaseClientInstance.realtime.connect();
            }
          } catch {
            // ignore
          }
        });
      }
    }

    provisioningClientInstance = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'sb-provisioning-token',
      },
      global: {
        fetch: customFetch,
      },
    });
  }

  return {
    main: supabaseClientInstance,
    provisioning: provisioningClientInstance,
  };
}

export function reinitializeSupabaseClients(): void {
  cachedConfigSignature = '';
  ensureClientsInitialized();
}

export function saveActiveSupabaseConfig(url: string, anonKey: string): void {
  if (!import.meta.env.DEV) {
    throw new Error('Perubahan konfigurasi Supabase dinonaktifkan di build produksi.');
  }
  if (!isAllowedSupabaseUrl(url)) {
    throw new Error('URL Supabase tidak valid atau tidak termasuk domain *.supabase.co.');
  }
  if (typeof window !== 'undefined') {
    localStorage.setItem(
      STORAGE_CUSTOM_CONFIG_KEY,
      JSON.stringify({
        url: url.trim(),
        anonKey: anonKey.trim(),
        updatedAt: new Date().toISOString(),
      })
    );
  }
  reinitializeSupabaseClients();
}

export function clearActiveSupabaseConfig(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_CUSTOM_CONFIG_KEY);
  }
  reinitializeSupabaseClients();
}

export function extractProjectRef(url?: string): string {
  const target = url || getActiveSupabaseConfig().url;
  try {
    const parsed = new URL(target);
    return parsed.hostname.split('.')[0] || target;
  } catch {
    return target;
  }
}

function createDynamicClientProxy(getter: () => SupabaseClient): SupabaseClient {
  const initialTarget = getter();
  return new Proxy(initialTarget, {
    get(_target, prop) {
      const current = getter();
      const value = Reflect.get(current as object, prop);
      if (typeof value === 'function') {
        // Preserve Vitest spy metadata if a method has been spied/mocked
        if ('mock' in value) {
          return value;
        }
        return value.bind(current);
      }
      return value;
    },
    set(_target, prop, value) {
      const current = getter();
      return Reflect.set(current as object, prop, value);
    },
    defineProperty(_target, prop, descriptor) {
      const current = getter();
      return Reflect.defineProperty(current as object, prop, descriptor);
    },
    getOwnPropertyDescriptor(_target, prop) {
      const current = getter();
      return Reflect.getOwnPropertyDescriptor(current as object, prop);
    },
    deleteProperty(_target, prop) {
      const current = getter();
      return Reflect.deleteProperty(current as object, prop);
    },
  });
}

export const supabase: SupabaseClient = createDynamicClientProxy(
  () => ensureClientsInitialized().main
);

/**
 * Verifies whether a live authenticated Supabase user session (non-anon JWT) is available.
 * Prevents unauthenticated REST queries (which hit PostgREST as `anon` and fail with HTTP 401/42501).
 */
export async function hasAuthenticatedSupabaseSession(): Promise<boolean> {
  if (isTestEnvironment() && !enforceAuthSessionGuardInTests) {
    return true;
  }
  if (!isSupabaseConfigured()) return false;
  if (
    !isTestEnvironment() &&
    ((typeof navigator !== 'undefined' && navigator.onLine === false) || isDevProxyCircuitOpen())
  ) {
    return false;
  }
  if (inFlightAuthSessionCheck) {
    return inFlightAuthSessionCheck;
  }

  inFlightAuthSessionCheck = (async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data?.session?.user || !data.session.access_token) {
        return false;
      }
      const token = data.session.access_token;
      if (
        token === getActiveSupabaseConfig().anonKey ||
        token.startsWith('sb_publishable_') ||
        isAnonJwtToken(token)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    } finally {
      inFlightAuthSessionCheck = null;
    }
  })();

  return inFlightAuthSessionCheck;
}

/**
 * Isolated Supabase client strictly for provisioning and registering new employee accounts.
 * Disables session persistence and URL token detection so that creating users
 * via auth.signUp does NOT overwrite or mutate the currently logged-in administrator session.
 */
export const authProvisioningClient: SupabaseClient = createDynamicClientProxy(
  () => ensureClientsInitialized().provisioning
);

/**
 * Creates an ad-hoc provisioning client with custom credentials if provided
 */
export function getProvisioningClient(customConfig?: { url: string; anonKey: string }) {
  if (!customConfig) return ensureClientsInitialized().provisioning;
  return createClient(customConfig.url, customConfig.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'sb-temp-provisioning',
    },
  });
}

/**
 * Tests connection to the configured Supabase instance with timeout protection
 * Returns connection status, target URL, response latency, and error details if any.
 */
export async function testSupabaseConnection(
  configOrTimeout?: { url: string; anonKey: string } | number,
  timeoutMs = 3000
): Promise<{
  connected: boolean;
  url: string;
  latencyMs?: number;
  error?: string;
}> {
  let customConfig: { url: string; anonKey: string } | undefined;
  let effectiveTimeout = timeoutMs;

  if (typeof configOrTimeout === 'number') {
    effectiveTimeout = configOrTimeout;
  } else if (configOrTimeout && typeof configOrTimeout === 'object') {
    customConfig = configOrTimeout;
  }

  const cfg = customConfig || getActiveSupabaseConfig();
  const client = customConfig ? createClient(cfg.url, cfg.anonKey) : supabase;
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller =
      !isTestEnvironment() && typeof AbortController !== 'undefined'
        ? new AbortController()
        : null;

    const queryBuilder = client.from('institutions').select('id').limit(1);
    const queryPromise = controller
      ? queryBuilder.abortSignal(controller.signal)
      : queryBuilder;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        reject(new Error(`Koneksi Supabase melebihi batas waktu (${effectiveTimeout}ms).`));
      }, effectiveTimeout);
    });

    const { error } = await Promise.race([queryPromise, timeoutPromise]);

    if (timer) clearTimeout(timer);
    const latencyMs = Date.now() - start;
    // Code 42501 ('permission denied') under a hardened anon key confirms live connectivity
    // to PostgreSQL/PostgREST while enforcing zero anonymous table access.
    if (error && error.code !== 'PGRST116' && error.code !== '42501') {
      return {
        connected: false,
        url: cfg.url,
        latencyMs,
        error: error.message,
      };
    }
    return {
      connected: true,
      url: cfg.url,
      latencyMs,
    };
  } catch (err: unknown) {
    if (timer) clearTimeout(timer);
    return {
      connected: false,
      url: cfg.url,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
