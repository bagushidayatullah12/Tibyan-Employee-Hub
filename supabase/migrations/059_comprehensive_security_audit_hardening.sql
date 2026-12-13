-- ==============================================================================
-- Migration: 059_comprehensive_security_audit_hardening.sql
-- Purpose:
--   Comprehensive defensive remediation closing all Critical, High, Medium, and
--   Low database/RLS/RPC security findings without degrading PWA Web Push,
--   Android 14-16 APK Push, or Supabase Egress / Log Ingestion quotas:
--     1. CRIT-01: Freeze identity columns (`employee_id`, `email`, `auth_user_id`,
--        `institution_id`, `status`, `full_name`) against self-mutation on
--        `public.profiles`.
--     2. CRIT-02 & LOW-04: Lock direct PostgREST DML on `public.push_subscriptions`,
--        enforce HTTPS Web Push vendor endpoint allowlist (anti-SSRF), add
--        `deactivate_my_push_subscription()`, and support global Super Admin /
--        Pembina (`institution_id IS NULL`) profiles in `upsert_my_push_subscription()`.
--     3. CRIT-03: Lock `public.app_master_configs` SELECT & `set_app_master_config()`
--        against cross-branch PII leakage and global JSONB overwrite/push poisoning,
--        and remove untrusted `shared_notifications_v1` scan from
--        `poll_native_push_notifications()` (saving SQL CPU & Egress).
--     4. HIGH-01: Restrict `update_own_employee_profile()` to safe personal fields,
--        strip `__primary_assignment` from self-edited `family_members`, enforce 32KB
--        payload cap, remove fuzzy name/email matching in `reconcile_self_held_leave_steps()`,
--        and replace user-settable GUC bypass with unforgeable private tx guard table.
--     5. HIGH-02: Enforce `status = 'pending'` on `permission_requests` INSERT
--        (closing direct self-approval on insert for `leave_campus` and all types).
--     6. HIGH-04: Restore anti-broadcast restriction on `notifications_insert_hardened`
--        and enforce division/unit/position recipient scope on push polling.
--     7. HIGH-05: Enforce lock immutability trigger on `public.paycheck_items`.
--     8. HIGH-07: Scope `performance_reviews`, `performance_objections`,
--        `disciplinary_records`, `attendance_records`, `fingerprint_devices`, and
--        `fingerprint_employee_mappings` strictly via `can_access_employee()` / role.
--     9. HIGH-08: Revoke active `auth.sessions`, `auth.refresh_tokens`,
--        `native_push_devices`, and `push_subscriptions` on account suspension or
--        password reset in `update_user_account_admin()`; protect `super_admin`/
--        `pembina_yayasan` employee links; sanitize `sync_bulk_user_accounts()` errors.
--    10. MED-06: Require verification hash in `verify_document_authenticity()` to
--        prevent unauthenticated sequential enumeration of paychecks/letters.
--    11. LOW-04 & LOW-05: Safe UUID cast helper on `storage.objects` policies and
--        server-side `file_size_limit` + `allowed_mime_types` on Storage buckets.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================
-- Deadlock-Free Architecture:
--   Phase A compiles ALL functions first (zero table AccessExclusiveLocks),
--   immediately replacing poll_native_push_notifications() so live Android APKs
--   stop scanning app_master_configs.
--   Phase B executes each table's RLS/trigger DDL in its own isolated single-table
--   BEGIN; ... COMMIT; micro-transaction in leaf-before-root order (public.profiles
--   VERY LAST), making AB-BA lock deadlocks (40P01) impossible under live traffic.
-- ==============================================================================

