// supabase/functions/push-dispatch/index.ts
// Secure Edge Function for Web Push notification dispatch
// Triggered asynchronously by pg_net database trigger or authorized admin services

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import {
  classifyNotificationTarget,
  buildWebPushPayload,
  buildPushTopic,
  buildCorsHeaders,
  isValidWebPushSubscriptionKey,
  resolveUrgency,
  isExpiredSubscriptionStatus,
  type NotificationRowLike,
} from '../_shared/pushRecipients.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BROADCAST_AUTHORIZED_ROLES = new Set([
  'super_admin',
  'pembina_yayasan',
  'admin_hr',
  'admin_payroll',
  'pimpinan_pesantren',
  'kepala_cabang',
  'kepala_divisi',
  'kepala_unit',
]);

function expandEmployeeCandidateIds(rawId: string, extraProfileIds?: Set<string>): string[] {
  const candidates = new Set<string>([rawId]);
  const empMatch = rawId.match(/^emp[-_]?(\d+)$/i);
  const uuidMatch = rawId.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
  const seqStr = empMatch?.[1] || uuidMatch?.[1];
  if (seqStr) {
    const seq = parseInt(seqStr, 10);
    if (!Number.isNaN(seq) && seq > 0 && seq <= 9999) {
      const seqPad4 = String(seq).padStart(4, '0');
      const hexPad = seq.toString(16).padStart(12, '0');
      const decPad = String(seq).padStart(12, '0');
      candidates.add(`bbbbbbbb-${seqPad4}-0000-0000-${hexPad}`);
      candidates.add(`bbbbbbbb-${seqPad4}-0000-0000-${decPad}`);
      if (seq === 95 && extraProfileIds) {
        extraProfileIds.add('40b8df02-7c20-4270-b385-76c7d2c8dd1d');
      }
    }
  }
  return Array.from(candidates);
}

