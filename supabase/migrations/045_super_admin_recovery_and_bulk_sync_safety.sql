-- ==============================================================================
-- Migration: 045_super_admin_recovery_and_bulk_sync_safety.sql
-- Description:
--   1. Restores & strengthens LAST_SUPER_ADMIN protection in
--      public.check_privilege_escalation() (accidentally omitted in 039) on
--      DELETE and UPDATE of public.role_assignments, plus adds a trigger on
--      public.profiles to block deactivating/deleting the last Super Admin.
--   2. Recovers & consolidates the canonical Super Admin + Pegawai account for
--      bagus.hidayatullah.040@attibyan.sch.id (BAGUS HIDAYATULLAH, S.Pd. /
--      TYB-IKH-260040) idempotently WITHOUT altering his existing Auth password.
--   3. Hardens upsert_provisioned_profile() and sync_bulk_user_accounts() so
--      bulk account provisioning / synchronization can NEVER overwrite an
--      existing canonical profile's name/email/employee link or strip elevated roles.
--   4. Documents optional Break-Glass / Dedicated non-employee Super Admin
--      account creation procedure for maximum operational resilience.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================

-- ==============================================================================
-- 1. RESTORE & HARDEN LAST_SUPER_ADMIN SAFEGUARDS ON ROLE_ASSIGNMENTS & PROFILES
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_super_admin_role_id UUID;
    v_other_active_super_admins INTEGER;
    v_old_profile_active BOOLEAN := FALSE;
    v_new_profile_active BOOLEAN := FALSE;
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

    SELECT id INTO v_super_admin_role_id
    FROM public.roles
    WHERE code = 'super_admin'
    LIMIT 1;

    -- Prevent deleting the last active super_admin assignment
    IF TG_OP = 'DELETE' THEN
        IF v_super_admin_role_id IS NOT NULL AND OLD.role_id = v_super_admin_role_id THEN
            SELECT EXISTS (
                SELECT 1 FROM public.profiles WHERE id = OLD.profile_id AND status = 'active'
            ) INTO v_old_profile_active;

            IF v_old_profile_active THEN
                SELECT count(DISTINCT p.id)
                INTO v_other_active_super_admins
                FROM public.role_assignments ra
                JOIN public.profiles p ON p.id = ra.profile_id
                WHERE ra.role_id = v_super_admin_role_id
                  AND p.status = 'active'
                  AND p.id <> OLD.profile_id;

                IF COALESCE(v_other_active_super_admins, 0) < 1 THEN
                    RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.';
                END IF;
            END IF;
        END IF;
        RETURN OLD;
    END IF;

    -- Prevent updating a super_admin row to a lower role or moving it to a different/inactive profile
    IF TG_OP = 'UPDATE' AND v_super_admin_role_id IS NOT NULL AND OLD.role_id = v_super_admin_role_id THEN
        IF NEW.role_id IS DISTINCT FROM OLD.role_id OR NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
            SELECT EXISTS (
                SELECT 1 FROM public.profiles WHERE id = OLD.profile_id AND status = 'active'
            ) INTO v_old_profile_active;

            IF NEW.role_id = v_super_admin_role_id THEN
                SELECT EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = NEW.profile_id AND status = 'active'
                ) INTO v_new_profile_active;
            END IF;

            IF v_old_profile_active AND NOT (NEW.role_id = v_super_admin_role_id AND v_new_profile_active) THEN
                SELECT count(DISTINCT p.id)
                INTO v_other_active_super_admins
                FROM public.role_assignments ra
                JOIN public.profiles p ON p.id = ra.profile_id
                WHERE ra.role_id = v_super_admin_role_id
                  AND p.status = 'active'
                  AND p.id <> OLD.profile_id;

                IF COALESCE(v_other_active_super_admins, 0) < 1 THEN
                    RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat mengubah atau memindahkan peran Super Admin terakhir di sistem.';
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.role_assignments;
CREATE TRIGGER trg_prevent_privilege_escalation
    BEFORE INSERT OR UPDATE OR DELETE ON public.role_assignments
    FOR EACH ROW EXECUTE FUNCTION public.check_privilege_escalation();

CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_profile_disable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_super_admin_role_id UUID;
    v_target_is_super BOOLEAN := FALSE;
    v_other_active_super_admins INTEGER := 0;
