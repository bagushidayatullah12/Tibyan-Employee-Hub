-- ==============================================================================
-- Migration: 039_security_hardening_audit_fixes.sql
-- Description:
--   Comprehensive defense-in-depth security hardening based on full audit:
--   1. Privilege Escalation Fix: Remove unverified raw_user_meta_data trust in
--      is_super_admin(), force default 'pegawai' role in handle_new_auth_user(),
--      lock down role_assignments & provisioning RPCs against anon/cross-branch bypasses.
--   2. Cross-User Push Hijacking & Spoofing Fix: Bind register_native_push_device()
--      and upsert_my_push_subscription() strictly to caller's current_profile_id()
--      and compute subscribed_roles exclusively from role_assignments.
--   3. Key-Value Config Lockdown: Revoke anon access on app_master_configs,
--      restrict shared_* state keys & telemetry keys, and fix auth.uid() IS NULL
--      bypass in set_app_master_config().
--   4. Non-Recursive Hardened RLS: Replace USING (true) policies on
--      leave_requests, approval_instances, approval_instance_steps with scoped
--      SECURITY DEFINER helpers + anti-self-approval / status-integrity triggers.
--   5. Tenant / Division Scope Hardening: Scope permission_requests to
--      can_access_employee(), tighten update_user_account_admin() against
--      privilege/cross-branch escalation, validate notifications action_url & scope.
--   6. Financial & Audit Immutability: Enforce locked paycheck / payroll_period
--      immutability triggers (cancel/close status-only transition) and actor binding
--      on audit_logs inserts.
--   7. Least Privilege: Revoke anon & seed RPC privileges across all internal tables.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================

-- ==============================================================================
-- 1. REVOKE ANON / PUBLIC TABLE PRIVILEGES ON INTERNAL TABLES
-- ==============================================================================
DO $$
DECLARE
    v_tbl TEXT;
    v_internal_tables TEXT[] := ARRAY[
        'institutions', 'roles', 'profiles', 'role_assignments', 'audit_logs',
        'divisions', 'units', 'positions', 'employees', 'employee_assignments',
        'employee_history', 'import_batches', 'document_categories',
        'employee_documents', 'employment_contracts', 'leave_types',
        'leave_type_rules', 'leave_balances', 'leave_requests',
        'approval_instances', 'approval_instance_steps', 'approver_delegations',
        'notifications', 'payroll_periods', 'payroll_imports', 'payroll_rows',
        'paychecks', 'paycheck_items', 'fingerprint_devices',
        'fingerprint_employee_mappings', 'fingerprint_raw_events',
        'attendance_records', 'shift_types', 'schedule_assignments',
        'attendance_overrides', 'performance_cycles', 'performance_rubrics',
        'performance_reviews', 'performance_objections', 'announcements',
        'announcement_read_receipts', 'push_subscriptions',
        'push_delivery_logs', 'native_push_devices', 'app_master_configs',
        'permission_requests', 'disciplinary_records', 'employee_kpi_records',
        'work_sops', 'employee_leave_quota_overrides'
    ];
BEGIN
    FOREACH v_tbl IN ARRAY v_internal_tables LOOP
        IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, PUBLIC;', v_tbl);
        END IF;
    END LOOP;
END;
$$;

-- ==============================================================================
-- 2. AUTHENTICATION, ROLE ESCALATION & PROVISIONING HARDENING
-- ==============================================================================

-- 2.1 Fail-closed request authentication checker (allows postgres migrations/GoTrue & service_role only)
-- Uses session_user + JWT claims instead of current_user, because SECURITY DEFINER executes with current_user = owner.
CREATE OR REPLACE FUNCTION public.is_service_or_postgres_context()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt_role TEXT := '';
    v_claims_raw TEXT := '';
BEGIN
    v_jwt_role := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
    IF v_jwt_role = '' THEN
        v_claims_raw := COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '');
        IF v_claims_raw <> '' THEN
            v_jwt_role := COALESCE((v_claims_raw::jsonb)->>'role', '');
        END IF;
    END IF;

    IF v_jwt_role = 'service_role' THEN
        RETURN TRUE;
    END IF;

    IF COALESCE(current_setting('role', true), '') = 'service_role' THEN
        RETURN TRUE;
    END IF;

    IF session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
       AND auth.uid() IS NULL
       AND v_jwt_role = '' THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
EXCEPTION WHEN OTHERS THEN
    RETURN FALSE;
END;
$$;

-- 2.2 Remove raw_user_meta_data trust from is_super_admin()
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT auth.uid() IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.role_assignments ra
           JOIN public.roles r ON r.id = ra.role_id
           JOIN public.profiles p ON p.id = ra.profile_id
           WHERE p.auth_user_id = auth.uid()
             AND p.status = 'active'
             AND r.code = 'super_admin'
       );
$$;

