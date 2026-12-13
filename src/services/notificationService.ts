// src/services/notificationService.ts
// Service layer for In-App Notifications, Catalog Events, Multi-ID Resolution, Local/Cloud Sync, and PWA Web Push

import {
  supabase,
  isSupabaseConfigured,
  getActiveSupabaseConfig,
  hasAuthenticatedSupabaseSession,
  isDeadRefreshTokenBlocked,
  notifySupabaseUnauthorized,
} from '@/lib/supabase';
import { SUPABASE_AUTH_STORAGE_KEY, isJwtLikeToken } from '@/lib/supabaseConstants';
import {
  AppNotification,
  DispatchNotificationEvent,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
  NotificationRecipientContext,
  NotificationPriority,
} from '@/types/notification';
import {
  evaluatePushRetry,
  generateDeduplicationKey,
  isDuplicateNotification,
  recordNotificationDedup,
  resetDeduplicationStore,
  buildOsNotificationPayload,
  isNotificationMatchedForUser,
  getPushPermissionStatus,
} from '@/utils/notificationEngine';
import { cloudSyncService } from './cloudSyncService';
import { webPushService } from './webPushService';
import { capacitorPushBridge } from './capacitorPushBridge';
import { ensureServiceWorkerReady } from '@/utils/pwaRegistrar';
import {
  isValidUuid,
  getDeterministicEmployeeUuid,
  resolveLiveEmployeeUuid,
  isTestEnv,
} from '@/utils/uuid';
import {
  isAuthPermissionError,
  isDevProxyCircuitOpen,
  isTransientCloudTransportError,
} from '@/utils/devLocalNetworkGuard';
import { getStoredEmployeesReadonly } from '@/modules/employees/initialEmployees';
import { isSameEmployeeIdentifier } from '@/utils/notificationEngine';
import {
  playDistinctiveNotificationSound,
  resolveNotificationSoundVariant,
  initNotificationSoundUnlock,
  resetNotificationSoundStateForTests,
} from '@/utils/notificationSound';

if (typeof window !== 'undefined') {
  initNotificationSoundUnlock();
}

let forceLiveSupabaseForTest: boolean | null = null;

const useLiveSupabase = () =>
  (forceLiveSupabaseForTest !== null
    ? forceLiveSupabaseForTest
    : typeof import.meta !== 'undefined' && import.meta.env?.MODE !== 'test') &&
  isSupabaseConfigured() &&
  !isDevProxyCircuitOpen() &&
  (typeof navigator === 'undefined' || navigator.onLine !== false);

const inFlightNotificationQueries = new Map<string, Promise<AppNotification[]>>();

const NOTIFICATION_SELECT_COLUMNS =
  'id,recipient_id,employee_id,institution_id,target_scope,target_id,target_role,event_type,title,body,priority,entity_type,entity_id,deduplication_key,delivery_channel,delivery_status,retry_count,read_at,action_url,created_at';
const CLOUD_NOTIFICATIONS_FRESH_TTL_MS = 15_000;
const CLOUD_NOTIFICATIONS_REALTIME_TTL_MS = 90_000;
const REMOTE_READ_RECEIPTS_TTL_MS = 60_000;
const MIN_CLOUD_NOTIFICATION_FETCH_LIMIT = 60;
const AUTH_STORAGE_KEY = 'tibyan-auth-storage';
const LIVE_SESSION_STORAGE_KEY = 'tibyan_live_session_v1';
const DEMO_SESSION_STORAGE_KEY = 'tibyan_demo_session';
const USER_ACCOUNTS_STORAGE_KEY = 'tibyan_user_accounts_real_v3';
const BROADCAST_NOTIFICATION_SCOPES = new Set([
  'broadcast',
  'yayasan',
  'all',
  'institution',
  'division',
  'unit',
  'position',
]);

interface CloudNotificationsCacheEntry {
  authMarker: string;
  fetchLimit: number;
  fetchedAt: number;
  rows: AppNotification[];
}

interface CloudNotificationsFetchResult {
  rows: AppNotification[];
  succeeded: boolean;
  remoteReadIds: Set<string>;
}

let cloudNotificationsCache: CloudNotificationsCacheEntry | null = null;
let inFlightCloudNotificationsFetch: {
  authMarker: string;
  fetchLimit: number;
  promise: Promise<CloudNotificationsFetchResult>;
} | null = null;
let isNotificationsRealtimeConnected = false;
let readReceiptsBackendAvailable = true;
let notificationsReadAuthCooldownUntil = 0;
let notificationsReadAuthMarker = '';
let notificationsReadTransportCooldownUntil = 0;
let notificationsTransportConsecutiveFailures = 0;
const NOTIFICATION_AUTH_COOLDOWN_MS = 60_000;
const NOTIFICATION_TRANSPORT_BASE_COOLDOWN_MS = 15_000;
const NOTIFICATION_TRANSPORT_MAX_COOLDOWN_MS = 120_000;
const SUPABASE_AUTH_TOKEN_KEY = SUPABASE_AUTH_STORAGE_KEY;

