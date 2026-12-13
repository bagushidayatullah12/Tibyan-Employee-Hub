-- Migration: 042_comprehensive_security_audit_remediation.sql
-- Description: Remediasi temuan audit keamanan menyeluruh (Post-041):
--   1. Menutup celah bypass anti-self-approval saat INSERT langsung ke public.official_letters
--      serta mengunci kolom identitas dokumen agar immutable setelah dibuat.
--   2. Memblokir manipulasi device_user_id (ID mesin sidik jari Solution P208) dan memperkuat
--      context binding trigger pada RPC update_own_employee_profile (pg_trigger_depth + emp_id).
--   3. Memperketat tenant/branch isolation RLS pada employee_kpi_records, work_sops, dan
--      employee_leave_quota_overrides (menghapus lintas-cabang & memperbaiki join profiles.id vs auth.uid()).
--   4. Mengunci search_path pada fungsi helper/trigger PostgreSQL untuk mencegah hijacking objek.

-- =========================================================================
-- 1. REMEDIASI ANTI-SELF-APPROVAL & IMMUTABILITY PADA public.official_letters
-- =========================================================================
REVOKE ALL ON TABLE public.official_letters FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.official_letters TO authenticated;

DROP POLICY IF EXISTS "official_letters_insert" ON public.official_letters;
CREATE POLICY "official_letters_insert"
    ON public.official_letters FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND employee_id IS DISTINCT FROM public.current_employee_id()
        )
        OR (
            employee_id = public.current_employee_id()
            AND status = 'requested'
            AND issued_by IS NULL
            AND issued_at IS NULL
            AND revoked_by IS NULL
            AND revoked_at IS NULL
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

DROP POLICY IF EXISTS "official_letters_update" ON public.official_letters;
CREATE POLICY "official_letters_update"
    ON public.official_letters FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND employee_id IS DISTINCT FROM public.current_employee_id()
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND employee_id IS DISTINCT FROM public.current_employee_id()
        )
    );

CREATE OR REPLACE FUNCTION public.trg_enforce_official_letter_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.employee_id = public.current_employee_id()
           AND (
               NEW.status <> 'requested'
               OR NEW.issued_by IS NOT NULL
               OR NEW.issued_at IS NOT NULL
               OR NEW.revoked_by IS NOT NULL
               OR NEW.revoked_at IS NOT NULL
           ) THEN
            RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Anda tidak dapat menerbitkan atau menyetujui surat resmi untuk diri sendiri.';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.id IS DISTINCT FROM NEW.id
           OR OLD.institution_id IS DISTINCT FROM NEW.institution_id
           OR OLD.employee_id IS DISTINCT FROM NEW.employee_id
           OR OLD.letter_no IS DISTINCT FROM NEW.letter_no
           OR OLD.verification_hash IS DISTINCT FROM NEW.verification_hash
           OR OLD.created_at IS DISTINCT FROM NEW.created_at THEN
            RAISE EXCEPTION 'IMMUTABLE_LETTER_FIELD: Kolom identitas surat dan kode verifikasi tidak dapat diubah setelah dibuat.';
        END IF;

        IF auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.employee_id = public.current_employee_id()
           AND OLD.status IS DISTINCT FROM NEW.status THEN
            RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Anda tidak dapat mengubah status surat milik sendiri.';
        END IF;
        RETURN NEW;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_official_letters_integrity ON public.official_letters;
CREATE TRIGGER trg_official_letters_integrity
    BEFORE INSERT OR UPDATE ON public.official_letters
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_enforce_official_letter_integrity();

