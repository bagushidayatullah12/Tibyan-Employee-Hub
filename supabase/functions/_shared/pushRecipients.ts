// supabase/functions/_shared/pushRecipients.ts
// Pure utility functions for Web Push payload construction, target classification, key validation, and delivery policies
// Note: This file contains NO Deno or browser-specific imports so it can be shared and unit-tested in Vitest.

export interface NotificationRowLike {
  id: string;
  recipient_id?: string | null;
  employee_id?: string | null;
  institution_id?: string | null;
  target_scope?: string | null;
  target_id?: string | null;
  target_role?: string | null;
  event_type: string;
  title: string;
  body: string;
  deduplication_key?: string | null;
  priority?: string | null;
  action_url?: string | null;
  created_at?: string | null;
}

export type ClassifiedTarget =
  | { kind: 'profile'; profileId: string }
  | { kind: 'employee'; employeeId: string }
  | { kind: 'role'; roleCode: string; institutionId?: string | null }
  | { kind: 'broadcast'; institutionId?: string | null }
  | { kind: 'unknown' };

/**
 * Classifies the target audience of a notification row for server push delivery
 */
export function classifyNotificationTarget(row: NotificationRowLike): ClassifiedTarget {
  // 1. Explicit target_role
  if (row.target_role && row.target_role.trim()) {
    return {
      kind: 'role',
      roleCode: row.target_role.trim(),
      institutionId: row.institution_id || null,
    };
  }

  // 2. Legacy 'role:xxx' in recipient_id
  if (row.recipient_id && typeof row.recipient_id === 'string' && row.recipient_id.startsWith('role:')) {
    const roleCode = row.recipient_id.slice(5).trim();
    if (roleCode) {
      return {
        kind: 'role',
        roleCode,
        institutionId: row.institution_id || null,
      };
    }
  }

  // 3. Broadcast & Announcement targeting
  if (
    row.target_scope === 'broadcast' ||
    row.target_scope === 'yayasan' ||
    row.target_scope === 'all' ||
    row.recipient_id === 'broadcast-target' ||
    row.recipient_id === 'all' ||
    (!row.recipient_id &&
      (row.target_scope === 'institution' ||
        row.target_scope === 'division' ||
        row.target_scope === 'unit' ||
        row.target_scope === 'position'))
  ) {
    return {
      kind: 'broadcast',
      institutionId: row.institution_id || null,
    };
  }

  // 4. Direct profile vs employee identifier in recipient_id
  if (row.recipient_id && typeof row.recipient_id === 'string' && row.recipient_id.trim()) {
    const cleanRecipient = row.recipient_id.trim();
    const looksLikeEmployeeId =
      /^emp[-_]?\d+$/i.test(cleanRecipient) ||
      /^bbbbbbbb-\d{4}-0000-0000-[0-9a-f]{12}$/i.test(cleanRecipient) ||
      /^TYB-/i.test(cleanRecipient) ||
      (Boolean(row.employee_id) && cleanRecipient.toLowerCase() === String(row.employee_id).trim().toLowerCase());

    if (looksLikeEmployeeId) {
      return {
        kind: 'employee',
        employeeId: cleanRecipient,
      };
    }

    return {
      kind: 'profile',
      profileId: cleanRecipient,
    };
  }

  // 5. Employee ID targeting
  if (row.employee_id && typeof row.employee_id === 'string' && row.employee_id.trim()) {
    return {
      kind: 'employee',
      employeeId: row.employee_id.trim(),
    };
  }

  // 6. Fallback target_id targeting (e.g. emp-095 or employee UUID when FK constraint fell back)
  if (row.target_id && typeof row.target_id === 'string' && row.target_id.trim()) {
    const tid = row.target_id.trim();
    if (tid.startsWith('role:')) {
      return {
        kind: 'role',
        roleCode: tid.slice(5).trim(),
        institutionId: row.institution_id || null,
      };
    }
    return {
      kind: 'employee',
      employeeId: tid,
    };
  }

  return { kind: 'unknown' };
}

export interface WebPushPayloadOutput {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
  badge: string;
  vibrate: number[];
  renotify: boolean;
  requireInteraction: boolean;
  event_type: string;
  deduplication_key?: string | null;
  sound_variant?: string;
  priority: string;
  recipient_id?: string | null;
  employee_id?: string | null;
  target_id?: string | null;
  target_role?: string | null;
  target_scope?: string | null;
  institution_id?: string | null;
  created_at: string;
  timestamp: number;
}