BEGIN
    SELECT id INTO v_super_admin_role_id
    FROM public.roles
    WHERE code = 'super_admin'
    LIMIT 1;

    IF v_super_admin_role_id IS NULL THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
    END IF;

    -- Only guard when an active profile holding super_admin is being deactivated or deleted
    IF OLD.status = 'active' AND (TG_OP = 'DELETE' OR NEW.status IS DISTINCT FROM 'active') THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.role_assignments ra
            WHERE ra.profile_id = OLD.id
              AND ra.role_id = v_super_admin_role_id
        ) INTO v_target_is_super;

        IF v_target_is_super THEN
            SELECT count(DISTINCT p.id)
            INTO v_other_active_super_admins
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE ra.role_id = v_super_admin_role_id
              AND p.status = 'active'
              AND p.id <> OLD.id;

            IF COALESCE(v_other_active_super_admins, 0) < 1 THEN
                RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat menonaktifkan atau menghapus profil Super Admin terakhir di sistem.';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_last_super_admin_profile_disable ON public.profiles;
CREATE TRIGGER trg_prevent_last_super_admin_profile_disable
    BEFORE UPDATE OF status OR DELETE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.prevent_last_super_admin_profile_disable();

-- ==============================================================================
-- 2. IMMEDIATE SUPER ADMIN RECOVERY FOR bagus.hidayatullah.040@attibyan.sch.id
-- ==============================================================================

DO $$
DECLARE
    v_canonical_email CONSTANT TEXT := 'bagus.hidayatullah.040@attibyan.sch.id';
    v_canonical_code  CONSTANT TEXT := 'TYB-IKH-260040';
    v_canonical_name  TEXT := 'BAGUS HIDAYATULLAH, S.Pd.';
    v_ikhwan_id       UUID;
    v_auth_id         UUID;
    v_emp_id          UUID;
    v_emp_name        TEXT;
    v_profile_id      UUID;
    v_prof_inst_id    UUID;
    v_super_role_id   UUID;
    v_pegawai_role_id UUID;
    v_before_roles    TEXT[] := ARRAY[]::TEXT[];
    v_dup_rec         RECORD;
