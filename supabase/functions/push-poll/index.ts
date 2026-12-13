// supabase/functions/push-poll/index.ts
// Read-only polling endpoint for the native Android APK background service.
// Authenticated by a per-device token (SHA-256 hash stored in public.native_push_devices)
// or verified active profile UUID, resolving roles and employee aliases server-side.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCorsHeaders } from '../_shared/pushRecipients.ts';

const WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours window (extends 60 * 60 * 1000) for overnight Doze & closed-app notifications
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeActionUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (/^\/[A-Za-z0-9\-._~/%?=&+#]*$/.test(trimmed) && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/';
}

function jsonResponse(body: unknown, corsHeaders: Record<string, string>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function expandEmployeeAliases(rawId?: string | null): string[] {
  if (!rawId || typeof rawId !== 'string') return [];
  const trimmed = rawId.trim().toLowerCase();
  if (!trimmed) return [];

  const aliases = new Set<string>([trimmed]);
  const empMatch = trimmed.match(/^emp[-_]?(\d+)$/i);
  const uuidMatch = trimmed.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
  const seqStr = empMatch?.[1] || uuidMatch?.[1];

  if (seqStr) {
    const seq = parseInt(seqStr, 10);
    if (!Number.isNaN(seq) && seq > 0 && seq <= 9999) {
      const seqPad3 = String(seq).padStart(3, '0');
      const seqPad4 = String(seq).padStart(4, '0');
      const hexPad = seq.toString(16).padStart(12, '0');
      const decPad = String(seq).padStart(12, '0');
      aliases.add(`emp-${seqPad3}`);
      aliases.add(`emp-${seq}`);
      aliases.add(`bbbbbbbb-${seqPad4}-0000-0000-${hexPad}`);
      aliases.add(`bbbbbbbb-${seqPad4}-0000-0000-${decPad}`);
      if (seq === 95) {
        aliases.add('40b8df02-7c20-4270-b385-76c7d2c8dd1d');
      }
    }
  }
  return Array.from(aliases);
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, undefined, Deno.env.get('ALLOWED_CORS_ORIGINS'));
  const json = (body: unknown, status = 200) => jsonResponse(body, corsHeaders, status);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ error: 'missing_server_configuration' }, 500);

    const body = await req.json().catch(() => ({}));
    const token = typeof body.device_token === 'string' ? body.device_token.trim() : '';

    if (!/^[0-9a-f]{64}$/i.test(token)) {
      return json({ error: 'invalid_device_token' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey);

    const { data: device } = await admin
      .from('native_push_devices')
      .select('id, profile_id, is_active, last_seen_at')
      .eq('token_hash', await sha256Hex(token))
      .maybeSingle();

    if (!device) {
      return json({ error: 'invalid_device_token' }, 401);
    }
    if (!device.is_active) {
      return json({ error: 'device_revoked' }, 401);
    }

    const resolvedProfileId = device.profile_id;
    // Throttle last_seen_at writes to once per 15 minutes to minimize DB write load & Log Ingestion.
    // Intentionally DO NOT write to public.app_master_configs (which is published in supabase_realtime
    // and previously caused a massive Realtime -> PostgREST full-table egress amplification loop).
    const lastSeenMs = device.last_seen_at ? Date.parse(String(device.last_seen_at)) : 0;
    if (!lastSeenMs || Date.now() - lastSeenMs >= 15 * 60 * 1000) {
      await admin
        .from('native_push_devices')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', device.id);
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('id, employee_id, institution_id, email, status')
      .eq('id', resolvedProfileId)
      .maybeSingle();

    if (!profile || profile.status !== 'active') return json({ error: 'profile_inactive' }, 401);

    const { data: roleRows } = await admin
      .from('role_assignments')
      .select('roles(code)')
      .eq('profile_id', profile.id);

    const roleCodes = new Set<string>(['pegawai']);
    (roleRows || []).forEach((r: { roles?: { code?: string } | { code?: string }[] | null }) => {
      const roles = Array.isArray(r.roles) ? r.roles : r.roles ? [r.roles] : [];
      roles.forEach((x) => x?.code && roleCodes.add(x.code.toLowerCase()));
    });

    const aliases = new Set<string>([
      profile.id.toLowerCase(),
      ...expandEmployeeAliases(profile.employee_id),
      ...expandEmployeeAliases(profile.id),
    ]);

    const empDivisionIds = new Set<string>();
    const empUnitIds = new Set<string>();
    const empPositionIds = new Set<string>();

    try {
      let empRow: { id?: string | null; employee_code?: string | null } | null = null;
      if (profile.employee_id) {
        const { data } = await admin
          .from('employees')
          .select('id, employee_code')
          .eq('id', profile.employee_id)
          .maybeSingle();
        empRow = data;
      } else if (profile.email) {
        const { data } = await admin
          .from('employees')
          .select('id, employee_code')
          .ilike('email', profile.email.trim())
          .maybeSingle();
        empRow = data;
      }
      if (empRow?.id) {
        for (const a of expandEmployeeAliases(empRow.id)) {
          aliases.add(a);
        }
        const { data: assignRows } = await admin
          .from('employee_assignments')
          .select('unit_id, position_id, units(division_id)')
          .eq('employee_id', empRow.id);
        for (const ar of (assignRows || []) as Array<{
          unit_id?: string | null;
          position_id?: string | null;
          units?: { division_id?: string | null } | Array<{ division_id?: string | null }> | null;
        }>) {
          if (ar?.unit_id) empUnitIds.add(String(ar.unit_id).toLowerCase());
          if (ar?.position_id) empPositionIds.add(String(ar.position_id).toLowerCase());
          const unitObj = Array.isArray(ar?.units) ? ar.units[0] : ar?.units;
          if (unitObj?.division_id) empDivisionIds.add(String(unitObj.division_id).toLowerCase());
        }
      }
      if (empRow?.employee_code) {
        aliases.add(String(empRow.employee_code).trim().toLowerCase());
      }
    } catch {
      // Non-blocking fallback
    }

    const sinceIso = new Date(Date.now() - WINDOW_MS).toISOString();

    // Fetch per-user read receipts so items read on another device never re-pop on Android APK
    const readReceiptIds = new Set<string>();
    try {
      const { data: receipts } = await admin
        .from('notification_read_receipts')
        .select('notification_id')
        .eq('profile_id', profile.id)
        .order('read_at', { ascending: false })
        .limit(300);
      for (const r of receipts || []) {
        if (r?.notification_id) {
          readReceiptIds.add(String(r.notification_id));
        }
      }
    } catch {
      // Non-blocking fallback if table is unavailable
    }

    // Fetch recent unread notifications without fragile UUID/TEXT OR-casting
    const { data: rows, error } = await admin
      .from('notifications')
      .select(
        'id, recipient_id, employee_id, target_id, target_role, target_scope, institution_id, event_type, deduplication_key, title, body, action_url, priority, created_at, read_at'
      )
      .is('read_at', null)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(60);

    if (error) return json({ error: 'query_failed' }, 500);

    const matchesProfile = (n: Record<string, unknown>): boolean => {
      const recId = String(n.recipient_id || '').trim().toLowerCase();
      const empId = String(n.employee_id || '').trim().toLowerCase();
      const tgtId = String(n.target_id || '').trim().toLowerCase();
      const tgtRole = String(n.target_role || '').trim().toLowerCase();
      const tgtScope = String(n.target_scope || '').trim().toLowerCase();
      const instId = String(n.institution_id || '').trim().toLowerCase();
      const userInstId = String(profile.institution_id || '').trim().toLowerCase();

      if (recId && aliases.has(recId)) return true;
      if (empId && aliases.has(empId)) return true;
      if (tgtId && aliases.has(tgtId)) return true;

      for (const alias of expandEmployeeAliases(recId)) {
        if (aliases.has(alias)) return true;
      }
      for (const alias of expandEmployeeAliases(empId)) {
        if (aliases.has(alias)) return true;
      }
      for (const alias of expandEmployeeAliases(tgtId)) {
        if (aliases.has(alias)) return true;
      }

      const instOk = !instId || instId === 'null' || !userInstId || instId === userInstId;

      const resolvedRole = tgtRole || (recId.startsWith('role:') ? recId.slice(5).trim() : '');
      const isGlobalOrCrossBranchHrRole =
        resolvedRole === 'super_admin' ||
        resolvedRole === 'pembina_yayasan' ||
        resolvedRole === 'admin_hr';
      if (resolvedRole && roleCodes.has(resolvedRole) && (instOk || isGlobalOrCrossBranchHrRole)) {
        return true;
      }

      if (
        (tgtScope === 'broadcast' ||
          tgtScope === 'yayasan' ||
          tgtScope === 'institution' ||
          tgtScope === 'all' ||
          recId === 'broadcast-target' ||
          recId === 'all') &&
        instOk
      ) {
        return true;
      }

      if (instOk && (tgtScope === 'division' || tgtScope === 'unit' || tgtScope === 'position')) {
        if (roleCodes.has('super_admin') || roleCodes.has('pembina_yayasan')) {
          return true;
        }
        if (tgtScope === 'division' && tgtId && empDivisionIds.has(tgtId)) return true;
        if (tgtScope === 'unit' && tgtId && empUnitIds.has(tgtId)) return true;
        if (tgtScope === 'position' && tgtId && empPositionIds.has(tgtId)) return true;
      }

      return false;
    };

    const matchedMap = new Map<string, Record<string, unknown>>();
    for (const row of rows || []) {
      if (row && row.id && !readReceiptIds.has(String(row.id)) && matchesProfile(row)) {
        matchedMap.set(String(row.id), {
          id: row.id,
          title: row.title || 'Tibyan Employee Hub',
          body: row.body || 'Anda memiliki notifikasi baru',
          event_type: row.event_type || '',
          deduplication_key: row.deduplication_key || '',
          action_url: sanitizeActionUrl(row.action_url),
          priority: row.priority || 'high',
          created_at: row.created_at,
        });
      }
    }

    // Authoritative public.notifications only (retired untrusted shared_notifications_v1 blob to prevent poisoning & cut Egress)
    return json({
      ok: true,
      server_time: new Date().toISOString(),
      notifications: Array.from(matchedMap.values()),
    });
  } catch {
    return json({ error: 'internal_error' }, 500);
  }
});
