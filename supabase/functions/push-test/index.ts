// supabase/functions/push-test/index.ts
// Test Endpoint: Dispatches an immediate or delayed Web Push to the authenticated caller's own device
// Requires valid user JWT; strictly limits dispatch to the caller's own active subscriptions

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { isExpiredSubscriptionStatus } from '../_shared/pushRecipients.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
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
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@attibyan.sch.id';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';

    if (!supabaseUrl || !supabaseServiceKey || !vapidPublicKey || !vapidPrivateKey) {
      return new Response(JSON.stringify({ error: 'server_vapid_not_configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Authenticate user from JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'invalid_auth_token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 2. Resolve profile ID
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, full_name')
      .eq('auth_user_id', user.id)
      .single();

    const profileId = profile?.id || user.id;

    // 3. Find active push subscriptions for this user
    const { data: subscriptions, error: subsError } = await adminClient
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', profileId)
      .eq('is_active', true);

    if (subsError || !subscriptions || subscriptions.length === 0) {
      return new Response(
        JSON.stringify({
          error: 'no_active_subscription',
          message: 'Perangkat ini belum terdaftar ke push notification. Silakan aktifkan izin notifikasi terlebih dahulu.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const delaySeconds = Math.min(Math.max(Number(body.delaySeconds) || 0, 0), 30);

    // If delay requested, wait before sending so user can close or minimize their mobile screen
    if (delaySeconds > 0) {
      await new Promise((resolve) => setTimeout(resolve, delaySeconds * 1000));
    }

    // 4. Send test push notification
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const testPayload = JSON.stringify({
      id: crypto.randomUUID(),
      title: 'Uji Pop-up Push: Tibyan Hub',
      body: `Alhamdulillah! Push notification berhasil turun dari server ke perangkat ${profile?.full_name || 'Pegawai'}.`,
      url: '/notifications',
      tag: `tibyan-test-${Date.now()}`,
      event_type: 'system.test',
      priority: 'high',
      created_at: new Date().toISOString(),
    });

    let sent = 0;
    let failed = 0;

    for (const sub of subscriptions) {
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

    return new Response(
      JSON.stringify({
        ok: true,
        sent,
        failed,
        delaySeconds,
        message: `Uji push terkirim ke ${sent} langganan aktif.`,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err);
    return new Response(JSON.stringify({ error: 'test_dispatch_failed', message: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