BEGIN
    -- 2.1 Resolve canonical Ikhwan institution
    SELECT id INTO v_ikhwan_id
    FROM public.institutions
    WHERE id = '11111111-1111-1111-1111-111111111111'::UUID
       OR slug = 'ikhwan'
    ORDER BY (id = '11111111-1111-1111-1111-111111111111'::UUID) DESC
    LIMIT 1;

    -- 2.2 Resolve auth.users row WITHOUT altering user password
    SELECT id INTO v_auth_id
    FROM auth.users
    WHERE lower(email) = v_canonical_email
       OR lower(email) LIKE 'bagus.hidayatullah%'
    ORDER BY (lower(email) = v_canonical_email) DESC, created_at ASC
    LIMIT 1;

    IF v_auth_id IS NOT NULL THEN
        UPDATE auth.users
        SET deleted_at = NULL,
            banned_until = NULL,
            email_confirmed_at = COALESCE(email_confirmed_at, now()),
            raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
                'role_code', 'super_admin',
                'role_codes', jsonb_build_array('super_admin', 'pegawai'),
                'full_name', v_canonical_name
            ),
            updated_at = now()
        WHERE id = v_auth_id;
    END IF;

    -- 2.3 Resolve canonical employee record & restore email/active if overwritten by placeholder bulk sync
    SELECT id, full_name INTO v_emp_id, v_emp_name
    FROM public.employees
    WHERE upper(employee_code) = v_canonical_code
       OR lower(email) = v_canonical_email
       OR lower(full_name) LIKE '%bagus hidayatullah%'
    ORDER BY (upper(employee_code) = v_canonical_code) DESC,
             (lower(email) = v_canonical_email) DESC
    LIMIT 1;

    IF v_emp_id IS NOT NULL THEN
        v_canonical_name := COALESCE(NULLIF(trim(v_emp_name), ''), v_canonical_name);
        UPDATE public.employees
        SET email = v_canonical_email,
            active = true,
            updated_at = now()
        WHERE id = v_emp_id;
    END IF;

    -- 2.4 Locate canonical profile row (prefer exact email & linked auth_user_id)
    SELECT id INTO v_profile_id
    FROM public.profiles
    WHERE lower(email) = v_canonical_email
       OR (v_auth_id IS NOT NULL AND auth_user_id = v_auth_id)
       OR (v_emp_id IS NOT NULL AND employee_id = v_emp_id)
       OR lower(email) = 'tyb.ikh.260040@tibyan.sch.id'
       OR lower(email) LIKE 'bagus.hidayatullah%@%'
    ORDER BY
        (lower(email) = v_canonical_email) DESC,
        (v_auth_id IS NOT NULL AND auth_user_id = v_auth_id) DESC,
        (status = 'active') DESC,
        created_at ASC
    LIMIT 1;

    -- Snapshot previous roles before recovery for audit log
    IF v_profile_id IS NOT NULL THEN
        SELECT COALESCE(array_agg(r.code ORDER BY r.code), ARRAY[]::TEXT[])
        INTO v_before_roles
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        WHERE ra.profile_id = v_profile_id;

        -- Temporarily detach employee_id/auth_user_id on any duplicate alias stub profiles to avoid unique index violations
        UPDATE public.profiles
        SET employee_id = NULL,
            auth_user_id = NULL,
            updated_at = now()
        WHERE id <> v_profile_id
          AND (
              (v_emp_id IS NOT NULL AND employee_id = v_emp_id)
              OR (v_auth_id IS NOT NULL AND auth_user_id = v_auth_id)
          );

        UPDATE public.profiles
        SET email = v_canonical_email,
            full_name = v_canonical_name,
            auth_user_id = COALESCE(v_auth_id, auth_user_id),
            employee_id = COALESCE(v_emp_id, employee_id),
            institution_id = COALESCE(institution_id, v_ikhwan_id),
            status = 'active',
            updated_at = now()
        WHERE id = v_profile_id
        RETURNING institution_id INTO v_prof_inst_id;
    ELSIF v_ikhwan_id IS NOT NULL THEN
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email,
            status, preferred_language, preferred_theme
        ) VALUES (
            gen_random_uuid(), v_auth_id, v_emp_id, v_ikhwan_id, v_canonical_name,
            v_canonical_email, 'active', 'id', 'system'
        )
        RETURNING id, institution_id INTO v_profile_id, v_prof_inst_id;
    END IF;

    -- 2.5 Assign super_admin (global) + pegawai (institution) on canonical profile BEFORE cleaning duplicates
    SELECT id INTO v_super_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;
    SELECT id INTO v_pegawai_role_id FROM public.roles WHERE code = 'pegawai' LIMIT 1;

    IF v_profile_id IS NOT NULL AND v_super_role_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_profile_id AND role_id = v_super_role_id
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id, created_by
            ) VALUES (
                v_profile_id, v_super_role_id, NULL, 'global', NULL, v_profile_id
            );
        END IF;
    END IF;

    IF v_profile_id IS NOT NULL AND v_pegawai_role_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_profile_id AND role_id = v_pegawai_role_id
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id, created_by
            ) VALUES (
                v_profile_id,
                v_pegawai_role_id,
                COALESCE(v_prof_inst_id, v_ikhwan_id),
                'institution',
                COALESCE(v_prof_inst_id, v_ikhwan_id),
                v_profile_id
            );
        END IF;
    END IF;

    -- 2.6 Safely deactivate & neutralize any duplicate placeholder alias stub created for Bagus
    IF v_profile_id IS NOT NULL THEN
        FOR v_dup_rec IN
            SELECT id FROM public.profiles
            WHERE id <> v_profile_id
              AND (
                  lower(email) = 'tyb.ikh.260040@tibyan.sch.id'
                  OR lower(email) LIKE 'bagus.hidayatullah%@tibyan.sch.id'
              )
        LOOP
            UPDATE public.profiles
            SET status = 'inactive',
                employee_id = NULL,
                auth_user_id = NULL,
                updated_at = now()
            WHERE id = v_dup_rec.id;
        END LOOP;
    END IF;

    -- 2.7 Append recovery audit log
    IF v_profile_id IS NOT NULL AND to_regclass('public.audit_logs') IS NOT NULL THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            entity_type,
            entity_id,
            before_json,
            after_json,
            reason
        ) VALUES (
            NULL,
            'SUPER_ADMIN_RECOVERY',
            'profiles',
            v_profile_id,
            jsonb_build_object('email', v_canonical_email, 'role_codes', to_jsonb(v_before_roles)),
            jsonb_build_object('email', v_canonical_email, 'role_codes', jsonb_build_array('super_admin', 'pegawai')),
            'Pemulihan role Super Admin + Pegawai dan aktivasi ulang proteksi LAST_SUPER_ADMIN (Migration 045)'
        );
    END IF;