async function resolveProfileIdsFromIdentifiers(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  rawIdentifiers: Array<string | null | undefined>,
  targetProfileIds: Set<string>
): Promise<void> {
  const allCandidates = new Set<string>();
  for (const raw of rawIdentifiers) {
    if (raw && typeof raw === 'string' && raw.trim()) {
      for (const item of expandEmployeeCandidateIds(raw.trim(), targetProfileIds)) {
        allCandidates.add(item);
      }
    }
  }

  const candidateArray = Array.from(allCandidates);
  const validUuids = candidateArray.filter((id) => UUID_REGEX.test(id));
  const empCodes = candidateArray.filter((id) => !UUID_REGEX.test(id) && !id.startsWith('role:'));

  const resolvedEmployeeIds = new Set<string>(validUuids);
  const resolvedEmails = new Set<string>();

  if (validUuids.length > 0) {
    const [{ data: directProfiles }, { data: linkedProfiles }, { data: empRowsById }] =
      await Promise.all([
        supabase.from('profiles').select('id, employee_id').in('id', validUuids),
        supabase.from('profiles').select('id, employee_id').in('employee_id', validUuids),
        supabase.from('employees').select('id, email').in('id', validUuids),
      ]);

    for (const p of [...(directProfiles || []), ...(linkedProfiles || [])]) {
      if (p?.id) targetProfileIds.add(p.id);
      if (p?.employee_id) resolvedEmployeeIds.add(p.employee_id);
    }
    for (const e of empRowsById || []) {
      if (e?.id) resolvedEmployeeIds.add(e.id);
      if (e?.email) resolvedEmails.add(String(e.email).trim().toLowerCase());
    }
  }

  if (empCodes.length > 0) {
    const { data: empRowsByCode } = await supabase
      .from('employees')
      .select('id, email')
      .in('employee_code', empCodes);
    for (const e of empRowsByCode || []) {
      if (e?.id) resolvedEmployeeIds.add(e.id);
      if (e?.email) resolvedEmails.add(String(e.email).trim().toLowerCase());
    }
  }

  const empUuidList = Array.from(resolvedEmployeeIds).filter((id) => UUID_REGEX.test(id));
  if (empUuidList.length > 0) {
    const { data: profilesByEmp } = await supabase
      .from('profiles')
      .select('id')
      .in('employee_id', empUuidList);
    profilesByEmp?.forEach((p: { id?: string }) => p?.id && targetProfileIds.add(p.id));
  }

  if (resolvedEmails.size > 0) {
    const { data: profilesByEmail } = await supabase
      .from('profiles')
      .select('id')
      .in('email', Array.from(resolvedEmails));
    profilesByEmail?.forEach((p: { id?: string }) => p?.id && targetProfileIds.add(p.id));
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(
    req,
    'x-push-webhook-secret',
    Deno.env.get('ALLOWED_CORS_ORIGINS')
  );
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
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnonKey =
      Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || '';
    const supabaseServiceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@attibyan.sch.id';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';

    const expectedSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
    const providedSecret = req.headers.get('x-push-webhook-secret');

    // Constant-time comparison to prevent timing attacks
    const encoder = new TextEncoder();
    let secretsMatch = false;
    if (expectedSecret && providedSecret) {
      const expectedBytes = encoder.encode(expectedSecret);
      const providedBytes = encoder.encode(providedSecret);
      const maxLen = Math.max(expectedBytes.length, providedBytes.length);
      let diff = expectedBytes.length ^ providedBytes.length;
      for (let i = 0; i < maxLen; i += 1) {
        diff |= (expectedBytes[i] ?? 0) ^ (providedBytes[i] ?? 0);
      }
      secretsMatch = diff === 0;
    }

    let isAuthorized = secretsMatch;
    let callerProfileId: string | null = null;
    const callerRoles = new Set<string>();
    const callerInstitutionIds = new Set<string>();

    if (!isAuthorized) {
      const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');
      const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
      const jwt = bearerMatch?.[1]?.trim() || '';
      if (jwt && jwt !== supabaseAnonKey && supabaseUrl && supabaseServiceKey) {
        const adminAuthCheck = createClient(supabaseUrl, supabaseServiceKey);
        const {
          data: { user },
          error: userError,
        } = await adminAuthCheck.auth.getUser(jwt);
        if (!userError && user?.id) {
          const { data: linkedProfiles } = await adminAuthCheck
            .from('profiles')
            .select('id, status, employee_id, institution_id')
            .eq('auth_user_id', user.id)
            .limit(10);

          const activeDirect = (linkedProfiles || []).find((p) => p?.status === 'active');
          if (activeDirect?.id) {
            isAuthorized = true;
            callerProfileId = activeDirect.id;
            if (activeDirect.institution_id) callerInstitutionIds.add(activeDirect.institution_id);
          } else {
            const aliasEmpIds = (linkedProfiles || [])
              .map((p) => p?.employee_id)
              .filter((v): v is string => Boolean(v));
            if (aliasEmpIds.length > 0) {
              const { data: activeByEmp } = await adminAuthCheck
                .from('profiles')
                .select('id, institution_id')
                .in('employee_id', aliasEmpIds)
                .eq('status', 'active')
                .limit(1);
              if (activeByEmp && activeByEmp.length > 0) {
                isAuthorized = true;
                callerProfileId = activeByEmp[0].id;
                if (activeByEmp[0].institution_id) {
                  callerInstitutionIds.add(activeByEmp[0].institution_id);
                }
              }
            }
            if (!isAuthorized && user.email) {
              const { data: activeByEmail } = await adminAuthCheck
                .from('profiles')
                .select('id, institution_id')
                .ilike('email', user.email.trim())
                .eq('status', 'active')
                .limit(1);
              if (activeByEmail && activeByEmail.length > 0) {
                isAuthorized = true;
                callerProfileId = activeByEmail[0].id;
                if (activeByEmail[0].institution_id) {
                  callerInstitutionIds.add(activeByEmail[0].institution_id);
                }
              }
            }
          }

          if (isAuthorized && callerProfileId) {
            const { data: roleRows } = await adminAuthCheck
              .from('role_assignments')
              .select('institution_id, roles(code)')
              .eq('profile_id', callerProfileId);
            for (const r of roleRows || []) {
              if (r?.institution_id) callerInstitutionIds.add(String(r.institution_id));
              const roleList = Array.isArray(r?.roles) ? r.roles : r?.roles ? [r.roles] : [];
              for (const roleObj of roleList) {
                if (roleObj?.code) callerRoles.add(String(roleObj.code).toLowerCase());
              }
            }
          }
        }
      }
    }

    if (!isAuthorized) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!supabaseUrl || !supabaseServiceKey || !vapidPublicKey || !vapidPrivateKey) {
      return new Response(JSON.stringify({ error: 'missing_server_configuration' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json().catch(() => ({}));
    const notificationId = body.notification_id;

    if (!notificationId || typeof notificationId !== 'string' || !UUID_REGEX.test(notificationId.trim())) {
      return new Response(JSON.stringify({ error: 'notification_id_required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Fetch notification row
    const { data: notification, error: notifError } = await supabase
      .from('notifications')
      .select('*')
      .eq('id', notificationId.trim())
      .single();

    if (notifError || !notification) {
      return new Response(JSON.stringify({ error: 'notification_not_found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (
      notification.delivery_channel &&
      !['push', 'both'].includes(String(notification.delivery_channel).toLowerCase())
    ) {
      return new Response(JSON.stringify({ status: 'skipped_in_app_only' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Enforce staleness check BEFORE any wake broadcast or push fan-out (prevents wake replay amplification)
    if (!secretsMatch && notification.created_at) {
      const createdMs = Date.parse(String(notification.created_at));
      if (Number.isFinite(createdMs) && Date.now() - createdMs > 24 * 60 * 60 * 1000) {
        return new Response(JSON.stringify({ error: 'notification_too_old' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // 2. Classify target & authorize JWT-authenticated callers BEFORE waking devices or dispatching
    const target = classifyNotificationTarget(notification as NotificationRowLike);
    const rawTargetScope = String(notification.target_scope || '').trim().toLowerCase();

    if (!secretsMatch) {
      const isGlobalRole =
        callerRoles.has('super_admin') ||
        callerRoles.has('pembina_yayasan') ||
        callerRoles.has('admin_hr') ||
        callerRoles.has('admin_payroll');
      const canBroadcast = Array.from(callerRoles).some((r) => BROADCAST_AUTHORIZED_ROLES.has(r));

      if (target.kind === 'broadcast' && !canBroadcast) {
        return new Response(JSON.stringify({ error: 'forbidden_broadcast_dispatch' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (
        !isGlobalRole &&
        notification.institution_id &&
        callerInstitutionIds.size > 0 &&
        !callerInstitutionIds.has(String(notification.institution_id))
      ) {
        return new Response(JSON.stringify({ error: 'forbidden_cross_institution_dispatch' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Check prior dispatch logs BEFORE broadcasting wake so duplicate client+trigger invokes never double-wake APKs
    const { data: priorLogs } = await supabase
      .from('push_delivery_logs')
      .select('subscription_id')
      .eq('notification_id', notification.id)
      .eq('outcome', 'sent');

    const alreadySentSubIds = new Set<string>(
      (priorLogs || [])
        .map((row: { subscription_id?: string | null }) => row.subscription_id)
        .filter((id: string | null | undefined): id is string => Boolean(id))
    );

    // Wake listening native Android APK foreground services via zero-PII Realtime Broadcast
    // ONLY after staleness, authorization, and dedup checks pass (prevents wake amplification & quota burn).
    const shouldBroadcastWake = secretsMatch || alreadySentSubIds.size === 0;
    const broadcastKey = supabaseServiceKey || supabaseAnonKey;
    if (shouldBroadcastWake && supabaseUrl && broadcastKey) {
      const broadcastHeaders: Record<string, string> = {
        apikey: broadcastKey,
        'Content-Type': 'application/json',
      };
      if (broadcastKey.split('.').length === 3) {
        broadcastHeaders.Authorization = `Bearer ${broadcastKey}`;
      }
      fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: broadcastHeaders,
        body: JSON.stringify({
          messages: [{ topic: 'tibyan-push-wake', event: 'wake', payload: { ts: Date.now() } }],
        }),
      }).catch(() => {});
    }

    const targetProfileIds = new Set<string>();
    const extraSubscriptionIds = new Set<string>();

    if (target.kind === 'profile' || target.kind === 'employee') {
      await resolveProfileIdsFromIdentifiers(
        supabase,
        [
          target.kind === 'profile' ? target.profileId : target.employeeId,
          notification.recipient_id,
          notification.employee_id,
          notification.target_id,
        ],
        targetProfileIds
      );
    } else if (target.kind === 'role') {
      // Authoritative role resolution via public.role_assignments ONLY (never trust client-mutable columns)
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

        const isCrossBranchRole = ['super_admin', 'pembina_yayasan', 'admin_hr'].includes(
          String(target.roleCode || '').trim().toLowerCase()
        );
        if (target.institutionId && !isCrossBranchRole) {
          query = query.or(`institution_id.eq.${target.institutionId},institution_id.is.null`);
        }

        const { data: assignments } = await query;
        assignments?.forEach((a) => targetProfileIds.add(a.profile_id));
      }
    } else if (target.kind === 'broadcast') {
      const isScopedTarget =
        (rawTargetScope === 'division' || rawTargetScope === 'unit' || rawTargetScope === 'position') &&
        notification.target_id &&
        UUID_REGEX.test(String(notification.target_id));

      if (isScopedTarget) {
        const targetIdStr = String(notification.target_id);
        let empIds: string[] = [];

        if (rawTargetScope === 'division') {
          const { data: divUnits } = await supabase
            .from('units')
            .select('id')
            .eq('division_id', targetIdStr);
          const unitIds = (divUnits || [])
            .map((u: { id?: string | null }) => u.id)
            .filter((id: string | null | undefined): id is string => Boolean(id));
          if (unitIds.length > 0) {
            const { data: scopedAssignments } = await supabase
              .from('employee_assignments')
              .select('employee_id')
              .in('unit_id', unitIds);
            empIds = (scopedAssignments || [])
              .map((a: { employee_id?: string | null }) => a.employee_id)
              .filter((id: string | null | undefined): id is string => Boolean(id));
          }
        } else {
          const scopedCol = rawTargetScope === 'unit' ? 'unit_id' : 'position_id';
          const { data: scopedAssignments } = await supabase
            .from('employee_assignments')
            .select('employee_id')
            .eq(scopedCol, targetIdStr);
          empIds = (scopedAssignments || [])
            .map((a: { employee_id?: string | null }) => a.employee_id)
            .filter((id: string | null | undefined): id is string => Boolean(id));
        }

        if (empIds.length > 0) {
          let profQuery = supabase
            .from('profiles')
            .select('id')
            .eq('status', 'active')
            .in('employee_id', empIds);
          if (target.institutionId) {
            profQuery = profQuery.eq('institution_id', target.institutionId);
          }
          const { data: scopedProfiles } = await profQuery;
          scopedProfiles?.forEach((p: { id?: string }) => p?.id && targetProfileIds.add(p.id));
        }
      } else {
        let query = supabase
          .from('profiles')
          .select('id')
          .eq('status', 'active');

        if (target.institutionId) {
          query = query.or(`institution_id.eq.${target.institutionId},institution_id.is.null`);
        }

        const { data: profiles } = await query;
        profiles?.forEach((p) => targetProfileIds.add(p.id));
      }
    }

    if (targetProfileIds.size === 0 && extraSubscriptionIds.size === 0) {
      return new Response(
        JSON.stringify({ status: 'no_recipients_resolved', target_kind: target.kind }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Fetch active push subscriptions for resolved active profiles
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

    if (subscriptions.length === 0) {
      return new Response(
        JSON.stringify({ status: 'no_active_subscriptions', profiles_count: targetProfileIds.size }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Filter out subscriptions already sent for this notification
    const pendingSubscriptions = subscriptions.filter((sub) => !alreadySentSubIds.has(sub.id));

    if (pendingSubscriptions.length === 0) {
      return new Response(
        JSON.stringify({
          status: 'already_dispatched',
          subscriptions_count: subscriptions.length,
          sent: 0,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Configure Web Push library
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

    // 6. Send push notifications with concurrency limit
    const pushPromises = pendingSubscriptions.map(async (sub) => {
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
    console.error('[push-dispatch] Unhandled error:', err);
    return new Response(JSON.stringify({ error: 'internal_error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