-- 2.3 Harden check_privilege_escalation() against anon & non-super-admin callers
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF current_setting('role', true) = 'anon' THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Pengguna anonim tidak diizinkan mengubah role_assignments.';
    END IF;

    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengubah role_assignments.';
        END IF;
        IF NOT public.is_super_admin() THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

-- Lock role_assignments direct DML policies to super_admin only
DROP POLICY IF EXISTS "role_assignments_insert_scoped" ON public.role_assignments;
DROP POLICY IF EXISTS "role_assignments_modify_super_admin_only" ON public.role_assignments;
CREATE POLICY "role_assignments_modify_super_admin_only"
    ON public.role_assignments FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 2.4 Harden handle_new_auth_user() so client signup metadata CANNOT assign roles or link arbitrary employees
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst_id UUID;
    v_full_name TEXT;
    v_phone TEXT;
    v_existing_profile_id UUID;
    v_default_role_id UUID;
BEGIN
    v_inst_id := public.resolve_provisioning_institution(NULL);
    v_full_name := COALESCE(
        NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), ''),
        NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'name', '')), ''),
        split_part(COALESCE(NEW.email, 'user@attibyan.sch.id'), '@', 1)
    );
    v_phone := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');

    -- Only bind to pre-provisioned profile matching verified email with no linked auth_user_id yet
    SELECT id INTO v_existing_profile_id
    FROM public.profiles
    WHERE auth_user_id = NEW.id
       OR (lower(email) = lower(NEW.email) AND auth_user_id IS NULL)
    LIMIT 1;

    IF v_existing_profile_id IS NOT NULL THEN
        UPDATE public.profiles
        SET auth_user_id = NEW.id,
            email = lower(NEW.email),
            full_name = COALESCE(NULLIF(full_name, ''), v_full_name),
            updated_at = now()
        WHERE id = v_existing_profile_id;
    ELSIF v_inst_id IS NOT NULL THEN
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email, phone,
            status, preferred_language, preferred_theme
        )
        VALUES (
            gen_random_uuid(), NEW.id, NULL, v_inst_id, v_full_name,
            lower(COALESCE(NEW.email, '')), v_phone, 'active', 'id', 'system'
        )
        RETURNING id INTO v_existing_profile_id;

        SELECT id INTO v_default_role_id FROM public.roles WHERE code = 'pegawai' LIMIT 1;
        IF v_default_role_id IS NOT NULL AND v_existing_profile_id IS NOT NULL THEN
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type)
            VALUES (v_existing_profile_id, v_default_role_id, v_inst_id, 'institution')
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_auth_user warning for %: %', NEW.email, SQLERRM;
    RETURN NEW;
END;
$$;