function readSupabaseAuthMarker(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(SUPABASE_AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function isNotificationCloudReadBlocked(now = Date.now()): boolean {
  const marker = readSupabaseAuthMarker();
  if (notificationsReadAuthMarker && marker !== notificationsReadAuthMarker) {
    notificationsReadAuthCooldownUntil = 0;
    notificationsReadAuthMarker = '';
  }
  return (
    now < notificationsReadAuthCooldownUntil ||
    now < notificationsReadTransportCooldownUntil
  );
}

function tripNotificationReadAuthCooldown(now = Date.now()): void {
  notificationsReadAuthMarker = readSupabaseAuthMarker();
  notificationsReadAuthCooldownUntil = Math.max(
    notificationsReadAuthCooldownUntil,
    now + NOTIFICATION_AUTH_COOLDOWN_MS
  );
  notifySupabaseUnauthorized('GET:/rest/v1/notifications');
}

function tripNotificationReadTransportCooldown(now = Date.now()): void {
  notificationsTransportConsecutiveFailures += 1;
  const backoff = Math.min(
    NOTIFICATION_TRANSPORT_MAX_COOLDOWN_MS,
    NOTIFICATION_TRANSPORT_BASE_COOLDOWN_MS *
      Math.pow(2, Math.max(0, notificationsTransportConsecutiveFailures - 1))
  );
  notificationsReadTransportCooldownUntil = Math.max(
    notificationsReadTransportCooldownUntil,
    now + backoff
  );
}

function resetNotificationReadTransportCooldown(): void {
  notificationsTransportConsecutiveFailures = 0;
  notificationsReadTransportCooldownUntil = 0;
}

if (typeof window !== 'undefined' && !isTestEnv()) {
  const win = window as unknown as { __tibyanNotifOnlineListener?: boolean };
  if (!win.__tibyanNotifOnlineListener) {
    win.__tibyanNotifOnlineListener = true;
    window.addEventListener('online', resetNotificationReadTransportCooldown);
  }
}

function handleNotificationCloudQueryFailure(
  error: unknown,
  status?: number | null
): void {
  if (isAuthPermissionError(error, status)) {
    tripNotificationReadAuthCooldown();
    return;
  }
  const metaStatus =
    typeof status === 'number'
      ? status
      : error && typeof error === 'object' && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
      ? ((error as { status: number }).status)
      : null;
  if (
    isTransientCloudTransportError(error, metaStatus) ||
    (metaStatus !== null && metaStatus >= 500)
  ) {
    tripNotificationReadTransportCooldown();
  }
}

let remoteReadReceiptsCache: {
  authMarker: string;
  fetchedAt: number;
  ids: Set<string>;
} | null = null;

function buildNotificationAuthScopeKey(context: NotificationRecipientContext): string {
  const roleCodes = Array.isArray(context.roleCodes) ? [...context.roleCodes].sort().join(',') : '';
  return `${context.userId || ''}|${context.profileId || ''}|${context.employeeId || ''}|${context.institutionId || ''}|${roleCodes}`;
}

function normalizeSupabaseNotificationRow(row: Record<string, unknown>): AppNotification {
  const rawRecipient = String(row.recipient_id || '').trim();
  const rawTargetRole = String(row.target_role || '').trim();
  const rawEmployeeId = String(row.employee_id || '').trim();
  const rawTargetId = String(row.target_id || '').trim();
  const rawScope = String(row.target_scope || '').trim().toLowerCase();

  let normalizedRecipient = rawRecipient;
  if (!normalizedRecipient) {
    if (rawTargetRole) {
      normalizedRecipient = `role:${rawTargetRole}`;
    } else if (BROADCAST_NOTIFICATION_SCOPES.has(rawScope) && !rawEmployeeId) {
      normalizedRecipient = 'broadcast-target';
    } else if (rawEmployeeId || rawTargetId) {
      // Never convert a personal notification with missing recipient_id into broadcast-target
      normalizedRecipient = rawEmployeeId || rawTargetId;
    } else {
      normalizedRecipient = 'unassigned-recipient';
    }
  }

  return {
    id: String(row.id),
    recipient_id: normalizedRecipient,
    employee_id: (row.employee_id as string) || null,
    institution_id: (row.institution_id as string) || null,
    target_scope: (row.target_scope as string) || null,
    target_id: (row.target_id as string) || null,
    target_role: (row.target_role as string) || null,
    event_type: row.event_type as AppNotification['event_type'],
    title: String(row.title || ''),
    body: String(row.body || ''),
    priority: (row.priority as AppNotification['priority']) || 'normal',
    entity_type: (row.entity_type as string) || null,
    entity_id: (row.entity_id as string) || null,
    deduplication_key: (row.deduplication_key as string) || null,
    delivery_channel: (row.delivery_channel as AppNotification['delivery_channel']) || 'in_app',
    delivery_status: (row.delivery_status as AppNotification['delivery_status']) || 'delivered',
    retry_count: Number(row.retry_count || 0),
    read_at: (row.read_at as string) || null,
    action_url: (row.action_url as string) || null,
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

function isMissingReadReceiptsRelationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string; status?: number };
  const msg = String(errObj.message || '').toLowerCase();
  return (
    errObj.code === '42P01' ||
    errObj.code === 'PGRST205' ||
    errObj.code === 'PGRST202' ||
    errObj.status === 404 ||
    msg.includes('notification_read_receipts') ||
    msg.includes('mark_notifications_read_for_caller') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function fetchRemoteReadReceiptIds(
  authMarker: string,
  activeTtlMs: number,
  forceRefresh = false
): Promise<Set<string>> {
  const cachedIds = () =>
    remoteReadReceiptsCache?.authMarker === authMarker
      ? new Set(remoteReadReceiptsCache.ids)
      : new Set<string>();

  if (!useLiveSupabase() || !supabase || !readReceiptsBackendAvailable) {
    return cachedIds();
  }

  if (
    !forceRefresh &&
    remoteReadReceiptsCache &&
    remoteReadReceiptsCache.authMarker === authMarker &&
    Date.now() - remoteReadReceiptsCache.fetchedAt < Math.max(activeTtlMs, REMOTE_READ_RECEIPTS_TTL_MS)
  ) {
    return new Set(remoteReadReceiptsCache.ids);
  }

  if (isNotificationCloudReadBlocked() || !(await hasAuthenticatedSupabaseSession())) {
    return cachedIds();
  }

  try {
    const query = supabase.from('notification_read_receipts');
    if (!query || typeof query.select !== 'function') {
      return new Set<string>();
    }
    const { data, error, status } = await query
      .select('notification_id')
      .order('read_at', { ascending: false })
      .limit(150);

    if (error) {
      if (isMissingReadReceiptsRelationError(error)) {
        readReceiptsBackendAvailable = false;
      } else {
        handleNotificationCloudQueryFailure(error, status);
      }
      return cachedIds();
    }

    resetNotificationReadTransportCooldown();
    const ids = new Set<string>(
      Array.isArray(data)
        ? data
            .map((r) => String((r as { notification_id?: string }).notification_id || ''))
            .filter(Boolean)
        : []
    );
    remoteReadReceiptsCache = {
      authMarker,
      fetchedAt: Date.now(),
      ids,
    };
    return ids;
  } catch (err) {
    handleNotificationCloudQueryFailure(err);
    return cachedIds();
  }
}

async function fetchCloudNotificationsWithCache(
  context: NotificationRecipientContext,
  requestedLimit?: number,
  forceRefresh = false
): Promise<CloudNotificationsFetchResult> {
  const cachedFallback = (
    authMarker: string,
    remoteReadIds: Set<string> = remoteReadReceiptsCache?.authMarker === authMarker
      ? new Set(remoteReadReceiptsCache.ids)
      : new Set<string>()
  ): CloudNotificationsFetchResult => ({
    rows: cloudNotificationsCache?.authMarker === authMarker ? cloudNotificationsCache.rows : [],
    succeeded: false,
    remoteReadIds,
  });

  if (!useLiveSupabase() || !supabase) {
    return { rows: [], succeeded: false, remoteReadIds: new Set<string>() };
  }

  const fetchLimit = Math.max(
    MIN_CLOUD_NOTIFICATION_FETCH_LIMIT,
    requestedLimit ? requestedLimit * 2 : MIN_CLOUD_NOTIFICATION_FETCH_LIMIT
  );
  const authMarker = buildNotificationAuthScopeKey(context);
  const activeTtlMs = isNotificationsRealtimeConnected
    ? CLOUD_NOTIFICATIONS_REALTIME_TTL_MS
    : CLOUD_NOTIFICATIONS_FRESH_TTL_MS;

  if (
    !forceRefresh &&
    cloudNotificationsCache &&
    cloudNotificationsCache.authMarker === authMarker &&
    cloudNotificationsCache.fetchLimit >= fetchLimit &&
    Date.now() - cloudNotificationsCache.fetchedAt < activeTtlMs
  ) {
    const remoteReadIds = await fetchRemoteReadReceiptIds(authMarker, activeTtlMs, false);
    return {
      rows: cloudNotificationsCache.rows,
      succeeded: true,
      remoteReadIds,
    };
  }

  if (isNotificationCloudReadBlocked()) {
    return cachedFallback(authMarker);
  }

  if (
    !forceRefresh &&
    inFlightCloudNotificationsFetch &&
    inFlightCloudNotificationsFetch.authMarker === authMarker &&
    inFlightCloudNotificationsFetch.fetchLimit >= fetchLimit
  ) {
    return inFlightCloudNotificationsFetch.promise;
  }

  const queryPromise = (async (): Promise<CloudNotificationsFetchResult> => {
    try {
      if (isNotificationCloudReadBlocked() || !(await hasAuthenticatedSupabaseSession())) {
        return cachedFallback(authMarker);
      }

      const [notifRes, remoteReadIds] = await Promise.all([
        supabase
          .from('notifications')
          .select(NOTIFICATION_SELECT_COLUMNS)
          .order('created_at', { ascending: false })
          .limit(fetchLimit),
        fetchRemoteReadReceiptIds(authMarker, activeTtlMs, forceRefresh),
      ]);

      const { data, error, status } = notifRes;
      if (error || !Array.isArray(data)) {
        if (error) {
          handleNotificationCloudQueryFailure(error, status);
        }
        return cachedFallback(authMarker, remoteReadIds);
      }

      resetNotificationReadTransportCooldown();
      const normalized = data.map((row) =>
        normalizeSupabaseNotificationRow(row as Record<string, unknown>)
      );
      cloudNotificationsCache = {
        authMarker,
        fetchLimit,
        fetchedAt: Date.now(),
        rows: normalized,
      };
      return {
        rows: normalized,
        succeeded: true,
        remoteReadIds,
      };
    } catch (err) {
      handleNotificationCloudQueryFailure(err);
      return cachedFallback(authMarker);
    }
  })().finally(() => {
    if (inFlightCloudNotificationsFetch?.promise === queryPromise) {
      inFlightCloudNotificationsFetch = null;
    }
  });

  inFlightCloudNotificationsFetch = {
    authMarker,
    fetchLimit,
    promise: queryPromise,
  };
  return queryPromise;
}

function buildNotificationQueryKey(
  recipient: string | NotificationRecipientContext,
  filter?: { unreadOnly?: boolean; limit?: number }
): string {
  const ctx: NotificationRecipientContext =
    typeof recipient === 'string'
      ? { userId: recipient, employeeId: recipient }
      : recipient;
  return JSON.stringify({
    userId: ctx.userId || '',
    profileId: ctx.profileId || '',
    employeeId: ctx.employeeId || '',
    institutionId: ctx.institutionId || '',
    divisionId: ctx.divisionId || '',
    unitId: ctx.unitId || '',
    positionId: ctx.positionId || '',
    roleCodes: Array.isArray(ctx.roleCodes) ? [...ctx.roleCodes].sort() : [],
    unreadOnly: Boolean(filter?.unreadOnly),
    limit: filter?.limit ?? null,
  });
}

const STORAGE_KEY = 'tibyan_notifications_store_v1';
const READS_STORAGE_KEY = 'tibyan_notification_reads_v1';
const PUSHED_OS_STORAGE_KEY = 'tibyan_os_pushed_ids_v1';

function generateNotificationUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Initial Mock Notifications (DEV / test simulation ONLY)
const INITIAL_MOCK_NOTIFICATIONS: AppNotification[] = import.meta.env.DEV ? [
  {
    id: 'a1000000-0000-4000-8000-000000000001',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'leave.approved',
    title: 'Pengajuan Cuti Disetujui',
    body: 'Izin cuti tahunan tanggal 24-25 Oktober 2026 telah disetujui oleh Kepala Unit.',
    priority: 'high',
    entity_type: 'leave_requests',
    entity_id: 'leave-req-001',
    deduplication_key: 'leave.approved:leave-req-001:emp-uuid-ikhwan-a',
    delivery_channel: 'in_app',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: null,
    action_url: '/leave',
    created_at: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
  },
  {
    id: 'a1000000-0000-4000-8000-000000000002',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'paycheck.published',
    title: 'Slip Gaji (Paycheck) Diterbitkan',
    body: 'Slip gaji periode Rabiul Awal 1448 H telah diterbitkan dan siap diunduh.',
    priority: 'high',
    entity_type: 'paychecks',
    entity_id: 'pay-001',
    deduplication_key: 'paycheck.published:pay-001:emp-uuid-ikhwan-a',
    delivery_channel: 'both',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: null,
    action_url: '/payroll',
    created_at: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
  },
  {
    id: 'a1000000-0000-4000-8000-000000000003',
    recipient_id: 'emp-uuid-ikhwan-a',
    employee_id: 'emp-uuid-ikhwan-a',
    event_type: 'performance.released',
    title: 'Hasil Evaluasi Kinerja Dirilis',
    body: 'Hasil penilaian kinerja Triwulan III 2026 telah dirilis oleh Kepala Divisi.',
    priority: 'medium',
    entity_type: 'performance_reviews',
    entity_id: 'rev-001',
    deduplication_key: 'performance.released:rev-001:emp-uuid-ikhwan-a',
    delivery_channel: 'in_app',
    delivery_status: 'delivered',
    retry_count: 0,
    read_at: new Date(Date.now() - 3600 * 1000 * 12).toISOString(),
    action_url: '/performance',
    created_at: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
  },
] : [];

let inMemoryNotifications: AppNotification[] =
  !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv())
    ? []
    : JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
const inMemoryPushSubscriptions: PushSubscriptionRecord[] = [];

// Helper functions for persistent storage
function getStoredNotifications(): AppNotification[] {
  const isLiveMode = !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());
  if (typeof window === 'undefined') {
    return isLiveMode ? inMemoryNotifications.filter((n) => !n.id.startsWith('a1000000-')) : inMemoryNotifications;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        if (isLiveMode) {
          return parsed.filter((n: AppNotification) => n && n.id && !n.id.startsWith('a1000000-'));
        }
        if (parsed.length > 0) {
          return parsed;
        }
      }
    }
  } catch {
    // ignore
  }
  return isLiveMode ? [] : inMemoryNotifications;
}

