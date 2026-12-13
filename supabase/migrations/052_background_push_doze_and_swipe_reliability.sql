-- ==============================================================================
-- Migration: 052_background_push_doze_and_swipe_reliability.sql
-- Description:
--   Hardens server-side profile resolution and background push notification polling
--   for closed/swiped Android APK & Doze-sleeping mobile devices:
--   1. public.current_profile_id() prefers active canonical profiles and resolves
--      via employee_id / email when an alias auth user is linked to another row.
--   2. public.poll_native_push_notifications() resolves employee_id via email when
--      profiles.employee_id is NULL and merges unread notifications from both
--      public.notifications and shared_notifications_v1 while honoring per-user
--      public.notification_read_receipts.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================

-- 1. Canonical active profile resolver for RLS and push subscription RPCs
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile_id UUID := NULL;
    v_alias_emp_id UUID := NULL;
    v_alias_email TEXT := NULL;
BEGIN
    IF v_uid IS NULL THEN
        RETURN NULL;
    END IF;

    -- Priority 1: Active profile directly linked to caller's auth.uid()
    SELECT p.id
    INTO v_profile_id
    FROM public.profiles p
    WHERE p.auth_user_id = v_uid
      AND p.status = 'active'
    ORDER BY (p.employee_id IS NOT NULL) DESC, p.updated_at DESC NULLS LAST
    LIMIT 1;

    IF v_profile_id IS NOT NULL THEN
        RETURN v_profile_id;
    END IF;

    -- Priority 2: If linked row is an inactive alias, resolve active canonical sibling profile
    -- sharing the same employee_id or email
    SELECT p.employee_id, lower(trim(COALESCE(p.email, '')))
    INTO v_alias_emp_id, v_alias_email
    FROM public.profiles p
    WHERE p.auth_user_id = v_uid
    ORDER BY p.updated_at DESC NULLS LAST
    LIMIT 1;

    IF v_alias_emp_id IS NOT NULL THEN
        SELECT p.id
        INTO v_profile_id
        FROM public.profiles p
        WHERE p.employee_id = v_alias_emp_id
          AND p.status = 'active'
        ORDER BY p.updated_at DESC NULLS LAST
        LIMIT 1;

        IF v_profile_id IS NOT NULL THEN
            RETURN v_profile_id;
        END IF;
    END IF;

    IF v_alias_email IS NOT NULL AND v_alias_email <> '' THEN
        SELECT p.id
        INTO v_profile_id
        FROM public.profiles p
        WHERE lower(trim(p.email)) = v_alias_email
          AND p.status = 'active'
        ORDER BY p.updated_at DESC NULLS LAST
        LIMIT 1;

        IF v_profile_id IS NOT NULL THEN
            RETURN v_profile_id;
        END IF;
    END IF;

    -- Priority 3: Fallback to any matching auth_user_id row for backward compatibility
    SELECT p.id
    INTO v_profile_id
    FROM public.profiles p
    WHERE p.auth_user_id = v_uid
    ORDER BY p.updated_at DESC NULLS LAST
    LIMIT 1;

    RETURN v_profile_id;
END;
$$;

