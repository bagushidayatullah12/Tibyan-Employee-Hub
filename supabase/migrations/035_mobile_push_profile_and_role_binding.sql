-- supabase/migrations/035_mobile_push_profile_and_role_binding.sql
-- Fix Mobile Push Delivery: Target Profile/Role Binding, Mock Data Purge, and Device Subscription Resilience

-- 1. Extend push_subscriptions table with subscribed_roles and institution_id
ALTER TABLE public.push_subscriptions
    ADD COLUMN IF NOT EXISTS subscribed_roles TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_push_subs_roles 
    ON public.push_subscriptions USING GIN (subscribed_roles);

CREATE INDEX IF NOT EXISTS idx_push_subs_user_active 
    ON public.push_subscriptions(user_id, is_active);

-- 2. Purge corrupt mock records and dead failure logs that block or contaminate FCM deliveries
DELETE FROM public.push_subscriptions 
WHERE endpoint LIKE '%/fcm/send/sub-%' 
   OR endpoint LIKE 'https://push.tibyan.local/%'
   OR (p256dh IS NOT NULL AND length(trim(p256dh)) > 0 AND length(trim(p256dh)) < 60);

DELETE FROM public.push_delivery_logs 
WHERE subscription_id IS NULL 
  AND (error_message LIKE '%p256dh%' OR outcome = 'failed');

-- 3. Server-Side Push Subscription Registration RPC with Profile & Role Binding
-- Guarantees that active UI profile and target roles are bound accurately even when session tokens differ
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
    -- 1. Validate endpoint
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' THEN
        RAISE EXCEPTION 'invalid_endpoint';
    END IF;

    -- 2. Validate p256dh length if provided (Web Push RFC 8291: uncompressed P-256 point is 65 bytes, base64 >= 60 chars)
    IF p_p256dh IS NOT NULL AND length(trim(p_p256dh)) > 0 AND length(trim(p_p256dh)) < 60 THEN
        RAISE EXCEPTION 'invalid_p256dh_key_length';
    END IF;

    -- 3. Resolve profile_id:
    -- Priority 1: Specified p_profile_id if it exists in public.profiles
    IF p_profile_id IS NOT NULL THEN
        SELECT id, institution_id INTO v_resolved_profile_id, v_resolved_inst_id
        FROM public.profiles
        WHERE id = p_profile_id
        LIMIT 1;
    END IF;

    -- Priority 2: public.current_profile_id()
    IF v_resolved_profile_id IS NULL THEN
        v_resolved_profile_id := public.current_profile_id();
    END IF;

    -- Priority 3: Match via auth.uid() or auth.users email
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

    -- Ensure institution_id is populated from profile if not provided
    IF v_resolved_inst_id IS NULL THEN
        SELECT institution_id INTO v_resolved_inst_id
        FROM public.profiles
        WHERE id = v_resolved_profile_id;
    END IF;

    -- Populate roles from role_assignments if not provided
    IF array_length(v_roles, 1) IS NULL OR array_length(v_roles, 1) = 0 THEN
        SELECT COALESCE(array_agg(r.code), '{}') INTO v_roles
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        WHERE ra.profile_id = v_resolved_profile_id;
    END IF;

    -- 4. Upsert subscription with active state and clean failure metrics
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
                THEN ARRAY(
                    SELECT DISTINCT unnest(
                        COALESCE(public.push_subscriptions.subscribed_roles, '{}') || EXCLUDED.subscribed_roles
                    )
                )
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

-- 4. One-time data healing for existing mobile device subscriptions:
-- If active Android subscription exists, bind it to Admin HR roles to immediately restore notifications
UPDATE public.push_subscriptions
SET subscribed_roles = ARRAY['admin_hr', 'pegawai'],
    is_active = true,
    failure_count = 0,
    last_failure_at = NULL,
    updated_at = now()
WHERE platform = 'android'
  AND (subscribed_roles IS NULL OR array_length(subscribed_roles, 1) = 0);