function persistNotifications(
  list: AppNotification[],
  options?: { skipCloudSync?: boolean }
): void {
  inMemoryNotifications = list;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    // Ping storage timestamp to wake up sibling windows/tabs immediately
    localStorage.setItem('tibyan_last_notif_ping', String(Date.now()));
    window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
  } catch {
    // ignore
  }

  // Legacy shared_notifications_v1 mirror is retired in live Supabase mode (security + Egress savings):
  // all real-time notifications are persisted directly to RLS-protected public.notifications.
  if (!options?.skipCloudSync && !useLiveSupabase()) {
    cloudSyncService.setCloudConfig('shared_notifications_v1', list.slice(0, 30)).catch(() => {});
  }
}

function getPerUserReads(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(READS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePerUserReads(reads: Record<string, string[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(READS_STORAGE_KEY, JSON.stringify(reads));
  } catch {
    // ignore
  }
}

interface StoredAuthSnapshot {
  isAuthenticated: boolean;
  profile: {
    id?: string;
    employee_id?: string | null;
    institution_id?: string | null;
    email?: string | null;
    full_name?: string | null;
  } | null;
  roles: Array<{ role_code?: string }>;
  activeInstitution?: { id?: string | null } | null;
}

function parseStoredAuthState(raw: string | null): StoredAuthSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      state?: {
        isAuthenticated?: boolean;
        profile?: StoredAuthSnapshot['profile'];
        roles?: Array<{ role_code?: string }>;
        activeInstitution?: { id?: string | null } | null;
      };
      isAuthenticated?: boolean;
      profile?: StoredAuthSnapshot['profile'];
      roles?: Array<{ role_code?: string }>;
      activeInstitution?: { id?: string | null } | null;
    };

    if (parsed?.state) {
      if (parsed.state.isAuthenticated === false || !parsed.state.profile) {
        return null;
      }
      return {
        isAuthenticated: true,
        profile: parsed.state.profile,
        roles: Array.isArray(parsed.state.roles) ? parsed.state.roles : [],
        activeInstitution: parsed.state.activeInstitution || null,
      };
    }

    if (parsed?.profile) {
      if (parsed.isAuthenticated === false) {
        return null;
      }
      return {
        isAuthenticated: true,
        profile: parsed.profile,
        roles: Array.isArray(parsed.roles) ? parsed.roles : [],
        activeInstitution: parsed.activeInstitution || null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function readStoredAuthSnapshot(): StoredAuthSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    // 1. Check explicit / synchronized auth snapshot first (also used by unit tests)
    const rawAuth = localStorage.getItem(AUTH_STORAGE_KEY);
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth) as { state?: { isAuthenticated?: boolean } };
      if (parsed?.state?.isAuthenticated === false) {
        return null;
      }
      const snapshot = parseStoredAuthState(rawAuth);
      if (snapshot) return snapshot;
    }

    // 2. Live production session written by useAuthStore (sessionStorage or localStorage)
    const rawLive =
      sessionStorage.getItem(LIVE_SESSION_STORAGE_KEY) ||
      localStorage.getItem(LIVE_SESSION_STORAGE_KEY);
    const liveSnapshot = parseStoredAuthState(rawLive);
    if (liveSnapshot) return liveSnapshot;

    // 3. Development / local demo session written by useAuthStore (sessionStorage)
    const rawDemo = sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    const demoSnapshot = parseStoredAuthState(rawDemo);
    if (demoSnapshot) return demoSnapshot;
  } catch {
    return null;
  }
  return null;
}

function readActiveAuthUserScope(): string | null {
  const snapshot = readStoredAuthSnapshot();
  const prof = snapshot?.profile;
  if (!snapshot?.isAuthenticated || !prof) return null;
  const scope = (prof.id || prof.employee_id || prof.email || '').trim().toLowerCase();
  return scope || null;
}

function buildActiveAuthUserContext(): NotificationRecipientContext | null {
  const snapshot = readStoredAuthSnapshot();
  if (!snapshot?.isAuthenticated || !snapshot.profile) return null;

  const prof = snapshot.profile;
  const roleCodes = snapshot.roles
    .map((r) => r.role_code)
    .filter((c): c is string => Boolean(c));

  let matchedEmp = undefined;
  try {
    const storedEmployees = getStoredEmployeesReadonly();
    const profEmpId = prof.employee_id || '';
    const profEmail = prof.email?.trim().toLowerCase() || '';
    matchedEmp = storedEmployees.find(
      (e) =>
        (profEmpId &&
          (e.id === profEmpId ||
            isSameEmployeeIdentifier(e.id, profEmpId) ||
            e.employee_code?.toLowerCase() === profEmpId.toLowerCase())) ||
        (profEmail && e.email?.trim().toLowerCase() === profEmail)
    );
  } catch {
    // Non-blocking fallback
  }

  return {
    userId: prof.id,
    profileId: prof.id,
    employeeId: prof.employee_id || matchedEmp?.id || undefined,
    employeeCode: matchedEmp?.employee_code || undefined,
    institutionId:
      snapshot.activeInstitution?.id ||
      prof.institution_id ||
      matchedEmp?.institution_id ||
      undefined,
    divisionId: matchedEmp?.primary_assignment?.division?.id || undefined,
    unitId: matchedEmp?.primary_assignment?.unit?.id || undefined,
    positionId: matchedEmp?.primary_assignment?.position?.id || undefined,
    roleCodes,
  };
}

interface StoredAccountLite {
  id?: string;
  employee_id?: string;
  employee_code?: string;
  email?: string;
}

function readLocalAccountsReadonly(): StoredAccountLite[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(USER_ACCOUNTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as StoredAccountLite[]) : [];
  } catch {
    return [];
  }
}

function getPushedOsIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PUSHED_OS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {
    // ignore
  }
  return new Set();
}

function isOsNotificationPushed(id: string, pushedSet: Set<string>): boolean {
  if (!id) return false;
  if (pushedSet.has(id)) return true;
  const scope = readActiveAuthUserScope();
  if (scope && pushedSet.has(`${scope}:${id}`)) {
    return true;
  }
  return capacitorPushBridge.isNativeNotificationSeen(id);
}

function savePushedOsIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PUSHED_OS_STORAGE_KEY, JSON.stringify(ids.slice(-1000)));
  } catch {
    // ignore
  }
}

function collectOsPushScopeKeys(context?: NotificationRecipientContext): string[] {
  const keys = new Set<string>();
  const activeScope = readActiveAuthUserScope();
  if (activeScope) keys.add(activeScope);
  if (context?.profileId) keys.add(context.profileId);
  if (context?.userId) keys.add(context.userId);
  return Array.from(keys);
}

function markPushedToOs(id: string, context?: NotificationRecipientContext): void {
  if (typeof window === 'undefined' || !id) return;
  try {
    const set = getPushedOsIds();
    set.add(id);
    for (const scope of collectOsPushScopeKeys(context)) {
      set.add(`${scope}:${id}`);
    }
    savePushedOsIds(Array.from(set));
    capacitorPushBridge.markNativeNotificationSeen(id);
  } catch {
    // ignore
  }
}

function markPushedToOsBatch(ids: string[], context?: NotificationRecipientContext): void {
  if (typeof window === 'undefined' || !Array.isArray(ids) || ids.length === 0) return;
  try {
    const cleanIds = ids.map((id) => String(id || '').trim()).filter(Boolean);
    if (cleanIds.length === 0) return;
    const set = getPushedOsIds();
    const scopes = collectOsPushScopeKeys(context);
    for (const id of cleanIds) {
      set.add(id);
      for (const scope of scopes) {
        set.add(`${scope}:${id}`);
      }
    }
    savePushedOsIds(Array.from(set));
    capacitorPushBridge.markNativeNotificationsSeenBatch(cleanIds);
  } catch {
    // ignore
  }
}