export function resolveWebPushSoundVariant(row: {
  event_type?: string | null;
  deduplication_key?: string | null;
  title?: string | null;
  body?: string | null;
}): string {
  const eventType = String(row.event_type || '').trim().toLowerCase();
  const dedupKey = String(row.deduplication_key || '').trim().toLowerCase();
  const title = String(row.title || '').trim().toLowerCase();
  const body = String(row.body || '').trim().toLowerCase();
  const combined = `${title} ${body}`;
  const isNonApproval =
    /\b(ditolak|tidak disetujui|antrean|menunggu persetujuan|permohonan cuti terkirim|pengajuan cuti baru)\b/i.test(
      combined
    );

  if (eventType !== 'leave.submitted' && eventType !== 'leave.rejected' && !isNonApproval) {
    const isLeaveApproval =
      eventType === 'leave.approved' ||
      dedupKey.startsWith('leave.approved:') ||
      (combined.includes('cuti') && combined.includes('disetujui'));
    if (isLeaveApproval) {
      const stageMatch =
        dedupKey.match(/:step-([1-4])(?::|$)/) ||
        title.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i) ||
        body.match(/\b(?:tahap|step)(?:\s+ke)?\s*[-:#]?\s*([1-4])\b/i);
      if (stageMatch) {
        return `leave_stage_${stageMatch[1]}`;
      }
    }
  }

  if (
    eventType === 'announcement.published' ||
    eventType.startsWith('announcement.') ||
    dedupKey.startsWith('announcement.') ||
    title.startsWith('pengumuman')
  ) {
    return 'announcement';
  }

  return 'general';
}

/**
 * Builds compact Web Push JSON payload (< 4 KB payload limit required by Web Push RFC)
 * Includes explicit badge, vibrate pattern, sound_variant, and interactive action hooks for mobile heads-up drop-downs.
 */
export function buildWebPushPayload(row: NotificationRowLike): WebPushPayloadOutput {
  const cleanTitle = (row.title || 'Tibyan Employee Hub').trim().slice(0, 100);
  const cleanBody = (row.body || 'Anda memiliki notifikasi baru').trim().slice(0, 240);
  const cleanUrl = (row.action_url || '/').trim().slice(0, 200);
  const tag = `tibyan-${row.id}`;
  const timestamp = row.created_at ? new Date(row.created_at).getTime() : Date.now();
  const soundVariant = resolveWebPushSoundVariant(row);

  return {
    id: row.id,
    title: cleanTitle,
    body: cleanBody,
    url: cleanUrl,
    tag,
    icon: '/tibyan-icon-192.png',
    badge: '/tibyan-badge-96.png',
    vibrate: [300, 100, 300, 100, 300],
    renotify: true,
    requireInteraction: false,
    event_type: row.event_type || 'general',
    deduplication_key: row.deduplication_key ?? null,
    sound_variant: soundVariant,
    priority: row.priority || 'normal',
    recipient_id: row.recipient_id ?? null,
    employee_id: row.employee_id ?? null,
    target_id: row.target_id ?? null,
    target_role: row.target_role ?? null,
    target_scope: row.target_scope ?? null,
    institution_id: row.institution_id ?? null,
    created_at: row.created_at || new Date(timestamp).toISOString(),
    timestamp,
  };
}

/**
 * Resolves Web Push RFC 8030 Urgency header
 * To ensure mobile OS (Android Doze / iOS) wakes up the Service Worker and displays a heads-up pop-up,
 * all workflow and announcement notifications are dispatched with 'high' urgency.
 */
export function resolveUrgency(priority?: string | null): 'very-low' | 'low' | 'normal' | 'high' {
  if (priority === 'low') {
    return 'normal';
  }
  // normal, medium, high, urgent -> high for instant wake-up on mobile
  return 'high';
}

/**
 * Builds a deterministic, distinct Web Push Topic header per notification ID
 * RFC 8030: Topics collapse unreceived notifications.
 * By assigning a distinct topic per notification ID, Android FCM delivers each workflow item
 * as an independent heads-up banner instead of silently replacing previous notifications.
 */
export function buildPushTopic(notificationId?: string | null): string {
  if (!notificationId) {
    return 'tibyan_push_default';
  }
  const cleanId = notificationId.replace(/[^a-zA-Z0-9]/g, '');
  return `ty_${cleanId}`.slice(0, 32);
}

/**
 * Decodes base64 / base64url string into bytes across browser, Node, and Deno environments
 */
export function decodeBase64ToBytes(base64Str: string): Uint8Array | null {
  if (!base64Str || typeof base64Str !== 'string') return null;
  const clean = base64Str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const full = clean + padding;

  try {
    if (typeof atob === 'function') {
      const binary = atob(full);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Strict Web Push vendor hostname allowlist (anti-SSRF defense).
 * Only genuine browser push service endpoints (FCM, Mozilla Autopush, Apple APNs Web Push,
 * Windows WNS, Samsung/OEM push gateways) over HTTPS are permitted.
 */
export function isAllowedWebPushEndpoint(endpoint: string): boolean {
  if (!endpoint || typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > 1024 || !trimmed.startsWith('https://')) {
    return false;
  }
  // Reject control chars, whitespace, or embedded userinfo credentials
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) {
    return false;
  }
  // Reject local test endpoints or mock FCM IDs
  if (trimmed.includes('push.tibyan.local') || trimmed.includes('/fcm/send/sub-')) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    if (parsed.port && parsed.port !== '443') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    // Reject IPv4/IPv6 literals, localhost, and internal hosts
    if (!host || host === 'localhost' || host.includes(':') || /^[0-9.]+$/.test(host)) {
      return false;
    }

    return (
      host === 'fcm.googleapis.com' ||
      host === 'android.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com') ||
      host.endsWith('.push.samsungosp.com') ||
      host.endsWith('.push.oppomobile.com') ||
      host.endsWith('.push.heytap.com')
    );
  } catch {
    return false;
  }
}

/**
 * Builds restricted CORS headers for Edge Functions based on trusted web/Capacitor origins.
 */
export function buildCorsHeaders(
  req: Request,
  extraHeaders?: string,
  allowedOriginsEnv?: string
): Record<string, string> {
  const origin = (req.headers.get('origin') || '').trim();
  const baseAllowed = [
    'https://localhost',
    'http://localhost',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'capacitor://localhost',
    'https://tibyan-employee-hub.vercel.app',
  ];
  const envAllowed = (allowedOriginsEnv || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isAllowedOrigin = (candidate: string): boolean => {
    if (!candidate) return false;
    if (baseAllowed.includes(candidate) || envAllowed.includes(candidate)) return true;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return (
        host === 'attibyan.sch.id' ||
        host.endsWith('.attibyan.sch.id') ||
        (host.startsWith('tibyan-employee-hub') && host.endsWith('.vercel.app'))
      );
    } catch {
      return false;
    }
  };

  const allowOrigin = isAllowedOrigin(origin)
    ? origin
    : 'https://tibyan-employee-hub.vercel.app';
  const allowHeaders = extraHeaders
    ? `authorization, x-client-info, apikey, content-type, ${extraHeaders}`
    : 'authorization, x-client-info, apikey, content-type';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': allowHeaders,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

/**
 * Strictly verifies whether Web Push subscription endpoint & keys are cryptographically valid before dispatch
 * RFC 8291 (P-256 ECDH): p256dh must decode to exactly 65 bytes (NIST P-256 uncompressed point, starts with 0x04)
 * RFC 8291 (Auth Secret): auth must decode to 16 bytes.
 */
export function isValidWebPushSubscriptionKey(
  endpoint: string,
  p256dh: string,
  authKey?: string
): boolean {
  if (!isAllowedWebPushEndpoint(endpoint)) {
    return false;
  }

  const p256Bytes = decodeBase64ToBytes(p256dh);
  if (!p256Bytes || p256Bytes.length !== 65 || p256Bytes[0] !== 0x04) {
    return false;
  }

  if (authKey !== undefined) {
    const authBytes = decodeBase64ToBytes(authKey);
    if (!authBytes || authBytes.length !== 16) {
      return false;
    }
  }

  return true;
}

/**
 * Checks if HTTP response code from Push Service (FCM / APNs / Autopush) indicates an expired or unregistered subscription
 * HTTP 404 (Not Found) or 410 (Gone) strictly requires unsubscribing the client.
 */
export function isExpiredSubscriptionStatus(statusCode: number): boolean {
  return statusCode === 404 || statusCode === 410;
}
