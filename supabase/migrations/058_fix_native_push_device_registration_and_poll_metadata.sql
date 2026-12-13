-- ==============================================================================
-- Migration: 058_fix_native_push_device_registration_and_poll_metadata.sql
-- Description:
--   Deep Root-Cause Fix for Android 16 (API 36) Background Push Notifications:
--   1. Fixes public.register_native_push_device() bug introduced in Migration 039
--      where active global profiles (Super Admin / Pembina Yayasan with
--      profiles.institution_id IS NULL) were falsely rejected with PROFILE_INACTIVE
--      because it checked `IF v_inst_id IS NULL` instead of `IF NOT FOUND`.
--      Also allows authenticated callers to bind their own active sibling profile
--      (same employee_id or email) while strictly blocking cross-user spoofing.
--   2. Enhances public.poll_native_push_notifications() to return `event_type`
--      and `deduplication_key` in both `public.notifications` and
--      `shared_notifications_v1` branches so Tier-2/3A native Android polls
--      resolve exact custom ringtones (leave stage 1-4, announcement, general).
--   3. Aligns public.is_notification_visible_to_caller() with canonical
--      public.current_profile_id() resolution so alias accounts receive
--      Realtime and REST notifications consistently.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================

-- 1. Fix register_native_push_device() for active profiles with NULL institution_id (Super Admin / Pembina)
CREATE OR REPLACE FUNCTION public.register_native_push_device(
    p_device_label TEXT DEFAULT NULL,
    p_profile_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_caller_profile_id UUID := public.current_profile_id();
    v_caller_emp_id UUID := NULL;
    v_caller_email TEXT := NULL;
    v_profile_id UUID := NULL;
    v_inst_id UUID := NULL;
    v_is_same_person BOOLEAN := FALSE;
    v_token TEXT;
    v_hash TEXT;
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL OR v_caller_profile_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mendaftarkan perangkat Android.';
        END IF;

        IF p_profile_id IS NOT NULL AND p_profile_id IS DISTINCT FROM v_caller_profile_id THEN
            -- Allow active canonical sibling profile belonging to the exact same person
            -- (same employee_id or same email), while strictly blocking any other user's profile.
            SELECT p.employee_id, lower(trim(COALESCE(p.email, '')))
            INTO v_caller_emp_id, v_caller_email
            FROM public.profiles p
            WHERE p.id = v_caller_profile_id
            LIMIT 1;

            SELECT EXISTS (
                SELECT 1
                FROM public.profiles target
                WHERE target.id = p_profile_id
                  AND target.status = 'active'
                  AND (
                      target.auth_user_id = auth.uid()
                      OR (v_caller_emp_id IS NOT NULL AND target.employee_id = v_caller_emp_id)
                      OR (v_caller_email IS NOT NULL AND v_caller_email <> '' AND lower(trim(COALESCE(target.email, ''))) = v_caller_email)
                  )
            ) INTO v_is_same_person;

            IF NOT v_is_same_person THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Tidak dapat mendaftarkan perangkat atas nama profil lain.';
            END IF;

            v_profile_id := p_profile_id;
        ELSE
            v_profile_id := v_caller_profile_id;
        END IF;
    ELSE
        v_profile_id := COALESCE(p_profile_id, v_caller_profile_id);
    END IF;

    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil tidak ditemukan.';
    END IF;

    -- Verify row existence & active status using FOUND (NOT `v_inst_id IS NULL`,
    -- because Super Admin & Pembina Yayasan legitimately have institution_id = NULL).
    SELECT p.institution_id
    INTO v_inst_id
    FROM public.profiles p
    WHERE p.id = v_profile_id
      AND p.status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROFILE_INACTIVE: Akun pengguna tidak aktif.';
    END IF;

    -- Cap active devices per profile (keep latest 4 + this new device = max 5)
    UPDATE public.native_push_devices d
    SET is_active = false,
        revoked_at = now()
    WHERE d.id IN (
        SELECT id
        FROM public.native_push_devices
        WHERE profile_id = v_profile_id
          AND is_active = true
        ORDER BY created_at DESC
        OFFSET 4
    );

    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

    INSERT INTO public.native_push_devices (profile_id, institution_id, token_hash, device_label)
    VALUES (
        v_profile_id,
        v_inst_id,
        v_hash,
        left(COALESCE(NULLIF(trim(p_device_label), ''), 'android-apk'), 120)
    );

    RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_native_push_device(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_native_push_device(TEXT, UUID) TO authenticated, service_role;

-- 2. Include event_type & deduplication_key in poll_native_push_notifications()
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
            -- Throttle last_seen_at writes to at most once every 15 minutes to reduce WAL writes & Log Ingestion
            UPDATE public.native_push_devices
            SET last_seen_at = now()
            WHERE id = v_device_id
              AND (last_seen_at IS NULL OR last_seen_at < now() - INTERVAL '15 minutes');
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
                'event_type', COALESCE(n.event_type, ''),
                'deduplication_key', COALESCE(n.deduplication_key, ''),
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
                'event_type', COALESCE(s.elem->>'event_type', ''),
                'deduplication_key', COALESCE(s.elem->>'deduplication_key', ''),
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

-- 3. Align is_notification_visible_to_caller() with canonical current_profile_id()
CREATE OR REPLACE FUNCTION public.is_notification_visible_to_caller(
    p_recipient_id UUID,
    p_employee_id UUID,
    p_target_id TEXT,
    p_target_scope TEXT,
    p_target_role TEXT,
    p_institution_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_profile_id UUID;
    v_employee_id UUID;
    v_profile_email TEXT;
    v_emp_seq INTEGER;
    v_employee_code TEXT;
    v_scope TEXT := COALESCE(NULLIF(lower(trim(p_target_scope)), ''), 'user');
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN TRUE;
    END IF;

    v_profile_id := public.current_profile_id();
    IF v_profile_id IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT p.employee_id, p.email
    INTO v_employee_id, v_profile_email
    FROM public.profiles p
    WHERE p.id = v_profile_id
      AND p.status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_employee_id IS NULL AND v_profile_email IS NOT NULL AND trim(v_profile_email) <> '' THEN
        SELECT e.id, e.employee_code
        INTO v_employee_id, v_employee_code
        FROM public.employees e
        WHERE lower(trim(e.email)) = lower(trim(v_profile_email))
        LIMIT 1;
    ELSIF v_employee_id IS NOT NULL THEN
        SELECT e.employee_code INTO v_employee_code
        FROM public.employees e
        WHERE e.id = v_employee_id
        LIMIT 1;
    END IF;

    IF v_employee_id IS NOT NULL THEN
        v_emp_seq := public.extract_employee_seq_number(v_employee_id::TEXT);
    END IF;

    IF p_recipient_id IS NOT NULL AND (
        p_recipient_id = v_profile_id
        OR (v_employee_id IS NOT NULL AND p_recipient_id = v_employee_id)
    ) THEN
        RETURN TRUE;
    END IF;

    IF p_employee_id IS NOT NULL AND v_employee_id IS NOT NULL AND (
        p_employee_id = v_employee_id
        OR (
            v_emp_seq IS NOT NULL
            AND public.extract_employee_seq_number(p_employee_id::TEXT) = v_emp_seq
        )
    ) THEN
        RETURN TRUE;
    END IF;

    IF p_target_id IS NOT NULL AND trim(p_target_id) <> '' THEN
        IF p_target_id = v_profile_id::TEXT
           OR (v_employee_id IS NOT NULL AND lower(trim(p_target_id)) = lower(v_employee_id::TEXT))
           OR (v_employee_code IS NOT NULL AND lower(trim(p_target_id)) = lower(v_employee_code))
           OR (
               v_emp_seq IS NOT NULL
               AND public.extract_employee_seq_number(p_target_id) = v_emp_seq
           ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    IF p_target_role IS NOT NULL AND trim(p_target_role) <> '' AND public.has_role(trim(p_target_role), p_institution_id) THEN
        RETURN TRUE;
    END IF;

    IF v_scope IN ('all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position')
       AND (
           p_institution_id IS NULL
           OR p_institution_id IN (SELECT public.current_user_institution_ids())
       ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.is_notification_visible_to_caller(UUID, UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_notification_visible_to_caller(UUID, UUID, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role;