-- 2.5 Harden provision_user_account() against anon bypass & cross-branch / super_admin elevation
CREATE OR REPLACE FUNCTION public.provision_user_account(
    p_auth_user_id UUID,
    p_full_name TEXT,
    p_email TEXT,
    p_role_code TEXT,
    p_institution_id UUID DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL,
    p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst_id UUID;
    v_emp_id UUID;
    v_profile_id UUID;
    v_role_code TEXT := COALESCE(NULLIF(trim(p_role_code), ''), 'pegawai');
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk provisioning akun.';
        END IF;
        IF NOT public.is_super_admin() THEN
            v_inst_id := public.resolve_provisioning_institution(p_institution_id::TEXT);
            IF NOT public.has_role('admin_hr', v_inst_id) THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR cabang terkait yang berhak membuat akun.';
            END IF;
            IF v_role_code IN ('super_admin', 'pembina_yayasan') THEN
                RAISE EXCEPTION 'FORBIDDEN_ROLE: Admin HR tidak berhak memberikan role global.';
            END IF;
        END IF;
    END IF;

    v_inst_id := public.resolve_provisioning_institution(p_institution_id::TEXT);
    v_emp_id := public.resolve_provisioning_employee(p_employee_id::TEXT, p_email);

    v_profile_id := public.upsert_provisioned_profile(
        p_auth_user_id, p_email, p_full_name, p_phone, v_role_code, v_inst_id, v_emp_id
    );

    RETURN jsonb_build_object(
        'profile_id', v_profile_id,
        'auth_user_id', p_auth_user_id,
        'email', lower(p_email),
        'full_name', p_full_name,
        'role_code', v_role_code,
        'institution_id', v_inst_id,
        'employee_id', v_emp_id
    );
END;
$$;

-- 2.6 Harden sync_bulk_user_accounts() against anon bypass & role escalation
CREATE OR REPLACE FUNCTION public.sync_bulk_user_accounts(p_accounts JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_processed_count INT := 0;
    v_auth_id UUID;
    v_email TEXT;
    v_role_code TEXT;
    v_inst_id UUID;
    v_emp_id UUID;
    v_profile_id UUID;
    v_caller_is_super BOOLEAN;
BEGIN
    v_caller_is_super := public.is_service_or_postgres_context() OR public.is_super_admin();

    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk sinkronisasi akun.';
        END IF;
        IF NOT v_caller_is_super AND NOT public.has_role('admin_hr') THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak melakukan sinkronisasi massal.';
        END IF;
    END IF;

    IF p_accounts IS NULL OR jsonb_typeof(p_accounts) <> 'array' THEN
        RETURN jsonb_build_object('processed', 0, 'status', 'invalid_payload');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_accounts) LOOP
        v_email := lower(trim(COALESCE(v_item->>'email', '')));
        IF v_email = '' THEN
            CONTINUE;
        END IF;

        v_role_code := COALESCE(NULLIF(trim(v_item->>'role_code'), ''), 'pegawai');
        v_inst_id := public.resolve_provisioning_institution(v_item->>'institution_id');

        IF NOT v_caller_is_super THEN
            IF v_role_code IN ('super_admin', 'pembina_yayasan') THEN
                CONTINUE;
            END IF;
            IF v_inst_id IS NULL OR NOT public.has_role('admin_hr', v_inst_id) THEN
                CONTINUE;
            END IF;
        END IF;

        v_emp_id := public.resolve_provisioning_employee(v_item->>'employee_id', v_email);

        SELECT id INTO v_auth_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;

        v_profile_id := public.upsert_provisioned_profile(
            v_auth_id,
            v_email,
            v_item->>'full_name',
            v_item->>'phone',
            v_role_code,
            v_inst_id,
            v_emp_id
        );

        IF v_profile_id IS NOT NULL THEN
            v_processed_count := v_processed_count + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object('processed', v_processed_count, 'status', 'ok');
END;
$$;

-- 2.7 Harden update_user_account_admin() against anon bypass, cross-branch edits & admin credential resets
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
        IF NOT public.has_role('admin_hr', v_profile.institution_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR cabang terkait yang berhak memperbarui akun ini.';
        END IF;

        IF p_institution_id IS NOT NULL AND p_institution_id IS DISTINCT FROM v_profile.institution_id THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Admin HR cabang tidak berhak memindahkan akun antar cabang.';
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
    END IF;

    IF v_clean_status NOT IN ('active', 'inactive', 'suspended') THEN
        v_clean_status := 'active';
    END IF;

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
                encrypted_password = extensions.crypt(trim(p_new_password), extensions.gen_salt('bf')),
                updated_at = now()
            WHERE id = v_profile.auth_user_id;
        ELSIF p_new_password IS NOT NULL AND length(trim(p_new_password)) > 0 THEN
            RAISE EXCEPTION 'WEAK_PASSWORD: Kata sandi baru minimal 8 karakter.';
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
            'institution_id', COALESCE(p_institution_id, v_profile.institution_id),
            'employee_id', p_employee_id,
            'password_changed', (p_new_password IS NOT NULL AND length(trim(p_new_password)) >= 8)
        ),
        COALESCE(NULLIF(trim(p_reason), ''), 'Pembaruan data akun pengguna oleh admin')
    );

    RETURN jsonb_build_object('success', true, 'profile_id', p_profile_id);
END;
$$;

-- Restrict RPC execute permissions (block anon completely)
REVOKE ALL ON FUNCTION public.provision_user_account(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_user_account(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_bulk_user_accounts(JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT oid::regprocedure AS func_sig
        FROM pg_proc
        WHERE proname IN ('seed_tibyan_auth_user', 'seed_tibyan_master_employee')
          AND pronamespace = 'public'::regnamespace
    ) LOOP
        EXECUTE 'REVOKE ALL ON FUNCTION ' || r.func_sig || ' FROM PUBLIC, anon, authenticated;';
        EXECUTE 'GRANT EXECUTE ON FUNCTION ' || r.func_sig || ' TO service_role;';
    END LOOP;
END;
$$;

-- ==============================================================================
-- 3. NATIVE & WEB PUSH ANTI-HIJACKING HARDENING
-- ==============================================================================

-- 3.1 Lock upsert_my_push_subscription() to caller's verified profile & DB role_assignments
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
    v_caller_profile_id UUID := public.current_profile_id();
    v_resolved_profile_id UUID := NULL;
    v_resolved_inst_id UUID := NULL;
    v_clean_platform TEXT := LOWER(COALESCE(p_platform, 'unknown'));
    v_server_roles TEXT[] := '{}';
    v_sub public.push_subscriptions;
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL OR v_caller_profile_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mendaftarkan push subscription.';
        END IF;
        IF p_profile_id IS NOT NULL AND p_profile_id IS DISTINCT FROM v_caller_profile_id THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Tidak dapat mendaftarkan push subscription milik akun lain.';
        END IF;
        v_resolved_profile_id := v_caller_profile_id;
    ELSE
        v_resolved_profile_id := COALESCE(p_profile_id, v_caller_profile_id);
    END IF;

    IF v_resolved_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil pengguna tidak ditemukan.';
    END IF;

    IF v_clean_platform NOT IN ('android', 'ios', 'desktop', 'unknown') THEN
        v_clean_platform := 'unknown';
    END IF;

    -- Derive institution_id & subscribed_roles strictly from database (ignore client p_role_codes/p_institution_id)
    SELECT p.institution_id INTO v_resolved_inst_id
    FROM public.profiles p
    WHERE p.id = v_resolved_profile_id AND p.status = 'active';

    IF v_resolved_inst_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_INACTIVE: Profil tidak aktif atau tidak ditemukan.';
    END IF;

    SELECT COALESCE(ARRAY_AGG(DISTINCT r.code), '{}') INTO v_server_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = v_resolved_profile_id;

    INSERT INTO public.push_subscriptions (
        user_id, endpoint, p256dh, auth, user_agent, platform,
        subscribed_roles, institution_id, is_active, failure_count, updated_at
    )
    VALUES (
        v_resolved_profile_id, p_endpoint, p_p256dh, p_auth, p_user_agent, v_clean_platform,
        v_server_roles, v_resolved_inst_id, true, 0, now()
    )
    ON CONFLICT (endpoint) DO UPDATE SET
        user_id = v_resolved_profile_id,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
        platform = EXCLUDED.platform,
        subscribed_roles = v_server_roles,
        institution_id = v_resolved_inst_id,
        is_active = true,
        failure_count = 0,
        updated_at = now()
    RETURNING * INTO v_sub;

    RETURN v_sub;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_my_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], UUID) TO authenticated, service_role;

