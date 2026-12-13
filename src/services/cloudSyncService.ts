import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
  SUPABASE_UNAUTHORIZED_EVENT,
  SUPABASE_REFRESH_FAILED_EVENT,
} from '../lib/supabase';
import { SUPABASE_AUTH_STORAGE_KEY } from '../lib/supabaseConstants';
import {
  isAuthPermissionError,
  isDevProxyCircuitOpen,
  onDevProxyUnavailable,
} from '../utils/devLocalNetworkGuard';
import { serializePermissionListSignature } from '../utils/permissionSyncUtils';
import type { PermissionRequest } from '../types/permission';

function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env?.MODE === 'test'
  );
}

export interface AppMasterConfigRecord {
  key: string;
  value: unknown;
  description?: string;
  updated_by?: string;
  updated_at?: string;
}

// Global flag to prevent re-entrant feedback loops when saving local caches from remote sync
let isApplyingRemoteSync = false;

export function isRemoteSyncApplying(): boolean {
  return isApplyingRemoteSync;
}

let lastPullTimestamp = 0;
const PULL_THROTTLE_MS = 10_000;
let lastPullDataTimestamp = 0;
const PULL_DATA_THROTTLE_MS = 120_000;
let lastPullConfigsSucceededAt = 0;
const CONFIG_FRESH_TTL_MS = 300_000;
const IGNORED_REALTIME_CONFIG_KEYS = new Set(['native_push_poll_telemetry_v1']);
const CONFIG_PULL_TS_SESSION_KEY = 'tibyan_cloud_configs_pulled_at';
const recentConfigReadAt = new Map<string, number>();

function readLastPullConfigsSucceededAt(): number {
  if (lastPullConfigsSucceededAt > 0 || isTestEnvironment() || typeof sessionStorage === 'undefined') {
    return lastPullConfigsSucceededAt;
  }
  try {
    const raw = sessionStorage.getItem(CONFIG_PULL_TS_SESSION_KEY);
    const parsed = raw ? Number(raw) : 0;
    if (Number.isFinite(parsed) && parsed > 0) {
      lastPullConfigsSucceededAt = parsed;
      return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return 0;
}

function writeLastPullConfigsSucceededAt(timestamp: number): void {
  lastPullConfigsSucceededAt = timestamp;
  if (isTestEnvironment() || typeof sessionStorage === 'undefined') return;
  try {
    if (timestamp > 0) {
      sessionStorage.setItem(CONFIG_PULL_TS_SESSION_KEY, String(timestamp));
    } else {
      sessionStorage.removeItem(CONFIG_PULL_TS_SESSION_KEY);
    }
  } catch {
    // ignore storage write error
  }
}

const WRITE_PERMISSION_COOLDOWN_MS = 60_000;
const WRITE_TRANSPORT_BASE_COOLDOWN_MS = 15_000;
const WRITE_TRANSPORT_MAX_COOLDOWN_MS = 120_000;
const WRITE_BURST_WINDOW_MS = 3_000;
const WRITE_BURST_MAX_CALLS = 16;
const AUTH_SESSION_STORAGE_KEY = SUPABASE_AUTH_STORAGE_KEY;

interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
  status?: number | null;
}

function serializeConfigValue(value: unknown): string {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? 'null' : json;
  } catch {
    return 'null';
  }
}

function extractErrorMeta(err: unknown): { code: string; message: string; status: number } {
  if (!err || typeof err !== 'object') {
    return { code: '', message: String(err || ''), status: 0 };
  }
  const e = err as SupabaseErrorLike;
  return {
    code: String(e.code || '').toUpperCase(),
    message: `${String(e.message || '')} ${String(e.details || '')} ${String(e.hint || '')}`.trim(),
    status: typeof e.status === 'number' ? e.status : 0,
  };
}

function isConfigWritePermissionError(err: unknown): boolean {
  const { code, message, status } = extractErrorMeta(err);
  const upper = message.toUpperCase();
  return (
    status === 401 ||
    status === 403 ||
    code === '42501' ||
    upper.includes('UNAUTHORIZED') ||
    upper.includes('FORBIDDEN_SCOPE') ||
    upper.includes('FORBIDDEN_KEY') ||
    upper.includes('PERMISSION DENIED') ||
    upper.includes('ROW-LEVEL SECURITY')
  );
}

function isConfigWriteMissingRpcError(err: unknown): boolean {
  const { code, message, status } = extractErrorMeta(err);
  const upper = message.toUpperCase();
  return (
    status === 404 ||
    code === 'PGRST202' ||
    code === '42883' ||
    upper.includes('COULD NOT FIND THE FUNCTION') ||
    (upper.includes('SET_APP_MASTER_CONFIG') && upper.includes('DOES NOT EXIST'))
  );
}

function isConfigWriteTransportError(err: unknown): boolean {
  const { message, status } = extractErrorMeta(err);
  const upper = message.toUpperCase();
  return (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    upper.includes('FAILED TO FETCH') ||
    upper.includes('ERR_INSUFFICIENT_RESOURCES') ||
    upper.includes('NETWORKERROR') ||
    upper.includes('LOAD FAILED') ||
    upper.includes('DEV PROXY UNAVAILABLE') ||
    upper.includes('ABORT')
  );
}

