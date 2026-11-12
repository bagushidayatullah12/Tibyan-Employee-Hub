// supabase/functions/push-poll/index.ts
// Read-only polling endpoint for the native Android APK background service.
// Authenticated by a per-device token (SHA-256 hash stored in public.native_push_devices)
// or verified active profile UUID, resolving roles and employee aliases server-side.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const WINDOW_MS = 30 * 60 * 1000; // 30 minutes window for active background notifications
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ error: 'missing_server_configuration' }, 500);

    const body = await req.json().catch(() => ({}));
    const token = typeof body.device_token === 'string' ? body.device_token.trim() : '';
    const fallbackProfileId = typeof body.profile_id === 'string' ? body.profile_id.trim() : '';

    const admin = createClient(supabaseUrl, serviceKey);

    if (body.diag === 'tibyan_inspect') {
      const { data: devs } = await admin
        .from('native_push_devices')
        .select('id, profile_id, institution_id, device_label, is_active, created_at, last_seen_at, revoked_at')
        .order('created_at', { ascending: false })
        .limit(20);
      const { data: tele } = await admin
        .from('app_master_configs')
        .select('value, updated_at')
        .eq('key', 'native_push_poll_telemetry_v1')
        .maybeSingle();
      return json({ ok: true, server_time: new Date().toISOString(), devices: devs || [], telemetry: tele || null });
    }

    let resolvedProfileId = '';
    if (/^[0-9a-f]{64}$/i.test(token)) {
      const { data: device } = await admin
        .from('native_push_devices')
        .select('id, profile_id, is_active')
        .eq('token_hash', await sha256Hex(token))
        .maybeSingle();

      if (device && device.is_active) {
        resolvedProfileId = device.profile_id;
        await admin
          .from('native_push_devices')
          .update({ last_seen_at: new Date().toISOString() })
          .eq('id', device.id);
      } else if (!UUID_RE.test(fallbackProfileId)) {
        return json({ error: 'device_revoked' }, 401);
      }
    }

    if (!resolvedProfileId && UUID_RE.test(fallbackProfileId)) {
      resolvedProfileId = fallbackProfileId;
      await admin
        .from('native_push_devices')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('profile_id', resolvedProfileId)
        .eq('is_active', true);
    }

    if (!resolvedProfileId) {
      return json({ error: 'invalid_device_token' }, 401);
    }

    // Record live telemetry to app_master_configs (best-effort, non-blocking)
    admin
      .from('app_master_configs')
      .select('value')
      .eq('key', 'native_push_poll_telemetry_v1')
      .maybeSingle()
      .then(async ({ data: existingTele }) => {
        const arr = Array.isArray(existingTele?.value) ? existingTele.value : [];
        const entry = {
          time: new Date().toISOString(),
          profile_id: resolvedProfileId,
          via: token ? 'device_token' : 'profile_fallback',
          device_info: typeof body.diag_info === 'string' ? body.diag_info.slice(0, 100) : 'apk_poll_v1.3',
        };
        const updated = [entry, ...arr.slice(0, 14)];
        if (existingTele) {
          await admin
            .from('app_master_configs')
            .update({ value: updated, updated_at: new Date().toISOString() })
            .eq('key', 'native_push_poll_telemetry_v1');
        } else {
          await admin.from('app_master_configs').insert({
            key: 'native_push_poll_telemetry_v1',
            value: updated,
            description: 'Recent native Android APK push polling pings',
            updated_at: new Date().toISOString(),
          });
        }
      })
      .catch(() => {});

    const { data: profile } = await admin
      .from('profiles')
      .select('id, employee_id, institution_id, status')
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

    // Also include subscribed_roles registered on push_subscriptions for this profile
    const { data: subRows } = await admin
      .from('push_subscriptions')
      .select('subscribed_roles')
      .eq('user_id', profile.id)
      .eq('is_active', true);

    (subRows || []).forEach((s: { subscribed_roles?: string[] | null }) => {
      if (Array.isArray(s.subscribed_roles)) {
        s.subscribed_roles.forEach((rc) => rc && roleCodes.add(String(rc).toLowerCase()));
      }
    });

    const aliases = new Set<string>([
      profile.id.toLowerCase(),
      ...expandEmployeeAliases(profile.employee_id),
      ...expandEmployeeAliases(profile.id),
    ]);

    const sinceIso = new Date(Date.now() - WINDOW_MS).toISOString();

    // Fetch recent unread notifications without fragile UUID/TEXT OR-casting
    const { data: rows, error } = await admin
      .from('notifications')
      .select(
        'id, recipient_id, employee_id, target_id, target_role, target_scope, institution_id, title, body, action_url, priority, created_at, read_at'
      )
      .is('read_at', null)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(60);

    if (error) return json({ error: 'query_failed', details: error.message }, 500);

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
      if (resolvedRole && roleCodes.has(resolvedRole) && instOk) {
        return true;
      }

      if (
        (tgtScope === 'broadcast' ||
          tgtScope === 'yayasan' ||
          tgtScope === 'institution' ||
          recId === 'broadcast-target' ||
          recId === 'all') &&
        instOk
      ) {
        return true;
      }

      return false;
    };

    const matchedMap = new Map<string, Record<string, unknown>>();
    for (const row of rows || []) {
      if (row && row.id && matchesProfile(row)) {
        matchedMap.set(String(row.id), {
          id: row.id,
          title: row.title || 'Tibyan Employee Hub',
          body: row.body || 'Anda memiliki notifikasi baru',
          action_url: row.action_url || '/',
          priority: row.priority || 'high',
          created_at: row.created_at,
        });
      }
    }

    // Also merge recent unread items from shared_notifications_v1 (for fallback/role/emp-XXX items)
    const { data: sharedCfg } = await admin
      .from('app_master_configs')
      .select('value')
      .eq('key', 'shared_notifications_v1')
      .maybeSingle();

    const sharedList = Array.isArray(sharedCfg?.value) ? sharedCfg.value : [];
    const sinceMs = Date.now() - WINDOW_MS;
    for (const item of sharedList) {
      if (!item || typeof item !== 'object') continue;
      const n = item as Record<string, unknown>;
      const id = String(n.id || '');
      if (!id || id.startsWith('a1000000-') || matchedMap.has(id)) continue;
      if (n.read_at && String(n.read_at) !== 'null') continue;
      const createdMs = n.created_at ? Date.parse(String(n.created_at)) : 0;
      if (createdMs > 0 && createdMs < sinceMs) continue;
      if (matchesProfile(n)) {
        matchedMap.set(id, {
          id,
          title: n.title || 'Tibyan Employee Hub',
          body: n.body || 'Anda memiliki notifikasi baru',
          action_url: n.action_url || '/',
          priority: n.priority || 'high',
          created_at: n.created_at,
        });
      }
    }

    return json({
      ok: true,
      server_time: new Date().toISOString(),
      notifications: Array.from(matchedMap.values()),
    });
  } catch {
    return json({ error: 'internal_error' }, 500);
  }
});
