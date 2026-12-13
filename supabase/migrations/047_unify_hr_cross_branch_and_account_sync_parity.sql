-- ==============================================================================
-- Migration: 047_unify_hr_cross_branch_and_account_sync_parity.sql
-- Description:
--   Menuntaskan akar masalah ketidaksinkronan jumlah akun & data pegawai antara:
--   1. Admin HR vs Super Admin (Admin HR diberi kewenangan Lintas Cabang
--      Yayasan: Ikhwan & Akhwat untuk Data Master Pegawai, Manajemen Pengguna,
--      Organisasi, Kontrak, Dokumen, Presensi, dan Provisioning Akun — tetap
--      tanpa kemampuan mengubah role_assignments langsung atau menyentuh akun
--      Super Admin / Pembina Yayasan).
--   2. Desktop vs Mobile Production / APK:
--      - Membersihkan employee_id pada baris profiles berstatus 'inactive'
--        (sisa deduplikasi 019) agar klien tidak membuat tombstone employee_id
--        yang menyembunyikan akun aktif karyawan tersebut di perangkat lain.
--      - Membersihkan entri tombstone palsu pada app_master_configs
--        ('deleted_account_tombstones') yang menunjuk ke profil aktif atau
--        pegawai nyata (TYB-*) aktif.
--      - Memperkuat upsert_provisioned_profile() & sync_bulk_user_accounts()
--        agar mengaktifkan kembali stub 'inactive' non-konflik tanpa duplikasi
--        dan mengembalikan daftar tepat 'synced_emails' & 'protected_emails'.
-- Idempotent: aman dijalankan berulang di Supabase SQL Editor.
-- ==============================================================================

-- ==============================================================================
-- 1. DATA REPAIR: BERSIHKAN INACTIVE PROFILE LINKS & TOMBSTONE PALSU
-- ==============================================================================
DO $$
DECLARE
    v_existing_tombstones JSONB := '[]'::JSONB;
    v_cleaned_tombstones JSONB := '[]'::JSONB;
    v_reactivated_count INT := 0;