/**
 * Triggers server Web Push dispatch via Edge Function only when a verified, non-expired user
 * Supabase session exists (or falls back gracefully to pg_net DB trigger when unavailable).
 */
async function triggerServerPushDispatch(notificationId: string): Promise<void> {
  if (!supabase || typeof supabase.functions?.invoke !== 'function') return;
  try {
    let invokeOptions: {
      body: { notification_id: string };
      headers?: Record<string, string>;
    } = {
      body: { notification_id: notificationId },
    };

    if (typeof supabase.auth?.getSession === 'function') {
      const { data: sessionData } = await supabase.auth.getSession();
      let activeSession = sessionData?.session ?? null;

      if (
        activeSession &&
        typeof activeSession.expires_at === 'number' &&
        activeSession.expires_at * 1000 <= Date.now() + 30_000
      ) {
        if (
          activeSession.refresh_token &&
          !isDeadRefreshTokenBlocked(activeSession.refresh_token) &&
          typeof supabase.auth.refreshSession === 'function'
        ) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          activeSession =
            refreshed?.session ??
            (activeSession.expires_at * 1000 > Date.now() ? activeSession : null);
        } else if (activeSession.expires_at * 1000 <= Date.now()) {
          activeSession = null;
        }
      }

      const accessToken = activeSession?.access_token?.trim() || '';
      const cfg = getActiveSupabaseConfig();
      if (!accessToken || accessToken === cfg.anonKey) {
        return;
      }

      invokeOptions = {
        ...invokeOptions,
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      };
    }

    await supabase.functions.invoke('push-dispatch', invokeOptions);
  } catch {
    // Non-blocking fallback: DB pg_net trigger handles server dispatch when secrets are set
  }
}

/**
 * Emits a lightweight, zero-PII Realtime Broadcast wakeup ping so listening Android 14-16 APKs
 * (holding an idle TLS WebSocket on `tibyan-push-wake`) wake up in < 300ms and securely poll
 * their own notifications using their bound device_token.
 */
