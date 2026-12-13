-- ==============================================================================
-- Migration: 043_push_notification_realtime_and_background_reliability.sql
-- Description:
--   Perbaikan mendalam & komprehensif untuk pengiriman Push Notification Desktop
--   maupun Mobile (PWA & Android APK saat aplikasi ditutup / layar tertidur):
--   1. Helper `extract_employee_seq_number()` dan `is_notification_visible_to_caller()`
--      untuk mencocokkan target notifikasi lintas format ID (`profile_id`, `employee_id`,
--      `emp-XXX`, `employee_code`), role (`target_role`), dan seluruh scope pengumuman
--      (`broadcast`, `yayasan`, `institution`, `division`, `unit`, `position`, `all`).
--   2. Pembaruan RLS SELECT/UPDATE/INSERT pada `public.notifications` dan trigger
--      `trg_enrich_notification_recipient` agar notifikasi persetujuan Izin/Cuti
--      dan pengumuman langsung masuk lewat Supabase Realtime dan mengisi `recipient_id`
--      / `employee_id` kanonik tanpa error FK 23503.
--   3. RPC `poll_native_push_notifications()` sebagai mekanisme polling langsung
--      per-perangkat (fallback Tier-2/Tier-3 Android Service saat Edge Function sleep
--      atau mode Doze) yang diautentikasi hash token `native_push_devices` atau JWT.
--   4. Pembukaan akses baca & sinkronisasi terkontrol pada 3 shared workflow keys
--      (`shared_notifications_v1`, `shared_permission_requests_v1`,
--      `shared_leave_requests_v1`) di `public.app_master_configs` untuk pengguna
--      terotentikasi berstatus aktif tanpa melemahkan kunci master/telemetri lainnya.
-- Idempotent: aman dijalankan berulang kali di Supabase SQL Editor.
-- ==============================================================================

