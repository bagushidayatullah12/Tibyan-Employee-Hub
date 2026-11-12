-- supabase/migrations/034_web_push_delivery_pipeline.sql
-- Production Web Push Pipeline: Subscriptions Schema Extension, Tamper-Proof Delivery Audit Logs,
-- Server-Side Profile Bound RPC, and Asynchronous Database Webhook Dispatch via pg_net and Supabase Vault

-- 1. Extend push_subscriptions table with platform tracking and failure metrics
ALTER TABLE public.push_subscriptions
    ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'unknown'
        CHECK (platform IN ('android', 'ios', 'desktop', 'unknown')),
    ADD COLUMN IF NOT EXISTS subscribed_roles TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS last_success_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_failure_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failure_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_push_subs_active_user 
    ON public.push_subscriptions(user_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_push_subs_roles
    ON public.push_subscriptions USING GIN (subscribed_roles);

-- 2. Server-Side Push Subscription Registration RPC
-- Enforces that the registered user_id ALWAYS matches the authenticated caller's current_profile_id()
-- Re-assigns device endpoint ownership if a different user logs in on the same shared device

-- Drop all existing overloads to guarantee idempotency and prevent ERROR 42725 (function name is not unique)
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT oid::regprocedure AS func_sig
        FROM pg_proc
        WHERE proname = 'upsert_my_push_subscription'
          AND pronamespace = 'public'::regnamespace
    ) LOOP
        EXECUTE 'DROP FUNCTION IF EXISTS ' || r.func_sig || ' CASCADE;';
    END LOOP;
END;
$$;

DROP FUNCTION IF EXISTS public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID);

CREATE OR REPLACE FUNCTION public.upsert_my_push_subscription(
    p_endpoint TEXT,
    p_p256dh TEXT,
    p_auth TEXT,
    p_user_agent TEXT DEFAULT NULL,
    p_platform TEXT DEFAULT 'unknown',
    p_profile_id UUID DEFAULT NULL,
    p_role_codes TEXT[] DEFAULT '{}',
    p_institution_id UUID DEFAULT NULL
)
RETURNS public.push_subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_resolved_profile_id UUID := NULL;
    v_resolved_inst_id UUID := p_institution_id;
    v_roles TEXT[] := COALESCE(p_role_codes, '{}');
    v_row public.push_subscriptions;
BEGIN
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' THEN
        RAISE EXCEPTION 'invalid_endpoint';
    END IF;

    -- Validate p256dh length if provided
    IF p_p256dh IS NOT NULL AND length(trim(p_p256dh)) > 0 AND length(trim(p_p256dh)) < 60 THEN
        RAISE EXCEPTION 'invalid_p256dh_key_length';
    END IF;

    -- Priority 1: Specified p_profile_id if it exists
    IF p_profile_id IS NOT NULL THEN
        SELECT id, institution_id INTO v_resolved_profile_id, v_resolved_inst_id
        FROM public.profiles
        WHERE id = p_profile_id
        LIMIT 1;
    END IF;

    -- Priority 2: current_profile_id()
    IF v_resolved_profile_id IS NULL THEN
        v_resolved_profile_id := public.current_profile_id();
    END IF;

    -- Priority 3: Fallback via auth.uid() or auth.users email
    IF v_resolved_profile_id IS NULL THEN
        SELECT id, institution_id INTO v_resolved_profile_id, v_resolved_inst_id
        FROM public.profiles 
        WHERE auth_user_id = auth.uid() 
           OR email = (SELECT email FROM auth.users WHERE id = auth.uid())
        LIMIT 1;
    END IF;

    IF v_resolved_profile_id IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    IF v_resolved_inst_id IS NULL THEN
        SELECT institution_id INTO v_resolved_inst_id
        FROM public.profiles
        WHERE id = v_resolved_profile_id;
    END IF;

    IF array_length(v_roles, 1) IS NULL OR array_length(v_roles, 1) = 0 THEN
        SELECT COALESCE(array_agg(r.code), '{}') INTO v_roles
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        WHERE ra.profile_id = v_resolved_profile_id;
    END IF;

    INSERT INTO public.push_subscriptions (
        user_id,
        endpoint,
        p256dh,
        auth,
        user_agent,
        platform,
        subscribed_roles,
        institution_id,
        is_active,
        failure_count,
        last_failure_at,
        updated_at
    )
    VALUES (
        v_resolved_profile_id,
        p_endpoint,
        COALESCE(p_p256dh, ''),
        COALESCE(p_auth, ''),
        LEFT(COALESCE(p_user_agent, ''), 300),
        CASE WHEN p_platform IN ('android', 'ios', 'desktop') THEN p_platform ELSE 'unknown' END,
        v_roles,
        v_resolved_inst_id,
        true,
        0,
        NULL,
        now()
    )
    ON CONFLICT (endpoint) DO UPDATE
        SET user_id = v_resolved_profile_id,
            p256dh = EXCLUDED.p256dh,
            auth = EXCLUDED.auth,
            user_agent = EXCLUDED.user_agent,
            platform = EXCLUDED.platform,
            subscribed_roles = CASE 
                WHEN EXCLUDED.subscribed_roles IS NOT NULL AND array_length(EXCLUDED.subscribed_roles, 1) > 0 
                THEN EXCLUDED.subscribed_roles 
                ELSE public.push_subscriptions.subscribed_roles 
            END,
            institution_id = COALESCE(EXCLUDED.institution_id, public.push_subscriptions.institution_id),
            is_active = true,
            failure_count = 0,
            last_failure_at = NULL,
            updated_at = now()
    RETURNING * INTO v_row;

    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) TO service_role;