END;
$$;

-- ==============================================================================
-- 3. HARDEN BULK PROVISIONING FUNCTIONS AGAINST PROFILE RESET & ROLE DOWNGRADE
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.upsert_provisioned_profile(
    p_auth_user_id UUID,
    p_email TEXT,
    p_full_name TEXT,
    p_phone TEXT,
    p_role_code TEXT,
    p_institution_id UUID,
    p_employee_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_id UUID;
    v_existing_email TEXT;
    v_existing_auth_id UUID;
    v_role_id UUID;
    v_role_code TEXT := COALESCE(NULLIF(trim(p_role_code), ''), 'pegawai');
    v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_is_global BOOLEAN;
BEGIN
    IF p_institution_id IS NULL OR v_clean_email = '' THEN
        RETURN NULL;
    END IF;

    -- Locate existing profile by auth_user_id, email, OR linked employee_id
    IF p_auth_user_id IS NOT NULL THEN
        SELECT id, lower(email), auth_user_id
        INTO v_profile_id, v_existing_email, v_existing_auth_id
        FROM public.profiles
        WHERE auth_user_id = p_auth_user_id
        LIMIT 1;
    END IF;

    IF v_profile_id IS NULL THEN
        SELECT id, lower(email), auth_user_id
        INTO v_profile_id, v_existing_email, v_existing_auth_id
        FROM public.profiles
        WHERE lower(email) = v_clean_email
          AND (auth_user_id IS NULL OR p_auth_user_id IS NULL OR auth_user_id = p_auth_user_id)
        LIMIT 1;
    END IF;

    IF v_profile_id IS NULL AND p_employee_id IS NOT NULL THEN
        SELECT id, lower(email), auth_user_id
        INTO v_profile_id, v_existing_email, v_existing_auth_id
        FROM public.profiles
        WHERE employee_id = p_employee_id
          AND status = 'active'
        ORDER BY updated_at DESC
        LIMIT 1;

        -- If employee already holds an active canonical profile under a different email (e.g. @attibyan.sch.id),
        -- abort overwriting or attaching placeholder role to it.
        IF v_profile_id IS NOT NULL AND v_existing_email IS DISTINCT FROM v_clean_email THEN
            RETURN v_profile_id;
        END IF;
    END IF;

    IF v_profile_id IS NOT NULL THEN
        -- Non-destructive patch: NEVER overwrite custom name, email, status, or institution_id
        -- of an already linked Auth profile during bulk sync.
        IF v_existing_auth_id IS NOT NULL THEN
            UPDATE public.profiles
            SET employee_id = COALESCE(employee_id, p_employee_id),
                phone = COALESCE(NULLIF(phone, ''), NULLIF(trim(p_phone), '')),
                updated_at = now()
            WHERE id = v_profile_id;
        ELSE
            UPDATE public.profiles
            SET auth_user_id = COALESCE(auth_user_id, p_auth_user_id),
                full_name = COALESCE(NULLIF(trim(full_name), ''), NULLIF(trim(p_full_name), ''), split_part(v_clean_email, '@', 1)),
                phone = COALESCE(NULLIF(phone, ''), NULLIF(trim(p_phone), '')),
                employee_id = COALESCE(employee_id, p_employee_id),
                institution_id = COALESCE(institution_id, p_institution_id),
                updated_at = now()
            WHERE id = v_profile_id;
        END IF;
    ELSE
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email, phone,
            status, preferred_language, preferred_theme
        )
        VALUES (
            gen_random_uuid(), p_auth_user_id, p_employee_id, p_institution_id,
            COALESCE(NULLIF(trim(p_full_name), ''), split_part(v_clean_email, '@', 1)),
            v_clean_email, NULLIF(trim(p_phone), ''),
            'active', 'id', 'system'
        )
        RETURNING id INTO v_profile_id;
    END IF;

    -- Additive-only role assignment; if target already holds an elevated role, never strip or downgrade
    SELECT id INTO v_role_id FROM public.roles WHERE code = v_role_code LIMIT 1;
    IF v_role_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        v_is_global := v_role_code IN ('super_admin', 'pembina_yayasan');
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_profile_id AND role_id = v_role_id
        ) THEN
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
            VALUES (
                v_profile_id,
                v_role_id,
                CASE WHEN v_is_global THEN NULL ELSE p_institution_id END,
                CASE WHEN v_is_global THEN 'global' ELSE 'institution' END,
                CASE WHEN v_is_global THEN NULL ELSE p_institution_id END
            )
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;

    RETURN v_profile_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_bulk_user_accounts(p_accounts JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_processed_count INT := 0;
    v_skipped_protected INT := 0;
    v_auth_id UUID;
    v_email TEXT;
    v_role_code TEXT;
    v_inst_id UUID;
    v_emp_id UUID;
    v_profile_id UUID;
    v_existing_profile_id UUID;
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
        RETURN jsonb_build_object('processed', 0, 'skipped_protected', 0, 'status', 'invalid_payload');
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
                v_skipped_protected := v_skipped_protected + 1;
                CONTINUE;
            END IF;
            IF v_inst_id IS NULL OR NOT public.has_role('admin_hr', v_inst_id) THEN
                CONTINUE;
            END IF;
        END IF;

        v_emp_id := public.resolve_provisioning_employee(v_item->>'employee_id', v_email);

        -- Protect existing super_admin / pembina_yayasan accounts from bulk mutations
        SELECT p.id INTO v_existing_profile_id
        FROM public.profiles p
        WHERE (lower(p.email) = v_email OR (v_emp_id IS NOT NULL AND p.employee_id = v_emp_id))
          AND p.status = 'active'
          AND EXISTS (
              SELECT 1
              FROM public.role_assignments ra
              JOIN public.roles r ON r.id = ra.role_id
              WHERE ra.profile_id = p.id
                AND r.code IN ('super_admin', 'pembina_yayasan')
          )
        LIMIT 1;

        IF v_existing_profile_id IS NOT NULL THEN
            v_skipped_protected := v_skipped_protected + 1;
            CONTINUE;
        END IF;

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

    RETURN jsonb_build_object(
        'processed', v_processed_count,
        'skipped_protected', v_skipped_protected,
        'status', 'ok'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_provisioned_profile(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID) FROM anon, PUBLIC;
REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts(JSONB) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_bulk_user_accounts(JSONB) TO authenticated, service_role;

-- ==============================================================================
-- 4. OPSIONAL (RECOMMENDED PRODUCTION PRACTICE): AKUN BREAK-GLASS SUPER ADMIN TERPISAH
--    Catatan: Akun personal Bagus tetap bisa memegang dual-role (super_admin + pegawai)
--    dengan aman berkat guard di atas. Namun sebagai praktik terbaik produksi, buat
--    1 akun khusus 'super_admin' murni tanpa employee_id (employee_id = NULL) untuk
--    administrasi sistem & cadangan darurat (break-glass).
--    Langkah:
--      1. Buat user di Supabase Dashboard -> Authentication -> Users -> Add user
--         (mis. sysadmin@attibyan.sch.id) dengan password kuat tersendiri.
--      2. Setelah dibuat, jalankan blok di bawah ini dengan mengganti email target:
--
--    DO $$
--    DECLARE
--        v_email TEXT := 'sysadmin@attibyan.sch.id';
--        v_auth_id UUID;
--        v_prof_id UUID;
--        v_super_role_id UUID;
--    BEGIN
--        SELECT id INTO v_auth_id FROM auth.users WHERE lower(email) = lower(v_email) LIMIT 1;
--        SELECT id INTO v_prof_id FROM public.profiles WHERE lower(email) = lower(v_email) LIMIT 1;
--        SELECT id INTO v_super_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;
--        IF v_auth_id IS NOT NULL AND v_prof_id IS NOT NULL AND v_super_role_id IS NOT NULL THEN
--            UPDATE public.profiles SET employee_id = NULL, status = 'active' WHERE id = v_prof_id;
--            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
--            VALUES (v_prof_id, v_super_role_id, NULL, 'global', NULL)
--            ON CONFLICT DO NOTHING;
--        END IF;
--    END $$;
-- ==============================================================================
