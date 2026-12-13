-- Migration: 041_employee_self_profile_update_rpc.sql
-- Description: Secure RPC for employee self-service profile updates (including the 5 HR assignment/status fields)
--              while enforcing column-level protection on admin-only HR/legal fields and recording audit history.

-- 1. Update integrity trigger to permit scoped self-service updates exclusively through the verified RPC context
CREATE OR REPLACE FUNCTION public.trg_enforce_employee_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_self_rpc BOOLEAN := false;
BEGIN
    v_is_self_rpc := (
        TG_OP = 'UPDATE'
        AND current_setting('app.self_profile_rpc', true) = 'on'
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

-- 2. RPC `public.update_own_employee_profile`
-- Allows an authenticated employee to update their own self-service fields (including primary assignment metadata
-- inside `family_members`, `personnel_status`, and `employment_status`) without bypassing tenant/admin protections.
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

    -- Mark transaction-local GUC so trg_enforce_employee_integrity permits this scoped self-update
    PERFORM set_config('app.self_profile_rpc', 'on', true);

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
            device_user_id = CASE WHEN p_payload ? 'device_user_id' THEN NULLIF(trim(p_payload->>'device_user_id'), '') ELSE device_user_id END,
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
        RAISE;
    END;

    PERFORM set_config('app.self_profile_rpc', 'off', true);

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