-- Heal any existing client-forged subscribed_roles rows in push_subscriptions
UPDATE public.push_subscriptions ps
SET
    subscribed_roles = COALESCE((
        SELECT ARRAY_AGG(DISTINCT r.code)
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        WHERE ra.profile_id = ps.user_id
    ), '{}'),
    institution_id = COALESCE((
        SELECT p.institution_id FROM public.profiles p WHERE p.id = ps.user_id
    ), ps.institution_id),
    updated_at = now();

-- 3.2 Lock register_native_push_device() strictly to authenticated caller's profile_id
CREATE OR REPLACE FUNCTION public.register_native_push_device(
    p_device_label TEXT DEFAULT NULL,
    p_profile_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_caller_profile_id UUID := public.current_profile_id();
    v_profile_id UUID := NULL;
    v_inst_id UUID := NULL;
    v_token TEXT;
    v_hash TEXT;
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL OR v_caller_profile_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mendaftarkan perangkat Android.';
        END IF;
        IF p_profile_id IS NOT NULL AND p_profile_id IS DISTINCT FROM v_caller_profile_id THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Tidak dapat mendaftarkan perangkat atas nama profil lain.';
        END IF;
        v_profile_id := v_caller_profile_id;
    ELSE
        v_profile_id := COALESCE(p_profile_id, v_caller_profile_id);
    END IF;

    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil tidak ditemukan.';
    END IF;

    SELECT institution_id INTO v_inst_id
    FROM public.profiles
    WHERE id = v_profile_id AND status = 'active';

    IF v_inst_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_INACTIVE: Akun pengguna tidak aktif.';
    END IF;

    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

    INSERT INTO public.native_push_devices (profile_id, institution_id, token_hash, device_label)
    VALUES (
        v_profile_id,
        v_inst_id,
        v_hash,
        COALESCE(NULLIF(trim(p_device_label), ''), 'Android APK')
    );

    RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_native_push_device(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_native_push_device(TEXT, UUID) TO authenticated, service_role;

-- ==============================================================================
-- 4. APP_MASTER_CONFIGS LOCKDOWN (NO ANON READ, STRICT WRITE AUTHORIZATION)
-- ==============================================================================

DROP POLICY IF EXISTS "app_master_configs_select_all" ON public.app_master_configs;
DROP POLICY IF EXISTS "app_master_configs_manage_admin" ON public.app_master_configs;
DROP POLICY IF EXISTS "app_master_configs_shared_state" ON public.app_master_configs;

-- Authenticated read only: shared_* and telemetry keys restricted to HR / Super Admin
CREATE POLICY "app_master_configs_select_authenticated"
    ON public.app_master_configs FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR (
            key NOT LIKE 'shared_%'
            AND key <> 'native_push_poll_telemetry_v1'
            AND key NOT ILIKE '%secret%'
            AND key NOT ILIKE '%token%'
        )
    );

CREATE POLICY "app_master_configs_manage_admin"
    ON public.app_master_configs FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (
        (public.is_super_admin() OR public.has_role('admin_hr'))
        AND key <> 'native_push_poll_telemetry_v1'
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
BEGIN
    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengubah konfigurasi sistem.';
        END IF;
        IF NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi master.';
        END IF;
        IF p_key = 'native_push_poll_telemetry_v1' THEN
            RAISE EXCEPTION 'FORBIDDEN_KEY: Kunci telemetri sistem hanya dikelola server.';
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

-- ==============================================================================
-- 5. NON-RECURSIVE HARDENED RLS FOR LEAVE REQUESTS & APPROVAL WORKFLOWS
-- ==============================================================================

-- 5.1 Leave integrity & anti-self-approval trigger
CREATE OR REPLACE FUNCTION public.trg_enforce_leave_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_inst UUID;
    v_caller_emp UUID;
BEGIN
    v_caller_emp := public.current_employee_id();

    IF NOT public.is_service_or_postgres_context() AND auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF TG_OP = 'INSERT' THEN
            IF NOT public.has_role('admin_hr') THEN
                NEW.employee_id := v_caller_emp;
                NEW.status := 'submitted';
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            IF OLD.employee_id = v_caller_emp AND NOT (
                public.has_role('admin_hr', OLD.institution_id)
                OR public.has_role('kepala_cabang', OLD.institution_id)
                OR public.has_role('kepala_divisi', OLD.institution_id)
                OR public.has_role('kepala_unit', OLD.institution_id)
            ) THEN
                -- Pegawai may only cancel their own active/submitted request
                IF NEW.status NOT IN ('submitted', 'cancelled') OR OLD.status IN ('approved', 'rejected', 'cancelled') THEN
                    RAISE EXCEPTION 'FORBIDDEN_STATUS_TRANSITION: Tidak berhak mengubah status pengajuan cuti.';
                END IF;
                NEW.employee_id := OLD.employee_id;
            END IF;
            -- Prevent self-approval unless super_admin
            IF OLD.employee_id = v_caller_emp AND NEW.status IN ('approved', 'rejected') THEN
                RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pegawai tidak dapat menyetujui atau menolak pengajuan cuti miliknya sendiri.';
            END IF;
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

DROP TRIGGER IF EXISTS trg_protect_leave_integrity ON public.leave_requests;
CREATE TRIGGER trg_protect_leave_integrity
    BEFORE INSERT OR UPDATE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_leave_integrity();

-- Drop all prior leave_requests policies and enforce scoped access
DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_authenticated" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert_authenticated" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_authenticated" ON public.leave_requests;

CREATE POLICY "leave_requests_select_hardened"
    ON public.leave_requests FOR SELECT
    TO authenticated
    USING (public.can_access_employee(employee_id));

CREATE POLICY "leave_requests_insert_hardened"
    ON public.leave_requests FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status = 'submitted'
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "leave_requests_update_hardened"
    ON public.leave_requests FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('submitted', 'in_review')
        )
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('submitted', 'cancelled')
        )
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    );