-- 1. Extract canonical numeric employee sequence from emp-XXX or deterministic UUIDs
CREATE OR REPLACE FUNCTION public.extract_employee_seq_number(p_raw TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_trim TEXT;
    v_digits TEXT;
    v_seq INTEGER;
BEGIN
    IF p_raw IS NULL THEN
        RETURN NULL;
    END IF;

    v_trim := trim(p_raw);
    IF v_trim = '' THEN
        RETURN NULL;
    END IF;

    v_digits := substring(v_trim FROM '(?i)^emp[-_]?(\d+)$');
    IF v_digits IS NULL THEN
        v_digits := substring(v_trim FROM '(?i)^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$');
    END IF;

    IF v_digits IS NULL THEN
        RETURN NULL;
    END IF;

    v_seq := v_digits::INTEGER;
    IF v_seq BETWEEN 1 AND 9999 THEN
        RETURN v_seq;
    END IF;

    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.extract_employee_seq_number(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extract_employee_seq_number(TEXT) TO authenticated, service_role;

-- 2. Unified non-recursive visibility helper for SELECT/UPDATE RLS and Realtime events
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

    SELECT p.id, p.employee_id
    INTO v_profile_id, v_employee_id
    FROM public.profiles p
    WHERE p.auth_user_id = auth.uid()
      AND p.status = 'active'
    LIMIT 1;

    IF v_profile_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF v_employee_id IS NOT NULL THEN
        v_emp_seq := public.extract_employee_seq_number(v_employee_id::TEXT);
        SELECT e.employee_code INTO v_employee_code
        FROM public.employees e
        WHERE e.id = v_employee_id
        LIMIT 1;
    END IF;

    -- Direct recipient_id match (profile UUID or employee UUID)
    IF p_recipient_id IS NOT NULL AND (
        p_recipient_id = v_profile_id
        OR (v_employee_id IS NOT NULL AND p_recipient_id = v_employee_id)
    ) THEN
        RETURN TRUE;
    END IF;

    -- Employee ID or sequence match
    IF p_employee_id IS NOT NULL AND v_employee_id IS NOT NULL AND (
        p_employee_id = v_employee_id
        OR (
            v_emp_seq IS NOT NULL
            AND public.extract_employee_seq_number(p_employee_id::TEXT) = v_emp_seq
        )
    ) THEN
        RETURN TRUE;
    END IF;

    -- Fallback target_id match across profile UUID, employee UUID, employee_code, or sequence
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

    -- Role-targeted notifications (branch-scoped via has_role)
    IF p_target_role IS NOT NULL AND trim(p_target_role) <> '' AND public.has_role(trim(p_target_role), p_institution_id) THEN
        RETURN TRUE;
    END IF;

    -- Broadcast / Announcement scopes (further narrowed on client by division/unit/position)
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

-- 3. Auto-enrich notification recipient_id / employee_id before insert to prevent FK errors & missing profile links
CREATE OR REPLACE FUNCTION public.trg_enrich_notification_recipient()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_target_trim TEXT;
    v_seq INTEGER;
    v_resolved_emp_id UUID;
    v_resolved_profile_id UUID;
    v_resolved_inst_id UUID;
    v_emp_exists BOOLEAN;
    v_profile_exists BOOLEAN;
BEGIN
    v_target_trim := NULLIF(trim(COALESCE(NEW.target_id, '')), '');

    -- Resolve missing employee_id from target_id (UUID, employee_code, or sequence)
    IF NEW.employee_id IS NULL AND v_target_trim IS NOT NULL THEN
        IF v_target_trim ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            SELECT e.id INTO v_resolved_emp_id
            FROM public.employees e
            WHERE e.id = v_target_trim::UUID
            LIMIT 1;
        END IF;

        IF v_resolved_emp_id IS NULL THEN
            SELECT e.id INTO v_resolved_emp_id
            FROM public.employees e
            WHERE lower(e.employee_code) = lower(v_target_trim)
            LIMIT 1;
        END IF;

        IF v_resolved_emp_id IS NULL THEN
            v_seq := public.extract_employee_seq_number(v_target_trim);
            IF v_seq IS NOT NULL THEN
                SELECT e.id INTO v_resolved_emp_id
                FROM public.employees e
                WHERE public.extract_employee_seq_number(e.id::TEXT) = v_seq
                LIMIT 1;
            END IF;
        END IF;

        IF v_resolved_emp_id IS NOT NULL THEN
            NEW.employee_id := v_resolved_emp_id;
        END IF;
    END IF;

    -- Validate employee_id FK existence; preserve target_id when non-existent in employees
    IF NEW.employee_id IS NOT NULL THEN
        SELECT EXISTS (SELECT 1 FROM public.employees e WHERE e.id = NEW.employee_id)
        INTO v_emp_exists;

        IF NOT v_emp_exists THEN
            v_seq := public.extract_employee_seq_number(NEW.employee_id::TEXT);
            v_resolved_emp_id := NULL;
            IF v_seq IS NOT NULL THEN
                SELECT e.id INTO v_resolved_emp_id
                FROM public.employees e
                WHERE public.extract_employee_seq_number(e.id::TEXT) = v_seq
                LIMIT 1;
            END IF;

            IF v_resolved_emp_id IS NOT NULL THEN
                NEW.target_id := COALESCE(v_target_trim, NEW.employee_id::TEXT);
                NEW.employee_id := v_resolved_emp_id;
            ELSE
                NEW.target_id := COALESCE(v_target_trim, NEW.employee_id::TEXT);
                NEW.employee_id := NULL;
            END IF;
        END IF;
    END IF;

    -- Validate recipient_id FK against profiles; swap into employee_id if an employee UUID was placed in recipient_id
    IF NEW.recipient_id IS NOT NULL THEN
        SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.recipient_id)
        INTO v_profile_exists;

        IF NOT v_profile_exists THEN
            SELECT e.id INTO v_resolved_emp_id
            FROM public.employees e
            WHERE e.id = NEW.recipient_id
            LIMIT 1;

            IF v_resolved_emp_id IS NOT NULL THEN
                NEW.employee_id := COALESCE(NEW.employee_id, v_resolved_emp_id);
                NEW.target_id := COALESCE(NULLIF(trim(COALESCE(NEW.target_id, '')), ''), NEW.recipient_id::TEXT);
                NEW.recipient_id := NULL;
            ELSE
                -- Also check sequence mapping if synthetic UUID matches an existing employee
                v_seq := public.extract_employee_seq_number(NEW.recipient_id::TEXT);
                IF v_seq IS NOT NULL THEN
                    SELECT e.id INTO v_resolved_emp_id
                    FROM public.employees e
                    WHERE public.extract_employee_seq_number(e.id::TEXT) = v_seq
                    LIMIT 1;
                    IF v_resolved_emp_id IS NOT NULL THEN
                        NEW.employee_id := COALESCE(NEW.employee_id, v_resolved_emp_id);
                    END IF;
                END IF;
                NEW.target_id := COALESCE(NULLIF(trim(COALESCE(NEW.target_id, '')), ''), NEW.recipient_id::TEXT);
                NEW.recipient_id := NULL;
            END IF;
        END IF;
    END IF;

    -- Resolve canonical active profile_id for recipient_id & fallback institution_id from employee_id
    IF NEW.recipient_id IS NULL AND NEW.employee_id IS NOT NULL THEN
        SELECT p.id, p.institution_id
        INTO v_resolved_profile_id, v_resolved_inst_id
        FROM public.profiles p
        WHERE p.employee_id = NEW.employee_id
          AND p.status = 'active'
        ORDER BY p.updated_at DESC NULLS LAST
        LIMIT 1;

        IF v_resolved_profile_id IS NULL THEN
            SELECT p.id, p.institution_id
            INTO v_resolved_profile_id, v_resolved_inst_id
            FROM public.employees e
            JOIN public.profiles p ON lower(p.email) = lower(e.email)
            WHERE e.id = NEW.employee_id
              AND e.email IS NOT NULL
              AND p.status = 'active'
            ORDER BY p.updated_at DESC NULLS LAST
            LIMIT 1;
        END IF;

        IF v_resolved_profile_id IS NOT NULL THEN
            NEW.recipient_id := v_resolved_profile_id;
        END IF;
        IF NEW.institution_id IS NULL AND v_resolved_inst_id IS NOT NULL THEN
            NEW.institution_id := v_resolved_inst_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enrich_notification_recipient ON public.notifications;
CREATE TRIGGER trg_enrich_notification_recipient
    BEFORE INSERT ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_enrich_notification_recipient();

-- 4. Refresh notifications RLS policies to allow realtime delivery for all workflow scopes & approvals
DROP POLICY IF EXISTS "Users view relevant notifications" ON public.notifications;
CREATE POLICY "Users view relevant notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        public.is_notification_visible_to_caller(
            recipient_id,
            employee_id,
            target_id,
            target_scope,
            target_role,
            institution_id
        )
    );

DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;
CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        public.is_notification_visible_to_caller(
            recipient_id,
            employee_id,
            target_id,
            target_scope,
            target_role,
            institution_id
        )
    )
    WITH CHECK (
        public.is_notification_visible_to_caller(
            recipient_id,
            employee_id,
            target_id,
            target_scope,
            target_role,
            institution_id
        )
    );

DROP POLICY IF EXISTS "notifications_insert_hardened" ON public.notifications;
CREATE POLICY "notifications_insert_hardened"
    ON public.notifications FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
        )
        AND (action_url IS NULL OR (action_url LIKE '/%' AND action_url NOT LIKE '//%'))
        AND (
            public.is_super_admin()
            OR institution_id IS NULL
            OR institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

-- Ensure notifications table remains in supabase_realtime publication with full row identity
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'notifications'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- 5. Direct Native Android Push Poll RPC (Tier-2 / Tier-3 Doze-resilient endpoint)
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
    v_emp_code TEXT;
    v_emp_seq INTEGER;
    v_roles TEXT[] := ARRAY['pegawai'];
    v_db_roles TEXT[];
    v_items JSONB := '[]'::jsonb;
BEGIN
    -- Priority 1: Validate cryptographic 64-char hex device poll token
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

    -- Priority 2: Authenticated user JWT fallback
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

    IF v_profile.employee_id IS NOT NULL THEN
        v_emp_seq := public.extract_employee_seq_number(v_profile.employee_id::TEXT);
        SELECT e.employee_code INTO v_emp_code
        FROM public.employees e
        WHERE e.id = v_profile.employee_id
        LIMIT 1;
    END IF;

    SELECT COALESCE(jsonb_agg(sub.item ORDER BY sub.created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT
            n.created_at,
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
          AND n.created_at >= now() - INTERVAL '60 minutes'
          AND (
              n.recipient_id = v_profile.id
              OR (v_profile.employee_id IS NOT NULL AND (
                  n.recipient_id = v_profile.employee_id
                  OR n.employee_id = v_profile.employee_id
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.employee_id::TEXT) = v_emp_seq)
              ))
              OR (n.target_id IS NOT NULL AND (
                  n.target_id = v_profile.id::TEXT
                  OR (v_profile.employee_id IS NOT NULL AND lower(trim(n.target_id)) = lower(v_profile.employee_id::TEXT))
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
        ORDER BY n.created_at DESC
        LIMIT 50
    ) AS sub;

    RETURN jsonb_build_object(
        'ok', true,
        'server_time', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'notifications', COALESCE(v_items, '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.poll_native_push_notifications(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_native_push_notifications(TEXT) TO anon, authenticated, service_role;

-- 6. Controlled shared workflow key access in public.app_master_configs for active authenticated users
DROP POLICY IF EXISTS "app_master_configs_select_authenticated" ON public.app_master_configs;
CREATE POLICY "app_master_configs_select_authenticated"
    ON public.app_master_configs FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
            )
            AND (
                key IN (
                    'shared_notifications_v1',
                    'shared_permission_requests_v1',
                    'shared_leave_requests_v1'
                )
                OR (
                    key NOT LIKE 'shared_%'
                    AND key <> 'native_push_poll_telemetry_v1'
                    AND key NOT ILIKE '%secret%'
                    AND key NOT ILIKE '%token%'
                )
            )
        )
    );

CREATE OR REPLACE FUNCTION public.set_app_master_config(
    p_key TEXT,
    p_value JSONB,
    p_description TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_profile_id UUID;
    v_has_active_profile BOOLEAN := FALSE;
    v_is_workflow_shared_key BOOLEAN := FALSE;
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengubah konfigurasi sistem.';
        END IF;

        IF p_key = 'native_push_poll_telemetry_v1' THEN
            RAISE EXCEPTION 'FORBIDDEN_KEY: Kunci telemetri sistem hanya dikelola server.';
        END IF;

        v_is_workflow_shared_key := p_key IN (
            'shared_notifications_v1',
            'shared_permission_requests_v1',
            'shared_leave_requests_v1'
        );

        IF NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
            SELECT EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
            ) INTO v_has_active_profile;

            IF NOT (v_is_workflow_shared_key AND v_has_active_profile) THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi master.';
            END IF;
        END IF;
    END IF;

    v_actor_profile_id := public.current_profile_id();

    INSERT INTO public.app_master_configs (key, value, description, updated_by, updated_at)
    VALUES (p_key, p_value, p_description, v_actor_profile_id, now())
    ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        description = COALESCE(EXCLUDED.description, public.app_master_configs.description),
        updated_by = COALESCE(v_actor_profile_id, public.app_master_configs.updated_by),
        updated_at = now();

    RETURN jsonb_build_object('success', true, 'key', p_key);
END;
$$;

REVOKE ALL ON FUNCTION public.set_app_master_config(TEXT, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_app_master_config(TEXT, JSONB, TEXT) TO authenticated, service_role;