function broadcastNativeRealtimeWakeup(): void {
  if (isTestEnv() || typeof fetch !== 'function' || !isSupabaseConfigured()) return;
  try {
    const cfg = getActiveSupabaseConfig();
    if (!cfg.url || !cfg.anonKey || cfg.anonKey === 'mock-anon-key') return;
    let authBearer = '';
    if (typeof window !== 'undefined') {
      try {
        const rawSession = localStorage.getItem(SUPABASE_AUTH_TOKEN_KEY);
        if (rawSession) {
          const parsed = JSON.parse(rawSession) as {
            access_token?: string;
            currentSession?: { access_token?: string };
          };
          const candidate =
            parsed?.access_token?.trim() || parsed?.currentSession?.access_token?.trim() || '';
          if (isJwtLikeToken(candidate)) {
            authBearer = candidate;
          }
        }
      } catch {
        // ignore storage parse errors
      }
    }
    if (!authBearer && isJwtLikeToken(cfg.anonKey)) {
      authBearer = cfg.anonKey;
    }
    const headers: Record<string, string> = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
    };
    if (authBearer) {
      headers.Authorization = `Bearer ${authBearer}`;
    }
    void fetch(`${cfg.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messages: [{ topic: 'tibyan-push-wake', event: 'wake', payload: { ts: Date.now() } }],
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking best-effort wakeup
  }
}

export const notificationService = {
  markNotificationPushedToOs(id: string, context?: NotificationRecipientContext): void {
    markPushedToOs(id, context);
  },

  markNotificationsPushedToOsBatch(ids: string[], context?: NotificationRecipientContext): void {
    markPushedToOsBatch(ids, context);
  },

  acknowledgeExistingNotificationsSilently(
    notifications: AppNotification[],
    context?: NotificationRecipientContext
  ): void {
    if (typeof window === 'undefined' || !Array.isArray(notifications) || notifications.length === 0) {
      return;
    }
    const validItems = notifications.filter(
      (n): n is AppNotification => Boolean(n && n.id && !n.id.startsWith('a1000000-'))
    );
    if (validItems.length === 0) return;

    // Record ALL existing notifications in JS PUSHED_OS_STORAGE_KEY so app open/reopen updates
    // the NotificationBell badge ONLY without re-popping closed-app banners.
    try {
      const set = getPushedOsIds();
      const scopes = collectOsPushScopeKeys(context);
      for (const item of validItems) {
        const cleanId = String(item.id).trim();
        if (!cleanId) continue;
        set.add(cleanId);
        for (const scope of scopes) {
          set.add(`${scope}:${cleanId}`);
        }
      }
      savePushedOsIds(Array.from(set));
    } catch {
      // ignore storage errors
    }

    // Only forward already-read OR stale (>= 90s old) IDs to Native Android FILE_SEEN_IDS;
    // NEVER batch-mark fresh (< 90s) unread notifications into native Java so TibyanNotificationPoller
    // can never be raced/poisoned while the app sits in Recent Apps.
    const nowMs = Date.now();
    const staleOrReadNativeIds = validItems
      .filter((item) => {
        if (item.read_at) return true;
        const createdMs = new Date(item.created_at).getTime();
        if (!Number.isFinite(createdMs)) return true;
        return nowMs - createdMs >= 90_000;
      })
      .map((item) => String(item.id).trim())
      .filter(Boolean);

    if (staleOrReadNativeIds.length > 0) {
      capacitorPushBridge.markNativeNotificationsSeenBatch(staleOrReadNativeIds);
    }
  },

  /**
   * Triggers native OS / Browser push notification safely and dispatches foreground heads-up event
   */
  async triggerOsNotification(
    notification: AppNotification,
    options?: { force?: boolean; allowHiddenLocalDispatch?: boolean }
  ): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    // Do not auto-trigger mock IDs unless explicitly forced
    if (notification.id.startsWith('a1000000-') && !options?.force) {
      return false;
    }

    // Strict active-user ownership guard: never pop an OS/native heads-up for another user's notification
    if (!options?.force) {
      const activeUserContext = buildActiveAuthUserContext();
      if (activeUserContext && !isNotificationMatchedForUser(notification, activeUserContext)) {
        return false;
      }
    }

    // Native OS Notification / Notification Shade (In-app HTML overlay is removed per user request):
    // Check if notification has already been triggered for the active user on this device OS
    const pushedSet = getPushedOsIds();
    if (isOsNotificationPushed(notification.id, pushedSet) && !options?.force) {
      return false;
    }

    // If running inside the Native Android APK, check native seen registry before popping a banner again
    if (capacitorPushBridge.isNativeAndroidApk()) {
      if (!options?.force && capacitorPushBridge.isNativeNotificationSeen(notification.id)) {
        markPushedToOs(notification.id);
        return false;
      }
      const nativeShown = capacitorPushBridge.triggerNativeHeadsUp(notification);
      if (nativeShown) {
        markPushedToOs(notification.id);
        return true;
      }
    }

    const isMobileAndroidBrowser =
      typeof navigator !== 'undefined' &&
      /Android/i.test(navigator.userAgent || '') &&
      !capacitorPushBridge.isNativeAndroidApk();

    const scheduleMobileWebShadeCollapse = (
      reg: ServiceWorkerRegistration,
      notifTitle: string,
      notifOpts: NotificationOptions & { vibrate?: number[] }
    ) => {
      if (!isMobileAndroidBrowser || typeof reg.getNotifications !== 'function' || !notifOpts.tag) {
        return;
      }
      setTimeout(() => {
        reg
          .getNotifications({ tag: notifOpts.tag })
          .then((activeList) => {
            if (!activeList || activeList.length === 0) return;
            activeList.forEach((n) => {
              try {
                n.close();
              } catch {
                // ignore close errors
              }
            });
            return reg.showNotification(notifTitle, {
              body: notifOpts.body,
              icon: notifOpts.icon,
              badge: notifOpts.badge,
              tag: notifOpts.tag,
              data: notifOpts.data,
              renotify: false,
              requireInteraction: false,
              silent: true,
            } as NotificationOptions);
          })
          .catch(() => {});
      }, 2600);
    };

    const { title, options: osOptions } = buildOsNotificationPayload(notification);
    // Never pin requireInteraction=true so both Desktop (Action Center) and Mobile (Shade) auto-retract banners cleanly
    osOptions.requireInteraction = false;
    let osDispatched = false;

    if (getPushPermissionStatus() === 'granted') {
      try {
        // 1. Service Worker Registration showNotification (Preferred for PWA on Android, iOS, and Desktop)
        if ('serviceWorker' in navigator) {
          const registration = await ensureServiceWorkerReady(3000);
          if (registration && registration.showNotification) {
            try {
              await registration.showNotification(title, osOptions);
              osDispatched = true;
              scheduleMobileWebShadeCollapse(registration, title, osOptions);
            } catch {
              // Retry with minimal options for strict mobile OEM skins (MIUI, ColorOS, OneUI)
              await registration.showNotification(title, {
                body: osOptions.body,
                icon: osOptions.icon,
                tag: osOptions.tag,
                requireInteraction: false,
              });
              osDispatched = true;
            }
          }

          // Alternative: post message to active service worker controller
          if (!osDispatched && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'SHOW_OS_NOTIFICATION',
              payload: { title, options: osOptions },
            });
            osDispatched = true;
          }
        }

        // 2. Direct Window Notification fallback (Desktop Safari / Chrome without SW)
        if (!osDispatched && 'Notification' in window) {
          const windowSafeOptions: NotificationOptions = {
            body: osOptions.body,
            icon: osOptions.icon,
            tag: osOptions.tag,
            requireInteraction: false,
            silent: false,
            data: osOptions.data,
          };
          new Notification(title, windowSafeOptions);
          osDispatched = true;
        }

        // 3. Broadcast to BroadcastChannel for background service workers & sibling windows if not already dispatched
        if (!osDispatched && typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('tibyan_push_channel_v1');
            bc.postMessage({
              type: 'TRIGGER_PUSH',
              payload: { title, options: osOptions, notificationId: notification.id },
            });
            bc.close();
          } catch {
            // ignore
          }
        }
      } catch {
        // Ignore background notification exceptions
      }
    }

    if (osDispatched || options?.force || getPushPermissionStatus() === 'granted') {
      playDistinctiveNotificationSound({
        variant: resolveNotificationSoundVariant(notification),
        notificationId: notification.id,
        force: options?.force,
      });
    }

    // Mark as pushed only after attempting display and if successfully dispatched or forced
    if (osDispatched || options?.force) {
      markPushedToOs(notification.id);
    }
    return osDispatched || Boolean(options?.force);
  },

  /**
   * Sync unread notifications for recipient and trigger push / in-app notification on mobile.
   * Accepts an optional preloaded notification list to avoid duplicate network fetches on every poll tick.
   */
  async syncAndTriggerUnreadPush(
    recipient: string | NotificationRecipientContext,
    preloadedNotifications?: AppNotification[]
  ): Promise<number> {
    if (typeof window === 'undefined') return 0;
    try {
      const notifications = Array.isArray(preloadedNotifications)
        ? preloadedNotifications.filter((n) => !n.read_at).slice(0, 10)
        : await this.getNotifications(recipient, { unreadOnly: true, limit: 10 });
      const pushedSet = getPushedOsIds();
      let triggeredCount = 0;

      // Filter unread notifications that haven't been pushed on this device yet,
      // exclude initial mock IDs, allow minor clock skew (-5m), and limit to recent (within 48 hours)
      const now = Date.now();
      const unpushed = notifications.filter((n) => {
        if (n.id.startsWith('a1000000-')) return false; // Skip mock seeds
        const age = now - new Date(n.created_at).getTime();
        if (!Number.isFinite(age) || age < -5 * 60 * 1000 || age > 48 * 3600 * 1000) return false;
        if (n.event_type === 'prayer.time_entered' && age > 5 * 60 * 1000) return false;

        return !isOsNotificationPushed(n.id, pushedSet);
      });

      // Show top 3 recent unpushed notifications
      for (const item of unpushed.slice(0, 3)) {
        const success = await this.triggerOsNotification(item);
        if (success) triggeredCount++;
      }
      return triggeredCount;
    } catch {
      return 0;
    }
  },

  /**
   * Request browser permission and activate PWA Web Push
   */
  async requestPushPermissionAndSubscribe(
    context?: NotificationRecipientContext
  ): Promise<{ status: 'granted' | 'denied' | 'default' | 'unsupported'; record?: PushSubscriptionRecord }> {
    if (typeof window === 'undefined') {
      return { status: 'unsupported' };
    }

    if (capacitorPushBridge.isNativeAndroidApk()) {
      try {
        if (!capacitorPushBridge.areNativeNotificationsEnabled()) {
          capacitorPushBridge.requestNativeNotificationPermission();
        }
        const activeCtx = context || buildActiveAuthUserContext() || undefined;
        if (activeCtx) {
          await capacitorPushBridge.syncNativeUserContext({
            userId: activeCtx.userId,
            profileId: activeCtx.profileId || activeCtx.userId,
            employeeId: activeCtx.employeeId,
            employeeCode: activeCtx.employeeCode,
            institutionId: activeCtx.institutionId,
            divisionId: activeCtx.divisionId,
            unitId: activeCtx.unitId,
            positionId: activeCtx.positionId,
            roleCodes: activeCtx.roleCodes || activeCtx.roles,
          });
        }
        const enabled = capacitorPushBridge.areNativeNotificationsEnabled();
        const status: 'granted' | 'denied' = enabled ? 'granted' : 'denied';
        if (enabled) {
          const userId = activeCtx?.userId || activeCtx?.profileId || activeCtx?.employeeId || 'user-current';
          await this.triggerOsNotification({
            id: generateNotificationUuid(),
            recipient_id: userId,
            event_type: 'announcement.published',
            title: 'Notifikasi Tibyan Employee Hub Aktif',
            body: 'Alhamdulillah, notifikasi Android Native kini aktif untuk persetujuan, slip gaji, pengumuman, dan waktu sholat.',
            priority: 'normal',
            delivery_channel: 'both',
            delivery_status: 'delivered',
            retry_count: 0,
            created_at: new Date().toISOString(),
            action_url: '/',
          });
        }
        window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed', { detail: { status } }));
        return { status };
      } catch {
        return { status: 'denied' };
      }
    }

    if (!('Notification' in window)) {
      return { status: 'unsupported' };
    }

    try {
      const permission = await Notification.requestPermission();
      const status = permission as 'granted' | 'denied' | 'default';

      if (status === 'granted') {
        const userId = context?.userId || context?.employeeId || 'user-current';
        let subRecord: PushSubscriptionRecord | undefined;

        // 1. Attempt genuine PushManager subscription with configured VAPID key
        if (webPushService.isConfigured()) {
          const effectiveProfileId =
            context?.profileId || (isValidUuid(userId) ? userId : undefined);
          const effectiveRoles = context?.roleCodes || context?.roles || [];
          const subscribeResult = await webPushService.subscribeCurrentDevice({
            profileId: effectiveProfileId,
            roleCodes: effectiveRoles,
            institutionId: context?.institutionId ?? undefined,
          });
          if (subscribeResult.ok && subscribeResult.endpoint) {
            subRecord = {
              id: generateNotificationUuid(),
              user_id: userId,
              endpoint: subscribeResult.endpoint,
              p256dh: '',
              auth: '',
              user_agent: navigator.userAgent,
              is_active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
          }
        }

        // 2. Fallback for test / offline / unconfigured VAPID environments
        if (!subRecord) {
          subRecord = await this.savePushSubscription(
            {
              endpoint: `https://push.tibyan.local/sub/${Date.now()}`,
              keys: {
                p256dh: 'test-p256dh-key',
                auth: 'test-auth-token',
              },
              userAgent: navigator.userAgent,
            },
            userId
          );
        }

        // Trigger welcome / confirmation OS notification
        const welcomeNotif: AppNotification = {
          id: generateNotificationUuid(),
          recipient_id: userId,
          event_type: 'announcement.published',
          title: 'Notifikasi Tibyan Employee Hub Aktif',
          body: 'Alhamdulillah, Anda sekarang akan menerima pembaruan status Cuti, Izin, Slip Gaji, dan Pengumuman.',
          priority: 'normal',
          delivery_channel: 'both',
          delivery_status: 'delivered',
          retry_count: 0,
          created_at: new Date().toISOString(),
          action_url: '/',
        };
        await this.triggerOsNotification(welcomeNotif);

        window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed', { detail: { status: 'granted' } }));
        return { status: 'granted', record: subRecord };
      }

      window.dispatchEvent(new CustomEvent('tibyan:push-permission-changed', { detail: { status } }));
      return { status };
    } catch {
      return { status: 'denied' };
    }
  },

  /**
   * Mark cached cloud notifications stale so the next read fetches fresh rows from Supabase.
   */
  invalidateCloudNotificationsCache(): void {
    cloudNotificationsCache = null;
    remoteReadReceiptsCache = null;
  },

  /**
   * Track Supabase Realtime subscription state for notifications to adapt polling TTL safely.
   */
  setNotificationsRealtimeConnected(connected: boolean): void {
    isNotificationsRealtimeConnected = connected;
  },

  isNotificationsRealtimeConnected(): boolean {
    return isNotificationsRealtimeConnected;
  },

  /**
   * Fetch in-app notifications for recipient or multi-identity context
   */
  async getNotifications(
    recipient: string | NotificationRecipientContext,
    filter?: { unreadOnly?: boolean; limit?: number; forceRefresh?: boolean }
  ): Promise<AppNotification[]> {
    const queryKey = buildNotificationQueryKey(recipient, filter);
    if (!filter?.forceRefresh) {
      const existing = inFlightNotificationQueries.get(queryKey);
      if (existing) {
        return existing;
      }
    }

    const executeQuery = async (): Promise<AppNotification[]> => {
      const context: NotificationRecipientContext =
        typeof recipient === 'string'
          ? { userId: recipient, employeeId: recipient }
          : recipient;

      const currentUserId = context.userId || context.profileId || context.employeeId || '';
      const allReadsMap = getPerUserReads();
      const identityReadKeys = Array.from(
        new Set(
          [currentUserId, context.userId, context.profileId, context.employeeId]
            .filter((v): v is string => Boolean(v && v.trim()))
        )
      );
      const readSet = new Set<string>();
      for (const rk of identityReadKeys) {
        for (const nid of allReadsMap[rk] || []) {
          readSet.add(nid);
        }
      }

      // 1. Collect local storage notifications
      const localNotifications = getStoredNotifications();

      // 2 & 3. Fetch authoritative Supabase Cloud notifications (skip retired shared_notifications_v1 in live mode to prevent PII leak & cut Egress)
      const [sharedResult, cloudRowsResult] = await Promise.allSettled([
        useLiveSupabase()
          ? Promise.resolve([] as AppNotification[])
          : cloudSyncService.getCloudConfig<AppNotification[]>('shared_notifications_v1', []),
        fetchCloudNotificationsWithCache(context, filter?.limit, Boolean(filter?.forceRefresh)),
      ]);

      const cloudMeta: CloudNotificationsFetchResult =
        cloudRowsResult.status === 'fulfilled'
          ? cloudRowsResult.value
          : { rows: [], succeeded: false, remoteReadIds: new Set<string>() };

      for (const remoteReadId of cloudMeta.remoteReadIds) {
        readSet.add(remoteReadId);
      }

      const idMap = new Map<string, AppNotification>();
      const dedupKeySet = new Set<string>();
      const isLiveMode = !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());

      if (cloudMeta.succeeded) {
        // Authoritative Postgres rows come first
        for (const appNotif of cloudMeta.rows) {
          if (!appNotif || !appNotif.id) continue;
          if (isLiveMode && appNotif.id.startsWith('a1000000-')) continue;
          idMap.set(appNotif.id, appNotif);
          if (appNotif.deduplication_key) {
            dedupKeySet.add(appNotif.deduplication_key);
          }
        }

        // Preserve local synthetic notifications (e.g. local prayer reminders) without resurrecting stale DB rows
        for (const n of localNotifications) {
          if (!n || !n.id) continue;
          if (isLiveMode && n.id.startsWith('a1000000-')) continue;
          const isSyntheticLocal =
            n.id.startsWith('prayer-') || n.event_type === 'prayer.time_entered';
          if ((!isLiveMode || isSyntheticLocal) && !idMap.has(n.id)) {
            idMap.set(n.id, n);
          }
        }

        // Merge recent non-duplicate shared notifications only when not already covered or deleted in Postgres
        const minFetchCap = Math.max(
          MIN_CLOUD_NOTIFICATION_FETCH_LIMIT,
          filter?.limit ? filter.limit * 2 : MIN_CLOUD_NOTIFICATION_FETCH_LIMIT
        );
        const cloudCoversAllDbRows = cloudMeta.rows.length < minFetchCap;

        if (sharedResult.status === 'fulfilled' && Array.isArray(sharedResult.value)) {
          for (const n of sharedResult.value) {
            if (!n || !n.id) continue;
            if (isLiveMode && n.id.startsWith('a1000000-')) continue;
            if (idMap.has(n.id)) continue;
            if (n.deduplication_key && dedupKeySet.has(n.deduplication_key)) continue;
            if (isLiveMode && cloudCoversAllDbRows && isValidUuid(n.id)) {
              // Skip orphaned DB UUID items that are no longer present in Postgres
              continue;
            }
            idMap.set(n.id, n);
          }
        }

        // Keep local cache synchronized passively (skip cloud write during reads)
        if (!isTestEnv() && typeof window !== 'undefined') {
          const reconciled = Array.from(idMap.values())
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .slice(0, 200);
          inMemoryNotifications = reconciled;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(reconciled));
          } catch {
            // ignore storage errors
          }
        }
      } else {
        // Offline or unit-test mode fallback: combine local + shared cache cleanly
        for (const n of localNotifications) {
          if (!n || !n.id) continue;
          if (isLiveMode && n.id.startsWith('a1000000-')) continue;
          idMap.set(n.id, n);
          if (n.deduplication_key) dedupKeySet.add(n.deduplication_key);
        }

        if (sharedResult.status === 'fulfilled' && Array.isArray(sharedResult.value)) {
          for (const n of sharedResult.value) {
            if (!n || !n.id) continue;
            if (isLiveMode && n.id.startsWith('a1000000-')) continue;
            if (!idMap.has(n.id) && (!n.deduplication_key || !dedupKeySet.has(n.deduplication_key))) {
              idMap.set(n.id, n);
            }
          }
        }
      }

      const all = Array.from(idMap.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      const matched = all
        .filter((n) => isNotificationMatchedForUser(n, context))
        .map((n) => {
          const scopeNorm = (n.target_scope || '').toLowerCase().trim();
          const isSharedTarget =
            n.recipient_id === 'broadcast-target' ||
            n.recipient_id.startsWith('role:') ||
            Boolean(n.target_role) ||
            ['all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position', 'role'].includes(
              scopeNorm
            );
          const isRead = isSharedTarget
            ? readSet.has(n.id)
            : readSet.has(n.id) || Boolean(n.read_at);
          return {
            ...n,
            read_at: isRead ? n.read_at || new Date().toISOString() : null,
          };
        });

      let list = matched;
      if (filter?.unreadOnly) {
        list = list.filter((n) => !n.read_at);
      }
      if (filter?.limit) {
        list = list.slice(0, filter.limit);
      }
      return list;
    };

    const pendingPromise = executeQuery().finally(() => {
      if (inFlightNotificationQueries.get(queryKey) === pendingPromise) {
        inFlightNotificationQueries.delete(queryKey);
      }
    });
    inFlightNotificationQueries.set(queryKey, pendingPromise);
    return pendingPromise;
  },

  /**
   * Get unread notification counter
   */
  async getUnreadCount(recipient: string | NotificationRecipientContext): Promise<number> {
    const list = await this.getNotifications(recipient, { unreadOnly: true });
    return list.length;
  },

  /**
   * Mark single notification as read
   */
  async markAsRead(
    notificationId: string,
    recipient?: string | NotificationRecipientContext
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const all = getStoredNotifications();
    const target =
      all.find((n) => n.id === notificationId) ||
      cloudNotificationsCache?.rows.find((n) => n.id === notificationId);

    if (cloudNotificationsCache) {
      cloudNotificationsCache = {
        ...cloudNotificationsCache,
        rows: cloudNotificationsCache.rows.map((n) =>
          n.id === notificationId ? { ...n, read_at: n.read_at || nowIso } : n
        ),
      };
    }

    if (remoteReadReceiptsCache) {
      remoteReadReceiptsCache.ids.add(notificationId);
    }

    const identityKeys =
      typeof recipient === 'object' && recipient !== null
        ? [recipient.userId, recipient.profileId, recipient.employeeId].filter(
            (v): v is string => Boolean(v && v.trim())
          )
        : [recipient || target?.recipient_id || target?.employee_id || 'user-current'];

    const reads = getPerUserReads();
    for (const key of identityKeys.length > 0 ? identityKeys : ['user-current']) {
      const userList = reads[key] || [];
      if (!userList.includes(notificationId)) {
        reads[key] = [...userList, notificationId];
      }
    }
    savePerUserReads(reads);

    const scopeNorm = (target?.target_scope || '').toLowerCase().trim();
    const isSharedTarget =
      Boolean(target) &&
      (target!.recipient_id === 'broadcast-target' ||
        target!.recipient_id.startsWith('role:') ||
        Boolean(target!.target_role) ||
        ['all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position', 'role'].includes(
          scopeNorm
        ));

    if (target && !isSharedTarget) {
      const localMatch = all.find((n) => n.id === notificationId);
      if (localMatch) {
        localMatch.read_at = nowIso;
        persistNotifications(all, { skipCloudSync: true });
      } else {
        window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
      }
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    if (useLiveSupabase() && supabase && (await hasAuthenticatedSupabaseSession())) {
      if (readReceiptsBackendAvailable) {
        try {
          const { error: rpcErr } = await supabase.rpc('mark_notifications_read_for_caller', {
            p_notification_ids: [notificationId],
          });
          if (rpcErr && isMissingReadReceiptsRelationError(rpcErr)) {
            readReceiptsBackendAvailable = false;
          }
        } catch {
          // Non-blocking fallback
        }
      }

      if (!isSharedTarget) {
        try {
          await supabase
            .from('notifications')
            .update({ read_at: nowIso })
            .eq('id', notificationId);
        } catch {
          // Fallback
        }
      }
    }
  },

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(recipient: string | NotificationRecipientContext): Promise<void> {
    const context: NotificationRecipientContext =
      typeof recipient === 'string'
        ? { userId: recipient, employeeId: recipient }
        : recipient;

    const currentUserId = context.userId || context.profileId || context.employeeId || 'user-current';
    const identityKeys = Array.from(
      new Set(
        [currentUserId, context.userId, context.profileId, context.employeeId].filter(
          (v): v is string => Boolean(v && v.trim())
        )
      )
    );
    const unreadList = await this.getNotifications(context, { unreadOnly: true });
    const unreadIds = unreadList.map((n) => n.id);
    const unreadIdSet = new Set(unreadIds);

    const reads = getPerUserReads();
    for (const key of identityKeys) {
      const currentReads = new Set(reads[key] || []);
      unreadIds.forEach((id) => currentReads.add(id));
      reads[key] = Array.from(currentReads);
    }
    savePerUserReads(reads);

    if (remoteReadReceiptsCache) {
      unreadIds.forEach((id) => remoteReadReceiptsCache!.ids.add(id));
    }

    const all = getStoredNotifications();
    const now = new Date().toISOString();

    if (cloudNotificationsCache && unreadIdSet.size > 0) {
      cloudNotificationsCache = {
        ...cloudNotificationsCache,
        rows: cloudNotificationsCache.rows.map((n) =>
          unreadIdSet.has(n.id) ? { ...n, read_at: n.read_at || now } : n
        ),
      };
    }

    const personalUnreadIds: string[] = [];
    for (const notif of unreadList) {
      const scopeNorm = (notif.target_scope || '').toLowerCase().trim();
      const isSharedTarget =
        notif.recipient_id === 'broadcast-target' ||
        notif.recipient_id.startsWith('role:') ||
        Boolean(notif.target_role) ||
        ['all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position', 'role'].includes(
          scopeNorm
        );
      if (!isSharedTarget) {
        personalUnreadIds.push(notif.id);
      }
    }

    let changed = false;
    all.forEach((n) => {
      if (unreadIdSet.has(n.id) && (n.recipient_id === currentUserId || n.employee_id === currentUserId)) {
        n.read_at = now;
        changed = true;
      }
    });

    if (changed) {
      persistNotifications(all, { skipCloudSync: true });
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
    }

    if (
      useLiveSupabase() &&
      supabase &&
      unreadIds.length > 0 &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      if (readReceiptsBackendAvailable) {
        try {
          const { error: rpcErr } = await supabase.rpc('mark_notifications_read_for_caller', {
            p_notification_ids: unreadIds,
          });
          if (rpcErr && isMissingReadReceiptsRelationError(rpcErr)) {
            readReceiptsBackendAvailable = false;
          }
        } catch {
          // Non-blocking fallback
        }
      }

      if (personalUnreadIds.length > 0) {
        try {
          await supabase
            .from('notifications')
            .update({ read_at: now })
            .in('id', personalUnreadIds);
        } catch {
          // Fallback
        }
      }
    }
  },

  /**
   * Dispatch notification event with deduplication, persistence, and PWA push trigger
   */
  async dispatchNotification(
    event: DispatchNotificationEvent
  ): Promise<{
    success: boolean;
    dispatched: boolean;
    notification_id?: string;
    notificationId?: string;
    deduplicated: boolean;
    isDuplicate: boolean;
  }> {
    // 1. Generate deduplication key
    const dedupKey =
      event.deduplication_key ||
      generateDeduplicationKey(
        event.event_type,
        event.entity_id || 'general',
        event.recipient_id
      );

    // 2. Deduplication check
    if (isDuplicateNotification(dedupKey)) {
      return {
        success: true,
        dispatched: false,
        deduplicated: true,
        isDuplicate: true,
      };
    }

    recordNotificationDedup(dedupKey);

    // 3. Create Notification Item with valid UUID or deterministic customId
    const now = new Date().toISOString();
    const id = event.customId || generateNotificationUuid();
    const priority: NotificationPriority = event.priority || 'normal';

    const notification: AppNotification = {
      id,
      recipient_id: event.recipient_id,
      employee_id: event.employee_id,
      institution_id: event.institution_id || null,
      target_scope: event.target_scope || 'user',
      target_id: event.target_id || null,
      target_role: event.target_role || null,
      event_type: event.event_type,
      title: event.title.trim(),
      body: event.body.trim(),
      priority,
      entity_type: event.entity_type,
      entity_id: event.entity_id,
      deduplication_key: dedupKey,
      delivery_channel: event.channel || 'in_app',
      delivery_status: 'delivered',
      retry_count: 0,
      read_at: null,
      action_url: event.action_url,
      created_at: now,
    };

    // 4. Save to storage & memory (also keep cloud response cache coherent)
    const currentList = getStoredNotifications();
    const updatedList = [notification, ...currentList.filter((n) => n.id !== id)];
    if (cloudNotificationsCache) {
      cloudNotificationsCache = {
        ...cloudNotificationsCache,
        rows: [notification, ...cloudNotificationsCache.rows.filter((n) => n.id !== id)],
      };
    }
    persistNotifications(updatedList, { skipCloudSync: event.skipCloudSync });

    // 5. Trigger Web Push / OS Notification locally ONLY when no conflicting user is active or notification matches active user
    if (event.channel === 'push' || event.channel === 'both') {
      const activeSubs = inMemoryPushSubscriptions.filter(
        (s) => (s.user_id === event.recipient_id || s.user_id === event.employee_id) && s.is_active
      );

      for (const _sub of activeSubs) {
        try {
          notification.delivery_status = 'delivered';
        } catch {
          const retry = evaluatePushRetry(notification.retry_count);
          notification.retry_count = retry.newRetryCount;
          notification.delivery_status = retry.finalStatus;
        }
      }

      const activeUserContext = buildActiveAuthUserContext();
      const shouldDispatchLocalOs =
        !activeUserContext || isNotificationMatchedForUser(notification, activeUserContext);

      if (shouldDispatchLocalOs) {
        this.triggerOsNotification(notification, {
          allowHiddenLocalDispatch: event.allowHiddenLocalDispatch,
        }).catch(() => {});
      }
    }

    // 6. Sync with Supabase Cloud (skipped for local device-scoped alerts such as prayer times)
    if (!event.skipCloudSync && useLiveSupabase() && supabase && (await hasAuthenticatedSupabaseSession())) {
      try {
        let dbRecipientId: string | null = null;
        let dbTargetRole: string | null = notification.target_role || null;
        let dbTargetScope: string = notification.target_scope || 'user';

        const storedEmployees = getStoredEmployeesReadonly();
        const storedAccounts = readLocalAccountsReadonly();
        const isSyntheticEmpUuid = (val: string) =>
          /^bbbbbbbb-\d{4}-0000-0000-[0-9a-f]{12}$/i.test(val.trim());

        let dbEmployeeId: string | null = null;
        let candidateEmpId =
          notification.employee_id ||
          (notification.recipient_id.startsWith('emp-') ? notification.recipient_id : null);

        if (candidateEmpId === 'emp-current' && typeof window !== 'undefined') {
          const activeEmpId = buildActiveAuthUserContext()?.employeeId;
          if (activeEmpId && activeEmpId !== 'emp-current') {
            candidateEmpId = activeEmpId;
          }
        }

        const matchedEmployee = storedEmployees.find(
          (e) =>
            (candidateEmpId &&
              (e.id === candidateEmpId ||
                e.employee_code?.toLowerCase() === candidateEmpId.toLowerCase() ||
                isSameEmployeeIdentifier(e.id, candidateEmpId))) ||
            (!notification.recipient_id.startsWith('role:') &&
              notification.recipient_id !== 'broadcast-target' &&
              notification.recipient_id !== 'all' &&
              (e.id === notification.recipient_id ||
                e.employee_code?.toLowerCase() === notification.recipient_id.toLowerCase() ||
                isSameEmployeeIdentifier(e.id, notification.recipient_id)))
        );

        const resolvedCandidateEmpId = candidateEmpId || matchedEmployee?.id || null;
        if (resolvedCandidateEmpId) {
          dbEmployeeId =
            (await resolveLiveEmployeeUuid(
              resolvedCandidateEmpId,
              matchedEmployee?.email,
              matchedEmployee?.employee_code
            )) ||
            (isValidUuid(resolvedCandidateEmpId)
              ? resolvedCandidateEmpId
              : getDeterministicEmployeeUuid(resolvedCandidateEmpId));
        } else if (matchedEmployee?.id) {
          dbEmployeeId =
            (await resolveLiveEmployeeUuid(
              matchedEmployee.id,
              matchedEmployee.email,
              matchedEmployee.employee_code
            )) ||
            (isValidUuid(matchedEmployee.id)
              ? matchedEmployee.id
              : getDeterministicEmployeeUuid(matchedEmployee.id));
        }

        if (notification.recipient_id.startsWith('role:')) {
          dbRecipientId = null;
          dbTargetRole = notification.recipient_id.slice(5).trim();
          dbTargetScope = notification.target_scope && notification.target_scope !== 'user'
            ? notification.target_scope
            : 'role';
        } else if (notification.recipient_id === 'broadcast-target' || notification.recipient_id === 'all') {
          dbRecipientId = null;
          dbTargetScope =
            notification.target_scope && notification.target_scope !== 'user'
              ? notification.target_scope
              : 'broadcast';
        } else {
          // Prefer canonical profile UUID (avoid mistaking an employee UUID for profiles.id)
          const matchedAccount = storedAccounts.find(
            (acc) =>
              acc.id === notification.recipient_id ||
              (dbEmployeeId && acc.employee_id === dbEmployeeId) ||
              (resolvedCandidateEmpId &&
                acc.employee_id &&
                isSameEmployeeIdentifier(acc.employee_id, resolvedCandidateEmpId)) ||
              (matchedEmployee?.email && acc.email?.toLowerCase() === matchedEmployee.email.toLowerCase()) ||
              (matchedEmployee?.employee_code &&
                acc.employee_code?.toLowerCase() === matchedEmployee.employee_code.toLowerCase())
          );

          if (matchedAccount?.id && isValidUuid(matchedAccount.id)) {
            dbRecipientId = matchedAccount.id;
          } else if (
            isValidUuid(notification.recipient_id) &&
            !isSyntheticEmpUuid(notification.recipient_id) &&
            notification.recipient_id !== dbEmployeeId
          ) {
            dbRecipientId = notification.recipient_id;
          } else {
            dbRecipientId = null;
          }
        }

        const safeActionUrl =
          typeof notification.action_url === 'string' &&
          notification.action_url.trim().startsWith('/') &&
          !notification.action_url.trim().startsWith('//')
            ? notification.action_url.trim()
            : null;

        const rowPayload = {
          id: notification.id,
          recipient_id: dbRecipientId,
          employee_id: dbEmployeeId,
          institution_id: isValidUuid(notification.institution_id || '') ? notification.institution_id : null,
          target_scope: dbTargetScope,
          target_id: notification.target_id || matchedEmployee?.employee_code || candidateEmpId || null,
          target_role: dbTargetRole,
          event_type: notification.event_type,
          title: notification.title,
          body: notification.body,
          priority: notification.priority,
          entity_type: notification.entity_type || null,
          entity_id: notification.entity_id || null,
          deduplication_key: notification.deduplication_key || null,
          delivery_channel: notification.delivery_channel,
          delivery_status: notification.delivery_status,
          retry_count: notification.retry_count,
          read_at: notification.read_at,
          action_url: safeActionUrl,
          created_at: notification.created_at,
        };

        const { error: insertError } = await supabase.from('notifications').insert(rowPayload);
        let insertedOk = !insertError;

        if (insertError) {
          // Resilient fallback: if employee_id or recipient_id violates FK constraint, insert with target_id
          const { error: retryError } = await supabase.from('notifications').insert({
            ...rowPayload,
            recipient_id: null,
            employee_id: null,
            target_id:
              notification.target_id ||
              matchedEmployee?.employee_code ||
              candidateEmpId ||
              (notification.recipient_id !== 'broadcast-target' && !notification.recipient_id.startsWith('role:')
                ? notification.recipient_id
                : rowPayload.target_id),
          });
          insertedOk = !retryError;
          if (retryError) {
            console.warn('[NotificationService] Supabase insert warning:', retryError.message);
          }
        }

        // Directly trigger push-dispatch Edge Function with verified user JWT & instant zero-PII APK wakeup (non-blocking)
        if (
          insertedOk &&
          (notification.delivery_channel === 'push' || notification.delivery_channel === 'both')
        ) {
          void triggerServerPushDispatch(notification.id);
          broadcastNativeRealtimeWakeup();
        }
      } catch (err) {
        console.warn('[NotificationService] Supabase insert failed:', err);
      }
    }

    // 7. Instant Zero-Latency Wakeup via BroadcastChannel & LocalStorage Event
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('tibyan_last_notif_ping', String(Date.now()));
        window.dispatchEvent(new CustomEvent('tibyan:notifications-updated'));
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('tibyan_push_channel_v1');
          bc.postMessage({
            type: 'NOTIFICATIONS_UPDATED',
            payload: { id: notification.id, recipient_id: notification.recipient_id },
          });
          bc.close();
        }
      } catch {
        // ignore
      }
    }

    return {
      success: true,
      dispatched: true,
      notification_id: notification.id,
      notificationId: notification.id,
      deduplicated: false,
      isDuplicate: false,
    };
  },

  /**
   * Save or reactivate PWA push subscription
   */
  async savePushSubscription(
    payload:
      | PushSubscriptionPayload
      | {
          endpoint: string;
          p256dh?: string;
          auth?: string;
          user_id?: string;
          device_label?: string;
          keys?: { p256dh: string; auth: string };
          userAgent?: string;
        },
    userId?: string
  ): Promise<PushSubscriptionRecord> {
    const effectiveUserId =
      userId || ('user_id' in payload ? payload.user_id : undefined) || 'user-current';
    const effectiveEndpoint = payload.endpoint;
    const p256dh =
      payload.keys?.p256dh || ('p256dh' in payload ? payload.p256dh : '') || '';
    const auth =
      payload.keys?.auth || ('auth' in payload ? payload.auth : '') || '';
    const userAgent =
      payload.userAgent ||
      ('device_label' in payload ? payload.device_label : undefined) ||
      'Mozilla/5.0 PWA';

    const existing = inMemoryPushSubscriptions.find(
      (s) => s.endpoint === effectiveEndpoint && s.user_id === effectiveUserId
    );

    const now = new Date().toISOString();
    if (existing) {
      existing.is_active = true;
      existing.updated_at = now;
      return existing;
    }

    const newSub: PushSubscriptionRecord = {
      id: generateNotificationUuid(),
      user_id: effectiveUserId,
      endpoint: effectiveEndpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    inMemoryPushSubscriptions.push(newSub);

    if (useLiveSupabase() && supabase) {
      try {
        await supabase.rpc('upsert_my_push_subscription', {
          p_endpoint: effectiveEndpoint,
          p_p256dh: p256dh,
          p_auth: auth,
          p_user_agent: userAgent,
          p_platform: 'web',
          p_profile_id: isValidUuid(effectiveUserId) ? effectiveUserId : null,
        });
      } catch {
        // Fallback
      }
    }

    return newSub;
  },

  /**
   * Unsubscribe from PWA push notifications
   */
  async unsubscribePush(
    endpoint: string,
    userId?: string
  ): Promise<{ success: boolean }> {
    const sub = inMemoryPushSubscriptions.find(
      (s) => s.endpoint === endpoint && (!userId || s.user_id === userId)
    );
    if (sub) {
      sub.is_active = false;
      sub.updated_at = new Date().toISOString();
    }

    if (useLiveSupabase() && supabase) {
      try {
        const { error: rpcErr } = await supabase.rpc('deactivate_my_push_subscription', {
          p_endpoint: endpoint,
        });
        if (rpcErr) {
          let query = supabase
            .from('push_subscriptions')
            .update({ is_active: false })
            .eq('endpoint', endpoint);
          if (userId) {
            query = query.eq('user_id', userId);
          }
          await query;
        }
      } catch {
        // Fallback
      }
    }

    return { success: true };
  },

  /**
   * Immediately ingests a Supabase Realtime INSERT/UPDATE notification row into local/memory/cloud caches
   * and triggers OS push delivery without waiting for a full fetch cycle.
   */
  async ingestRealtimeNotification(
    rawRow: Record<string, unknown>,
    context?: NotificationRecipientContext
  ): Promise<AppNotification | null> {
    if (!rawRow || !rawRow.id) return null;

    const normalized = normalizeSupabaseNotificationRow(rawRow);
    const effectiveContext = context || buildActiveAuthUserContext() || undefined;
    if (effectiveContext && !isNotificationMatchedForUser(normalized, effectiveContext)) {
      return null;
    }

    const currentList = getStoredNotifications();
    const updatedList = [normalized, ...currentList.filter((n) => n.id !== normalized.id)];
    inMemoryNotifications = updatedList;

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedList));
      } catch {
        // ignore storage errors
      }
    }

    if (cloudNotificationsCache) {
      cloudNotificationsCache = {
        ...cloudNotificationsCache,
        fetchedAt: Date.now(),
        rows: [normalized, ...cloudNotificationsCache.rows.filter((n) => n.id !== normalized.id)],
      };
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('tibyan:notifications-updated', {
          detail: { notificationId: normalized.id, realtime: true },
        })
      );
    }

    if (
      !normalized.read_at &&
      (!effectiveContext || isNotificationMatchedForUser(normalized, effectiveContext))
    ) {
      await this.triggerOsNotification(normalized);
    }

    return normalized;
  },

  _setForceLiveSupabaseForTest(enabled: boolean | null): void {
    forceLiveSupabaseForTest = enabled;
  },

  /**
   * Reset mock store for test runs
   */
  _resetMockStore(): void {
    forceLiveSupabaseForTest = null;
    inMemoryNotifications = JSON.parse(JSON.stringify(INITIAL_MOCK_NOTIFICATIONS));
    inMemoryPushSubscriptions.length = 0;
    cloudNotificationsCache = null;
    remoteReadReceiptsCache = null;
    readReceiptsBackendAvailable = true;
    inFlightCloudNotificationsFetch = null;
    isNotificationsRealtimeConnected = false;
    notificationsReadAuthCooldownUntil = 0;
    notificationsReadAuthMarker = '';
    notificationsReadTransportCooldownUntil = 0;
    notificationsTransportConsecutiveFailures = 0;
    inFlightNotificationQueries.clear();
    resetDeduplicationStore();
    resetNotificationSoundStateForTests();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(READS_STORAGE_KEY);
        localStorage.removeItem(PUSHED_OS_STORAGE_KEY);
        localStorage.removeItem('tibyan:prayer-push-sent-ids-v1');
        localStorage.removeItem(AUTH_STORAGE_KEY);
        localStorage.removeItem(LIVE_SESSION_STORAGE_KEY);
        sessionStorage.removeItem(LIVE_SESSION_STORAGE_KEY);
        sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  },
};