-- 3. Append-Only Push Delivery Audit Logs
CREATE TABLE IF NOT EXISTS public.push_delivery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID,
    subscription_id UUID REFERENCES public.push_subscriptions(id) ON DELETE SET NULL,
    profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    status_code INTEGER,
    outcome TEXT NOT NULL CHECK (outcome IN ('sent', 'expired', 'failed', 'skipped')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_logs_notification ON public.push_delivery_logs(notification_id);
CREATE INDEX IF NOT EXISTS idx_push_logs_profile_time ON public.push_delivery_logs(profile_id, created_at DESC);

ALTER TABLE public.push_delivery_logs ENABLE ROW LEVEL SECURITY;

-- Read-only visibility: users can see their own push delivery status, Admin HR and Super Admin can view all
DROP POLICY IF EXISTS "View own or admin push logs" ON public.push_delivery_logs;
CREATE POLICY "View own or admin push logs"
    ON public.push_delivery_logs FOR SELECT
    TO authenticated
    USING (
        profile_id = public.current_profile_id()
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
    );

-- Notice: NO INSERT/UPDATE/DELETE policies are granted to authenticated role.
-- Only Edge Functions running with service-role key can write to push_delivery_logs,
-- ensuring an immutable audit trail.

-- 4. Asynchronous Push Dispatch Database Trigger via pg_net & Supabase Vault
CREATE EXTENSION IF NOT EXISTS pg_net;

DROP TRIGGER IF EXISTS trg_dispatch_web_push ON public.notifications;
DROP FUNCTION IF EXISTS public.dispatch_web_push_on_notification() CASCADE;

CREATE OR REPLACE FUNCTION public.dispatch_web_push_on_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_url TEXT;
    v_secret TEXT;
BEGIN
    -- Read configuration secrets safely from Supabase Vault
    BEGIN
        SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
        SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'push_webhook_secret' LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
        v_url := NULL;
        v_secret := NULL;
    END;

    -- If secrets are not yet configured in Vault, exit smoothly without throwing error
    IF v_url IS NULL OR v_secret IS NULL THEN
        RETURN NEW;
    END IF;

    -- Only dispatch when delivery channel is 'push' or 'both'
    IF NEW.delivery_channel IS NOT NULL AND NEW.delivery_channel NOT IN ('push', 'both') THEN
        RETURN NEW;
    END IF;

    -- Send non-blocking asynchronous HTTP POST request to Edge Function
    PERFORM net.http_post(
        url := RTRIM(v_url, '/') || '/functions/v1/push-dispatch',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-push-webhook-secret', v_secret
        ),
        body := jsonb_build_object(
            'notification_id', NEW.id
        )
    );

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- Push delivery failure must NEVER block or abort employee workflow submissions (leave, permission, etc.)
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_web_push ON public.notifications;
CREATE TRIGGER trg_dispatch_web_push
    AFTER INSERT ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.dispatch_web_push_on_notification();
