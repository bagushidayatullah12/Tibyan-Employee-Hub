import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const CANONICAL_SUPABASE_PROJECT_URL = 'https://bijibaewmhlbnzgnyuoe.supabase.co';
export const STORAGE_CUSTOM_CONFIG_KEY = 'tibyan_custom_supabase_config';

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

export function getActiveSupabaseConfig(): SupabaseConfig {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_CUSTOM_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.url && parsed.anonKey) {
          return {
            url: parsed.url.trim(),
            anonKey: parsed.anonKey.trim(),
            isCustom: true,
          };
        }
      }
    }
  } catch {
    // Ignore storage parse error
  }

  const isTestEnv = isTestEnvironment();

  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envKey = isTestEnv ? '' : (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  return {
    url: envUrl || CANONICAL_SUPABASE_PROJECT_URL,
    anonKey: envKey || 'mock-anon-key',
    isCustom: false,
  };
}

/**
 * Checks whether Supabase has a valid, production-grade or custom JWT anon key configured.
 * Returns false when the app is running with placeholder/mock keys (e.g. 'mock-anon-key').
 */
export function isSupabaseConfigured(): boolean {
  const cfg = getActiveSupabaseConfig();
  if (!cfg.anonKey) return false;
  const key = cfg.anonKey.trim();
  if (
    key === 'mock-anon-key' ||
    key === 'mock-anon-key-local-development' ||
    key.startsWith('mock-') ||
    key.includes('your-public-anon-key-here')
  ) {
    return false;
  }
  const parts = key.split('.');
  return parts.length === 3 && parts[0].length > 0;
}

let cachedConfigSignature = '';
let supabaseClientInstance: SupabaseClient | null = null;
let provisioningClientInstance: SupabaseClient | null = null;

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

    const realtimeConfig = isBrowserWithWorker
      ? {
          worker: true,
          workerUrl: '/workers/realtime-heartbeat.worker.js',
          heartbeatIntervalMs: 15000,
        }
      : undefined;

    // Vite Dev Proxy Fetcher:
    // In local development on ANY port (5173, 5174, etc.), route Supabase REST & Auth calls through
    // Vite's /supabase-api proxy to prevent CORS policy blocks from Supabase Cloud.
    const customFetch: typeof fetch = (input, init) => {
      const isDevLocal =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        import.meta.env.DEV &&
        !isTestEnvironment();

      if (isDevLocal) {
        const requestUrl =
          typeof input === 'string'
            ? input
            : input instanceof URL
            ? input.toString()
            : (input as Request).url;

        const canonicalBase = CANONICAL_SUPABASE_PROJECT_URL;
        const envBase = (import.meta.env.VITE_SUPABASE_URL || '').trim();

        let baseMatched = '';
        if (requestUrl.startsWith(canonicalBase)) {
          baseMatched = canonicalBase;
        } else if (envBase && requestUrl.startsWith(envBase)) {
          baseMatched = envBase;
        }

        if (baseMatched) {
          const proxiedUrl = requestUrl.replace(
            baseMatched,
            `${window.location.origin}/supabase-api`
          );
          if (typeof input === 'string' || input instanceof URL) {
            return fetch(proxiedUrl, init);
          }
          return fetch(new Request(proxiedUrl, input));
        }
      }

      return fetch(input, init);
    };

    supabaseClientInstance = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'sb-bijibaewmhlbnzgnyuoe-auth-token',
      },
      global: {
        fetch: customFetch,
      },
      ...(realtimeConfig ? { realtime: realtimeConfig } : {}),
    });

    // Offline Resilience Circuit Breaker:
    // If the browser is currently offline, disconnect Realtime immediately to prevent
    // spamming WebSocket connection attempts and flooding the console with ERR_INTERNET_DISCONNECTED.
    if (typeof window !== 'undefined' && !isTestEnvironment()) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        try {
          supabaseClientInstance.realtime.disconnect();
        } catch {
          // ignore
        }
      }

      const globalScope = window as unknown as { __tibyan_realtime_network_listeners?: boolean };
      if (!globalScope.__tibyan_realtime_network_listeners) {
        globalScope.__tibyan_realtime_network_listeners = true;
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
          try {
            if (supabaseClientInstance) {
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
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);

    const { error } = await client
      .from('institutions')
      .select('id')
      .limit(1)
      .abortSignal(controller.signal);

    clearTimeout(timer);
    const latencyMs = Date.now() - start;
    if (error && error.code !== 'PGRST116') {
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
    return {
      connected: false,
      url: cfg.url,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