-- 2. Resilient poll_native_push_notifications merging DB table + shared_notifications_v1
CREATE OR REPLACE FUNCTION public.poll_native_push_notifications(
    p_device_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_profile_id UUID := NULL;
    v_device_id UUID := NULL;
    v_token_clean TEXT := NULLIF(lower(trim(COALESCE(p_device_token, ''))), '');
    v_token_hash TEXT;
    v_profile RECORD;
    v_emp_id UUID := NULL;
    v_emp_code TEXT := NULL;
    v_emp_seq INTEGER := NULL;
    v_roles TEXT[] := ARRAY['pegawai'];
    v_db_roles TEXT[];
    v_shared_raw JSONB := '[]'::jsonb;
    v_items JSONB := '[]'::jsonb;
BEGIN
    IF v_token_clean IS NOT NULL THEN
        IF v_token_clean !~ '^[0-9a-f]{64}$' THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_device_token');
        END IF;

        v_token_hash := encode(extensions.digest(v_token_clean, 'sha256'), 'hex');
        SELECT d.id, d.profile_id
        INTO v_device_id, v_profile_id
        FROM public.native_push_devices d
        WHERE d.token_hash = v_token_hash
          AND d.is_active = true
        LIMIT 1;

        IF v_device_id IS NOT NULL THEN
            UPDATE public.native_push_devices
            SET last_seen_at = now()
            WHERE id = v_device_id;
        END IF;
    END IF;

    IF v_profile_id IS NULL AND auth.uid() IS NOT NULL THEN
        v_profile_id := public.current_profile_id();
    END IF;

    IF v_profile_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
    END IF;

    SELECT p.id, p.employee_id, p.institution_id, p.email, p.status
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_profile_id
      AND p.status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'profile_inactive');
    END IF;

    SELECT COALESCE(ARRAY_AGG(DISTINCT lower(r.code)), ARRAY[]::TEXT[])
    INTO v_db_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = v_profile.id;

    IF v_db_roles IS NOT NULL AND array_length(v_db_roles, 1) > 0 THEN
        v_roles := ARRAY(SELECT DISTINCT unnest(ARRAY['pegawai'] || v_db_roles));
    END IF;

    v_emp_id := v_profile.employee_id;
    IF v_emp_id IS NOT NULL THEN
        SELECT e.employee_code INTO v_emp_code
        FROM public.employees e
        WHERE e.id = v_emp_id
        LIMIT 1;
    ELSIF v_profile.email IS NOT NULL AND trim(v_profile.email) <> '' THEN
        SELECT e.id, e.employee_code
        INTO v_emp_id, v_emp_code
        FROM public.employees e
        WHERE lower(trim(e.email)) = lower(trim(v_profile.email))
        LIMIT 1;
    END IF;

    IF v_emp_id IS NOT NULL THEN
        v_emp_seq := public.extract_employee_seq_number(v_emp_id::TEXT);
    END IF;

    SELECT amc.value
    INTO v_shared_raw
    FROM public.app_master_configs amc
    WHERE amc.key = 'shared_notifications_v1'
    LIMIT 1;

    IF v_shared_raw IS NULL OR jsonb_typeof(v_shared_raw) <> 'array' THEN
        v_shared_raw := '[]'::jsonb;
    END IF;

    WITH combined_rows AS (
        SELECT
            n.id::TEXT AS notif_id,
            n.created_at AS created_at,
            jsonb_build_object(
                'id', n.id,
                'title', COALESCE(NULLIF(trim(n.title), ''), 'Tibyan Employee Hub'),
                'body', COALESCE(NULLIF(trim(n.body), ''), 'Anda memiliki notifikasi baru'),
                'action_url', CASE
                    WHEN n.action_url IS NOT NULL AND n.action_url LIKE '/%' AND n.action_url NOT LIKE '//%' THEN n.action_url
                    ELSE '/'
                END,
                'priority', COALESCE(n.priority, 'high'),
                'created_at', n.created_at
            ) AS item
        FROM public.notifications n
        WHERE n.read_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM public.notification_read_receipts nrr
              WHERE nrr.notification_id = n.id::TEXT
                AND nrr.profile_id = v_profile.id
          )
          AND n.created_at >= now() - INTERVAL '60 minutes'
          AND (
              n.recipient_id = v_profile.id
              OR (v_emp_id IS NOT NULL AND (
                  n.recipient_id = v_emp_id
                  OR n.employee_id = v_emp_id
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.employee_id::TEXT) = v_emp_seq)
              ))
              OR (n.target_id IS NOT NULL AND (
                  n.target_id = v_profile.id::TEXT
                  OR (v_emp_id IS NOT NULL AND lower(trim(n.target_id)) = lower(v_emp_id::TEXT))
                  OR (v_emp_code IS NOT NULL AND lower(trim(n.target_id)) = lower(v_emp_code))
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.target_id) = v_emp_seq)
              ))
              OR (
                  n.target_role IS NOT NULL
                  AND lower(trim(n.target_role)) = ANY(v_roles)
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') IN ('all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position')
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
              )
          )

        UNION ALL

        SELECT
            s.elem->>'id' AS notif_id,
            (s.elem->>'created_at')::TIMESTAMPTZ AS created_at,
            jsonb_build_object(
                'id', s.elem->>'id',
                'title', COALESCE(NULLIF(trim(COALESCE(s.elem->>'title', '')), ''), 'Tibyan Employee Hub'),
                'body', COALESCE(NULLIF(trim(COALESCE(s.elem->>'body', '')), ''), 'Anda memiliki notifikasi baru'),
                'action_url', CASE
                    WHEN COALESCE(s.elem->>'action_url', '') LIKE '/%'
                     AND COALESCE(s.elem->>'action_url', '') NOT LIKE '//%'
                    THEN s.elem->>'action_url'
                    ELSE '/'
                END,
                'priority', COALESCE(NULLIF(trim(COALESCE(s.elem->>'priority', '')), ''), 'high'),
                'created_at', s.elem->>'created_at'
            ) AS item
        FROM jsonb_array_elements(v_shared_raw) AS s(elem)
        WHERE jsonb_typeof(s.elem) = 'object'
          AND NULLIF(trim(COALESCE(s.elem->>'id', '')), '') IS NOT NULL
          AND (s.elem->>'id') NOT LIKE 'a1000000-%'
          AND COALESCE(NULLIF(trim(COALESCE(s.elem->>'read_at', '')), ''), 'null') = 'null'
          AND COALESCE(s.elem->>'created_at', '') ~ '^\d{4}-\d{2}-\d{2}'
          AND (s.elem->>'created_at')::TIMESTAMPTZ >= now() - INTERVAL '60 minutes'
          AND NOT EXISTS (
              SELECT 1
              FROM public.notification_read_receipts nrr
              WHERE nrr.notification_id = s.elem->>'id'
                AND nrr.profile_id = v_profile.id
          )
          AND (
              lower(trim(COALESCE(s.elem->>'recipient_id', ''))) = lower(v_profile.id::TEXT)
              OR (v_emp_id IS NOT NULL AND (
                  lower(trim(COALESCE(s.elem->>'recipient_id', ''))) = lower(v_emp_id::TEXT)
                  OR lower(trim(COALESCE(s.elem->>'employee_id', ''))) = lower(v_emp_id::TEXT)
                  OR (v_emp_seq IS NOT NULL AND (
                      public.extract_employee_seq_number(s.elem->>'recipient_id') = v_emp_seq
                      OR public.extract_employee_seq_number(s.elem->>'employee_id') = v_emp_seq
                  ))
              ))
              OR (NULLIF(trim(COALESCE(s.elem->>'target_id', '')), '') IS NOT NULL AND (
                  lower(trim(s.elem->>'target_id')) = lower(v_profile.id::TEXT)
                  OR (v_emp_id IS NOT NULL AND lower(trim(s.elem->>'target_id')) = lower(v_emp_id::TEXT))
                  OR (v_emp_code IS NOT NULL AND lower(trim(s.elem->>'target_id')) = lower(v_emp_code))
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(s.elem->>'target_id') = v_emp_seq)
              ))
              OR (v_emp_code IS NOT NULL AND (
                  lower(trim(COALESCE(s.elem->>'recipient_id', ''))) = lower(v_emp_code)
                  OR lower(trim(COALESCE(s.elem->>'employee_id', ''))) = lower(v_emp_code)
              ))
              OR (
                  (
                      NULLIF(lower(trim(COALESCE(s.elem->>'target_role', ''))), '') = ANY(v_roles)
                      OR (
                          COALESCE(s.elem->>'recipient_id', '') LIKE 'role:%'
                          AND lower(trim(substring(s.elem->>'recipient_id' FROM 6))) = ANY(v_roles)
                      )
                  )
                  AND (
                      NULLIF(trim(COALESCE(s.elem->>'institution_id', '')), '') IS NULL
                      OR v_profile.institution_id IS NULL
                      OR lower(trim(s.elem->>'institution_id')) = lower(v_profile.institution_id::TEXT)
                  )
              )
              OR (
                  COALESCE(NULLIF(lower(trim(COALESCE(s.elem->>'target_scope', ''))), ''), 'user') NOT IN ('user', 'personal')
                  AND (
                      lower(trim(COALESCE(s.elem->>'recipient_id', ''))) IN ('broadcast-target', 'all')
                      OR lower(trim(COALESCE(s.elem->>'target_scope', ''))) IN ('all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position')
                  )
                  AND (
                      NULLIF(trim(COALESCE(s.elem->>'institution_id', '')), '') IS NULL
                      OR v_profile.institution_id IS NULL
                      OR lower(trim(s.elem->>'institution_id')) = lower(v_profile.institution_id::TEXT)
                  )
              )
          )
    ),
    deduped AS (
        SELECT DISTINCT ON (notif_id) notif_id, created_at, item
        FROM combined_rows
        ORDER BY notif_id, created_at DESC
    ),
    ordered AS (
        SELECT item, created_at
        FROM deduped
        ORDER BY created_at DESC
        LIMIT 50
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM ordered;

    RETURN jsonb_build_object(
        'ok', true,
        'server_time', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'notifications', COALESCE(v_items, '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.poll_native_push_notifications(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_native_push_notifications(TEXT) TO anon, authenticated, service_role;