BEGIN
    -- 1.1 Kosongkan employee_id pada seluruh baris profiles yang non-aktif ('inactive')
    --     agar tidak meracuni sinkronisasi klien atau men-trigger tombstone employee_id.
    IF to_regclass('public.profiles') IS NOT NULL THEN
        UPDATE public.profiles
        SET employee_id = NULL,
            updated_at = now()
        WHERE status = 'inactive'
          AND employee_id IS NOT NULL;

        -- 1.2 Jika ada pegawai nyata (TYB-*) aktif yang sama sekali belum punya profil
        --     active/suspended, namun memiliki profil 'inactive' ber-email sama persis
        --     di public.profiles, pulihkan statusnya menjadi 'active' & tautkan employee_id.
        IF to_regclass('public.employees') IS NOT NULL THEN
            WITH candidates AS (
                SELECT DISTINCT ON (e.id)
                    p.id AS profile_id,
                    e.id AS employee_id
                FROM public.employees e
                JOIN public.profiles p ON lower(trim(p.email)) = lower(trim(e.email))
                WHERE e.active = true
                  AND e.employee_code ILIKE 'TYB-%'
                  AND COALESCE(trim(e.email), '') <> ''
                  AND p.status = 'inactive'
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.profiles ap
                      WHERE ap.employee_id = e.id
                        AND ap.status IN ('active', 'suspended')
                  )
                ORDER BY e.id, (p.auth_user_id IS NOT NULL) DESC, p.updated_at DESC
            )
            UPDATE public.profiles p
            SET status = 'active',
                employee_id = c.employee_id,
                updated_at = now()
            FROM candidates c
            WHERE p.id = c.profile_id;

            GET DIAGNOSTICS v_reactivated_count = ROW_COUNT;
        END IF;
    END IF;

    -- 1.3 Bersihkan app_master_configs('deleted_account_tombstones') dari kunci palsu
    --     yang menunjuk profil/pegawai aktif nyata (pertahankan tombstone dummy/terhapus).
    IF to_regclass('public.app_master_configs') IS NOT NULL THEN
        SELECT CASE
            WHEN jsonb_typeof(value) = 'array' THEN value
            ELSE '[]'::JSONB
        END
        INTO v_existing_tombstones
        FROM public.app_master_configs
        WHERE key = 'deleted_account_tombstones'
        LIMIT 1;

        IF jsonb_array_length(COALESCE(v_existing_tombstones, '[]'::JSONB)) > 0 THEN
            SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::JSONB)
            INTO v_cleaned_tombstones
            FROM (
                SELECT lower(trim(val #>> '{}')) AS elem
                FROM jsonb_array_elements(v_existing_tombstones) AS val
            ) t
            WHERE elem IS NOT NULL
              AND elem <> ''
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.profiles p
                  WHERE p.status IN ('active', 'suspended')
                    AND (
                        lower(trim(p.email)) = t.elem
                        OR p.id::TEXT = t.elem
                        OR (p.employee_id IS NOT NULL AND p.employee_id::TEXT = t.elem)
                    )
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.employees e
                  WHERE e.active = true
                    AND e.employee_code ILIKE 'TYB-%'
                    AND (
                        e.id::TEXT = t.elem
                        OR lower(trim(e.employee_code)) = t.elem
                        OR (COALESCE(trim(e.email), '') <> '' AND lower(trim(e.email)) = t.elem)
                    )
              );

            UPDATE public.app_master_configs
            SET value = v_cleaned_tombstones,
                updated_at = now()
            WHERE key = 'deleted_account_tombstones';
        END IF;
    END IF;

    RAISE NOTICE 'Migration 047: reactivated_profiles=%', v_reactivated_count;
END;
$$;

-- ==============================================================================
-- 2. CROSS-BRANCH HR SCOPE FUNCTIONS & HARDENED RLS POLICIES
--    Admin HR memiliki akses lintas cabang (Ikhwan & Akhwat) pada modul HR,
--    sementara role cabang/divisi/unit lain tetap terisolasi ketat.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.has_role(check_role_code TEXT, check_institution_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE p.auth_user_id = auth.uid()
          AND p.status = 'active'
          AND (
            r.code = 'super_admin'
            OR (
                r.code = check_role_code
                AND (
                    r.code = 'admin_hr'
                    OR ra.scope_type = 'global'
                    OR check_institution_id IS NULL
                    OR ra.institution_id = check_institution_id
                )
            )
          )
    );
$$;

CREATE OR REPLACE FUNCTION public.current_user_institution_ids()
RETURNS TABLE (institution_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN QUERY SELECT id FROM public.institutions WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT inst_id FROM (
            SELECT p.institution_id AS inst_id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
            UNION
            SELECT ra.institution_id AS inst_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.institution_id IS NOT NULL
        ) AS user_institutions
        WHERE inst_id IS NOT NULL;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_user_division_ids()
RETURNS TABLE (division_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN QUERY SELECT id FROM public.divisions WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT div_id FROM (
            SELECT ra.scope_id AS div_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.scope_type = 'division'
              AND ra.scope_id IS NOT NULL
            UNION
            SELECT d.id AS div_id
            FROM public.divisions d
            JOIN public.role_assignments ra ON ra.institution_id = d.institution_id
            JOIN public.roles r ON r.id = ra.role_id
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND d.active = true
              AND r.code IN ('admin_hr', 'kepala_cabang')
            UNION
            SELECT d.id AS div_id
            FROM public.divisions d
            JOIN public.units u ON u.division_id = d.id
            JOIN public.employee_assignments ea ON ea.unit_id = u.id
            JOIN public.profiles p ON p.employee_id = ea.employee_id
            JOIN public.role_assignments ra ON ra.profile_id = p.id
            JOIN public.roles r ON r.id = ra.role_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND r.code = 'kepala_divisi'
              AND d.active = true
        ) AS division_set
        WHERE div_id IS NOT NULL;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_user_unit_ids()
RETURNS TABLE (unit_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN QUERY SELECT id FROM public.units WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT u_id FROM (
            SELECT ra.scope_id AS u_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.scope_type = 'unit'
              AND ra.scope_id IS NOT NULL
            UNION
            SELECT u.id AS u_id
            FROM public.units u
            WHERE u.active = true
              AND u.division_id IN (SELECT public.current_user_division_ids())
            UNION
            SELECT ea.unit_id AS u_id
            FROM public.employee_assignments ea
            JOIN public.profiles p ON p.employee_id = ea.employee_id
            JOIN public.role_assignments ra ON ra.profile_id = p.id
            JOIN public.roles r ON r.id = ra.role_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND r.code = 'kepala_unit'
        ) AS unit_set
        WHERE u_id IS NOT NULL;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_institution UUID;
    v_is_owner BOOLEAN;
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE auth_user_id = auth.uid() AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- 1. Super Admin, Pembina Yayasan, dan Admin HR memiliki visibilitas lintas cabang
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    -- 2. Self Access
    SELECT (employee_id = target_emp_id) INTO v_is_owner
    FROM public.profiles
    WHERE auth_user_id = auth.uid() AND status = 'active'
    LIMIT 1;

    IF v_is_owner IS TRUE THEN
        RETURN TRUE;
    END IF;

    SELECT institution_id INTO v_target_institution
    FROM public.employees
    WHERE id = target_emp_id;

    IF v_target_institution IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 3. Role cabang (Admin Payroll, Kepala Cabang, Recruiter) terisolasi pada cabangnya
    IF public.has_role('admin_payroll', v_target_institution)
       OR public.has_role('kepala_cabang', v_target_institution)
       OR public.has_role('recruiter', v_target_institution) THEN
        RETURN TRUE;
    END IF;

    -- 4. Atasan langsung
    IF EXISTS (
        SELECT 1
        FROM public.employee_assignments ea
        WHERE ea.employee_id = target_emp_id
          AND ea.manager_id = public.current_employee_id()
    ) THEN
        RETURN TRUE;
    END IF;

    -- 5. Kepala Unit
    IF public.has_role('kepala_unit', v_target_institution) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            WHERE ea.employee_id = target_emp_id
              AND ea.unit_id IN (SELECT public.current_user_unit_ids())
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    -- 6. Kepala Divisi
    IF public.has_role('kepala_divisi', v_target_institution) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            JOIN public.units u ON u.id = ea.unit_id
            WHERE ea.employee_id = target_emp_id
              AND u.division_id IN (SELECT public.current_user_division_ids())
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.employees
        WHERE id = target_emp_id
    );
END;
$$;

-- RLS Policies pada public.profiles & public.role_assignments
DROP POLICY IF EXISTS "profiles_select_scoped" ON public.profiles;
CREATE POLICY "profiles_select_scoped"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR auth_user_id = auth.uid()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

DROP POLICY IF EXISTS "profiles_insert_scoped" ON public.profiles;
CREATE POLICY "profiles_insert_scoped"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR auth_user_id = auth.uid()
    );

DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
CREATE POLICY "profiles_admin_update"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr')
            AND NOT EXISTS (
                SELECT 1
                FROM public.role_assignments ra
                JOIN public.roles r ON r.id = ra.role_id
                WHERE ra.profile_id = public.profiles.id
                  AND r.code IN ('super_admin', 'pembina_yayasan')
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr')
            AND NOT EXISTS (
                SELECT 1
                FROM public.role_assignments ra
                JOIN public.roles r ON r.id = ra.role_id
                WHERE ra.profile_id = public.profiles.id
                  AND r.code IN ('super_admin', 'pembina_yayasan')
            )
        )
    );

DROP POLICY IF EXISTS "role_assignments_select_scoped" ON public.role_assignments;
CREATE POLICY "role_assignments_select_scoped"
    ON public.role_assignments FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR profile_id = public.current_profile_id()
        OR (
            public.current_employee_id() IS NOT NULL
            AND profile_id IN (
                SELECT p.id
                FROM public.profiles p
                WHERE p.employee_id = public.current_employee_id()
            )
        )
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

-- ==============================================================================
-- 3. PROVISIONING TRIGGER & RPC HARDENING
--    - Mengizinkan Admin HR melakukan provisioning akun non-privileged lintas cabang
--      via RPC SECURITY DEFINER (tetap menolak eskalasi & DML langsung role_assignments).
--    - Mengaktifkan kembali stub profil 'inactive' tanpa menimbulkan duplicate error.
--    - Mengembalikan array exact 'synced_emails' pada sync_bulk_user_accounts.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_super_admin_role_id UUID;
    v_new_role_code TEXT;
    v_other_active_super_admins INTEGER;
    v_old_profile_active BOOLEAN := FALSE;
    v_new_profile_active BOOLEAN := FALSE;
    v_is_provisioning_rpc BOOLEAN := current_setting('app.provisioning_role_rpc', true) = '1';
BEGIN
    IF current_setting('role', true) = 'anon' THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Pengguna anonim tidak diizinkan mengubah role_assignments.';
    END IF;

    IF NOT public.is_service_or_postgres_context() THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengubah role_assignments.';
        END IF;

        IF NOT public.is_super_admin() THEN
            IF TG_OP = 'INSERT' AND v_is_provisioning_rpc AND public.has_role('admin_hr') THEN
                SELECT code INTO v_new_role_code
                FROM public.roles
                WHERE id = NEW.role_id
                LIMIT 1;

                IF v_new_role_code IS NULL OR v_new_role_code IN ('super_admin', 'pembina_yayasan') THEN
                    RAISE EXCEPTION 'FORBIDDEN_ROLE: Admin HR tidak berhak memberikan peran Super Admin atau Pembina Yayasan.';
                END IF;
            ELSE
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
            END IF;
        END IF;
    END IF;

    SELECT id INTO v_super_admin_role_id
    FROM public.roles
    WHERE code = 'super_admin'
    LIMIT 1;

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
    v_existing_status TEXT;
    v_active_emp_profile_id UUID;
    v_role_id UUID;
    v_role_code TEXT := COALESCE(NULLIF(trim(p_role_code), ''), 'pegawai');
    v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_is_global BOOLEAN;
BEGIN
    IF p_institution_id IS NULL OR v_clean_email = '' THEN
        RETURN NULL;
    END IF;

    IF p_auth_user_id IS NOT NULL THEN
        SELECT id, lower(email), auth_user_id, status
        INTO v_profile_id, v_existing_email, v_existing_auth_id, v_existing_status
        FROM public.profiles
        WHERE auth_user_id = p_auth_user_id
        LIMIT 1;
    END IF;

    IF v_profile_id IS NULL THEN
        SELECT id, lower(email), auth_user_id, status
        INTO v_profile_id, v_existing_email, v_existing_auth_id, v_existing_status
        FROM public.profiles
        WHERE lower(email) = v_clean_email
          AND (auth_user_id IS NULL OR p_auth_user_id IS NULL OR auth_user_id = p_auth_user_id)
        LIMIT 1;
    END IF;

    IF p_employee_id IS NOT NULL THEN
        SELECT id
        INTO v_active_emp_profile_id
        FROM public.profiles
        WHERE employee_id = p_employee_id
          AND status = 'active'
        ORDER BY updated_at DESC
        LIMIT 1;

        IF v_profile_id IS NULL AND v_active_emp_profile_id IS NOT NULL THEN
            SELECT lower(email) INTO v_existing_email
            FROM public.profiles
            WHERE id = v_active_emp_profile_id
            LIMIT 1;

            IF v_existing_email IS DISTINCT FROM v_clean_email THEN
                RETURN v_active_emp_profile_id;
            END IF;
            v_profile_id := v_active_emp_profile_id;
        END IF;
    END IF;

    IF v_profile_id IS NOT NULL THEN
        -- Jika baris yang cocok email-nya 'inactive' tetapi pegawai sudah punya profil aktif lain,
        -- pertahankan profil aktif kanonikal tersebut tanpa memicu bentrok uq_profiles_active_employee.
        IF v_existing_status = 'inactive'
           AND v_active_emp_profile_id IS NOT NULL
           AND v_active_emp_profile_id IS DISTINCT FROM v_profile_id THEN
            RETURN v_active_emp_profile_id;
        END IF;

        IF v_existing_auth_id IS NOT NULL THEN
            UPDATE public.profiles
            SET employee_id = CASE
                    WHEN v_active_emp_profile_id IS NULL OR v_active_emp_profile_id = v_profile_id
                        THEN COALESCE(employee_id, p_employee_id)
                    ELSE employee_id
                END,
                phone = COALESCE(NULLIF(phone, ''), NULLIF(trim(p_phone), '')),
                status = CASE WHEN status = 'inactive' THEN 'active' ELSE status END,
                updated_at = now()
            WHERE id = v_profile_id;
        ELSE
            UPDATE public.profiles
            SET auth_user_id = COALESCE(auth_user_id, p_auth_user_id),
                full_name = COALESCE(NULLIF(trim(full_name), ''), NULLIF(trim(p_full_name), ''), split_part(v_clean_email, '@', 1)),
                phone = COALESCE(NULLIF(phone, ''), NULLIF(trim(p_phone), '')),
                employee_id = CASE
                    WHEN v_active_emp_profile_id IS NULL OR v_active_emp_profile_id = v_profile_id
                        THEN COALESCE(employee_id, p_employee_id)
                    ELSE employee_id
                END,
                institution_id = COALESCE(institution_id, p_institution_id),
                status = CASE WHEN status = 'inactive' THEN 'active' ELSE status END,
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

    SELECT id INTO v_role_id FROM public.roles WHERE code = v_role_code LIMIT 1;
    IF v_role_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        v_is_global := v_role_code IN ('super_admin', 'pembina_yayasan');
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_profile_id AND role_id = v_role_id
        ) THEN
            PERFORM set_config('app.provisioning_role_rpc', '1', true);
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
            VALUES (
                v_profile_id,
                v_role_id,
                CASE WHEN v_is_global THEN NULL ELSE p_institution_id END,
                CASE WHEN v_is_global THEN 'global' ELSE 'institution' END,
                CASE WHEN v_is_global THEN NULL ELSE p_institution_id END
            )
            ON CONFLICT DO NOTHING;
            PERFORM set_config('app.provisioning_role_rpc', '0', true);
        END IF;
    END IF;

    RETURN v_profile_id;
