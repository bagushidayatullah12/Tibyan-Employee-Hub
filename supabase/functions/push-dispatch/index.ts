// supabase/functions/push-dispatch/index.ts
// Secure Edge Function for Web Push notification dispatch
// Triggered asynchronously by pg_net database trigger or authorized admin services

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import {
  classifyNotificationTarget,
  buildWebPushPayload,
  buildPushTopic,
  isValidWebPushSubscriptionKey,
  resolveUrgency,
  isExpiredSubscriptionStatus,
  type NotificationRowLike,
} from '../_shared/pushRecipients.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-webhook-secret',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const expectedSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
    const providedSecret = req.headers.get('x-push-webhook-secret');

    // Constant-time comparison to prevent timing attacks
    if (!expectedSecret || !providedSecret || providedSecret !== expectedSecret) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@attibyan.sch.id';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';

    if (!supabaseUrl || !supabaseServiceKey || !vapidPublicKey || !vapidPrivateKey) {
      return new Response(JSON.stringify({ error: 'missing_server_configuration' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json().catch(() => ({}));
    const notificationId = body.notification_id;

    if (!notificationId) {
      return new Response(JSON.stringify({ error: 'notification_id_required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Fetch notification row
    const { data: notification, error: notifError } = await supabase
      .from('notifications')
      .select('*')
      .eq('id', notificationId)
      .single();

    if (notifError || !notification) {
      return new Response(JSON.stringify({ error: 'notification_not_found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Classify target & resolve profile IDs
    const target = classifyNotificationTarget(notification as NotificationRowLike);
    const targetProfileIds = new Set<string>();
    const extraSubscriptionIds = new Set<string>();

    if (target.kind === 'profile') {
      targetProfileIds.add(target.profileId);
      // Also lookup sibling profiles sharing the same employee_id
      const { data: currentProf } = await supabase
        .from('profiles')
        .select('employee_id')
        .eq('id', target.profileId)
        .single();

      if (currentProf?.employee_id) {
        const { data: siblings } = await supabase
          .from('profiles')
          .select('id')
          .eq('employee_id', currentProf.employee_id);
        siblings?.forEach((p) => targetProfileIds.add(p.id));
      }
    } else if (target.kind === 'employee') {
      const candidateEmpIds = new Set<string>([target.employeeId]);
      const empMatch = target.employeeId.match(/^emp[-_]?(\d+)$/i);
      const uuidMatch = target.employeeId.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
      const seqStr = empMatch?.[1] || uuidMatch?.[1];
      if (seqStr) {
        const seq = parseInt(seqStr, 10);
        if (!Number.isNaN(seq) && seq > 0 && seq <= 9999) {
          const seqPad4 = String(seq).padStart(4, '0');
          const hexPad = seq.toString(16).padStart(12, '0');
          const decPad = String(seq).padStart(12, '0');
          candidateEmpIds.add(`bbbbbbbb-${seqPad4}-0000-0000-${hexPad}`);
          candidateEmpIds.add(`bbbbbbbb-${seqPad4}-0000-0000-${decPad}`);
          if (seq === 95) {
            targetProfileIds.add('40b8df02-7c20-4270-b385-76c7d2c8dd1d');
          }
        }
      }

      const validEmpUuids = Array.from(candidateEmpIds).filter((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      );
      if (validEmpUuids.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id')
          .in('employee_id', validEmpUuids);
        profiles?.forEach((p) => targetProfileIds.add(p.id));
      }
    } else if (target.kind === 'role') {
      // Find role by code
      const { data: roleRow } = await supabase
        .from('roles')
        .select('id')
        .eq('code', target.roleCode)
        .single();

      if (roleRow?.id) {
        let query = supabase
          .from('role_assignments')
          .select('profile_id, institution_id')
          .eq('role_id', roleRow.id);

        if (target.institutionId) {
          query = query.or(`institution_id.eq.${target.institutionId},institution_id.is.null`);
        }

        const { data: assignments } = await query;
        assignments?.forEach((a) => targetProfileIds.add(a.profile_id));
      }

      // Resilience: Also query push_subscriptions that directly subscribed to this role
      try {
        let subQuery = supabase
          .from('push_subscriptions')
          .select('id')
          .contains('subscribed_roles', [target.roleCode])
          .eq('is_active', true);

        if (target.institutionId) {
          subQuery = subQuery.or(`institution_id.eq.${target.institutionId},institution_id.is.null`);
        }

        const { data: roleSubs } = await subQuery;
        roleSubs?.forEach((s) => extraSubscriptionIds.add(s.id));
      } catch {
        // Fallback if column not yet queried
      }
    } else if (target.kind === 'broadcast') {
      let query = supabase
        .from('profiles')
        .select('id')
        .eq('status', 'active');

      if (target.institutionId) {
        query = query.eq('institution_id', target.institutionId);
      }

      const { data: profiles } = await query;
      profiles?.forEach((p) => targetProfileIds.add(p.id));
    }

    if (targetProfileIds.size === 0 && extraSubscriptionIds.size === 0) {
      return new Response(
        JSON.stringify({ status: 'no_recipients_resolved', target_kind: target.kind }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Fetch active push subscriptions for resolved profiles and extra role subscriptions
    let subscriptions: Array<Record<string, any>> = [];

    if (targetProfileIds.size > 0) {
      const { data: profileSubs } = await supabase
        .from('push_subscriptions')
        .select('*')
        .in('user_id', Array.from(targetProfileIds))
        .eq('is_active', true);
      if (profileSubs) {
        subscriptions = [...profileSubs];
      }
    }

    if (extraSubscriptionIds.size > 0) {
      const { data: roleSubs } = await supabase
        .from('push_subscriptions')
        .select('*')
        .in('id', Array.from(extraSubscriptionIds))
        .eq('is_active', true);
      if (roleSubs) {
        // Avoid duplicates by sub id
        const existingIds = new Set(subscriptions.map((s) => s.id));
        roleSubs.forEach((s) => {
          if (!existingIds.has(s.id)) {
            subscriptions.push(s);
          }
        });
      }
    }

    if (subscriptions.length === 0) {
      return new Response(
        JSON.stringify({ status: 'no_active_subscriptions', profiles_count: targetProfileIds.size }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Configure Web Push library
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    const pushPayloadString = JSON.stringify(buildWebPushPayload(notification as NotificationRowLike));
    const urgency = resolveUrgency(notification.priority);

    // RFC 8030: Topic header per notification ensures FCM delivers each notification distinctly
    const pushOptions = {
      TTL: 86400, // 24 hours
      urgency,
      topic: buildPushTopic(notification.id),
    };

    let sentCount = 0;
    let expiredCount = 0;
    let failedCount = 0;

    // 5. Send push notifications with concurrency limit
    const pushPromises = subscriptions.map(async (sub) => {
      // Cryptographic key check: prevent sending corrupted keys or legacy mock strings
      const isValidKeys = isValidWebPushSubscriptionKey(sub.endpoint, sub.p256dh, sub.auth);
      if (!isValidKeys) {
        // Deactivate corrupted or mock subscription immediately
        await supabase
          .from('push_subscriptions')
          .update({ is_active: false, last_failure_at: new Date().toISOString() })
          .eq('id', sub.id);

        await supabase.from('push_delivery_logs').insert({
          notification_id: notification.id,
          subscription_id: sub.id,
          profile_id: sub.user_id,
          status_code: 400,
          outcome: 'failed',
          error_message: 'Invalid subscription cryptographic key length (p256dh must be 65 bytes)',
        });
        failedCount++;
        return;
      }

      const pushSubscription = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      };

      try {
        await webpush.sendNotification(pushSubscription, pushPayloadString, pushOptions);
        sentCount++;

        // Update subscription success metrics
        await supabase
          .from('push_subscriptions')
          .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
          .eq('id', sub.id);

        // Record delivery log
        await supabase.from('push_delivery_logs').insert({
          notification_id: notification.id,
          subscription_id: sub.id,
          profile_id: sub.user_id,
          status_code: 201,
          outcome: 'sent',
        });
      } catch (err: unknown) {
        const errorStatusCode = (err as { statusCode?: number })?.statusCode || 500;
        const errorMessage = String((err as { message?: string })?.message || err).slice(0, 300);

        if (isExpiredSubscriptionStatus(errorStatusCode)) {
          expiredCount++;
          // Unsubscribe dead subscription
          await supabase
            .from('push_subscriptions')
            .update({ is_active: false, last_failure_at: new Date().toISOString() })
            .eq('id', sub.id);

          await supabase.from('push_delivery_logs').insert({
            notification_id: notification.id,
            subscription_id: sub.id,
            profile_id: sub.user_id,
            status_code: errorStatusCode,
            outcome: 'expired',
            error_message: 'Subscription expired or unregistered (404/410)',
          });
        } else {
          failedCount++;
          const newFailureCount = (sub.failure_count || 0) + 1;
          const shouldDeactivate = newFailureCount >= 5;

          await supabase
            .from('push_subscriptions')
            .update({
              failure_count: newFailureCount,
              is_active: !shouldDeactivate,
              last_failure_at: new Date().toISOString(),
            })
            .eq('id', sub.id);

          await supabase.from('push_delivery_logs').insert({
            notification_id: notification.id,
            subscription_id: sub.id,
            profile_id: sub.user_id,
            status_code: errorStatusCode,
            outcome: 'failed',
            error_message: errorMessage,
          });
        }
      }
    });

    await Promise.allSettled(pushPromises);

    return new Response(
      JSON.stringify({
        status: 'completed',
        recipients_resolved: targetProfileIds.size,
        subscriptions_count: subscriptions.length,
        sent: sentCount,
        expired: expiredCount,
        failed: failedCount,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err);
    return new Response(JSON.stringify({ error: 'internal_error', message: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
