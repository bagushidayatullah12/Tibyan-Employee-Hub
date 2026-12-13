// supabase/functions/push-test/index.ts
// Test Endpoint: Dispatches an immediate or delayed Web Push to the authenticated caller's own device
// Requires valid user JWT; strictly limits dispatch to the caller's own active subscriptions

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import {
  buildCorsHeaders,
  isExpiredSubscriptionStatus,
  isValidWebPushSubscriptionKey,
} from '../_shared/pushRecipients.ts';

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, undefined, Deno.env.get('ALLOWED_CORS_ORIGINS'));
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'unauthorized_missing_token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey =
      Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || '';
    const supabaseServiceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@attibyan.sch.id';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';

    if (!supabaseUrl || !supabaseServiceKey || !vapidPublicKey || !vapidPrivateKey) {
      return new Response(JSON.stringify({ error: 'server_vapid_not_configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Authenticate user from JWT (supports ES256/asymmetric JWTs with verify_jwt = false gateway)
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: 'unauthorized_missing_token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    let {
      data: { user },
      error: userError,
    } = await adminClient.auth.getUser(jwt);

    if ((userError || !user) && supabaseAnonKey) {
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const fallbackAuth = await userClient.auth.getUser();
      user = fallbackAuth.data.user;
      userError = fallbackAuth.error;
    }

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'invalid_auth_token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Resolve active profile ID (supports alias profiles safely without PGRST116)
    const { data: profiles } = await adminClient
      .from('profiles')
      .select('id, full_name, institution_id, employee_id, status')
      .eq('auth_user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(5);

    const profile = (profiles || []).find((p) => p?.status === 'active') || profiles?.[0] || null;
    const profileId = profile?.id || user.id;

    // 3. Find active Web Push subscriptions & native Android APK devices for this user
    const [{ data: subscriptions, error: subsError }, { data: nativeDevices }] = await Promise.all([
      adminClient
        .from('push_subscriptions')
        .select('*')
        .eq('user_id', profileId)
        .eq('is_active', true),
      adminClient
        .from('native_push_devices')
        .select('id')
        .eq('profile_id', profileId)
        .eq('is_active', true)
        .limit(5),
    ]);

    const body = await req.json().catch(() => ({}));
    const delaySeconds = Math.min(Math.max(Number(body.delaySeconds) || 0, 0), 30);
    const includeNativeNotification = body.includeNativeNotification !== false;
    const hasWebPushSubs = !subsError && Array.isArray(subscriptions) && subscriptions.length > 0;
    const hasNativeDevices = Array.isArray(nativeDevices) && nativeDevices.length > 0;

    if (!hasWebPushSubs && !hasNativeDevices && !includeNativeNotification) {
      return new Response(
        JSON.stringify({
          error: 'no_active_subscription',
          message: 'Perangkat ini belum terdaftar ke push notification. Silakan aktifkan izin notifikasi terlebih dahulu.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const executeTestDispatch = async (): Promise<{
      sent: number;
      failed: number;
      nativeDispatched: boolean;
    }> => {
      // If delay requested, wait before sending so user can close or minimize their mobile screen
      if (delaySeconds > 0) {
        await new Promise((resolve) => setTimeout(resolve, delaySeconds * 1000));
      }

      const notifId = crypto.randomUUID();
      const title = 'Uji Pop-up Push: Tibyan Employee Hub';
      const notifBody = `Alhamdulillah! Push notification berhasil turun dari server ke perangkat ${profile?.full_name || 'Pegawai'}.`;
      const nowIso = new Date().toISOString();

      // 4A. Insert genuine high-priority notification row for Android APK native background delivery & wake listening APKs
      let nativeDispatched = false;
      if (includeNativeNotification && profile?.id) {
        try {
          const { error: insertErr } = await adminClient.from('notifications').insert({
            id: notifId,
            recipient_id: profile.id,
            employee_id: profile.employee_id || null,
            institution_id: profile.institution_id || null,
            target_scope: 'user',
            target_id: profile.id,
            event_type: 'announcement.published',
            title,
            body: notifBody,
            priority: 'high',
            delivery_channel: 'both',
            delivery_status: 'delivered',
            retry_count: 0,
            action_url: '/notifications',
            created_at: nowIso,
          });
          nativeDispatched = !insertErr;
        } catch {
          nativeDispatched = false;
        }

        const broadcastKey = supabaseServiceKey || supabaseAnonKey;
        if (supabaseUrl && broadcastKey) {
          const broadcastHeaders: Record<string, string> = {
            apikey: broadcastKey,
            'Content-Type': 'application/json',
          };
          if (broadcastKey.split('.').length === 3) {
            broadcastHeaders.Authorization = `Bearer ${broadcastKey}`;
          }
          await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
            method: 'POST',
            headers: broadcastHeaders,
            body: JSON.stringify({
              messages: [{ topic: 'tibyan-push-wake', event: 'wake', payload: { ts: Date.now() } }],
            }),
          }).catch(() => {});
        }
      }

      // 4B. Send Web Push notification to any active PWA/browser subscriptions
      const testPayload = JSON.stringify({
        id: notifId,
        title,
        body: notifBody,
        url: '/notifications',
        tag: `tibyan-${notifId}`,
        event_type: 'announcement.published',
        sound_variant: 'announcement',
        recipient_id: profileId,
        employee_id: profile?.employee_id || null,
        institution_id: profile?.institution_id || null,
        target_scope: 'user',
        target_id: profileId,
        priority: 'high',
        created_at: nowIso,
      });

      let sent = 0;
      let failed = 0;

      if (hasWebPushSubs) {
        webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
        for (const sub of subscriptions!) {
          // Strict endpoint host allowlist & cryptographic key validation (anti-SSRF)
          if (!isValidWebPushSubscriptionKey(sub.endpoint, sub.p256dh, sub.auth)) {
            failed++;
            await adminClient
              .from('push_subscriptions')
              .update({ is_active: false })
              .eq('id', sub.id);
            continue;
          }
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              testPayload,
              {
                TTL: 3600,
                urgency: 'high',
                topic: 'tibyan_test',
              }
            );
            sent++;

            await adminClient.from('push_delivery_logs').insert({
              subscription_id: sub.id,
              profile_id: profileId,
              status_code: 201,
              outcome: 'sent',
            });
          } catch (err: unknown) {
            failed++;
            const statusCode = (err as { statusCode?: number })?.statusCode || 500;
            if (isExpiredSubscriptionStatus(statusCode)) {
              await adminClient
                .from('push_subscriptions')
                .update({ is_active: false })
                .eq('id', sub.id);
            }
          }
        }
      }

      return { sent, failed, nativeDispatched };
    };

    const edgeRuntime = (
      globalThis as unknown as {
        EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
      }
    ).EdgeRuntime;

    // When a delay is requested on Supabase Edge Runtime, run the delayed insert + wake broadcast +
    // Web Push inside EdgeRuntime.waitUntil() and respond immediately so swiping away or closing
    // the app/browser at second 1 never aborts the pending server dispatch.
    if (delaySeconds > 0 && typeof edgeRuntime?.waitUntil === 'function') {
      edgeRuntime.waitUntil(
        executeTestDispatch().catch((err) => {
          console.error('[push-test] Background delayed dispatch error:', err);
        })
      );
      return new Response(
        JSON.stringify({
          ok: true,
          scheduled: true,
          sent: 0,
          failed: 0,
          nativeDispatched: includeNativeNotification && Boolean(profile?.id),
          delaySeconds,
          message: `Uji push server dijadwalkan (${delaySeconds} detik). Segera tutup aplikasi atau kunci layar sekarang!`,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { sent, failed, nativeDispatched } = await executeTestDispatch();

    return new Response(
      JSON.stringify({
        ok: true,
        sent,
        failed,
        nativeDispatched,
        delaySeconds,
        message: nativeDispatched
          ? `Uji push server & Android APK terkirim (Web Push: ${sent}, Native Queue: aktif).`
          : `Uji push terkirim ke ${sent} langganan aktif.`,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    console.error('[push-test] Unhandled error:', err);
    return new Response(JSON.stringify({ error: 'test_dispatch_failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