function readCurrentAuthMarker(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(AUTH_SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function isCloudTransportUnavailable(): boolean {
  return (
    !isSupabaseConfigured() ||
    (typeof navigator !== 'undefined' && !navigator.onLine) ||
    isDevProxyCircuitOpen()
  );
}

class CloudSyncService {
  private realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
  private isInitialized = false;
  private inFlightPullConfigsPromise: Promise<void> | null = null;
  private inFlightPullDataPromise: Promise<void> | null = null;
  private inFlightGetConfigMap = new Map<string, Promise<unknown>>();
  private inFlightSetConfigMap = new Map<string, Promise<boolean>>();
  private pendingSetConfigPayloads = new Map<
    string,
    { value: unknown; description?: string; serialized: string }
  >();
  private lastSyncedCloudConfigJson = new Map<string, string>();
  private cloudWritePermissionCooldownUntil = 0;
  private cloudWriteTransportCooldownUntil = 0;
  private cloudReadAuthCooldownUntil = 0;
  private lastReadAuthMarker = '';
  private consecutiveWriteTransportFailures = 0;
  private recentWriteRpcTimestamps: number[] = [];
  private lastPermissionAuthMarker = '';
  private unsubUnauthorized: (() => void) | null = null;

  /**
   * Mereset guard anti-flood penulisan cloud config (misalnya saat ganti akun/peran atau pengujian).
   */
  resetWriteGuards(): void {
    this.cloudWritePermissionCooldownUntil = 0;
    this.cloudWriteTransportCooldownUntil = 0;
    this.consecutiveWriteTransportFailures = 0;
    this.recentWriteRpcTimestamps = [];
    this.lastSyncedCloudConfigJson.clear();
    this.pendingSetConfigPayloads.clear();
  }

  /**
   * Mereset cooldown & cache pembacaan cloud config (misalnya saat login akun baru atau pengujian).
   */
  resetReadGuards(): void {
    this.cloudReadAuthCooldownUntil = 0;
    this.lastReadAuthMarker = '';
    lastPullConfigsSucceededAt = 0;
    lastPullTimestamp = 0;
    lastPullDataTimestamp = 0;
    recentConfigReadAt.clear();
  }

  private isCloudReadBlocked(): boolean {
    const authMarker = readCurrentAuthMarker();
    if (this.lastReadAuthMarker && authMarker !== this.lastReadAuthMarker) {
      this.cloudReadAuthCooldownUntil = 0;
      this.lastReadAuthMarker = '';
    }
    return Date.now() < this.cloudReadAuthCooldownUntil;
  }

  private tripReadAuthCooldown(now = Date.now()): void {
    this.lastReadAuthMarker = readCurrentAuthMarker();
    this.cloudReadAuthCooldownUntil = now + WRITE_PERMISSION_COOLDOWN_MS;
  }

  private tripTransportCooldown(now = Date.now()): void {
    this.consecutiveWriteTransportFailures += 1;
    const backoff = Math.min(
      WRITE_TRANSPORT_MAX_COOLDOWN_MS,
      WRITE_TRANSPORT_BASE_COOLDOWN_MS *
        Math.pow(2, Math.max(0, this.consecutiveWriteTransportFailures - 1))
    );
    this.cloudWriteTransportCooldownUntil = Math.max(
      this.cloudWriteTransportCooldownUntil,
      now + backoff
    );
  }

  private checkAndRecordWriteBurst(now = Date.now()): boolean {
    this.recentWriteRpcTimestamps = this.recentWriteRpcTimestamps.filter(
      (ts) => now - ts < WRITE_BURST_WINDOW_MS
    );
    if (this.recentWriteRpcTimestamps.length >= WRITE_BURST_MAX_CALLS) {
      this.tripTransportCooldown(now);
      return false;
    }
    this.recentWriteRpcTimestamps.push(now);
    return true;
  }

  /**
   * Mengambil konfigurasi key-value dari `public.app_master_configs` di Supabase Cloud.
   * Fallback ke cache lokal bila offline atau proxy dev lokal sedang terputus.
   */
  async getCloudConfig<T>(
    key: string,
    fallback: T,
    options?: { force?: boolean }
  ): Promise<T> {
    const force = Boolean(options?.force);
    const storageKey = `tibyan_cloud_config_${key}`;
    const readLocalCached = (): T => {
      try {
        const raw = localStorage.getItem(storageKey);
        return raw ? (JSON.parse(raw) as T) : fallback;
      } catch {
        return fallback;
      }
    };

    if (isCloudTransportUnavailable() || this.isCloudReadBlocked()) {
      return readLocalCached();
    }

    if (this.inFlightPullConfigsPromise) {
      await this.inFlightPullConfigsPromise.catch(() => {});
    }

    const now = Date.now();
    const lastPulledAt = readLastPullConfigsSucceededAt();
    if (
      !force &&
      !isTestEnvironment() &&
      (now - lastPulledAt < CONFIG_FRESH_TTL_MS ||
        now - (recentConfigReadAt.get(key) || 0) < CONFIG_FRESH_TTL_MS)
    ) {
      return readLocalCached();
    }

    // Stale-while-revalidate in browser runtime: serve local cache immediately unless force refresh requested
    if (!force && !isTestEnvironment()) {
      let hasCachedLocal = false;
      try {
        hasCachedLocal = localStorage.getItem(storageKey) !== null;
      } catch {
        // ignore storage access errors
      }

      if (hasCachedLocal) {
        if (now - lastPullTimestamp >= PULL_THROTTLE_MS) {
          void this.pullAllCloudConfigs().catch(() => {});
        }
        return readLocalCached();
      }

      await this.pullAllCloudConfigs().catch(() => {});
      try {
        if (localStorage.getItem(storageKey) !== null) {
          recentConfigReadAt.set(key, Date.now());
          return readLocalCached();
        }
      } catch {
        // ignore storage error
      }
    }

    if (force && !isTestEnvironment()) {
      await this.pullAllCloudConfigs(true).catch(() => {});
    }

    if (!force && this.inFlightPullConfigsPromise) {
      await this.inFlightPullConfigsPromise;
      if (
        !isTestEnvironment() &&
        Date.now() - readLastPullConfigsSucceededAt() < CONFIG_FRESH_TTL_MS
      ) {
        return readLocalCached();
      }
    }

    const existingPromise = this.inFlightGetConfigMap.get(key);
    if (existingPromise) {
      return existingPromise as Promise<T>;
    }

    const runFetch = (async (): Promise<T> => {
      try {
        if (this.isCloudReadBlocked() || !(await hasAuthenticatedSupabaseSession())) {
          return readLocalCached();
        }

        const { data, error, status } = await supabase
          .from('app_master_configs')
          .select('key, value')
          .eq('key', key)
          .maybeSingle();

        if (error && isAuthPermissionError(error, status)) {
          this.tripReadAuthCooldown();
          return readLocalCached();
        }

        if (!error) {
          recentConfigReadAt.set(key, Date.now());
        }

        if (!error && data && data.value !== undefined) {
          const serializedCloud = serializeConfigValue(data.value);
          this.lastSyncedCloudConfigJson.set(key, serializedCloud);
          try {
            localStorage.setItem(storageKey, serializedCloud);
          } catch {
            // ignore storage error
          }
          return data.value as T;
        }
      } catch {
        // offline fallback
      }

      return readLocalCached();
    })().finally(() => {
      this.inFlightGetConfigMap.delete(key);
    });

    this.inFlightGetConfigMap.set(key, runFetch);
    return runFetch;
  }

  private async executeSingleCloudConfigWrite<T>(
    key: string,
    value: T,
    description: string | undefined,
    serializedValue: string
  ): Promise<boolean> {
    const runUpsertFallback = async (): Promise<boolean> => {
      const { error: upsertError } = await supabase
        .from('app_master_configs')
        .upsert({
          key,
          value,
          description: description || null,
          updated_at: new Date().toISOString(),
        });

      if (!upsertError) {
        this.consecutiveWriteTransportFailures = 0;
        this.lastSyncedCloudConfigJson.set(key, serializedValue);
        return true;
      }

      if (isConfigWritePermissionError(upsertError)) {
        this.cloudWritePermissionCooldownUntil = Date.now() + WRITE_PERMISSION_COOLDOWN_MS;
        this.lastPermissionAuthMarker = readCurrentAuthMarker();
      } else if (isConfigWriteTransportError(upsertError) || isDevProxyCircuitOpen()) {
        this.tripTransportCooldown();
      }
      return false;
    };

    try {
      if (typeof (supabase as unknown as { rpc?: unknown }).rpc === 'function') {
        const { data, error: rpcError } = await supabase.rpc('set_app_master_config', {
          p_key: key,
          p_value: value,
          p_description: description || null,
        });

        if (!rpcError) {
          if (data && typeof data === 'object' && (data as { success?: boolean }).success === false) {
            return false;
          }
          this.consecutiveWriteTransportFailures = 0;
          this.lastSyncedCloudConfigJson.set(key, serializedValue);
          return true;
        }

        if (isConfigWritePermissionError(rpcError)) {
          const { message } = extractErrorMeta(rpcError);
          if (!message.toUpperCase().includes('FORBIDDEN_KEY')) {
            this.cloudWritePermissionCooldownUntil = Date.now() + WRITE_PERMISSION_COOLDOWN_MS;
            this.lastPermissionAuthMarker = readCurrentAuthMarker();
          }
          return false;
        }

        if (isConfigWriteTransportError(rpcError) || isDevProxyCircuitOpen()) {
          this.tripTransportCooldown();
          return false;
        }

        if (isConfigWriteMissingRpcError(rpcError)) {
          return await runUpsertFallback();
        }

        return false;
      }

      return await runUpsertFallback();
    } catch (err) {
      if (isConfigWritePermissionError(err)) {
        this.cloudWritePermissionCooldownUntil = Date.now() + WRITE_PERMISSION_COOLDOWN_MS;
        this.lastPermissionAuthMarker = readCurrentAuthMarker();
      } else {
        this.tripTransportCooldown();
      }
      return false;
    }
  }

  /**
   * Menyimpan konfigurasi key-value ke `public.app_master_configs` di Supabase Cloud
   * sekaligus meng-update cache lokal secara write-through, dengan deduplikasi, coalescing per key,
   * serta guard cooldown terhadap error otorisasi/transport/burst.
   */
  async setCloudConfig<T>(key: string, value: T, description?: string): Promise<boolean> {
    recentConfigReadAt.delete(key);
    const storageKey = `tibyan_cloud_config_${key}`;
    const serializedValue = serializeConfigValue(value);

    let prevRaw: string | null = null;
    try {
      prevRaw = localStorage.getItem(storageKey);
      if (prevRaw !== serializedValue) {
        localStorage.setItem(storageKey, serializedValue);
        window.dispatchEvent(
          new CustomEvent('tibyan:cloud-config-updated', { detail: { key, value } })
        );
      }
    } catch {
      // ignore storage error
    }

    if (isApplyingRemoteSync) {
      this.lastSyncedCloudConfigJson.set(key, serializedValue);
      return true;
    }

    if (isCloudTransportUnavailable()) return true;

    if (
      prevRaw === serializedValue &&
      this.lastSyncedCloudConfigJson.get(key) === serializedValue
    ) {
      return true;
    }

    const currentAuthMarker = readCurrentAuthMarker();
    if (currentAuthMarker !== this.lastPermissionAuthMarker) {
      this.cloudWritePermissionCooldownUntil = 0;
      this.lastPermissionAuthMarker = currentAuthMarker;
    }

    const now = Date.now();
    if (
      now < this.cloudWritePermissionCooldownUntil ||
      now < this.cloudWriteTransportCooldownUntil
    ) {
      return false;
    }

    this.pendingSetConfigPayloads.set(key, {
      value,
      description,
      serialized: serializedValue,
    });

    const existingWrite = this.inFlightSetConfigMap.get(key);
    if (existingWrite) {
      return existingWrite;
    }

    const runWrite = (async (): Promise<boolean> => {
      let lastSuccess = true;
      while (this.pendingSetConfigPayloads.has(key)) {
        const pending = this.pendingSetConfigPayloads.get(key)!;
        this.pendingSetConfigPayloads.delete(key);

        if (isCloudTransportUnavailable()) {
          lastSuccess = true;
          break;
        }
        if (this.lastSyncedCloudConfigJson.get(key) === pending.serialized) {
          lastSuccess = true;
          continue;
        }

        const currentTime = Date.now();
        if (
          currentTime < this.cloudWritePermissionCooldownUntil ||
          currentTime < this.cloudWriteTransportCooldownUntil
        ) {
          lastSuccess = false;
          break;
        }
        if (!this.checkAndRecordWriteBurst(currentTime)) {
          lastSuccess = false;
          break;
        }

        const succeeded = await this.executeSingleCloudConfigWrite(
          key,
          pending.value,
          pending.description,
          pending.serialized
        );
        lastSuccess = succeeded;
        if (!succeeded) {
          this.pendingSetConfigPayloads.delete(key);
          break;
        }
      }
      return lastSuccess;
    })().finally(() => {
      this.inFlightSetConfigMap.delete(key);
    });

    this.inFlightSetConfigMap.set(key, runWrite);
    return runWrite;
  }

  /**
   * Menarik seluruh konfigurasi dari `public.app_master_configs` dan meng-update
   * cache lokal untuk Struktur Organisasi, Master Jabatan, Kuota Cuti, dll.
   */
  async pullAllCloudConfigs(force = false): Promise<void> {
    if (this.inFlightPullConfigsPromise) {
      return this.inFlightPullConfigsPromise;
    }

    if (isCloudTransportUnavailable() || this.isCloudReadBlocked()) return;

    const now = Date.now();
    if (!force && !isTestEnvironment() && now - readLastPullConfigsSucceededAt() < CONFIG_FRESH_TTL_MS) {
      return;
    }
    if (!force && now - lastPullTimestamp < PULL_THROTTLE_MS) return;
    lastPullTimestamp = now;

    const runPull = async (): Promise<void> => {
      try {
        if (!(await hasAuthenticatedSupabaseSession())) {
          return;
        }

        let configData: Array<{ key: string; value: unknown }> = [];

        const baseSelect = supabase.from('app_master_configs').select('key, value');
        const filteredQuery =
          typeof (baseSelect as { neq?: unknown }).neq === 'function'
            ? (baseSelect as unknown as { neq: (col: string, val: string) => typeof baseSelect }).neq(
                'key',
                'native_push_poll_telemetry_v1'
              )
            : baseSelect;
        const { data, error, status } = await filteredQuery;

        if (error && isAuthPermissionError(error, status)) {
          this.tripReadAuthCooldown();
          return;
        }

        if (!error && Array.isArray(data)) {
          writeLastPullConfigsSucceededAt(Date.now());
          if (data.length > 0) {
            configData = data.filter((row) => !IGNORED_REALTIME_CONFIG_KEYS.has(String(row?.key || '')));
          }
        }

        if (configData.length === 0) return;
        this.applyCloudConfigEntries(configData);
      } catch {
        // offline error ignored
      } finally {
        this.inFlightPullConfigsPromise = null;
      }
    };

    this.inFlightPullConfigsPromise = runPull();
    return this.inFlightPullConfigsPromise;
  }

  private applyCloudConfigEntries(configData: Array<{ key: string; value: unknown }>): void {
        let anyConfigChanged = false;
        const writeIfChanged = (storageKey: string, serializedValue: string): boolean => {
          try {
            const prevRaw = localStorage.getItem(storageKey);
            if (prevRaw === serializedValue) return false;
            localStorage.setItem(storageKey, serializedValue);
            anyConfigChanged = true;
            return true;
          } catch {
            return false;
          }
        };

        isApplyingRemoteSync = true;
        try {
          for (const item of configData) {
            if (!item.key || item.value === undefined) continue;
            const k = item.key;
            const v = item.value;
            const serialized = JSON.stringify(v);

            // Simpan ke cache lokal sesuai key hanya bila berubah
            writeIfChanged(`tibyan_cloud_config_${k}`, serialized);

            if (k === 'org_divisions_ikhwan') {
              if (writeIfChanged('tibyan_org_divisions_real_v4_ikhwan', serialized)) {
                void import('../modules/organization/organizationService')
                  .then(({ organizationService }) => {
                    organizationService.syncOrganizationToEmployees('ikhwan', { persistRemote: false });
                  })
                  .catch(() => {});
                window.dispatchEvent(
                  new CustomEvent('tibyan:org-divisions-updated', {
                    detail: { divisions: v, branchIdOrSlug: 'ikhwan' },
                  })
                );
              }
            } else if (k === 'org_divisions_akhwat') {
              if (writeIfChanged('tibyan_org_divisions_real_v4_akhwat', serialized)) {
                void import('../modules/organization/organizationService')
                  .then(({ organizationService }) => {
                    organizationService.syncOrganizationToEmployees('akhwat', { persistRemote: false });
                  })
                  .catch(() => {});
                window.dispatchEvent(
                  new CustomEvent('tibyan:org-divisions-updated', {
                    detail: { divisions: v, branchIdOrSlug: 'akhwat' },
                  })
                );
              }
            } else if (k === 'master_positions') {
              if (writeIfChanged('tibyan_master_positions_v1', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
              }
            } else if (k === 'master_personnel_statuses') {
              if (writeIfChanged('tibyan_master_personnel_status_v1', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
              }
            } else if (k === 'master_employment_statuses') {
              if (writeIfChanged('tibyan_master_employment_status_v1', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:staff-master-config-updated'));
              }
            } else if (k === 'unit_custom_leave_quotas') {
              if (writeIfChanged('tibyan_unit_custom_leave_quotas_v2', serialized)) {
                window.dispatchEvent(
                  new CustomEvent('tibyan:unit-quotas-updated', { detail: v })
                );
              }
            } else if (k === 'annual_leave_period') {
              writeIfChanged('tibyan_annual_leave_period', serialized);
            } else if (k === 'deleted_account_tombstones') {
              if (writeIfChanged('tibyan_deleted_user_accounts', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:user-accounts-updated'));
              }
            } else if (k === 'deleted_employee_tombstones') {
              if (writeIfChanged('tibyan_deleted_employees', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:employees-updated'));
              }
            } else if (k === 'deleted_announcement_tombstones') {
              if (writeIfChanged('tibyan_deleted_announcements', serialized)) {
                window.dispatchEvent(new CustomEvent('tibyan:announcements-updated'));
              }
            } else if (k === 'shared_notifications_v1') {
              try {
                if (Array.isArray(v)) {
                  const currentRaw = localStorage.getItem('tibyan_notifications_store_v1');
                  const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                  type NotifEntry = {
                    id: string;
                    read_at?: string | null;
                    updated_at?: string;
                    created_at?: string;
                    title?: string;
                    body?: string;
                  };
                  const existingMap = new Map(
                    (currentList as NotifEntry[]).map((n) => [n.id, n])
                  );
                  let hasNotificationChanges = false;
                  for (const rawEntry of v) {
                    if (!rawEntry || typeof rawEntry !== 'object' || !('id' in rawEntry)) continue;
                    const entry = rawEntry as NotifEntry;
                    const existing = existingMap.get(entry.id);
                    if (!existing) {
                      existingMap.set(entry.id, entry);
                      hasNotificationChanges = true;
                    } else if (
                      (entry.read_at && !existing.read_at) ||
                      (entry.updated_at &&
                        existing.updated_at &&
                        new Date(entry.updated_at).getTime() > new Date(existing.updated_at).getTime()) ||
                      entry.title !== existing.title ||
                      entry.body !== existing.body
                    ) {
                      existingMap.set(entry.id, { ...existing, ...entry });
                      hasNotificationChanges = true;
                    }
                  }
                  if (hasNotificationChanges) {
                    const merged = Array.from(existingMap.values());
                    localStorage.setItem('tibyan_notifications_store_v1', JSON.stringify(merged));
                    anyConfigChanged = true;
                    window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
                  }
                }
              } catch {
                // ignore
              }
            } else if (k === 'shared_leave_requests_v1') {
              try {
                if (Array.isArray(v)) {
                  const currentRaw =
                    localStorage.getItem('tibyan_leave_requests') ||
                    localStorage.getItem('tibyan_leave_requests_store_v1');
                  const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                  type LeaveStepEntry = {
                    id?: string;
                    step_number?: number;
                    status?: string;
                  };
                  type LeaveEntry = {
                    id: string;
                    status?: string;
                    updated_at?: string;
                    created_at?: string;
                    approval_instance?: {
                      current_step?: number;
                      status?: string;
                      steps?: LeaveStepEntry[];
                    } | null;
                  };
                  const countCompletedSteps = (entry?: LeaveEntry | null): number =>
                    Array.isArray(entry?.approval_instance?.steps)
                      ? entry!.approval_instance!.steps!.filter(
                          (s) => s.status === 'approved' || s.status === 'rejected'
                        ).length
                      : 0;
                  const leaveStatusRank = (st?: string): number => {
                    if (st === 'cancelled') return 4;
                    if (st === 'approved' || st === 'rejected') return 3;
                    if (st === 'in_review') return 2;
                    if (st === 'submitted') return 1;
                    return 0;
                  };
                  const existingMap = new Map(
                    (Array.isArray(currentList) ? (currentList as LeaveEntry[]) : []).map((r) => [
                      r.id,
                      r,
                    ])
                  );
                  let hasLeaveChanges = false;
                  for (const entry of v as LeaveEntry[]) {
                    if (!entry || !entry.id) continue;
                    const existing = existingMap.get(entry.id);
                    if (!existing) {
                      existingMap.set(entry.id, entry);
                      hasLeaveChanges = true;
                    } else {
                      const existingRank = leaveStatusRank(existing.status);
                      const incomingRank = leaveStatusRank(entry.status);
                      const existingDone = countCompletedSteps(existing);
                      const incomingDone = countCompletedSteps(entry);
                      const existingStep = existing.approval_instance?.current_step || 1;
                      const incomingStep = entry.approval_instance?.current_step || 1;

                      // Never downgrade a more progressed local approval step with a staler cloud copy
                      const isLocalMoreProgressed =
                        existingRank > incomingRank ||
                        (existingRank === incomingRank && existingDone > incomingDone) ||
                        (existingRank === incomingRank &&
                          existingDone === incomingDone &&
                          existingStep > incomingStep);

                      if (isLocalMoreProgressed) {
                        continue;
                      }

                      const existingTime = new Date(
                        existing.updated_at || existing.created_at || 0
                      ).getTime();
                      const incomingTime = new Date(
                        entry.updated_at || entry.created_at || 0
                      ).getTime();
                      const isIncomingMoreProgressed =
                        incomingRank > existingRank ||
                        incomingDone > existingDone ||
                        incomingStep > existingStep;

                      if (
                        isIncomingMoreProgressed ||
                        incomingTime > existingTime ||
                        (incomingTime >= existingTime && existing.status !== entry.status)
                      ) {
                        existingMap.set(entry.id, { ...existing, ...entry });
                        hasLeaveChanges = true;
                      }
                    }
                  }
                  if (hasLeaveChanges) {
                    const serializeLeaveSig = (list: LeaveEntry[]): string =>
                      JSON.stringify(
                        [...list]
                          .sort((a, b) => String(a.id).localeCompare(String(b.id)))
                          .map((r) => [
                            r.id,
                            r.status || '',
                            r.updated_at || '',
                            r.approval_instance?.current_step || 1,
                            r.approval_instance?.status || '',
                            Array.isArray(r.approval_instance?.steps)
                              ? r.approval_instance!.steps!.map((s) => `${s.step_number}:${s.status}`)
                              : [],
                          ])
                      );
                    const prevList = Array.isArray(currentList) ? (currentList as LeaveEntry[]) : [];
                    const merged = Array.from(existingMap.values());
                    if (serializeLeaveSig(merged) !== serializeLeaveSig(prevList)) {
                      localStorage.setItem('tibyan_leave_requests', JSON.stringify(merged));
                      anyConfigChanged = true;
                      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
                    }
                  }
                }
              } catch {
                // ignore
              }
            } else if (k === 'shared_permission_requests_v1') {
              try {
                if (Array.isArray(v)) {
                  const currentRaw = localStorage.getItem('tibyan_permission_requests_v1');
                  const currentList = currentRaw ? JSON.parse(currentRaw) : [];
                  type PermEntry = {
                    id: string;
                    status?: string;
                    kadiv_status?: string | null;
                    hr_status?: string | null;
                    updated_at?: string;
                    created_at?: string;
                  };
                  const existingMap = new Map(
                    (currentList as PermEntry[]).map((r) => [r.id, r])
                  );
                  let hasPermissionChanges = false;
                  for (const entry of v as PermEntry[]) {
                    if (entry && entry.id) {
                      const existing = existingMap.get(entry.id);
                      if (!existing) {
                        existingMap.set(entry.id, entry);
                        hasPermissionChanges = true;
                      } else {
                        const existingTime = new Date(
                          existing.updated_at || existing.created_at || 0
                        ).getTime();
                        const incomingTime = new Date(
                          entry.updated_at || entry.created_at || 0
                        ).getTime();
                        const stateDiffers =
                          existing.status !== entry.status ||
                          existing.kadiv_status !== entry.kadiv_status ||
                          existing.hr_status !== entry.hr_status;
                        if (incomingTime > existingTime || (incomingTime >= existingTime && stateDiffers)) {
                          existingMap.set(entry.id, { ...existing, ...entry });
                          hasPermissionChanges = true;
                        }
                      }
                    }
                  }
                  if (hasPermissionChanges) {
                    const merged = Array.from(existingMap.values()) as PermissionRequest[];
                    let prevParsed: PermissionRequest[] = [];
                    try {
                      const rawParsed = currentRaw ? JSON.parse(currentRaw) : [];
                      if (Array.isArray(rawParsed)) prevParsed = rawParsed as PermissionRequest[];
                    } catch {
                      prevParsed = [];
                    }
                    if (
                      serializePermissionListSignature(merged) !==
                      serializePermissionListSignature(prevParsed)
                    ) {
                      localStorage.setItem('tibyan_permission_requests_v1', JSON.stringify(merged));
                      anyConfigChanged = true;
                      window.dispatchEvent(
                        new CustomEvent('tibyan:permissions-updated', {
                          detail: { source: 'cloudConfigSync', count: merged.length },
                        })
                      );
                    }
                  }
                }
              } catch {
                // ignore
              }
            }
          }
        } finally {
          isApplyingRemoteSync = false;
        }

        if (anyConfigChanged) {
          window.dispatchEvent(new CustomEvent('tibyan:cloud-sync', { detail: { configs: configData } }));
        }
  }

  /**
   * Menambahkan tombstone untuk ID/email yang dihapus agar tidak muncul kembali
   * di environment mana pun (Localhost maupun Production).
   */
  async addDeletedAccountTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_account_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_account_tombstones',
      Array.from(set),
      'Daftar akun yang dihapus lintas environment'
    );
  }

  async addDeletedAccountTombstone(identifier: string): Promise<void> {
    return this.addDeletedAccountTombstones([identifier]);
  }

  async removeDeletedAccountTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_account_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_account_tombstones',
      filtered,
      'Daftar akun yang dihapus lintas environment'
    );
  }

  async addDeletedEmployeeTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_employee_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_employee_tombstones',
      Array.from(set),
      'Daftar pegawai yang dihapus lintas environment'
    );
  }

  async addDeletedEmployeeTombstone(identifier: string): Promise<void> {
    return this.addDeletedEmployeeTombstones([identifier]);
  }

  async removeDeletedEmployeeTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_employee_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_employee_tombstones',
      filtered,
      'Daftar pegawai yang dihapus lintas environment'
    );
  }

  getDeletedEmployeeTombstones(): Set<string> {
    const list: string[] = [];
    if (typeof window !== 'undefined') {
      try {
        const rawLocal = localStorage.getItem('tibyan_deleted_employees');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawCloud = localStorage.getItem('tibyan_cloud_config_deleted_employee_tombstones');
        if (rawCloud) {
          const parsed = JSON.parse(rawCloud);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
      } catch {
        // ignore
      }
    }
    return new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  }

  isEmployeeDeleted(identifier?: string | null): boolean {
    if (!identifier) return false;
    const tombstones = this.getDeletedEmployeeTombstones();
    return tombstones.has(identifier.trim().toLowerCase());
  }

  async addDeletedAnnouncementTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanList = identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const current = await this.getCloudConfig<string[]>('deleted_announcement_tombstones', []);
    const set = new Set([...current, ...cleanList]);
    await this.setCloudConfig(
      'deleted_announcement_tombstones',
      Array.from(set),
      'Daftar pengumuman yang dihapus lintas environment'
    );
  }

  async addDeletedAnnouncementTombstone(identifier: string): Promise<void> {
    return this.addDeletedAnnouncementTombstones([identifier]);
  }

  async removeDeletedAnnouncementTombstones(identifiers: string[]): Promise<void> {
    if (!identifiers || identifiers.length === 0) return;
    const cleanSet = new Set(identifiers.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const current = await this.getCloudConfig<string[]>('deleted_announcement_tombstones', []);
    const filtered = current.filter((id) => !cleanSet.has(id.toLowerCase()));
    await this.setCloudConfig(
      'deleted_announcement_tombstones',
      filtered,
      'Daftar pengumuman yang dihapus lintas environment'
    );
  }

  getDeletedAnnouncementTombstones(): Set<string> {
    const list: string[] = [];
    if (typeof window !== 'undefined') {
      try {
        const rawLocal = localStorage.getItem('tibyan_deleted_announcements');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawLocalV1 = localStorage.getItem('tibyan_deleted_announcements_v1');
        if (rawLocalV1) {
          const parsed = JSON.parse(rawLocalV1);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
        const rawCloud = localStorage.getItem('tibyan_cloud_config_deleted_announcement_tombstones');
        if (rawCloud) {
          const parsed = JSON.parse(rawCloud);
          if (Array.isArray(parsed)) list.push(...parsed);
        }
      } catch {
        // ignore
      }
    }
    return new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  }

  isAnnouncementDeleted(identifier?: string | null): boolean {
    if (!identifier) return false;
    const tombstones = this.getDeletedAnnouncementTombstones();
    return tombstones.has(identifier.trim().toLowerCase());
  }

  /**
   * Menarik seluruh data dari Supabase Cloud (konfigurasi, profil akun, data pegawai, kuota cuti, dan permohonan izin)
   * secara terkoordinasi dan menyinkronkannya ke cache lokal.
   */
  async pullAllCloudData(force = false): Promise<void> {
    if (isCloudTransportUnavailable() || this.isCloudReadBlocked()) return;
    if (this.inFlightPullDataPromise) {
      return this.inFlightPullDataPromise;
    }

    const now = Date.now();
    if (!force && now - lastPullDataTimestamp < PULL_DATA_THROTTLE_MS) {
      return;
    }
    lastPullDataTimestamp = now;

    this.inFlightPullDataPromise = (async () => {
      try {
        if (!(await hasAuthenticatedSupabaseSession())) {
          return;
        }

        // Flush pending local outbox before pulling so authoritative server state reflects our writes cleanly
        try {
          const { offlineMutationQueue } = await import('../utils/offlineMutationQueue');
          if (offlineMutationQueue.getSnapshot().length > 0) {
            await offlineMutationQueue.flushAll();
          }
        } catch {
          // ignore outbox preload errors
        }

        await this.pullAllCloudConfigs(force);
        if (this.isCloudReadBlocked()) {
          return;
        }

        // Lazy dynamic import untuk mencegah circular dependency
        const [
          { userManagementService },
          { employeeService },
          { unitLeaveQuotaService },
          { permissionService },
          { announcementService },
          { leaveService },
          { kpiService },
          { sopService },
          { disciplinaryService },
          { notificationService },
        ] = await Promise.all([
          import('./userManagementService'),
          import('../modules/employees/employeeService'),
          import('../modules/leave/unitLeaveQuotaService'),
          import('./permissionService'),
          import('./announcementService'),
          import('../modules/leave/leaveService'),
          import('./kpiService'),
          import('./sopService'),
          import('./disciplinaryService'),
          import('./notificationService'),
        ]);

        if (force) {
          notificationService.invalidateCloudNotificationsCache();
        }

        await Promise.allSettled([
          userManagementService.fetchRemoteSupabaseProfiles({ force }),
          employeeService.syncEmployeesFromRemote({ force }),
          unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote(),
          permissionService.syncFromRemote(),
          announcementService.getAnnouncements({ includeExpired: true }),
          leaveService.getLeaveRequests(),
          kpiService.getKpiRecords(),
          sopService.getSopRecords(),
          disciplinaryService.getDisciplinaryRecords(),
        ]);
      } catch (err) {
        console.warn('pullAllCloudData background error:', err);
      } finally {
        this.inFlightPullDataPromise = null;
      }
    })();

    return this.inFlightPullDataPromise;
  }

  /**
   * Inisialisasi subscription Supabase Realtime terpusat untuk mendengarkan mutasi
   * pada seluruh tabel utama dan menyiarkan event pembaruan UI otomatis.
   */
  initializeGlobalRealtimeSync(): void {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    // Defer startup full-table sync until browser idle so critical LCP & active dashboard requests aren't congested
    if (isTestEnvironment()) {
      this.pullAllCloudData().catch(() => {});
    } else if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(
        () => {
          this.pullAllCloudData().catch(() => {});
        },
        { timeout: 1500 }
      );
    } else {
      setTimeout(() => {
        this.pullAllCloudData().catch(() => {});
      }, 900);
    }

    // Sinkronisasi saat window/tab kembali aktif (hormati PULL_DATA_THROTTLE_MS agar pindah tab tidak menarik 10 tabel penuh berulang kali)
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.pullAllCloudData(false).catch(() => {});
        if (this.isInitialized && isSupabaseConfigured() && !this.realtimeChannel) {
          this.setupGlobalRealtimeSubscription();
        }
      }
    });

    window.addEventListener('focus', () => {
      this.pullAllCloudData(false).catch(() => {});
    });

    window.addEventListener('online', () => {
      this.pullAllCloudData(true).catch(() => {});
      if (this.isInitialized && isSupabaseConfigured()) {
        this.setupGlobalRealtimeSubscription();
      }
    });

    // Listen to native Capacitor WebView resume (hormati cooldown 2 menit karena Realtime & native poller sudah aktif)
    if (!isTestEnvironment() && typeof document !== 'undefined') {
      document.addEventListener('resume', () => {
        this.pullAllCloudData(false).catch(() => {});
        if (this.isInitialized && isSupabaseConfigured()) {
          this.setupGlobalRealtimeSubscription();
        }
      });
    }

    window.addEventListener('offline', () => {
      this.teardownGlobalRealtimeChannel();
    });

    this.unsubProxyUnavailable = onDevProxyUnavailable(() => {
      this.teardownGlobalRealtimeChannel();
    });

    if (!this.unsubUnauthorized) {
      const handleUnauthorized = () => {
        this.tripReadAuthCooldown();
        this.teardownGlobalRealtimeChannel();
      };
      window.addEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.addEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleUnauthorized);
      this.unsubUnauthorized = () => {
        window.removeEventListener(SUPABASE_UNAUTHORIZED_EVENT, handleUnauthorized);
        window.removeEventListener(SUPABASE_REFRESH_FAILED_EVENT, handleUnauthorized);
      };
    }

    if (isCloudTransportUnavailable() || this.isCloudReadBlocked()) return;
    this.setupGlobalRealtimeSubscription();
  }

  private realtimeReconnectTimeout: NodeJS.Timeout | null = null;
  private realtimeBackoffMs = 2000;
  private unsubProxyUnavailable: (() => void) | null = null;
  private realtimeTableDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private clearRealtimeTimers(): void {
    if (this.realtimeReconnectTimeout) {
      clearTimeout(this.realtimeReconnectTimeout);
      this.realtimeReconnectTimeout = null;
    }
    for (const timer of this.realtimeTableDebounceTimers.values()) {
      clearTimeout(timer);
    }
    this.realtimeTableDebounceTimers.clear();
  }

  private teardownGlobalRealtimeChannel(): void {
    this.clearRealtimeTimers();
    if (this.realtimeChannel) {
      try {
        void supabase.removeChannel(this.realtimeChannel).catch(() => {});
      } catch {
        // ignore
      }
      this.realtimeChannel = null;
    }
  }

  private scheduleRealtimeSync(tableKey: string, task: () => void, delayMs = 1500): void {
    const existing = this.realtimeTableDebounceTimers.get(tableKey);
    if (existing) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      this.realtimeTableDebounceTimers.delete(tableKey);
      if (!isCloudTransportUnavailable()) {
        task();
      }
    }, delayMs);
    this.realtimeTableDebounceTimers.set(tableKey, timer);
  }

  private setupGlobalRealtimeSubscription(): void {
    if (isCloudTransportUnavailable() || this.isCloudReadBlocked()) return;
    void (async () => {
      try {
        if (!(await hasAuthenticatedSupabaseSession()) || this.isCloudReadBlocked()) {
          return;
        }
        if (this.realtimeChannel) {
          try {
            supabase.removeChannel(this.realtimeChannel);
          } catch {
            // ignore
          }
          this.realtimeChannel = null;
        }

        this.realtimeChannel = supabase
          .channel('tibyan-global-cloud-sync')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'app_master_configs' },
            (payload) => {
              const rowNew = (payload as { new?: { key?: string; value?: unknown } })?.new;
              const rowOld = (payload as { old?: { key?: string } })?.old;
              const changedKey = String(rowNew?.key || rowOld?.key || '').trim();
              // Never trigger PostgREST egress for internal telemetry or secret keys
              if (
                changedKey &&
                (IGNORED_REALTIME_CONFIG_KEYS.has(changedKey) ||
                  changedKey.toLowerCase().includes('telemetry') ||
                  changedKey.toLowerCase().includes('secret') ||
                  changedKey.toLowerCase().includes('token'))
              ) {
                return;
              }
              // Apply single changed key directly in-place from Realtime payload (ZERO extra PostgREST Egress!)
              if (changedKey && rowNew && rowNew.value !== undefined) {
                recentConfigReadAt.set(changedKey, Date.now());
                this.applyCloudConfigEntries([{ key: changedKey, value: rowNew.value }]);
                return;
              }
              this.scheduleRealtimeSync(
                'app_master_configs',
                () => {
                  writeLastPullConfigsSucceededAt(0);
                  recentConfigReadAt.clear();
                  this.pullAllCloudConfigs(true).catch(() => {});
                },
                500
              );
            }
          )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employees' },
          () => {
            this.scheduleRealtimeSync('employees', () => {
              import('../modules/employees/employeeService').then(({ employeeService }) => {
                employeeService.syncEmployeesFromRemote({ force: true }).catch(() => {});
              });
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'profiles' },
          () => {
            this.scheduleRealtimeSync('profiles', () => {
              import('./userManagementService').then(({ userManagementService }) => {
                userManagementService.fetchRemoteSupabaseProfiles({ force: true }).catch(() => {});
              });
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'role_assignments' },
          (payload) => {
            this.scheduleRealtimeSync('role_assignments', () => {
              import('./userManagementService').then(({ userManagementService }) => {
                userManagementService.fetchRemoteSupabaseProfiles({ force: true }).catch(() => {});
              });
              window.dispatchEvent(
                new CustomEvent('tibyan:roles-updated', { detail: payload })
              );
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'permission_requests' },
          () => {
            this.scheduleRealtimeSync(
              'permission_requests',
              () => {
                import('./permissionService').then(({ permissionService }) => {
                  permissionService.syncFromRemote().catch(() => {});
                });
              },
              250
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'leave_requests' },
          (payload) => {
            this.scheduleRealtimeSync(
              'leave_requests',
              () => {
                import('../modules/leave/leaveService').then(({ leaveService }) => {
                  leaveService.getLeaveRequests().catch(() => {});
                });
              },
              250
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:leaves-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employee_leave_quota_overrides' },
          (payload) => {
            this.scheduleRealtimeSync(
              'employee_leave_quota_overrides',
              () => {
                import('../modules/leave/unitLeaveQuotaService').then(
                  ({ unitLeaveQuotaService }) => {
                    unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote().catch(() => {});
                  }
                );
              },
              250
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:leave-overrides-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employment_contracts' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:contracts-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employee_documents' },
          (payload) => {
            window.dispatchEvent(
              new CustomEvent('tibyan:documents-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'disciplinary_records' },
          (payload) => {
            this.scheduleRealtimeSync(
              'disciplinary_records',
              () => {
                import('./disciplinaryService').then(({ disciplinaryService }) => {
                  disciplinaryService.getDisciplinaryRecords().catch(() => {});
                });
              },
              350
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:disciplinary-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'employee_kpi_records' },
          (payload) => {
            this.scheduleRealtimeSync(
              'employee_kpi_records',
              () => {
                import('./kpiService').then(({ kpiService }) => {
                  kpiService.getKpiRecords().catch(() => {});
                });
              },
              350
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:kpi-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'work_sops' },
          (payload) => {
            this.scheduleRealtimeSync(
              'work_sops',
              () => {
                import('./sopService').then(({ sopService }) => {
                  sopService.getSopRecords().catch(() => {});
                });
              },
              350
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:sop-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'announcements' },
          (payload) => {
            this.scheduleRealtimeSync(
              'announcements',
              () => {
                import('./announcementService').then(({ announcementService }) => {
                  announcementService.getAnnouncements({ includeExpired: true }).catch(() => {});
                });
              },
              250
            );
            window.dispatchEvent(
              new CustomEvent('tibyan:announcements-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications' },
          (payload) => {
            import('./notificationService').then(({ notificationService }) => {
              notificationService.invalidateCloudNotificationsCache();
            });
            window.dispatchEvent(
              new CustomEvent('tibyan:notifications-updated', { detail: payload })
            );
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notification_read_receipts' },
          (payload) => {
            import('./notificationService').then(({ notificationService }) => {
              notificationService.invalidateCloudNotificationsCache();
            });
            window.dispatchEvent(
              new CustomEvent('tibyan:notifications-updated', { detail: payload })
            );
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            this.realtimeBackoffMs = 2000;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (
              this.isInitialized &&
              (typeof navigator === 'undefined' || navigator.onLine !== false) &&
              !isDevProxyCircuitOpen() &&
              !this.isCloudReadBlocked()
            ) {
              if (this.realtimeReconnectTimeout) clearTimeout(this.realtimeReconnectTimeout);
              this.realtimeReconnectTimeout = setTimeout(() => {
                this.setupGlobalRealtimeSubscription();
              }, this.realtimeBackoffMs);
              this.realtimeBackoffMs = Math.min(this.realtimeBackoffMs * 1.5, 30000);
            }
          }
        });
      } catch {
        // offline error ignored
      }
    })();
  }

  destroy(): void {
    this.teardownGlobalRealtimeChannel();
    if (this.unsubProxyUnavailable) {
      this.unsubProxyUnavailable();
      this.unsubProxyUnavailable = null;
    }
    if (this.unsubUnauthorized) {
      this.unsubUnauthorized();
      this.unsubUnauthorized = null;
    }
    this.isInitialized = false;
  }
}

export const cloudSyncService = new CloudSyncService();