-- =========================================================================
-- 2. PROTEKSI device_user_id & HARDENING RPC PROFIL MANDIRI (Migration 041)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.trg_enforce_employee_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_self_rpc BOOLEAN := false;
BEGIN
    v_is_self_rpc := (
        TG_OP = 'UPDATE'
        AND pg_trigger_depth() >= 1
        AND current_setting('app.self_profile_rpc', true) = 'on'
        AND current_setting('app.self_profile_rpc_emp_id', true) = OLD.id::text
        AND NEW.id = public.current_employee_id()
        AND OLD.institution_id IS NOT DISTINCT FROM NEW.institution_id
        AND OLD.employee_code IS NOT DISTINCT FROM NEW.employee_code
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
        -- Insertion / Modification requires Admin HR on that institution
        IF NOT public.has_role('admin_hr', NEW.institution_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Anda tidak memiliki wewenang mengelola data pegawai di institusi ini.';
        END IF;

        -- Prevent changing institution_id on existing employee by non-super-admin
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
SET search_path = public, pg_temp
AS $$
DECLARE
    v_profile_id UUID;
    v_emp_id UUID;
    v_before public.employees%ROWTYPE;
    v_after public.employees%ROWTYPE;
    v_change_type TEXT := 'status_change';
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Sesi autentikasi tidak ditemukan.';
    END IF;

    v_profile_id := public.current_profile_id();
    v_emp_id := public.current_employee_id();

    IF v_emp_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_LINKED: Akun Anda belum tertaut ke data induk pegawai.';
    END IF;

    SELECT * INTO v_before
    FROM public.employees
    WHERE id = v_emp_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'EMPLOYEE_NOT_FOUND: Data pegawai tidak ditemukan.';
    END IF;

    IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Payload pembaruan profil harus berupa objek JSON.';
    END IF;

    -- Bind both transaction-local RPC flag and verified target employee UUID
    PERFORM set_config('app.self_profile_rpc', 'on', true);
    PERFORM set_config('app.self_profile_rpc_emp_id', v_emp_id::text, true);

    BEGIN
        UPDATE public.employees
        SET
            full_name = COALESCE(NULLIF(trim(p_payload->>'full_name'), ''), full_name),
            title_prefix = CASE WHEN p_payload ? 'title_prefix' THEN NULLIF(trim(p_payload->>'title_prefix'), '') ELSE title_prefix END,
            title_suffix = CASE WHEN p_payload ? 'title_suffix' THEN NULLIF(trim(p_payload->>'title_suffix'), '') ELSE title_suffix END,
            nik = COALESCE(NULLIF(trim(p_payload->>'nik'), ''), nik),
            nip = CASE WHEN p_payload ? 'nip' THEN NULLIF(trim(p_payload->>'nip'), '') ELSE nip END,
            gender = CASE WHEN p_payload ? 'gender' AND p_payload->>'gender' IN ('L', 'P') THEN p_payload->>'gender' ELSE gender END,
            birth_place = COALESCE(NULLIF(trim(p_payload->>'birth_place'), ''), birth_place),
            birth_date = CASE
                WHEN p_payload ? 'birth_date' AND NULLIF(trim(p_payload->>'birth_date'), '') IS NOT NULL
                    THEN (p_payload->>'birth_date')::DATE
                ELSE birth_date
            END,
            marital_status = CASE
                WHEN p_payload ? 'marital_status' AND p_payload->>'marital_status' IN ('single', 'married', 'widowed', 'divorced')
                    THEN p_payload->>'marital_status'
                ELSE marital_status
            END,
            religion = COALESCE(NULLIF(trim(p_payload->>'religion'), ''), religion),
            blood_type = CASE
                WHEN p_payload ? 'blood_type' THEN
                    CASE WHEN p_payload->>'blood_type' IN ('A', 'B', 'AB', 'O') THEN p_payload->>'blood_type' ELSE NULL END
                ELSE blood_type
            END,
            phone = COALESCE(NULLIF(trim(p_payload->>'phone'), ''), phone),
            email = COALESCE(NULLIF(trim(p_payload->>'email'), ''), email),
            address = COALESCE(NULLIF(trim(p_payload->>'address'), ''), address),
            emergency_contact = CASE WHEN p_payload ? 'emergency_contact' THEN p_payload->'emergency_contact' ELSE emergency_contact END,
            bank_account = CASE WHEN p_payload ? 'bank_account' THEN p_payload->'bank_account' ELSE bank_account END,
            -- device_user_id sengaja dikecualikan agar pegawai tidak dapat mengubah ID mesin sidik jari P208
            employment_status = CASE
                WHEN p_payload ? 'employment_status' AND p_payload->>'employment_status' IN ('permanent', 'contract', 'honorary', 'intern', 'probation', 'resigned', 'terminated')
                    THEN p_payload->>'employment_status'
                ELSE employment_status
            END,
            education = CASE WHEN p_payload ? 'education' THEN NULLIF(trim(p_payload->>'education'), '') ELSE education END,
            education_records = CASE WHEN p_payload ? 'education_records' THEN p_payload->'education_records' ELSE education_records END,
            family_members = CASE WHEN p_payload ? 'family_members' THEN p_payload->'family_members' ELSE family_members END,
            personnel_status = CASE WHEN p_payload ? 'personnel_status' THEN NULLIF(trim(p_payload->>'personnel_status'), '') ELSE personnel_status END,
            updated_at = now()
        WHERE id = v_emp_id
        RETURNING * INTO v_after;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.self_profile_rpc', 'off', true);
        PERFORM set_config('app.self_profile_rpc_emp_id', '', true);
        RAISE;
    END;

    PERFORM set_config('app.self_profile_rpc', 'off', true);
    PERFORM set_config('app.self_profile_rpc_emp_id', '', true);

    IF v_before.family_members IS DISTINCT FROM v_after.family_members THEN
        v_change_type := 'assignment_change';
    END IF;

    INSERT INTO public.employee_history (
        employee_id,
        change_type,
        before_json,
        after_json,
        effective_date,
        reason,
        approved_by
    )
    VALUES (
        v_emp_id,
        v_change_type,
        to_jsonb(v_before),
        to_jsonb(v_after),
        CURRENT_DATE,
        COALESCE(NULLIF(trim(p_reason), ''), 'Pembaruan data mandiri pegawai'),
        v_profile_id
    );

    RETURN to_jsonb(v_after);
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_employee_profile(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_employee_profile(JSONB, TEXT) TO authenticated, service_role;

-- =========================================================================
-- 3. REMEDIASI TENANT & BRANCH ISOLATION RLS (Migrations 025 & 029)
-- =========================================================================

-- 3a. public.employee_kpi_records
REVOKE ALL ON TABLE public.employee_kpi_records FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.employee_kpi_records TO authenticated;

DROP POLICY IF EXISTS "kpi_manage_admin_hr_and_super_admin" ON public.employee_kpi_records;
CREATE POLICY "kpi_manage_admin_hr_and_super_admin"
    ON public.employee_kpi_records
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

DROP POLICY IF EXISTS "kpi_read_leadership" ON public.employee_kpi_records;
CREATE POLICY "kpi_read_leadership"
    ON public.employee_kpi_records
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.can_access_employee(employee_id)
            )
        )
    );