-- 5.2 Non-recursive SECURITY DEFINER helpers for approval_instances & approval_instance_steps
-- Eliminates PostgreSQL 42P17 mutual-recursion without opening policies to USING (true).
CREATE OR REPLACE FUNCTION public.can_access_approval_instance(p_instance_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst RECORD;
    v_leave_emp UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN TRUE;
    END IF;

    SELECT id, entity_type, entity_id INTO v_inst
    FROM public.approval_instances
    WHERE id = p_instance_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_inst.entity_type = 'leave_request' THEN
        SELECT employee_id INTO v_leave_emp FROM public.leave_requests WHERE id = v_inst.entity_id;
        IF v_leave_emp IS NOT NULL AND public.can_access_employee(v_leave_emp) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.approval_instance_steps s
        WHERE s.instance_id = p_instance_id
          AND (
              s.assigned_profile_id = public.current_profile_id()
              OR s.effective_approver_id = public.current_profile_id()
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_update_approval_instance(p_instance_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst RECORD;
    v_leave RECORD;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() THEN
        RETURN TRUE;
    END IF;

    SELECT id, entity_type, entity_id INTO v_inst
    FROM public.approval_instances
    WHERE id = p_instance_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_inst.entity_type = 'leave_request' THEN
        SELECT employee_id, institution_id INTO v_leave
        FROM public.leave_requests WHERE id = v_inst.entity_id;

        IF v_leave.employee_id = public.current_employee_id() THEN
            -- Owner may interact when cancelling own workflow
            RETURN TRUE;
        END IF;

        IF v_leave.employee_id IS NOT NULL AND public.can_access_employee(v_leave.employee_id) AND (
            public.has_role('admin_hr', v_leave.institution_id)
            OR public.has_role('kepala_cabang', v_leave.institution_id)
            OR public.has_role('kepala_divisi', v_leave.institution_id)
            OR public.has_role('kepala_unit', v_leave.institution_id)
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.approval_instance_steps s
        WHERE s.instance_id = p_instance_id
          AND (
              s.assigned_profile_id = public.current_profile_id()
              OR s.effective_approver_id = public.current_profile_id()
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_insert_approval_instance_for_entity(p_entity_type TEXT, p_entity_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave RECORD;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() THEN
        RETURN TRUE;
    END IF;

    IF p_entity_type = 'leave_request' THEN
        SELECT employee_id, institution_id INTO v_leave
        FROM public.leave_requests WHERE id = p_entity_id;
        IF NOT FOUND THEN
            RETURN FALSE;
        END IF;
        RETURN (
            v_leave.employee_id = public.current_employee_id()
            OR public.has_role('admin_hr', v_leave.institution_id)
        );
    END IF;

    RETURN public.has_role('admin_hr');
END;
$$;

-- Trigger preventing self-approval on approval_instance_steps / approval_instances
CREATE OR REPLACE FUNCTION public.trg_prevent_self_approval_step()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave_emp UUID;
    v_caller_emp UUID := public.current_employee_id();
BEGIN
    IF NOT public.is_service_or_postgres_context() AND auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF TG_TABLE_NAME = 'approval_instance_steps' AND NEW.status IN ('approved', 'rejected') THEN
            SELECT lr.employee_id INTO v_leave_emp
            FROM public.approval_instances ai
            JOIN public.leave_requests lr ON lr.id = ai.entity_id
            WHERE ai.id = NEW.instance_id AND ai.entity_type = 'leave_request';

            IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memproses persetujuan cutinya sendiri.';
            END IF;
        ELSIF TG_TABLE_NAME = 'approval_instances' AND NEW.status IN ('approved', 'rejected') THEN
            IF NEW.entity_type = 'leave_request' THEN
                SELECT employee_id INTO v_leave_emp FROM public.leave_requests WHERE id = NEW.entity_id;
                IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memutuskan persetujuan cutinya sendiri.';
                END IF;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_self_approval_instance ON public.approval_instances;
CREATE TRIGGER trg_prevent_self_approval_instance
    BEFORE UPDATE ON public.approval_instances
    FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_self_approval_step();

DROP TRIGGER IF EXISTS trg_prevent_self_approval_step ON public.approval_instance_steps;
CREATE TRIGGER trg_prevent_self_approval_step
    BEFORE INSERT OR UPDATE ON public.approval_instance_steps
    FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_self_approval_step();

-- Replace USING (true) policies on approval_instances and approval_instance_steps
DROP POLICY IF EXISTS "approval_instances_select" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_modify" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_select_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_insert_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_update_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_select_all_auth" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_insert_all_auth" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_update_all_auth" ON public.approval_instances;

CREATE POLICY "approval_instances_select_hardened"
    ON public.approval_instances FOR SELECT
    TO authenticated
    USING (public.can_access_approval_instance(id));

CREATE POLICY "approval_instances_insert_hardened"
    ON public.approval_instances FOR INSERT
    TO authenticated
    WITH CHECK (public.can_insert_approval_instance_for_entity(entity_type, entity_id));

CREATE POLICY "approval_instances_update_hardened"
    ON public.approval_instances FOR UPDATE
    TO authenticated
    USING (public.can_update_approval_instance(id))
    WITH CHECK (public.can_update_approval_instance(id));

DROP POLICY IF EXISTS "approval_steps_select" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_modify" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_select_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_insert_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_update_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_select_all_auth" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_insert_all_auth" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_update_all_auth" ON public.approval_instance_steps;

CREATE POLICY "approval_steps_select_hardened"
    ON public.approval_instance_steps FOR SELECT
    TO authenticated
    USING (public.can_access_approval_instance(instance_id));

CREATE POLICY "approval_steps_insert_hardened"
    ON public.approval_instance_steps FOR INSERT
    TO authenticated
    WITH CHECK (public.can_update_approval_instance(instance_id));

CREATE POLICY "approval_steps_update_hardened"
    ON public.approval_instance_steps FOR UPDATE
    TO authenticated
    USING (public.can_update_approval_instance(instance_id))
    WITH CHECK (public.can_update_approval_instance(instance_id));

-- ==============================================================================
-- 6. PERMISSION REQUESTS & NOTIFICATIONS HARDENING
-- ==============================================================================

-- 6.1 Scope permission_requests strictly via can_access_employee() (division/unit/branch aware)
DROP POLICY IF EXISTS "permission_requests_select" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_insert" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_update" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_delete" ON public.permission_requests;

CREATE POLICY "permission_requests_select"
    ON public.permission_requests FOR SELECT
    TO authenticated
    USING (public.can_access_employee(employee_id));

CREATE POLICY "permission_requests_insert"
    ON public.permission_requests FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND status IN ('pending', 'pending_kadiv', 'pending_hr')
        )
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "permission_requests_update"
    ON public.permission_requests FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('pending', 'pending_kadiv', 'pending_hr')
        )
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('pending', 'pending_kadiv', 'pending_hr', 'cancelled')
        )
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

CREATE POLICY "permission_requests_delete"
    ON public.permission_requests FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr', institution_id)
    );

-- 6.2 Notifications: drop permissive INSERT policy & enforce branch scope + relative action_url
DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
DROP POLICY IF EXISTS "Authenticated users create notifications" ON public.notifications;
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
            OR (
                public.has_role('admin_hr')
                AND (
                    institution_id IS NULL
                    OR institution_id IN (SELECT public.current_user_institution_ids())
                )
            )
            OR (
                public.has_role('admin_payroll')
                AND (
                    institution_id IS NULL
                    OR institution_id IN (SELECT public.current_user_institution_ids())
                )
            )
            OR (
                COALESCE(target_scope, 'user') <> 'all'
                AND (
                    institution_id IS NULL
                    OR institution_id IN (SELECT public.current_user_institution_ids())
                )
            )
        )
    );