END;
$$;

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
            IF NOT public.has_role('admin_hr') THEN
                RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak membuat akun.';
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
        'email', lower(trim(COALESCE(p_email, ''))),
        'full_name', p_full_name,
        'role_code', v_role_code,
        'institution_id', v_inst_id,
        'employee_id', v_emp_id
    );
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
    v_synced_emails JSONB := '[]'::JSONB;
    v_protected_emails JSONB := '[]'::JSONB;
    v_skipped_errors JSONB := '[]'::JSONB;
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
        RETURN jsonb_build_object(
            'processed', 0,
            'skipped_protected', 0,
            'synced_emails', '[]'::JSONB,
            'protected_emails', '[]'::JSONB,
            'skipped_errors', '[]'::JSONB,
            'status', 'invalid_payload'
        );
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
                v_protected_emails := v_protected_emails || jsonb_build_array(v_email);
                CONTINUE;
            END IF;
            IF v_inst_id IS NULL OR NOT public.has_role('admin_hr') THEN
                v_skipped_errors := v_skipped_errors || jsonb_build_array(
                    jsonb_build_object('email', v_email, 'error', 'MISSING_INSTITUTION_OR_HR_SCOPE')
                );
                CONTINUE;
            END IF;
        END IF;

        v_emp_id := public.resolve_provisioning_employee(v_item->>'employee_id', v_email);

        -- Lindungi akun super_admin / pembina_yayasan yang aktif agar tidak tertimpa sinkronisasi massal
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
            v_protected_emails := v_protected_emails || jsonb_build_array(v_email);
            CONTINUE;
        END IF;

        BEGIN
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
                v_synced_emails := v_synced_emails || jsonb_build_array(v_email);
            ELSE
                v_skipped_errors := v_skipped_errors || jsonb_build_array(
                    jsonb_build_object('email', v_email, 'error', 'UPSERT_RETURNED_NULL')
                );
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_skipped_errors := v_skipped_errors || jsonb_build_array(
                jsonb_build_object('email', v_email, 'error', SQLERRM)
            );
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'processed', v_processed_count,
        'skipped_protected', v_skipped_protected,
        'synced_emails', v_synced_emails,
        'protected_emails', v_protected_emails,
        'skipped_errors', v_skipped_errors,
        'status', 'ok'
    );