-- 3b. public.work_sops
REVOKE ALL ON TABLE public.work_sops FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.work_sops TO authenticated;

DROP POLICY IF EXISTS "work_sops_read_all_authenticated" ON public.work_sops;
CREATE POLICY "work_sops_read_all_authenticated"
    ON public.work_sops
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

DROP POLICY IF EXISTS "work_sops_manage_admin" ON public.work_sops;
CREATE POLICY "work_sops_manage_admin"
    ON public.work_sops
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

-- 3c. public.employee_leave_quota_overrides
REVOKE ALL ON TABLE public.employee_leave_quota_overrides FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.employee_leave_quota_overrides TO authenticated;

DROP POLICY IF EXISTS "emp_leave_overrides_select" ON public.employee_leave_quota_overrides;
CREATE POLICY "emp_leave_overrides_select"
    ON public.employee_leave_quota_overrides
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.can_access_employee(employee_id)
            )
        )
    );

DROP POLICY IF EXISTS "emp_leave_overrides_modify" ON public.employee_leave_quota_overrides;
CREATE POLICY "emp_leave_overrides_modify"
    ON public.employee_leave_quota_overrides
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

-- 3d. Tutup akses anon pada 7 tabel migrasi historis & UAT internal
DO $$
DECLARE
    tbl_name TEXT;
BEGIN
    FOREACH tbl_name IN ARRAY ARRAY[
        'employee_import_batches',
        'migration_sources',
        'migration_batches',
        'migration_staging_rows',
        'migration_discrepancies',
        'uat_checklists',
        'uat_signoffs'
    ] LOOP
        IF to_regclass('public.' || tbl_name) IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, PUBLIC;', tbl_name);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', tbl_name);
        END IF;
    END LOOP;
END $$;

-- =========================================================================
-- 4. PENGUNCIAN search_path PADA FUNGSI HELPER & TRIGGER
-- =========================================================================
ALTER FUNCTION public.touch_official_letters_updated_at()
    SET search_path = public, pg_temp;

ALTER FUNCTION public.mask_person_initials(TEXT)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.handle_emp_leave_override_updated()
    SET search_path = public, pg_temp;