-- Tighten SELECT & UPDATE policies on notifications (branch-scoped target_role & read_at-only guard)
DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
DROP POLICY IF EXISTS "notifications_select_hardened" ON public.notifications;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users view relevant notifications" ON public.notifications;
CREATE POLICY "Users view relevant notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR recipient_id = public.current_profile_id()
        OR (employee_id IS NOT NULL AND employee_id = public.current_employee_id())
        OR target_id = public.current_profile_id()::TEXT
        OR (public.current_employee_id() IS NOT NULL AND target_id = public.current_employee_id()::TEXT)
        OR (
            COALESCE(target_scope, 'user') = 'all'
            AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids()))
        )
        OR (
            target_role IS NOT NULL
            AND public.has_role(target_role, institution_id)
        )
    );

DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
DROP POLICY IF EXISTS "notifications_update_hardened" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;
CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR recipient_id = public.current_profile_id()
        OR (employee_id IS NOT NULL AND employee_id = public.current_employee_id())
        OR target_id = public.current_profile_id()::TEXT
        OR (public.current_employee_id() IS NOT NULL AND target_id = public.current_employee_id()::TEXT)
        OR (
            target_role IS NOT NULL
            AND public.has_role(target_role, institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR recipient_id = public.current_profile_id()
        OR (employee_id IS NOT NULL AND employee_id = public.current_employee_id())
        OR target_id = public.current_profile_id()::TEXT
        OR (public.current_employee_id() IS NOT NULL AND target_id = public.current_employee_id()::TEXT)
        OR (
            target_role IS NOT NULL
            AND public.has_role(target_role, institution_id)
        )
    );

CREATE OR REPLACE FUNCTION public.trg_protect_notification_payload()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_service_or_postgres_context() AND auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        NEW.recipient_id := OLD.recipient_id;
        NEW.employee_id := OLD.employee_id;
        NEW.institution_id := OLD.institution_id;
        NEW.target_scope := OLD.target_scope;
        NEW.target_id := OLD.target_id;
        NEW.target_role := OLD.target_role;
        NEW.title := OLD.title;
        NEW.body := OLD.body;
        NEW.action_url := OLD.action_url;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_notification_payload ON public.notifications;
CREATE TRIGGER trg_protect_notification_payload
    BEFORE UPDATE ON public.notifications
    FOR EACH ROW EXECUTE FUNCTION public.trg_protect_notification_payload();

-- ==============================================================================
-- 7. PAYROLL LOCKED IMMUTABILITY & AUDIT LOGS HARDENING
-- ==============================================================================

-- 7.1 Enforce locked paychecks & payroll_periods immutability at DB level
CREATE OR REPLACE FUNCTION public.trg_enforce_payroll_lock_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old_frozen JSONB;
    v_new_frozen JSONB;
BEGIN
    IF public.is_service_or_postgres_context() THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'paychecks' THEN
        IF TG_OP = 'DELETE' AND OLD.status IN ('locked', 'published', 'reissued') THEN
            RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Slip gaji final/terkunci tidak dapat dihapus.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status = 'locked' THEN
            -- Allow only controlled cancel/reissue state transition while freezing monetary/identity fields
            IF NEW.status NOT IN ('locked', 'cancelled') THEN
                RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Slip gaji terkunci hanya dapat dibatalkan via cancel/reissue.';
            END IF;

            v_old_frozen := to_jsonb(OLD) - ARRAY['status', 'updated_at', 'cancelled_at', 'cancelled_reason'];
            v_new_frozen := to_jsonb(NEW) - ARRAY['status', 'updated_at', 'cancelled_at', 'cancelled_reason'];

            IF v_old_frozen IS DISTINCT FROM v_new_frozen THEN
                RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Komponen angka & identitas slip gaji terkunci tidak dapat diubah.';
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'payroll_periods' THEN
        IF TG_OP = 'DELETE' AND OLD.status IN ('locked', 'closed', 'published') THEN
            RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Periode penggajian final/terkunci tidak dapat dihapus.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status IN ('locked', 'closed') THEN
            IF NEW.status NOT IN ('locked', 'closed') THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Periode penggajian yang sudah terkunci tidak dapat dibuka kembali.';
            END IF;

            v_old_frozen := to_jsonb(OLD) - ARRAY['status', 'updated_at', 'closed_at'];
            v_new_frozen := to_jsonb(NEW) - ARRAY['status', 'updated_at', 'closed_at'];

            IF v_old_frozen IS DISTINCT FROM v_new_frozen THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Metadata periode penggajian terkunci tidak dapat diubah.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_paychecks_lock_immutability ON public.paychecks;
CREATE TRIGGER trg_paychecks_lock_immutability
    BEFORE UPDATE OR DELETE ON public.paychecks
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_payroll_lock_immutability();

DROP TRIGGER IF EXISTS trg_payroll_periods_lock_immutability ON public.payroll_periods;
CREATE TRIGGER trg_payroll_periods_lock_immutability
    BEFORE UPDATE OR DELETE ON public.payroll_periods
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_payroll_lock_immutability();

-- 7.2 Tighten audit_logs INSERT policy against actor_id spoofing
DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_authenticated"
    ON public.audit_logs FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            actor_id IS NULL
            OR actor_id = public.current_profile_id()
            OR public.is_super_admin()
        )
    );