-- ==============================================================================
-- PHASE A: FUNCTIONS & INTERNAL GUARD TABLE (ZERO USER-TABLE LOCKS)
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.try_parse_uuid(p_raw TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
    IF p_raw IS NULL OR trim(p_raw) = '' THEN
        RETURN NULL;
    END IF;
    IF trim(p_raw) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN trim(p_raw)::UUID;
    END IF;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.try_parse_uuid(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.try_parse_uuid(TEXT) TO authenticated, service_role;

-- Internal table inaccessible to anon/authenticated; only SECURITY DEFINER RPCs
-- owned by postgres may insert/delete transaction-scoped authorization tokens.
CREATE UNLOGGED TABLE IF NOT EXISTS public._internal_trusted_tx_guards (
    tx_id XID8 NOT NULL,
    action TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tx_id, action)
);

REVOKE ALL ON TABLE public._internal_trusted_tx_guards FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public._internal_trusted_tx_guards TO service_role;

CREATE OR REPLACE FUNCTION public.is_valid_web_push_endpoint(p_endpoint TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_clean TEXT := trim(COALESCE(p_endpoint, ''));
    v_host TEXT;
BEGIN
    IF v_clean = '' OR length(v_clean) > 1024 THEN
        RETURN FALSE;
    END IF;

    -- Must strictly be HTTPS with no whitespace, control chars, or embedded credentials
    IF v_clean !~ '^https://[^/\s@?#]+(/[^\s]*)?$' THEN
        RETURN FALSE;
    END IF;
    IF v_clean ~ '[\x01-\x1F\x7F]' THEN
        RETURN FALSE;
    END IF;

    -- Reject known mock/test endpoints
    IF lower(v_clean) LIKE '%push.tibyan.local%' OR lower(v_clean) LIKE '%/fcm/send/sub-%' THEN
        RETURN FALSE;
    END IF;

    -- Extract lowercase hostname (strip optional :443 port)
    v_host := lower(split_part(split_part(substring(v_clean FROM 9), '/', 1), ':', 1));
    IF v_host = '' OR v_host LIKE '%[%' OR v_host ~ '^[0-9.]+$' THEN
        RETURN FALSE;
    END IF;

    -- Strict allowlist of genuine Web Push RFC 8030 vendor services (anti-SSRF)
    RETURN (
        v_host = 'fcm.googleapis.com'
        OR v_host = 'android.googleapis.com'
        OR v_host = 'updates.push.services.mozilla.com'
        OR v_host = 'push.services.mozilla.com'
        OR v_host LIKE '%.push.services.mozilla.com'
        OR v_host LIKE '%.push.apple.com'
        OR v_host LIKE '%.notify.windows.com'
        OR v_host LIKE '%.push.samsungosp.com'
        OR v_host LIKE '%.push.oppomobile.com'
        OR v_host LIKE '%.push.heytap.com'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_web_push_endpoint(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_web_push_endpoint(TEXT) TO authenticated, service_role;

-- Harden poll_native_push_notifications():
--   - Removes untrusted shared_notifications_v1 JSONB scan (closes CRIT-03 push poisoning + reduces SQL CPU/Egress)
--   - Preserves 100% of Migration 058's global Super Admin support, 15-min last_seen_at throttling,
--     notification_read_receipts filtering, and single-RPC low-Egress architecture
--   - Enforces division/unit/position target scoping rather than broadcasting scoped items institution-wide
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
          AND n.created_at >= now() - INTERVAL '60 minutes'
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
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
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

CREATE OR REPLACE FUNCTION public.trg_protect_profile_identity_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_service_or_postgres_context()
       OR auth.uid() IS NULL
       OR public.is_super_admin()
       OR public.has_role('admin_hr')
       OR EXISTS (
           SELECT 1
           FROM public._internal_trusted_tx_guards g
           WHERE g.tx_id = pg_current_xact_id()
             AND g.action = 'profile_admin_sync'
       ) THEN
        RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.institution_id IS DISTINCT FROM OLD.institution_id
       OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
       OR lower(trim(COALESCE(NEW.email, ''))) IS DISTINCT FROM lower(trim(COALESCE(OLD.email, '')))
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.full_name IS DISTINCT FROM OLD.full_name THEN
        RAISE EXCEPTION 'FORBIDDEN_PROFILE_MUTATION: Perubahan kolom identitas (employee_id, email, status, cabang, nama resmi) hanya dapat dilakukan melalui Admin HR atau Super Admin.';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_protect_profile_identity_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_protect_profile_identity_fields() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trg_protect_push_subscription_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_is_privileged_ctx BOOLEAN := (
        current_user IN ('postgres', 'supabase_admin', 'service_role')
        OR public.is_service_or_postgres_context()
    );
BEGIN
    -- Always validate Web Push endpoint allowlist (anti-SSRF) on inserts, activations, or endpoint edits
    -- (Allows deactivating legacy invalid rows cleanly via is_active = false)
    IF TG_OP = 'INSERT' OR NEW.is_active = TRUE OR NEW.endpoint IS DISTINCT FROM OLD.endpoint THEN
        IF NOT public.is_valid_web_push_endpoint(NEW.endpoint) THEN
            RAISE EXCEPTION 'INVALID_PUSH_ENDPOINT: Endpoint Web Push tidak valid atau bukan layanan push resmi.';
        END IF;
    END IF;

    IF v_is_privileged_ctx THEN
        RETURN NEW;
    END IF;

    -- Non-privileged authenticated clients MUST register via upsert_my_push_subscription() RPC
    IF TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'FORBIDDEN_DIRECT_PUSH_INSERT: Gunakan RPC upsert_my_push_subscription untuk mendaftarkan perangkat.';
    END IF;

    -- Direct UPDATE by authenticated client may ONLY deactivate (is_active -> false) without changing roles/scope/endpoint
    IF TG_OP = 'UPDATE' THEN
        IF NEW.user_id IS DISTINCT FROM OLD.user_id
           OR NEW.institution_id IS DISTINCT FROM OLD.institution_id
           OR NEW.subscribed_roles IS DISTINCT FROM OLD.subscribed_roles
           OR NEW.endpoint IS DISTINCT FROM OLD.endpoint
           OR NEW.p256dh IS DISTINCT FROM OLD.p256dh
           OR NEW.auth IS DISTINCT FROM OLD.auth
           OR NEW.is_active IS DISTINCT FROM FALSE THEN
            RAISE EXCEPTION 'FORBIDDEN_DIRECT_PUSH_UPDATE: Pembaruan push subscription hanya diizinkan melalui RPC resmi.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_protect_push_subscription_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_protect_push_subscription_integrity() TO authenticated, service_role;

-- Update upsert_my_push_subscription:
--   - Preserves exact signature & RETURNS public.push_subscriptions (zero 42P13 error & full compatibility)
--   - Supports global Super Admin / Pembina profiles where institution_id IS NULL (IF NOT FOUND)
--   - Enforces strict HTTPS Web Push vendor allowlist (anti-SSRF) & valid platform CHECK values
--   - Derives subscribed_roles strictly from authoritative public.role_assignments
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
    v_caller_uid UUID := auth.uid();
    v_caller_profile_id UUID;
    v_target_profile_id UUID;
    v_inst_id UUID;
    v_emp_id UUID;
    v_db_roles TEXT[];
    v_is_super BOOLEAN := FALSE;
    v_clean_endpoint TEXT := trim(COALESCE(p_endpoint, ''));
    v_clean_p256dh TEXT := trim(COALESCE(p_p256dh, ''));
    v_clean_auth TEXT := trim(COALESCE(p_auth, ''));
    v_clean_platform TEXT := lower(trim(COALESCE(p_platform, 'unknown')));
    v_sub public.push_subscriptions;
BEGIN
    IF v_caller_uid IS NULL AND NOT public.is_service_or_postgres_context() THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mendaftarkan push notification.';
    END IF;

    IF NOT public.is_valid_web_push_endpoint(v_clean_endpoint) THEN
        RAISE EXCEPTION 'INVALID_ENDPOINT: Endpoint Web Push harus HTTPS dari penyedia push resmi (FCM/Mozilla/Apple/WNS).';
    END IF;

    IF length(v_clean_p256dh) < 40 OR length(v_clean_p256dh) > 256
       OR length(v_clean_auth) < 16 OR length(v_clean_auth) > 128 THEN
        RAISE EXCEPTION 'INVALID_PUSH_KEYS: Kunci kriptografi p256dh/auth Web Push tidak valid.';
    END IF;

    IF v_clean_platform NOT IN ('android', 'ios', 'desktop', 'unknown') THEN
        v_clean_platform := 'unknown';
    END IF;

    v_caller_profile_id := public.current_profile_id();
    v_is_super := public.is_service_or_postgres_context() OR public.is_super_admin();

    IF p_profile_id IS NOT NULL AND p_profile_id IS DISTINCT FROM v_caller_profile_id THEN
        IF v_is_super THEN
            v_target_profile_id := p_profile_id;
        ELSE
            SELECT p.id INTO v_target_profile_id
            FROM public.profiles p
            WHERE p.id = p_profile_id
              AND p.status = 'active'
              AND (
                  p.auth_user_id = v_caller_uid
                  OR (
                      v_caller_profile_id IS NOT NULL
                      AND p.employee_id IS NOT NULL
                      AND p.employee_id = (
                          SELECT cp.employee_id FROM public.profiles cp WHERE cp.id = v_caller_profile_id LIMIT 1
                      )
                  )
              )
            LIMIT 1;

            IF v_target_profile_id IS NULL THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Tidak diizinkan mendaftarkan push subscription untuk profil lain.';
            END IF;
        END IF;
    ELSE
        v_target_profile_id := v_caller_profile_id;
    END IF;

    IF v_target_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil pengguna aktif tidak ditemukan.';
    END IF;

    -- Use IF NOT FOUND (not IF v_inst_id IS NULL) so global Super Admin / Pembina profiles succeed
    SELECT institution_id, employee_id
    INTO v_inst_id, v_emp_id
    FROM public.profiles
    WHERE id = v_target_profile_id
      AND status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil target tidak aktif atau tidak ditemukan.';
    END IF;

    IF v_inst_id IS NULL AND v_emp_id IS NOT NULL THEN
        SELECT e.institution_id INTO v_inst_id
        FROM public.employees e
        WHERE e.id = v_emp_id
        LIMIT 1;
    END IF;

    -- Authoritative server-side role resolution ONLY (ignore client-supplied p_role_codes)
    SELECT COALESCE(ARRAY_AGG(DISTINCT lower(r.code)), ARRAY['pegawai']::TEXT[])
    INTO v_db_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = v_target_profile_id;

    IF v_db_roles IS NULL OR array_length(v_db_roles, 1) IS NULL THEN
        v_db_roles := ARRAY['pegawai']::TEXT[];
    END IF;

    DELETE FROM public.push_subscriptions
    WHERE endpoint = v_clean_endpoint
      AND user_id IS DISTINCT FROM v_target_profile_id;

    INSERT INTO public.push_subscriptions (
        user_id,
        institution_id,
        endpoint,
        p256dh,
        auth,
        user_agent,
        platform,
        subscribed_roles,
        is_active,
        failure_count,
        updated_at
    ) VALUES (
        v_target_profile_id,
        v_inst_id,
        v_clean_endpoint,
        v_clean_p256dh,
        v_clean_auth,
        left(COALESCE(p_user_agent, 'Tibyan Employee Hub PWA'), 300),
        v_clean_platform,
        v_db_roles,
        true,
        0,
        now()
    )
    ON CONFLICT (endpoint) DO UPDATE
    SET
        user_id = EXCLUDED.user_id,
        institution_id = EXCLUDED.institution_id,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
        platform = EXCLUDED.platform,
        subscribed_roles = EXCLUDED.subscribed_roles,
        is_active = true,
        failure_count = 0,
        updated_at = now()
    RETURNING * INTO v_sub;

    RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.deactivate_my_push_subscription(p_endpoint TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_id UUID;
    v_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    v_profile_id := public.current_profile_id();
    UPDATE public.push_subscriptions
    SET is_active = false, updated_at = now()
    WHERE endpoint = trim(COALESCE(p_endpoint, ''))
      AND (user_id = v_profile_id OR user_id = auth.uid());
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_my_push_subscription(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_my_push_subscription(TEXT) TO authenticated, service_role;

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
    v_clean_key TEXT := trim(COALESCE(p_key, ''));
BEGIN
    IF v_clean_key = '' THEN
        RAISE EXCEPTION 'INVALID_KEY: Key konfigurasi wajib diisi.';
    END IF;

    IF v_clean_key ILIKE '%secret%' OR v_clean_key ILIKE '%token%' OR v_clean_key ILIKE '%password%' THEN
        RAISE EXCEPTION 'FORBIDDEN_KEY: Key rahasia tidak diperbolehkan pada app_master_configs.';
    END IF;

    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengubah konfigurasi.';
        END IF;

        IF v_clean_key IN (
            'shared_notifications_v1',
            'shared_leave_requests_v1',
            'shared_permission_requests_v1',
            'employee_kpi_records'
        ) THEN
            RAISE EXCEPTION 'FORBIDDEN_KEY: Data transaksional/PII wajib disimpan pada tabel relasional ber-RLS, bukan app_master_configs.';
        END IF;

        IF NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi master.';
        END IF;
    END IF;

    INSERT INTO public.app_master_configs (key, value, description, updated_at)
    VALUES (v_clean_key, p_value, p_description, now())
    ON CONFLICT (key) DO UPDATE
    SET
        value = EXCLUDED.value,
        description = COALESCE(EXCLUDED.description, public.app_master_configs.description),
        updated_at = now();

    RETURN jsonb_build_object('success', true, 'key', v_clean_key);
END;
$$;

REVOKE ALL ON FUNCTION public.set_app_master_config(TEXT, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_app_master_config(TEXT, JSONB, TEXT) TO authenticated, service_role;

-- Harden trg_enforce_employee_integrity to also accept unforgeable _internal_trusted_tx_guards
CREATE OR REPLACE FUNCTION public.trg_enforce_employee_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_self_rpc BOOLEAN := false;
    v_has_tx_guard BOOLEAN := EXISTS (
        SELECT 1
        FROM public._internal_trusted_tx_guards g
        WHERE g.tx_id = pg_current_xact_id()
          AND g.action = 'self_profile_update'
    );
BEGIN
    v_is_self_rpc := (
        TG_OP = 'UPDATE'
        AND pg_trigger_depth() >= 1
        AND (
            v_has_tx_guard
            OR (
                current_setting('app.self_profile_rpc', true) = 'on'
                AND current_setting('app.self_profile_rpc_emp_id', true) = OLD.id::text
            )
        )
        AND NEW.id = public.current_employee_id()
        AND OLD.institution_id IS NOT DISTINCT FROM NEW.institution_id
        AND OLD.employee_code IS NOT DISTINCT FROM NEW.employee_code
        AND OLD.full_name IS NOT DISTINCT FROM NEW.full_name
        AND OLD.email IS NOT DISTINCT FROM NEW.email
        AND OLD.nik IS NOT DISTINCT FROM NEW.nik
        AND OLD.nip IS NOT DISTINCT FROM NEW.nip
        AND OLD.employment_status IS NOT DISTINCT FROM NEW.employment_status
        AND OLD.personnel_status IS NOT DISTINCT FROM NEW.personnel_status
        AND OLD.joined_date IS NOT DISTINCT FROM NEW.joined_date
        AND OLD.tenure_text IS NOT DISTINCT FROM NEW.tenure_text
        AND OLD.sk_number IS NOT DISTINCT FROM NEW.sk_number
        AND OLD.sk_date IS NOT DISTINCT FROM NEW.sk_date
        AND OLD.secondary_positions IS NOT DISTINCT FROM NEW.secondary_positions
        AND OLD.resign_date IS NOT DISTINCT FROM NEW.resign_date
        AND OLD.active IS NOT DISTINCT FROM NEW.active
        AND OLD.device_user_id IS NOT DISTINCT FROM NEW.device_user_id
    );

    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() AND NOT v_is_self_rpc THEN
        IF NOT public.has_role('admin_hr', NEW.institution_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Anda tidak memiliki wewenang mengelola data pegawai di institusi ini.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.institution_id IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'FORBIDDEN_OPERATION: Pemindahan cabang institusi pegawai hanya dapat dilakukan oleh Super Admin.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_own_employee_profile(
    p_payload JSONB,
    p_reason TEXT DEFAULT 'Pembaruan data mandiri pegawai'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_id UUID;
    v_existing RECORD;
    v_safe_family JSONB;
    v_result JSONB;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk memperbarui profil pegawai.';
    END IF;

    IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Payload pembaruan profil harus berupa objek JSON.';
    END IF;

    IF octet_length(p_payload::TEXT) > 32768 THEN
        RAISE EXCEPTION 'PAYLOAD_TOO_LARGE: Ukuran data profil melebihi batas maksimum 32 KB.';
    END IF;

    v_emp_id := public.current_employee_id();
    IF v_emp_id IS NULL THEN
        RAISE EXCEPTION 'EMPLOYEE_NOT_FOUND: Profil Anda belum terhubung ke data pegawai.';
    END IF;

    SELECT * INTO v_existing FROM public.employees WHERE id = v_emp_id LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'EMPLOYEE_NOT_FOUND: Data pegawai tidak ditemukan.';
    END IF;

    -- Strip HR-authoritative '__primary_assignment' from self-edited family_members
    -- while preserving any existing HR-managed '__primary_assignment' intact.
    IF p_payload ? 'family_members' AND jsonb_typeof(p_payload->'family_members') = 'object' THEN
        v_safe_family := (p_payload->'family_members') - '__primary_assignment';
        IF v_existing.family_members IS NOT NULL
           AND jsonb_typeof(v_existing.family_members) = 'object'
           AND v_existing.family_members ? '__primary_assignment' THEN
            v_safe_family := v_safe_family || jsonb_build_object(
                '__primary_assignment',
                v_existing.family_members->'__primary_assignment'
            );
        END IF;
    ELSE
        v_safe_family := v_existing.family_members;
    END IF;

    -- Bind both unforgeable tx guard AND legacy 042 GUC flags with guaranteed cleanup
    INSERT INTO public._internal_trusted_tx_guards (tx_id, action)
    VALUES (pg_current_xact_id(), 'self_profile_update')
    ON CONFLICT (tx_id, action) DO NOTHING;
    PERFORM set_config('app.self_profile_rpc', 'on', true);
    PERFORM set_config('app.self_profile_rpc_emp_id', v_emp_id::TEXT, true);

    BEGIN
        -- STRICTLY safe personal self-service fields ONLY.
        -- HR-authoritative fields (full_name, email, nip, employee_code, nik, device_user_id,
        -- employment_status, personnel_status, joined_date, active, institution_id, sk_number, sk_date)
        -- are NEVER modifiable via self-service RPC.
        UPDATE public.employees
        SET
            nickname = CASE WHEN p_payload ? 'nickname' THEN left(NULLIF(trim(p_payload->>'nickname'), ''), 100) ELSE nickname END,
            phone = CASE WHEN p_payload ? 'phone' THEN COALESCE(NULLIF(left(trim(p_payload->>'phone'), 40), ''), phone) ELSE phone END,
            address = CASE WHEN p_payload ? 'address' THEN COALESCE(NULLIF(left(trim(p_payload->>'address'), 500), ''), address) ELSE address END,
            birth_place = CASE WHEN p_payload ? 'birth_place' THEN COALESCE(NULLIF(left(trim(p_payload->>'birth_place'), 120), ''), birth_place) ELSE birth_place END,
            birth_date = CASE
                WHEN p_payload ? 'birth_date' AND COALESCE(p_payload->>'birth_date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                THEN (p_payload->>'birth_date')::DATE
                ELSE birth_date
            END,
            gender = CASE
                WHEN p_payload ? 'gender' AND p_payload->>'gender' IN ('L', 'P')
                THEN p_payload->>'gender'
                ELSE gender
            END,
            marital_status = CASE
                WHEN p_payload ? 'marital_status' AND p_payload->>'marital_status' IN ('single', 'married', 'widowed', 'divorced')
                THEN p_payload->>'marital_status'
                ELSE marital_status
            END,
            religion = CASE WHEN p_payload ? 'religion' THEN COALESCE(NULLIF(left(trim(p_payload->>'religion'), 40), ''), religion) ELSE religion END,
            blood_type = CASE
                WHEN p_payload ? 'blood_type' THEN
                    CASE WHEN p_payload->>'blood_type' IN ('A', 'B', 'AB', 'O') THEN p_payload->>'blood_type' ELSE NULL END
                ELSE blood_type
            END,
            education = CASE WHEN p_payload ? 'education' THEN left(NULLIF(trim(p_payload->>'education'), ''), 120) ELSE education END,
            education_records = CASE WHEN p_payload ? 'education_records' THEN p_payload->'education_records' ELSE education_records END,
            last_education = CASE WHEN p_payload ? 'last_education' THEN left(NULLIF(trim(p_payload->>'last_education'), ''), 80) ELSE last_education END,
            major = CASE WHEN p_payload ? 'major' THEN left(NULLIF(trim(p_payload->>'major'), ''), 120) ELSE major END,
            alma_mater = CASE WHEN p_payload ? 'alma_mater' THEN left(NULLIF(trim(p_payload->>'alma_mater'), ''), 160) ELSE alma_mater END,
            graduation_year = CASE
                WHEN p_payload ? 'graduation_year' AND COALESCE(p_payload->>'graduation_year', '') ~ '^\d{4}$'
                THEN (p_payload->>'graduation_year')::INTEGER
                ELSE graduation_year
            END,
            father_name = CASE WHEN p_payload ? 'father_name' THEN left(NULLIF(trim(p_payload->>'father_name'), ''), 120) ELSE father_name END,
            mother_name = CASE WHEN p_payload ? 'mother_name' THEN left(NULLIF(trim(p_payload->>'mother_name'), ''), 120) ELSE mother_name END,
            spouse_name = CASE WHEN p_payload ? 'spouse_name' THEN left(NULLIF(trim(p_payload->>'spouse_name'), ''), 120) ELSE spouse_name END,
            children_count = CASE
                WHEN p_payload ? 'children_count' AND COALESCE(p_payload->>'children_count', '') ~ '^\d{1,2}$'
                THEN (p_payload->>'children_count')::INTEGER
                ELSE children_count
            END,
            dependents_count = CASE
                WHEN p_payload ? 'dependents_count' AND COALESCE(p_payload->>'dependents_count', '') ~ '^\d{1,2}$'
                THEN (p_payload->>'dependents_count')::INTEGER
                ELSE dependents_count
            END,
            bpjs_kesehatan = CASE WHEN p_payload ? 'bpjs_kesehatan' THEN left(NULLIF(trim(p_payload->>'bpjs_kesehatan'), ''), 40) ELSE bpjs_kesehatan END,
            bpjs_ketenagakerjaan = CASE WHEN p_payload ? 'bpjs_ketenagakerjaan' THEN left(NULLIF(trim(p_payload->>'bpjs_ketenagakerjaan'), ''), 40) ELSE bpjs_ketenagakerjaan END,
            npwp = CASE WHEN p_payload ? 'npwp' THEN left(NULLIF(trim(p_payload->>'npwp'), ''), 40) ELSE npwp END,
            bank_account = CASE
                WHEN p_payload ? 'bank_account' AND jsonb_typeof(p_payload->'bank_account') = 'object'
                THEN p_payload->'bank_account'
                ELSE bank_account
            END,
            emergency_contact = CASE
                WHEN p_payload ? 'emergency_contact' AND jsonb_typeof(p_payload->'emergency_contact') = 'object'
                THEN p_payload->'emergency_contact'
                ELSE emergency_contact
            END,
            family_members = v_safe_family,
            notes = CASE WHEN p_payload ? 'notes' THEN left(NULLIF(trim(p_payload->>'notes'), ''), 500) ELSE notes END,
            updated_at = now()
        WHERE id = v_emp_id
        RETURNING to_jsonb(public.employees.*) INTO v_result;
    EXCEPTION WHEN OTHERS THEN
        DELETE FROM public._internal_trusted_tx_guards
        WHERE tx_id = pg_current_xact_id() AND action = 'self_profile_update';
        PERFORM set_config('app.self_profile_rpc', 'off', true);
        PERFORM set_config('app.self_profile_rpc_emp_id', '', true);
        RAISE;
    END;

    DELETE FROM public._internal_trusted_tx_guards
    WHERE tx_id = pg_current_xact_id() AND action = 'self_profile_update';
    PERFORM set_config('app.self_profile_rpc', 'off', true);
    PERFORM set_config('app.self_profile_rpc_emp_id', '', true);

    INSERT INTO public.audit_logs (
        actor_id, action, entity_type, entity_id, reason
    ) VALUES (
        public.current_profile_id(),
        'EMPLOYEE_SELF_PROFILE_UPDATE',
        'employees',
        v_emp_id,
        COALESCE(NULLIF(left(trim(COALESCE(p_reason, '')), 200), ''), 'Pembaruan biodata mandiri pegawai')
    );

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_employee_profile(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_employee_profile(JSONB, TEXT) TO authenticated, service_role;

-- Harden Migration 050 triggers: replace user-settable GUC with unforgeable private tx guard table
CREATE OR REPLACE FUNCTION public.trg_enforce_leave_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_inst UUID;
    v_caller_emp UUID := public.current_employee_id();
    v_is_trusted_reconcile BOOLEAN := EXISTS (
        SELECT 1
        FROM public._internal_trusted_tx_guards g
        WHERE g.tx_id = pg_current_xact_id()
          AND g.action = 'reconcile_leave'
    );
BEGIN
    IF NOT v_is_trusted_reconcile
       AND NOT public.is_service_or_postgres_context()
       AND auth.uid() IS NOT NULL
       AND NOT public.is_super_admin() THEN
        IF TG_OP = 'INSERT' THEN
            IF NOT public.has_role('admin_hr') THEN
                NEW.employee_id := v_caller_emp;
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            NEW.employee_id := OLD.employee_id;
        END IF;
    END IF;

    SELECT institution_id INTO v_emp_inst
    FROM public.employees
    WHERE id = NEW.employee_id;

    IF v_emp_inst IS NULL THEN
        RAISE EXCEPTION 'INVALID_EMPLOYEE: Data pegawai tidak ditemukan.';
    END IF;

    NEW.institution_id := v_emp_inst;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_enforce_leave_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_enforce_leave_integrity() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trg_prevent_self_approval_step()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave_emp UUID;
    v_total_steps INTEGER;
    v_caller_emp UUID := public.current_employee_id();
    v_has_unmet_lower BOOLEAN := FALSE;
    v_has_pending_any BOOLEAN := FALSE;
    v_final_role TEXT;
    v_is_trusted_reconcile BOOLEAN := EXISTS (
        SELECT 1
        FROM public._internal_trusted_tx_guards g
        WHERE g.tx_id = pg_current_xact_id()
          AND g.action = 'reconcile_leave'
    );
BEGIN
    IF TG_TABLE_NAME = 'approval_instance_steps' THEN
        IF NEW.status IN ('approved', 'rejected')
           AND NEW.step_number > 1
           AND NOT v_is_trusted_reconcile THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps prev_step
                WHERE prev_step.instance_id = NEW.instance_id
                  AND prev_step.step_number < NEW.step_number
                  AND prev_step.status <> 'approved'
            ) INTO v_has_unmet_lower;

            IF v_has_unmet_lower THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Tahap % tidak dapat diproses karena tahap persetujuan sebelumnya belum disetujui.', NEW.step_number;
            END IF;
        END IF;

        IF NOT v_is_trusted_reconcile
           AND NOT public.is_service_or_postgres_context()
           AND auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.status IN ('approved', 'rejected') THEN

            SELECT lr.employee_id, ai.total_steps
            INTO v_leave_emp, v_total_steps
            FROM public.approval_instances ai
            JOIN public.leave_requests lr ON lr.id = ai.entity_id
            WHERE ai.id = NEW.instance_id
              AND ai.entity_type = 'leave_request';

            IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                IF NOT (
                    NEW.status = 'approved'
                    AND NEW.approver_role = 'admin_hr'
                    AND NEW.step_number = COALESCE(v_total_steps, 0)
                    AND NOT v_has_unmet_lower
                    AND public.has_role('admin_hr')
                ) THEN
                    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memproses persetujuan cutinya sendiri sebelum seluruh persetujuan atasan selesai.';
                END IF;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'approval_instances' THEN
        IF TG_OP = 'UPDATE'
           AND NEW.current_step > OLD.current_step
           AND NOT v_is_trusted_reconcile THEN
            IF EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
                  AND s.step_number < NEW.current_step
                  AND s.status <> 'approved'
            ) THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Tidak dapat melompat ke tahap % sebelum seluruh tahap di bawahnya disetujui.', NEW.current_step;
            END IF;
        END IF;

        IF NEW.status = 'approved' THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
                  AND s.status <> 'approved'
            ) OR NOT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
            ) INTO v_has_pending_any;

            IF v_has_pending_any THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Pengajuan belum dapat disetujui final karena masih terdapat tahapan persetujuan yang belum disetujui.';
            END IF;
        END IF;

        IF NOT v_is_trusted_reconcile
           AND NOT public.is_service_or_postgres_context()
           AND auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.status IN ('approved', 'rejected')
           AND NEW.entity_type = 'leave_request' THEN

            SELECT employee_id INTO v_leave_emp
            FROM public.leave_requests
            WHERE id = NEW.entity_id;

            IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                SELECT approver_role INTO v_final_role
                FROM public.approval_instance_steps
                WHERE instance_id = NEW.id
                  AND step_number = NEW.total_steps
                LIMIT 1;

                IF NOT (
                    NEW.status = 'approved'
                    AND v_final_role = 'admin_hr'
                    AND NOT v_has_pending_any
                    AND public.has_role('admin_hr')
                ) THEN
                    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memutuskan persetujuan cutinya sendiri sebelum seluruh persetujuan atasan selesai.';
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_prevent_self_approval_step() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_prevent_self_approval_step() TO authenticated, service_role;

-- Harden reconcile_self_held_leave_steps:
--   - Authoritative p.employee_id = v_req.employee_id match ONLY (NO fuzzy full_name or email matching!)
--   - Caller scope validation + unforgeable _internal_trusted_tx_guards token
CREATE OR REPLACE FUNCTION public.reconcile_self_held_leave_steps(p_leave_request_id UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_req RECORD;
    v_step RECORD;
    v_has_unit BOOLEAN;
    v_has_div BOOLEAN;
    v_has_branch BOOLEAN;
    v_pos_unit BOOLEAN;
    v_pos_div BOOLEAN;
    v_pos_branch BOOLEAN;
    v_changed_instance BOOLEAN;
    v_next_pending INTEGER;
    v_total_updated INTEGER := 0;
    v_is_admin_or_service BOOLEAN := (
        public.is_service_or_postgres_context()
        OR public.is_super_admin()
        OR public.has_role('admin_hr')
    );
    v_caller_emp UUID;
BEGIN
    IF NOT public.is_service_or_postgres_context() AND auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk rekonsiliasi tahap persetujuan.';
    END IF;

    IF p_leave_request_id IS NULL AND NOT v_is_admin_or_service THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Rekonsiliasi massal hanya untuk Super Admin atau Admin HR.';
    END IF;

    v_caller_emp := public.current_employee_id();

    INSERT INTO public._internal_trusted_tx_guards (tx_id, action)
    VALUES (pg_current_xact_id(), 'reconcile_leave')
    ON CONFLICT (tx_id, action) DO NOTHING;

    BEGIN
        FOR v_req IN
            SELECT lr.id AS leave_id,
                   lr.employee_id,
                   lr.status AS leave_status,
                   ai.id AS instance_id,
                   ai.current_step
            FROM public.leave_requests lr
            JOIN public.approval_instances ai
              ON ai.entity_type = 'leave_request' AND ai.entity_id = lr.id
            WHERE lr.status IN ('submitted', 'in_review')
              AND (p_leave_request_id IS NULL OR lr.id = p_leave_request_id)
              AND (
                  v_is_admin_or_service
                  OR lr.employee_id = v_caller_emp
                  OR public.can_access_employee(lr.employee_id)
              )
        LOOP
            v_has_unit := FALSE;
            v_has_div := FALSE;
            v_has_branch := FALSE;
            v_pos_unit := FALSE;
            v_pos_div := FALSE;
            v_pos_branch := FALSE;

            -- Authoritative linkage strictly via profiles.employee_id (NO fuzzy name/email matching)
            SELECT
                COALESCE(BOOL_OR(r.code = 'kepala_unit'), FALSE),
                COALESCE(BOOL_OR(r.code = 'kepala_divisi'), FALSE),
                COALESCE(BOOL_OR(r.code IN ('pimpinan_pesantren', 'kepala_cabang')), FALSE)
            INTO v_has_unit, v_has_div, v_has_branch
            FROM public.profiles p
            JOIN public.role_assignments ra ON ra.profile_id = p.id
            JOIN public.roles r ON r.id = ra.role_id
            WHERE p.status = 'active'
              AND p.employee_id = v_req.employee_id;

            SELECT
                COALESCE(BOOL_OR(lower(pos.name) LIKE '%kepala unit%'), FALSE),
                COALESCE(BOOL_OR(lower(pos.name) LIKE '%kepala divisi%' OR lower(pos.name) LIKE '%kepala bagian%'), FALSE),
                COALESCE(BOOL_OR(lower(pos.name) LIKE '%pimpinan%' OR lower(pos.name) LIKE '%mudir%' OR lower(pos.name) LIKE '%kepala cabang%'), FALSE)
            INTO v_pos_unit, v_pos_div, v_pos_branch
            FROM public.employee_assignments ea
            JOIN public.positions pos ON pos.id = ea.position_id
            WHERE ea.employee_id = v_req.employee_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE);

            v_has_unit := COALESCE(v_has_unit, FALSE) OR COALESCE(v_pos_unit, FALSE);
            v_has_div := COALESCE(v_has_div, FALSE) OR COALESCE(v_pos_div, FALSE);
            v_has_branch := COALESCE(v_has_branch, FALSE) OR COALESCE(v_pos_branch, FALSE);

            IF NOT (v_has_unit OR v_has_div OR v_has_branch) THEN
                CONTINUE;
            END IF;

            v_changed_instance := FALSE;

            FOR v_step IN
                SELECT id, approver_role, step_number
                FROM public.approval_instance_steps
                WHERE instance_id = v_req.instance_id
                  AND status = 'pending'
                ORDER BY step_number ASC
            LOOP
                IF (v_step.approver_role = 'kepala_unit' AND (v_has_unit OR v_has_div OR v_has_branch))
                   OR (v_step.approver_role = 'kepala_divisi' AND (v_has_div OR v_has_branch)) THEN
                    UPDATE public.approval_instance_steps
                    SET status = 'approved',
                        action_date = COALESCE(action_date, NOW()),
                        updated_at = NOW(),
                        notes = COALESCE(
                            notes,
                            CASE
                                WHEN v_step.approver_role = 'kepala_divisi'
                                    THEN 'Disetujui otomatis (pemohon merangkap peran Kepala Divisi)'
                                ELSE 'Disetujui otomatis (pemohon merangkap peran Kepala Unit)'
                            END
                        )
                    WHERE id = v_step.id;

                    v_changed_instance := TRUE;
                END IF;
            END LOOP;

            IF v_changed_instance THEN
                SELECT MIN(step_number)
                INTO v_next_pending
                FROM public.approval_instance_steps
                WHERE instance_id = v_req.instance_id
                  AND status = 'pending';

                IF v_next_pending IS NOT NULL THEN
                    UPDATE public.approval_instances
                    SET current_step = v_next_pending,
                        updated_at = NOW()
                    WHERE id = v_req.instance_id;

                    UPDATE public.leave_requests
                    SET status = 'in_review',
                        updated_at = NOW()
                    WHERE id = v_req.leave_id
                      AND status = 'submitted';
                END IF;

                v_total_updated := v_total_updated + 1;
            END IF;
        END LOOP;
    EXCEPTION WHEN OTHERS THEN
        DELETE FROM public._internal_trusted_tx_guards
        WHERE tx_id = pg_current_xact_id() AND action = 'reconcile_leave';
        RAISE;
    END;

    DELETE FROM public._internal_trusted_tx_guards
    WHERE tx_id = pg_current_xact_id() AND action = 'reconcile_leave';

    RETURN v_total_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_self_held_leave_steps(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_self_held_leave_steps(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trg_enforce_permission_sequential_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_effective_kadiv_status TEXT;
    v_effective_hr_status TEXT;
    v_is_privileged BOOLEAN := (
        public.is_service_or_postgres_context()
        OR auth.uid() IS NULL
        OR public.is_super_admin()
        OR public.has_role('admin_hr')
    );
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- Force clean pending state for any non-privileged employee submission (closes self-approval on INSERT)
        IF NOT v_is_privileged THEN
            NEW.status := 'pending';
            NEW.kadiv_status := 'pending';
            NEW.hr_status := 'pending';
            NEW.approver_id := NULL;
            NEW.approver_name := NULL;
            NEW.approver_role := NULL;
            NEW.approver_notes := NULL;
            NEW.action_at := NULL;
            NEW.kadiv_approver_id := NULL;
            NEW.kadiv_approver_name := NULL;
            NEW.kadiv_action_at := NULL;
            NEW.kadiv_notes := NULL;
            NEW.hr_approver_id := NULL;
            NEW.hr_approver_name := NULL;
            NEW.hr_action_at := NULL;
            NEW.hr_notes := NULL;
        ELSIF NEW.permission_type = 'leave_campus' THEN
            NEW.kadiv_status := COALESCE(NULLIF(TRIM(NEW.kadiv_status), ''), 'pending');
            NEW.hr_status := COALESCE(NULLIF(TRIM(NEW.hr_status), ''), 'pending');
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF COALESCE(NEW.permission_type, OLD.permission_type) = 'leave_campus'
           AND COALESCE(NEW.status, '') <> 'cancelled' THEN
            v_effective_kadiv_status := COALESCE(NULLIF(TRIM(NEW.kadiv_status), ''), NULLIF(TRIM(OLD.kadiv_status), ''), 'pending');
            v_effective_hr_status := COALESCE(NULLIF(TRIM(NEW.hr_status), ''), NULLIF(TRIM(OLD.hr_status), ''), 'pending');

            IF NEW.status = 'pending_kadiv'
               OR (NEW.hr_status = 'approved' AND v_effective_kadiv_status <> 'approved') THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Admin HR tidak dapat memberikan persetujuan Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan persetujuan (Tahap 1).';
            END IF;

            IF NEW.status = 'approved'
               AND (v_effective_kadiv_status <> 'approved' OR v_effective_hr_status <> 'approved') THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Izin Meninggalkan Komplek Pesantren wajib disetujui secara berjenjang oleh Kepala Divisi (Tahap 1) dan Admin HR (Tahap 2).';
            END IF;

            IF OLD.kadiv_status IS DISTINCT FROM 'approved'
               AND NEW.status = 'rejected'
               AND NEW.hr_status = 'rejected'
               AND COALESCE(NEW.kadiv_status, '') <> 'rejected' THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Admin HR tidak dapat menolak Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan evaluasi Tahap 1.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_enforce_permission_sequential_approval() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_enforce_permission_sequential_approval() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trg_enforce_paycheck_items_lock_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_paycheck_id UUID := COALESCE(NEW.paycheck_id, OLD.paycheck_id);
    v_paycheck_status TEXT;
BEGIN
    IF public.is_service_or_postgres_context() THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    SELECT status INTO v_paycheck_status
    FROM public.paychecks
    WHERE id = v_paycheck_id
    LIMIT 1;

    IF v_paycheck_status IN ('locked', 'published') THEN
        RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Rincian slip gaji dengan status % tidak dapat diubah langsung. Gunakan mekanisme cancel & reissue resmi.', v_paycheck_status;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.trg_enforce_paycheck_items_lock_immutability() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_enforce_paycheck_items_lock_immutability() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_user_account_admin(
    p_profile_id UUID,
    p_full_name TEXT,
    p_email TEXT,
    p_phone TEXT DEFAULT NULL,
    p_institution_id UUID DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL,
    p_status TEXT DEFAULT 'active',
    p_new_password TEXT DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_profile RECORD;
    v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_clean_status TEXT := COALESCE(NULLIF(trim(p_status), ''), 'active');
    v_caller_is_super BOOLEAN;
    v_target_has_global_role BOOLEAN;
    v_emp_owned_by_global BOOLEAN := FALSE;
    v_should_revoke_tokens BOOLEAN := FALSE;
BEGIN
    v_caller_is_super := public.is_service_or_postgres_context() OR public.is_super_admin();

    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk memperbarui akun.';
        END IF;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Profil pengguna tidak ditemukan.');
    END IF;

    IF NOT v_caller_is_super THEN
        IF NOT public.has_role('admin_hr') THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak memperbarui akun ini.';
        END IF;

        IF p_institution_id IS NOT NULL AND p_institution_id IS DISTINCT FROM v_profile.institution_id THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Admin HR tidak berhak memindahkan akun antar cabang.';
        END IF;

        SELECT EXISTS (
            SELECT 1
            FROM public.role_assignments ra
            JOIN public.roles r ON r.id = ra.role_id
            WHERE ra.profile_id = p_profile_id
              AND r.code IN ('super_admin', 'pembina_yayasan')
        ) INTO v_target_has_global_role;

        IF v_target_has_global_role THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Admin HR tidak dapat mengubah akun pimpinan yayasan atau Super Admin.';
        END IF;

        -- Prevent Admin HR from hijacking a Super Admin / Pembina employee_id onto another profile
        IF p_employee_id IS NOT NULL AND p_employee_id IS DISTINCT FROM v_profile.employee_id THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.profiles p2
                JOIN public.role_assignments ra2 ON ra2.profile_id = p2.id
                JOIN public.roles r2 ON r2.id = ra2.role_id
                WHERE p2.employee_id = p_employee_id
                  AND p2.id <> p_profile_id
                  AND r2.code IN ('super_admin', 'pembina_yayasan')
            ) INTO v_emp_owned_by_global;

            IF v_emp_owned_by_global THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Pegawai tersebut tertaut pada akun pimpinan yayasan atau Super Admin.';
            END IF;
        END IF;
    END IF;

    IF v_clean_status NOT IN ('active', 'inactive', 'suspended') THEN
        v_clean_status := 'active';
    END IF;

    v_should_revoke_tokens := (
        v_clean_status <> 'active'
        OR (p_new_password IS NOT NULL AND length(trim(p_new_password)) >= 8)
    );

    INSERT INTO public._internal_trusted_tx_guards (tx_id, action)
    VALUES (pg_current_xact_id(), 'profile_admin_sync')
    ON CONFLICT (tx_id, action) DO NOTHING;

    UPDATE public.profiles
    SET
        full_name = COALESCE(NULLIF(trim(p_full_name), ''), full_name),
        email = CASE WHEN v_clean_email <> '' THEN v_clean_email ELSE email END,
        phone = p_phone,
        institution_id = CASE
            WHEN v_caller_is_super THEN COALESCE(p_institution_id, institution_id)
            ELSE institution_id
        END,
        employee_id = p_employee_id,
        status = v_clean_status,
        updated_at = now()
    WHERE id = p_profile_id;

    DELETE FROM public._internal_trusted_tx_guards
    WHERE tx_id = pg_current_xact_id() AND action = 'profile_admin_sync';

    IF v_profile.auth_user_id IS NOT NULL THEN
        IF v_clean_email <> '' AND v_clean_email IS DISTINCT FROM v_profile.email THEN
            UPDATE auth.users
            SET
                email = v_clean_email,
                raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
                    'email', v_clean_email,
                    'full_name', COALESCE(NULLIF(trim(p_full_name), ''), v_profile.full_name)
                ),
                updated_at = now()
            WHERE id = v_profile.auth_user_id;

            UPDATE auth.identities
            SET
                identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_clean_email),
                provider_id = CASE WHEN provider = 'email' THEN v_clean_email ELSE provider_id END,
                updated_at = now()
            WHERE user_id = v_profile.auth_user_id AND provider = 'email';
        END IF;

        IF p_new_password IS NOT NULL AND length(trim(p_new_password)) >= 8 THEN
            UPDATE auth.users
            SET
                encrypted_password = extensions.crypt(trim(p_new_password), extensions.gen_salt('bf', 10)),
                updated_at = now()
            WHERE id = v_profile.auth_user_id;
        ELSIF p_new_password IS NOT NULL AND length(trim(p_new_password)) > 0 THEN
            RAISE EXCEPTION 'WEAK_PASSWORD: Kata sandi baru minimal 8 karakter.';
        END IF;
    END IF;

    -- Immediately revoke all permanent push device tokens, web push subscriptions,
    -- and active Supabase Auth sessions upon suspension, deactivation, or password reset.
    IF v_should_revoke_tokens THEN
        IF to_regclass('public.native_push_devices') IS NOT NULL THEN
            UPDATE public.native_push_devices
            SET is_active = false, revoked_at = now()
            WHERE profile_id = p_profile_id AND is_active = true;
        END IF;

        IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
            UPDATE public.push_subscriptions
            SET is_active = false, updated_at = now()
            WHERE (user_id = p_profile_id OR (v_profile.auth_user_id IS NOT NULL AND user_id = v_profile.auth_user_id))
              AND is_active = true;
        END IF;

        IF v_profile.auth_user_id IS NOT NULL THEN
            BEGIN
                UPDATE auth.refresh_tokens
                SET revoked = true, updated_at = now()
                WHERE user_id = v_profile.auth_user_id::TEXT AND revoked = false;
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;
            BEGIN
                DELETE FROM auth.sessions WHERE user_id = v_profile.auth_user_id;
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;
        END IF;
    END IF;

    INSERT INTO public.audit_logs (
        actor_id, action, entity_type, entity_id, before_json, after_json, reason
    ) VALUES (
        public.current_profile_id(),
        'UPDATE_USER_ACCOUNT',
        'profiles',
        p_profile_id,
        jsonb_build_object(
            'full_name', v_profile.full_name,
            'email', v_profile.email,
            'status', v_profile.status,
            'institution_id', v_profile.institution_id,
            'employee_id', v_profile.employee_id
        ),
        jsonb_build_object(
            'full_name', COALESCE(NULLIF(trim(p_full_name), ''), v_profile.full_name),
            'email', CASE WHEN v_clean_email <> '' THEN v_clean_email ELSE v_profile.email END,
            'status', v_clean_status,
            'institution_id', CASE WHEN v_caller_is_super THEN COALESCE(p_institution_id, v_profile.institution_id) ELSE v_profile.institution_id END,
            'employee_id', p_employee_id,
            'tokens_revoked', v_should_revoke_tokens
        ),
        COALESCE(NULLIF(trim(p_reason), ''), 'Pembaruan data akun oleh admin')
    );

    RETURN jsonb_build_object('success', true, 'profile_id', p_profile_id, 'tokens_revoked', v_should_revoke_tokens);
END;
$$;

REVOKE ALL ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_document_authenticity(
    p_doc_type TEXT,
    p_doc_no TEXT,
    p_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_doc_type TEXT := lower(trim(COALESCE(p_doc_type, '')));
    v_doc_no TEXT := upper(trim(COALESCE(p_doc_no, '')));
    v_hash TEXT := upper(trim(COALESCE(p_hash, '')));
    v_pay RECORD;
    v_letter RECORD;
    v_effective_status TEXT;
BEGIN
    -- Require valid type, document number, AND QR verification hash (>= 8 chars) to block sequential enumeration
    IF v_doc_no = '' OR v_doc_type NOT IN ('paycheck', 'letter') OR length(v_hash) < 8 THEN
        RETURN jsonb_build_object(
            'found', false,
            'status', 'not_found',
            'doc_type', v_doc_type,
            'doc_no', v_doc_no,
            'message', 'Nomor dokumen atau kode verifikasi QR tidak valid.'
        );
    END IF;

    IF v_doc_type = 'paycheck' THEN
        SELECT
            pc.paycheck_no,
            pc.status,
            pc.verification_hash,
            COALESCE(pc.published_at, pc.created_at) AS issued_at,
            emp.full_name,
            inst.name AS institution_name,
            pp.hijri_month_name,
            pp.hijri_year,
            pp.period_code
        INTO v_pay
        FROM public.paychecks pc
        JOIN public.employees emp ON emp.id = pc.employee_id
        JOIN public.institutions inst ON inst.id = pc.institution_id
        JOIN public.payroll_periods pp ON pp.id = pc.period_id
        WHERE upper(pc.paycheck_no) = v_doc_no
          AND upper(COALESCE(pc.verification_hash, '')) = v_hash
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'found', false,
                'status', 'not_found',
                'doc_type', 'paycheck',
                'doc_no', v_doc_no,
                'message', 'Dokumen slip gaji atau kode verifikasi tidak cocok dengan arsip resmi.'
            );
        END IF;

        v_effective_status := CASE
            WHEN v_pay.status = 'cancelled' THEN 'cancelled'
            WHEN v_pay.status IN ('published', 'locked', 'reissued') THEN 'valid'
            ELSE 'draft'
        END;

        RETURN jsonb_build_object(
            'found', true,
            'status', v_effective_status,
            'doc_type', 'paycheck',
            'doc_no', v_pay.paycheck_no,
            'title', 'Slip Gaji Resmi Elektronik',
            'holder_initials', public.mask_person_initials(v_pay.full_name),
            'institution_name', v_pay.institution_name,
            'period_label', COALESCE(v_pay.hijri_month_name || ' ' || v_pay.hijri_year || ' H', v_pay.period_code),
            'issued_at', v_pay.issued_at,
            'hash_verified', true,
            'message', CASE
                WHEN v_effective_status = 'valid' THEN 'Dokumen slip gaji terdaftar sah di sistem Yayasan Ponpes At Tibyan.'
                WHEN v_effective_status = 'cancelled' THEN 'Dokumen slip gaji ini telah dibatalkan atau digantikan edisi baru.'
                ELSE 'Dokumen masih berstatus draf internal.'
            END
        );
    END IF;

    -- v_doc_type = 'letter'
    SELECT
        ol.letter_no,
        ol.letter_type,
        ol.title,
        ol.status,
        ol.verification_hash,
        ol.period_label,
        ol.signer_name,
        ol.signer_title,
        ol.issued_at,
        ol.valid_until,
        emp.full_name,
        inst.name AS institution_name
    INTO v_letter
    FROM public.official_letters ol
    JOIN public.employees emp ON emp.id = ol.employee_id
    JOIN public.institutions inst ON inst.id = ol.institution_id
    WHERE upper(ol.letter_no) = v_doc_no
      AND upper(COALESCE(ol.verification_hash, '')) = v_hash
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'found', false,
            'status', 'not_found',
            'doc_type', 'letter',
            'doc_no', v_doc_no,
            'message', 'Surat keterangan resmi atau kode verifikasi QR tidak cocok dengan arsip resmi.'
        );
    END IF;

    v_effective_status := CASE
        WHEN v_letter.status IN ('revoked', 'rejected') THEN 'revoked'
        WHEN v_letter.status = 'expired' OR (v_letter.valid_until IS NOT NULL AND v_letter.valid_until < CURRENT_DATE) THEN 'expired'
        WHEN v_letter.status = 'issued' THEN 'valid'
        ELSE 'pending'
    END;

    RETURN jsonb_build_object(
        'found', true,
        'status', v_effective_status,
        'doc_type', 'letter',
        'doc_no', v_letter.letter_no,
        'letter_type', v_letter.letter_type,
        'title', v_letter.title,
        'holder_initials', public.mask_person_initials(v_letter.full_name),
        'institution_name', v_letter.institution_name,
        'period_label', v_letter.period_label,
        'signer_name', v_letter.signer_name,
        'signer_title', v_letter.signer_title,
        'issued_at', v_letter.issued_at,
        'valid_until', v_letter.valid_until,
        'hash_verified', true,
        'message', CASE
            WHEN v_effective_status = 'valid' THEN 'Surat keterangan resmi terdaftar sah di sistem Yayasan Ponpes At Tibyan.'
            WHEN v_effective_status = 'revoked' THEN 'Surat keterangan resmi ini telah dicabut dan tidak lagi berlaku.'
            WHEN v_effective_status = 'expired' THEN 'Masa berlaku surat keterangan ini telah berakhir.'
            ELSE 'Surat masih dalam proses penerbitan internal.'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_document_authenticity(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_document_authenticity(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

COMMIT;

-- ==============================================================================
-- PHASE B: ISOLATED SINGLE-TABLE RLS & TRIGGER MICRO-TRANSACTIONS
-- (Leaf Tables First -> public.employees -> public.profiles VERY LAST)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- TX B1 (CRIT-03): Lock public.app_master_configs policies
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.app_master_configs') IS NOT NULL THEN
        DROP POLICY IF EXISTS "app_master_configs_select_all" ON public.app_master_configs;
        DROP POLICY IF EXISTS "app_master_configs_select_scoped" ON public.app_master_configs;
        DROP POLICY IF EXISTS "app_master_configs_manage_admin" ON public.app_master_configs;
        DROP POLICY IF EXISTS "app_master_configs_manage_scoped" ON public.app_master_configs;

        -- Explicit allowlist for ordinary employees: ZERO cross-tenant PII blobs, ZERO KPI dumps, ZERO tombstones
        CREATE POLICY "app_master_configs_select_scoped"
            ON public.app_master_configs FOR SELECT
            TO authenticated
            USING (
                EXISTS (
                    SELECT 1
                    FROM public.profiles p
                    WHERE p.auth_user_id = auth.uid()
                      AND p.status = 'active'
                )
                AND key NOT ILIKE '%secret%'
                AND key NOT ILIKE '%token%'
                AND key NOT ILIKE '%password%'
                AND (
                    public.is_super_admin()
                    OR public.has_role('admin_hr')
                    OR key IN (
                        'org_divisions_ikhwan',
                        'org_divisions_akhwat',
                        'master_positions',
                        'master_personnel_statuses',
                        'master_employment_statuses',
                        'unit_custom_leave_quotas',
                        'annual_leave_period',
                        'staff_master_config',
                        'work_sops',
                        'work_sops_v1',
                        'leave_policy_config',
                        'unit_leave_quotas',
                        'unit_leave_quotas_v1',
                        'app_branding',
                        'prayer_settings_default',
                        'email_domain_config'
                    )
                )
            );

        CREATE POLICY "app_master_configs_manage_scoped"
            ON public.app_master_configs FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr'))
            WITH CHECK (
                (public.is_super_admin() OR public.has_role('admin_hr'))
                AND key NOT ILIKE '%secret%'
                AND key NOT ILIKE '%token%'
                AND key NOT ILIKE '%password%'
                AND key NOT IN (
                    'shared_notifications_v1',
                    'shared_leave_requests_v1',
                    'shared_permission_requests_v1',
                    'employee_kpi_records'
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B2 (HIGH-04): Restore anti-broadcast restriction on public.notifications
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.notifications') IS NOT NULL THEN
        DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
        DROP POLICY IF EXISTS "notifications_insert_hardened" ON public.notifications;

        CREATE POLICY "notifications_insert_hardened"
            ON public.notifications FOR INSERT
            TO authenticated
            WITH CHECK (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR public.has_role('admin_payroll')
                OR (
                    institution_id IN (SELECT public.current_user_institution_ids())
                    AND (
                        public.has_role('pimpinan_pesantren', institution_id)
                        OR public.has_role('kepala_cabang', institution_id)
                        OR public.has_role('kepala_divisi', institution_id)
                        OR public.has_role('kepala_unit', institution_id)
                    )
                )
                -- Regular employees may create targeted workflow notifications (personal or approver role)
                -- within their own institution ONLY; global/broadcast/institution-wide inserts are denied.
                OR (
                    EXISTS (
                        SELECT 1
                        FROM public.profiles p
                        WHERE p.auth_user_id = auth.uid()
                          AND p.status = 'active'
                    )
                    AND institution_id IS NOT NULL
                    AND institution_id IN (SELECT public.current_user_institution_ids())
                    AND COALESCE(NULLIF(lower(trim(target_scope)), ''), 'user') IN ('user', 'personal', 'role')
                    AND (
                        COALESCE(NULLIF(lower(trim(target_scope)), ''), 'user') <> 'role'
                        OR lower(trim(COALESCE(target_role, ''))) IN (
                            'kepala_unit',
                            'kepala_divisi',
                            'pimpinan_pesantren',
                            'kepala_cabang',
                            'admin_hr',
                            'admin_payroll',
                            'super_admin'
                        )
                    )
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B3 (CRIT-02): Lock public.push_subscriptions policies & integrity trigger
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
        DROP POLICY IF EXISTS "push_subscriptions_select_own" ON public.push_subscriptions;
        DROP POLICY IF EXISTS "push_subscriptions_update_deactivate_own" ON public.push_subscriptions;
        DROP POLICY IF EXISTS "push_subscriptions_delete_own" ON public.push_subscriptions;

        CREATE POLICY "push_subscriptions_select_own"
            ON public.push_subscriptions FOR SELECT
            TO authenticated
            USING (
                user_id = public.current_profile_id()
                OR user_id = auth.uid()
                OR public.is_super_admin()
            );

        CREATE POLICY "push_subscriptions_update_deactivate_own"
            ON public.push_subscriptions FOR UPDATE
            TO authenticated
            USING (user_id = public.current_profile_id() OR user_id = auth.uid())
            WITH CHECK (
                (user_id = public.current_profile_id() OR user_id = auth.uid())
                AND is_active = false
            );

        CREATE POLICY "push_subscriptions_delete_own"
            ON public.push_subscriptions FOR DELETE
            TO authenticated
            USING (
                user_id = public.current_profile_id()
                OR user_id = auth.uid()
                OR public.is_super_admin()
            );

        DROP TRIGGER IF EXISTS trg_protect_push_subscription_integrity ON public.push_subscriptions;
        CREATE TRIGGER trg_protect_push_subscription_integrity
            BEFORE INSERT OR UPDATE ON public.push_subscriptions
            FOR EACH ROW
            EXECUTE FUNCTION public.trg_protect_push_subscription_integrity();
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B4 (HIGH-02): Enforce pending status on public.permission_requests INSERT
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        DROP POLICY IF EXISTS "permission_requests_insert" ON public.permission_requests;
        CREATE POLICY "permission_requests_insert"
            ON public.permission_requests FOR INSERT
            TO authenticated
            WITH CHECK (
                public.is_super_admin()
                OR public.has_role('admin_hr')
                OR public.has_role('admin_hr', institution_id)
                OR (
                    employee_id IS NOT NULL
                    AND employee_id = public.current_employee_id()
                    AND institution_id IN (SELECT public.current_user_institution_ids())
                    AND COALESCE(status, 'pending') = 'pending'
                    AND COALESCE(kadiv_status, 'pending') = 'pending'
                    AND COALESCE(hr_status, 'pending') = 'pending'
                    AND approver_id IS NULL
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B5 (HIGH-05): Enforce lock immutability trigger on public.paycheck_items
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.paycheck_items') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_enforce_paycheck_items_lock_immutability ON public.paycheck_items;
        CREATE TRIGGER trg_enforce_paycheck_items_lock_immutability
            BEFORE INSERT OR UPDATE OR DELETE ON public.paycheck_items
            FOR EACH ROW
            EXECUTE FUNCTION public.trg_enforce_paycheck_items_lock_immutability();
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B6 (HIGH-07): Tighten public.performance_reviews scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    -- 8.1 Performance Reviews & Objections (close cross-branch Kepala Divisi leak)
    IF to_regclass('public.performance_reviews') IS NOT NULL THEN
        DROP POLICY IF EXISTS "reviews_manage_reviewer_and_admin" ON public.performance_reviews;
        CREATE POLICY "reviews_manage_reviewer_and_admin"
            ON public.performance_reviews FOR ALL
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.has_role('admin_hr')
                OR (
                    public.has_role('kepala_divisi', institution_id)
                    AND reviewer_id = public.current_profile_id()
                    AND public.can_access_employee(employee_id)
                )
            )
            WITH CHECK (
                public.is_super_admin()
                OR public.has_role('admin_hr')
                OR (
                    public.has_role('kepala_divisi', institution_id)
                    AND reviewer_id = public.current_profile_id()
                    AND institution_id IN (SELECT public.current_user_institution_ids())
                    AND public.can_access_employee(employee_id)
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B7 (HIGH-07): Tighten public.performance_objections scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.performance_objections') IS NOT NULL THEN
        DROP POLICY IF EXISTS "objections_select_scoped" ON public.performance_objections;
        CREATE POLICY "objections_select_scoped"
            ON public.performance_objections FOR SELECT
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR employee_id = public.current_employee_id()
                OR (
                    public.has_role('kepala_divisi')
                    AND public.can_access_employee(employee_id)
                )
            );

        DROP POLICY IF EXISTS "objections_resolve_admin" ON public.performance_objections;
        CREATE POLICY "objections_resolve_admin"
            ON public.performance_objections FOR UPDATE
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.has_role('admin_hr')
                OR (
                    public.has_role('kepala_divisi')
                    AND employee_id IS DISTINCT FROM public.current_employee_id()
                    AND public.can_access_employee(employee_id)
                )
            )
            WITH CHECK (
                public.is_super_admin()
                OR public.has_role('admin_hr')
                OR (
                    public.has_role('kepala_divisi')
                    AND employee_id IS DISTINCT FROM public.current_employee_id()
                    AND public.can_access_employee(employee_id)
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B8 (HIGH-07): Tighten public.disciplinary_records scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    -- 8.2 Disciplinary Records (scope Kepala Divisi / Kepala Unit via can_access_employee)
    IF to_regclass('public.disciplinary_records') IS NOT NULL THEN
        DROP POLICY IF EXISTS "disciplinary_select_scoped" ON public.disciplinary_records;
        CREATE POLICY "disciplinary_select_scoped"
            ON public.disciplinary_records FOR SELECT
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR employee_id = public.current_employee_id()
                OR (
                    institution_id IN (SELECT public.current_user_institution_ids())
                    AND (
                        public.has_role('pimpinan_pesantren', institution_id)
                        OR public.has_role('kepala_cabang', institution_id)
                    )
                )
                OR (
                    (public.has_role('kepala_divisi', institution_id) OR public.has_role('kepala_unit', institution_id))
                    AND public.can_access_employee(employee_id)
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B9 (HIGH-07): Tighten public.attendance_records scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    -- 8.3 Attendance Records (scope Kepala Divisi / Kepala Unit via can_access_employee)
    IF to_regclass('public.attendance_records') IS NOT NULL THEN
        DROP POLICY IF EXISTS "attendance_select_scoped" ON public.attendance_records;
        CREATE POLICY "attendance_select_scoped"
            ON public.attendance_records FOR SELECT
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR public.has_role('admin_payroll')
                OR employee_id = public.current_employee_id()
                OR (
                    institution_id IN (SELECT public.current_user_institution_ids())
                    AND (
                        public.has_role('pimpinan_pesantren', institution_id)
                        OR public.has_role('kepala_cabang', institution_id)
                    )
                )
                OR (
                    (public.has_role('kepala_divisi', institution_id) OR public.has_role('kepala_unit', institution_id))
                    AND public.can_access_employee(employee_id)
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B10 (HIGH-07): Tighten public.fingerprint_devices scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    -- 8.4 Fingerprint Devices & Biometric Mappings (remove broad pegawai enumeration)
    IF to_regclass('public.fingerprint_devices') IS NOT NULL THEN
        DROP POLICY IF EXISTS "fingerprint_devices_select" ON public.fingerprint_devices;
        DROP POLICY IF EXISTS "devices_select_scoped" ON public.fingerprint_devices;
        DROP POLICY IF EXISTS "fingerprint_devices_select_scoped" ON public.fingerprint_devices;
        CREATE POLICY "fingerprint_devices_select_scoped"
            ON public.fingerprint_devices FOR SELECT
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR (
                    institution_id IN (SELECT public.current_user_institution_ids())
                    AND (
                        public.has_role('pimpinan_pesantren', institution_id)
                        OR public.has_role('kepala_cabang', institution_id)
                    )
                )
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B11 (HIGH-07): Tighten public.fingerprint_employee_mappings scope
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.fingerprint_employee_mappings') IS NOT NULL THEN
        DROP POLICY IF EXISTS "fingerprint_mappings_select" ON public.fingerprint_employee_mappings;
        DROP POLICY IF EXISTS "mappings_select_scoped" ON public.fingerprint_employee_mappings;
        DROP POLICY IF EXISTS "fingerprint_mappings_select_scoped" ON public.fingerprint_employee_mappings;
        CREATE POLICY "fingerprint_mappings_select_scoped"
            ON public.fingerprint_employee_mappings FOR SELECT
            TO authenticated
            USING (
                public.is_super_admin()
                OR public.is_pembina_yayasan()
                OR public.has_role('admin_hr')
                OR employee_id = public.current_employee_id()
                OR public.can_access_employee(employee_id)
            );
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B12 (HIGH-01): Ensure extended public.employees columns (zero-lock if present)
-- ------------------------------------------------------------------------------
BEGIN;

-- Only acquires an ALTER TABLE lock if columns are genuinely missing (0 locks on live prod DB)
DO $$
BEGIN
    IF to_regclass('public.employees') IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'education'
        ) THEN
            ALTER TABLE public.employees ADD COLUMN education TEXT;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'education_records'
        ) THEN
            ALTER TABLE public.employees ADD COLUMN education_records JSONB;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'family_members'
        ) THEN
            ALTER TABLE public.employees ADD COLUMN family_members JSONB;
        END IF;
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B13 (CRIT-01): Freeze public.profiles identity columns (VERY LAST public table)
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.profiles') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_protect_profile_identity_fields ON public.profiles;
        CREATE TRIGGER trg_protect_profile_identity_fields
            BEFORE UPDATE ON public.profiles
            FOR EACH ROW
            EXECUTE FUNCTION public.trg_protect_profile_identity_fields();

        DROP POLICY IF EXISTS "profiles_self_update" ON public.profiles;
        CREATE POLICY "profiles_self_update"
            ON public.profiles FOR UPDATE
            TO authenticated
            USING (auth_user_id = auth.uid() AND status = 'active')
            WITH CHECK (auth_user_id = auth.uid() AND status = 'active');
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B14 (LOW-05): Harden storage.buckets size & MIME allowlist
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('storage.buckets') IS NOT NULL THEN
        BEGIN
            UPDATE storage.buckets
            SET
                public = false,
                file_size_limit = 5242880,
                allowed_mime_types = ARRAY[
                    'application/pdf',
                    'image/jpeg',
                    'image/png',
                    'image/webp'
                ]
            WHERE id IN ('employee-documents', 'recruitment-cvs');
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'Skipping storage.buckets metadata update due to managed storage privileges.';
        END;
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- TX B15 (LOW-04): Harden storage.objects policies with safe UUID casts
-- ------------------------------------------------------------------------------
BEGIN;

DO $$
BEGIN
    IF to_regclass('storage.objects') IS NOT NULL THEN
        BEGIN
            DROP POLICY IF EXISTS "storage_docs_select" ON storage.objects;
            DROP POLICY IF EXISTS "storage_docs_insert" ON storage.objects;
            DROP POLICY IF EXISTS "storage_docs_delete" ON storage.objects;

            DROP POLICY IF EXISTS "employee_docs_storage_select_hardened" ON storage.objects;
            CREATE POLICY "employee_docs_storage_select_hardened"
                ON storage.objects FOR SELECT
                TO authenticated
                USING (
                    bucket_id = 'employee-documents'
                    AND (
                        public.is_super_admin()
                        OR public.is_pembina_yayasan()
                        OR (
                            public.try_parse_uuid((storage.foldername(name))[1]) IS NOT NULL
                            AND public.has_role('admin_hr', public.try_parse_uuid((storage.foldername(name))[1]))
                        )
                        OR (
                            public.try_parse_uuid((storage.foldername(name))[2]) IS NOT NULL
                            AND public.try_parse_uuid((storage.foldername(name))[2]) = public.current_employee_id()
                        )
                    )
                );

            DROP POLICY IF EXISTS "employee_docs_storage_insert_hardened" ON storage.objects;
            CREATE POLICY "employee_docs_storage_insert_hardened"
                ON storage.objects FOR INSERT
                TO authenticated
                WITH CHECK (
                    bucket_id = 'employee-documents'
                    AND (
                        public.is_super_admin()
                        OR (
                            public.try_parse_uuid((storage.foldername(name))[1]) IS NOT NULL
                            AND public.has_role('admin_hr', public.try_parse_uuid((storage.foldername(name))[1]))
                        )
                        OR (
                            public.try_parse_uuid((storage.foldername(name))[1]) IN (SELECT public.current_user_institution_ids())
                            AND public.try_parse_uuid((storage.foldername(name))[2]) IS NOT NULL
                            AND public.try_parse_uuid((storage.foldername(name))[2]) = public.current_employee_id()
                        )
                    )
                );

            DROP POLICY IF EXISTS "employee_docs_storage_delete_hardened" ON storage.objects;
            CREATE POLICY "employee_docs_storage_delete_hardened"
                ON storage.objects FOR DELETE
                TO authenticated
                USING (
                    bucket_id = 'employee-documents'
                    AND (
                        public.is_super_admin()
                        OR (
                            public.try_parse_uuid((storage.foldername(name))[1]) IS NOT NULL
                            AND public.has_role('admin_hr', public.try_parse_uuid((storage.foldername(name))[1]))
                        )
                    )
                );
        EXCEPTION WHEN insufficient_privilege THEN
            RAISE NOTICE 'Skipping storage.objects RLS policy replacement due to managed storage privileges; update via Dashboard Storage Policies if needed.';
        END;
    END IF;
END $$;

COMMIT;
