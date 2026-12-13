-- Migration 062: Push Notification Deep Sleep, 24h Doze Unread Recovery, and Cross-Branch HR Visibility
-- Date: 2026-11-30
-- Purpose:
--   1. Expand poll_native_push_notifications unread delivery window from 60 minutes to 24 hours so
--      notifications created while a device is offline or in prolonged overnight Doze are never silently dropped.
--   2. Align cross-branch role visibility for global/HR roles (super_admin, pembina_yayasan, admin_hr)
--      across both poll_native_push_notifications and is_notification_visible_to_caller.
--   Preserves all Migration 058/059 security guarantees (units join for division_id, no shared_notifications_v1,
--   read receipt exclusion, 15-minute last_seen_at throttle, and strict caller authentication).

CREATE OR REPLACE FUNCTION public.poll_native_push_notifications(
    p_device_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_token_clean TEXT := lower(trim(COALESCE(p_device_token, '')));
    v_token_hash TEXT;
    v_device_id UUID := NULL;
    v_profile_id UUID := NULL;
    v_profile RECORD;
    v_roles TEXT[] := ARRAY['pegawai']::TEXT[];
    v_db_roles TEXT[];
    v_emp_id UUID := NULL;
    v_emp_code TEXT := NULL;
    v_emp_seq INTEGER := NULL;
    v_emp_div_ids TEXT[] := ARRAY[]::TEXT[];
    v_emp_unit_ids TEXT[] := ARRAY[]::TEXT[];
    v_emp_pos_ids TEXT[] := ARRAY[]::TEXT[];
    v_items JSONB := '[]'::jsonb;
BEGIN
    IF v_token_clean <> '' THEN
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

        SELECT
            COALESCE(ARRAY_AGG(DISTINCT lower(u.division_id::TEXT)) FILTER (WHERE u.division_id IS NOT NULL), ARRAY[]::TEXT[]),
            COALESCE(ARRAY_AGG(DISTINCT lower(ea.unit_id::TEXT)) FILTER (WHERE ea.unit_id IS NOT NULL), ARRAY[]::TEXT[]),
            COALESCE(ARRAY_AGG(DISTINCT lower(ea.position_id::TEXT)) FILTER (WHERE ea.position_id IS NOT NULL), ARRAY[]::TEXT[])
        INTO v_emp_div_ids, v_emp_unit_ids, v_emp_pos_ids
        FROM public.employee_assignments ea
        LEFT JOIN public.units u ON u.id = ea.unit_id
        WHERE ea.employee_id = v_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE);

        -- Also include HR-managed __primary_assignment metadata when present on employees.family_members
        SELECT
            CASE
                WHEN NULLIF(trim(COALESCE(e.family_members->'__primary_assignment'->>'division_id', '')), '') IS NOT NULL
                    THEN ARRAY(SELECT DISTINCT unnest(v_emp_div_ids || ARRAY[lower(trim(e.family_members->'__primary_assignment'->>'division_id'))]))
                ELSE v_emp_div_ids
            END,
            CASE
                WHEN NULLIF(trim(COALESCE(e.family_members->'__primary_assignment'->>'unit_id', '')), '') IS NOT NULL
                    THEN ARRAY(SELECT DISTINCT unnest(v_emp_unit_ids || ARRAY[lower(trim(e.family_members->'__primary_assignment'->>'unit_id'))]))
                ELSE v_emp_unit_ids
            END,
            CASE
                WHEN NULLIF(trim(COALESCE(e.family_members->'__primary_assignment'->>'position_id', '')), '') IS NOT NULL
                    THEN ARRAY(SELECT DISTINCT unnest(v_emp_pos_ids || ARRAY[lower(trim(e.family_members->'__primary_assignment'->>'position_id'))]))
                ELSE v_emp_pos_ids
            END
        INTO v_emp_div_ids, v_emp_unit_ids, v_emp_pos_ids
        FROM public.employees e
        WHERE e.id = v_emp_id
        LIMIT 1;
    END IF;

    WITH matched_rows AS (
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
          AND n.created_at >= now() - INTERVAL '24 hours'
          AND (
              n.recipient_id = v_profile.id
              OR (v_emp_id IS NOT NULL AND (
                  n.recipient_id = v_emp_id
                  OR n.employee_id = v_emp_id
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.employee_id::TEXT) = v_emp_seq)
              ))
              OR (n.target_id IS NOT NULL AND COALESCE(lower(trim(n.target_scope)), 'user') IN ('user', 'personal') AND (
                  n.target_id = v_profile.id::TEXT
                  OR (v_emp_id IS NOT NULL AND lower(trim(n.target_id)) = lower(v_emp_id::TEXT))
                  OR (v_emp_code IS NOT NULL AND lower(trim(n.target_id)) = lower(v_emp_code))
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.target_id) = v_emp_seq)
              ))
              OR (
                  n.target_role IS NOT NULL
                  AND lower(trim(n.target_role)) = ANY(v_roles)
                  AND (
                      lower(trim(n.target_role)) IN ('super_admin', 'pembina_yayasan', 'admin_hr')
                      OR n.institution_id IS NULL
                      OR v_profile.institution_id IS NULL
                      OR n.institution_id = v_profile.institution_id
                  )
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') IN ('all', 'broadcast', 'yayasan', 'institution')
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') = 'division'
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
                  AND (
                      'super_admin' = ANY(v_roles)
                      OR 'pembina_yayasan' = ANY(v_roles)
                      OR (n.target_id IS NOT NULL AND lower(trim(n.target_id)) = ANY(v_emp_div_ids))
                  )
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') = 'unit'
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
                  AND (
                      'super_admin' = ANY(v_roles)
                      OR 'pembina_yayasan' = ANY(v_roles)
                      OR (n.target_id IS NOT NULL AND lower(trim(n.target_id)) = ANY(v_emp_unit_ids))
                  )
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') = 'position'
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
                  AND (
                      'super_admin' = ANY(v_roles)
                      OR 'pembina_yayasan' = ANY(v_roles)
                      OR (n.target_id IS NOT NULL AND lower(trim(n.target_id)) = ANY(v_emp_pos_ids))
                  )
              )
          )
        ORDER BY n.created_at DESC
        LIMIT 50
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM matched_rows;

    RETURN jsonb_build_object(
        'ok', true,
        'server_time', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'notifications', COALESCE(v_items, '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.poll_native_push_notifications(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_native_push_notifications(TEXT) TO anon, authenticated, service_role;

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

    IF p_target_role IS NOT NULL AND trim(p_target_role) <> '' AND (
        public.has_role(trim(p_target_role), p_institution_id)
        OR (
            lower(trim(p_target_role)) IN ('super_admin', 'pembina_yayasan', 'admin_hr')
            AND public.has_role(trim(p_target_role), NULL)
        )
    ) THEN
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