-- ==============================================================================
-- 8. PUBLIC RECRUITMENT PORTAL HARDENING (RATE LIMIT & STATUS INTEGRITY)
-- ==============================================================================

DO $$
BEGIN
    IF to_regclass('public.applications') IS NOT NULL THEN
        REVOKE ALL ON TABLE public.applications FROM anon, PUBLIC;
        GRANT INSERT ON TABLE public.applications TO anon;
    END IF;
    IF to_regclass('public.application_rate_limits') IS NOT NULL THEN
        REVOKE ALL ON TABLE public.application_rate_limits FROM anon, PUBLIC;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_enforce_application_submission_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job RECORD;
    v_clean_email TEXT;
    v_recent_count INT;
BEGIN
    IF public.is_service_or_postgres_context()
       OR public.is_super_admin()
       OR public.has_role('admin_hr') THEN
        RETURN NEW;
    END IF;

    SELECT id, institution_id, status, deadline INTO v_job
    FROM public.job_postings
    WHERE id = NEW.job_id;

    IF NOT FOUND OR v_job.status <> 'published' OR v_job.deadline < CURRENT_DATE THEN
        RAISE EXCEPTION 'JOB_NOT_OPEN: Lowongan sudah ditutup atau tidak ditemukan.';
    END IF;

    v_clean_email := lower(trim(COALESCE(NEW.email, '')));
    IF v_clean_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'INVALID_EMAIL: Alamat email pelamar tidak valid.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.applications a
        WHERE a.job_id = NEW.job_id AND lower(a.email) = v_clean_email
    ) THEN
        RAISE EXCEPTION 'DUPLICATE_APPLICATION: Email ini sudah melamar pada posisi yang sama.';
    END IF;

    SELECT COUNT(*) INTO v_recent_count
    FROM public.applications a
    WHERE lower(a.email) = v_clean_email
      AND a.created_at > now() - INTERVAL '1 hour';

    IF v_recent_count >= 3 THEN
        RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED: Terlalu banyak pengajuan lamaran dalam waktu singkat.';
    END IF;

    -- Force initial server-side pipeline fields (block status/score tampering)
    NEW.email := v_clean_email;
    NEW.institution_id := COALESCE(v_job.institution_id, NEW.institution_id);
    NEW.status := 'applied';
    NEW.pipeline_stage := 'administrasi';
    NEW.interview_score := NULL;
    NEW.practical_score := NULL;
    NEW.converted_employee_id := NULL;
    NEW.converted_at := NULL;
    NEW.converted_by := NULL;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_application_submission_guard ON public.applications;
CREATE TRIGGER trg_application_submission_guard
    BEFORE INSERT ON public.applications
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_application_submission_guard();

DROP POLICY IF EXISTS "Public apply for job" ON public.applications;
CREATE POLICY "Public apply for job"
    ON public.applications FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        status = 'applied'
        AND pipeline_stage = 'administrasi'
        AND converted_employee_id IS NULL
        AND converted_at IS NULL
        AND converted_by IS NULL
        AND interview_score IS NULL
        AND practical_score IS NULL
        AND length(trim(COALESCE(applicant_name, ''))) >= 2
        AND length(trim(COALESCE(email, ''))) >= 5
        AND length(trim(COALESCE(phone, ''))) >= 6
        AND EXISTS (
            SELECT 1
            FROM public.job_postings jp
            WHERE jp.id = job_id
              AND jp.status = 'published'
              AND jp.deadline >= CURRENT_DATE
        )
    );