END;
$$;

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
            'institution_id', CASE WHEN v_caller_is_super THEN COALESCE(p_institution_id, v_profile.institution_id) ELSE v_profile.institution_id END,
            'employee_id', p_employee_id
        ),
        COALESCE(NULLIF(trim(p_reason), ''), 'Pembaruan data akun oleh admin')
    );

    RETURN jsonb_build_object('success', true, 'profile_id', p_profile_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_employee_admin(
    p_employee_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_uid UUID := auth.uid();
    v_caller_profile_id UUID;
    v_emp RECORD;
    v_has_final_paychecks BOOLEAN := FALSE;
BEGIN
    IF p_employee_id IS NULL THEN
        RAISE EXCEPTION 'ID pegawai wajib disertakan.';
    END IF;

    SELECT id, institution_id, employee_code, full_name, email
    INTO v_emp
    FROM public.employees
    WHERE id = p_employee_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'deleted', false,
            'reason', 'not_found'
        );
    END IF;

    IF NOT public.is_service_or_postgres_context() THEN
        IF NOT (
            public.is_super_admin()
            OR public.has_role('admin_hr')
        ) THEN
            RAISE EXCEPTION 'ACCESS_DENIED: Hanya Super Admin atau Admin HR yang berwenang menghapus data pegawai.';
        END IF;
    END IF;

    IF to_regclass('public.paychecks') IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.paychecks
            WHERE employee_id = p_employee_id
              AND status IN ('published', 'locked', 'reissued')
        )
        INTO v_has_final_paychecks;

        IF v_has_final_paychecks THEN
            RAISE EXCEPTION 'EMPLOYEE_HAS_FINAL_PAYCHECKS: Pegawai dengan riwayat slip gaji final tidak dapat dihapus permanen.';
        END IF;

        IF to_regclass('public.paycheck_items') IS NOT NULL THEN
            DELETE FROM public.paycheck_items
            WHERE paycheck_id IN (
                SELECT id FROM public.paychecks WHERE employee_id = p_employee_id
            );
        END IF;
        DELETE FROM public.paychecks WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.payroll_rows') IS NOT NULL THEN
        UPDATE public.payroll_rows
        SET matched_employee_id = NULL
        WHERE matched_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.official_letters') IS NOT NULL THEN
        DELETE FROM public.official_letters WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_assignments') IS NOT NULL THEN
        DELETE FROM public.employee_assignments
        WHERE employee_id = p_employee_id OR manager_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_history') IS NOT NULL THEN
        DELETE FROM public.employee_history WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_documents') IS NOT NULL THEN
        DELETE FROM public.employee_documents WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employment_contracts') IS NOT NULL THEN
        DELETE FROM public.employment_contracts WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.approval_instances') IS NOT NULL AND to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.approval_instances
        WHERE entity_type IN ('leave_request', 'leave_requests')
          AND entity_id IN (
              SELECT id FROM public.leave_requests WHERE employee_id = p_employee_id
          );
    END IF;

    IF to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.leave_requests WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.leave_balances') IS NOT NULL THEN
        DELETE FROM public.leave_balances WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_leave_quota_overrides') IS NOT NULL THEN
        DELETE FROM public.employee_leave_quota_overrides WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        DELETE FROM public.permission_requests WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.disciplinary_records') IS NOT NULL THEN
        DELETE FROM public.disciplinary_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_kpi_records') IS NOT NULL THEN
        DELETE FROM public.employee_kpi_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.work_sops') IS NOT NULL THEN
        UPDATE public.work_sops
        SET target_employee_id = NULL
        WHERE target_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.performance_objections') IS NOT NULL THEN
        DELETE FROM public.performance_objections WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.performance_reviews') IS NOT NULL THEN
        DELETE FROM public.performance_reviews WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.fingerprint_employee_mappings') IS NOT NULL THEN
        DELETE FROM public.fingerprint_employee_mappings WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.attendance_overrides') IS NOT NULL THEN
        DELETE FROM public.attendance_overrides WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.attendance_records') IS NOT NULL THEN
        DELETE FROM public.attendance_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.schedule_assignments') IS NOT NULL THEN
        DELETE FROM public.schedule_assignments
        WHERE target_type = 'employee' AND target_id = p_employee_id;
    END IF;

    IF to_regclass('public.announcement_read_receipts') IS NOT NULL THEN
        UPDATE public.announcement_read_receipts
        SET employee_id = NULL
        WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.applications') IS NOT NULL THEN
        UPDATE public.applications
        SET converted_employee_id = NULL
        WHERE converted_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.profiles') IS NOT NULL THEN
        UPDATE public.profiles
        SET employee_id = NULL
        WHERE employee_id = p_employee_id;

        IF v_caller_uid IS NOT NULL THEN
            SELECT id INTO v_caller_profile_id
            FROM public.profiles
            WHERE auth_user_id = v_caller_uid
            LIMIT 1;
        END IF;
    END IF;

    DELETE FROM public.employees WHERE id = p_employee_id;

    IF to_regclass('public.audit_logs') IS NOT NULL THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            entity_type,
            entity_id,
            before_json,
            reason
        ) VALUES (
            v_caller_profile_id,
            'employee.deleted',
            'employees',
            p_employee_id,
            jsonb_build_object(
                'employee_code', v_emp.employee_code,
                'full_name', v_emp.full_name,
                'email', v_emp.email
            ),
            COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Dihapus melalui Admin Data Pegawai')
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'deleted', true,
        'employee_id', p_employee_id,
        'employee_code', v_emp.employee_code
    );
END;
$$;

-- ==============================================================================
-- 4. REVOCATION & EXPLICIT GRANTS (ZERO ANON / ZERO PUBLIC)
-- ==============================================================================
REVOKE ALL ON FUNCTION public.has_role(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_institution_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_institution_ids() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_division_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_division_ids() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_unit_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_unit_ids() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_manage_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_employee(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.upsert_provisioned_profile(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.provision_user_account(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_user_account(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.sync_bulk_user_accounts(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_bulk_user_accounts(JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_employee_admin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_employee_admin(UUID, TEXT) TO authenticated, service_role;
