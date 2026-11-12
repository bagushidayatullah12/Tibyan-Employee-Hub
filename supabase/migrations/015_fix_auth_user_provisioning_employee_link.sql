-- ==============================================================================
-- Migration: 015_fix_auth_user_provisioning_employee_link.sql
-- Description:
--   Perbaikan trigger & RPC provisioning dari migration 014.
--   1. public.employees TIDAK memiliki kolom user_id. Relasi akun <-> pegawai
--      yang benar adalah public.profiles.employee_id -> public.employees.id.
--      Seluruh UPDATE employees.user_id dihapus dan diganti penautan via profiles.
--   2. employee_id / institution_id dari metadata divalidasi keberadaannya
--      sebelum dipakai agar tidak melanggar foreign key.
--   3. Kegagalan provisioning profil tidak lagi membatalkan pembuatan user di
--      auth.users (hanya RAISE WARNING), sehingga signup & seed tetap berhasil.
--   Idempoten: aman dijalankan berulang kali.
-- ==============================================================================

-- 1. HELPER: resolve institution yang benar-benar ada
CREATE OR REPLACE FUNCTION public.resolve_provisioning_institution(p_raw TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_id UUID;
BEGIN
    IF p_raw IS NOT NULL AND p_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT id INTO v_id FROM public.institutions WHERE id = p_raw::UUID;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
    END IF;

    IF v_id IS NULL THEN
        SELECT id INTO v_id FROM public.institutions ORDER BY created_at LIMIT 1;
    END IF;

    RETURN v_id;
END;
$$;

-- 2. HELPER: resolve employee yang benar-benar ada (berdasarkan UUID atau email)
CREATE OR REPLACE FUNCTION public.resolve_provisioning_employee(p_raw TEXT, p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_id UUID;
BEGIN
    IF p_raw IS NOT NULL AND p_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        SELECT id INTO v_id FROM public.employees WHERE id = p_raw::UUID;
    END IF;

    IF v_id IS NULL AND p_email IS NOT NULL THEN
        SELECT id INTO v_id FROM public.employees WHERE lower(email) = lower(p_email) LIMIT 1;
    END IF;

    RETURN v_id;
END;
$$;

-- 3. HELPER: upsert profil + role assignment tanpa ON CONFLICT yang rapuh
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
    v_role_id UUID;
    v_role_code TEXT := COALESCE(NULLIF(p_role_code, ''), 'pegawai');
    v_is_global BOOLEAN;
BEGIN
    IF p_institution_id IS NULL THEN
        RAISE WARNING 'upsert_provisioned_profile: institusi tidak ditemukan untuk %, profil dilewati', p_email;
        RETURN NULL;
    END IF;

    -- Cari profil berdasarkan auth_user_id, lalu fallback ke email yang belum tertaut
    IF p_auth_user_id IS NOT NULL THEN
        SELECT id INTO v_profile_id FROM public.profiles WHERE auth_user_id = p_auth_user_id LIMIT 1;
    END IF;

    IF v_profile_id IS NULL THEN
        SELECT id INTO v_profile_id
        FROM public.profiles
        WHERE lower(email) = lower(p_email)
          AND (auth_user_id IS NULL OR auth_user_id = p_auth_user_id)
        LIMIT 1;
    END IF;

    IF v_profile_id IS NOT NULL THEN
        UPDATE public.profiles
        SET auth_user_id = COALESCE(p_auth_user_id, auth_user_id),
            full_name = COALESCE(NULLIF(p_full_name, ''), full_name),
            email = lower(p_email),
            phone = COALESCE(NULLIF(p_phone, ''), phone),
            employee_id = COALESCE(p_employee_id, employee_id),
            institution_id = p_institution_id,
            updated_at = now()
        WHERE id = v_profile_id;
    ELSE
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email, phone,
            status, preferred_language, preferred_theme
        )
        VALUES (
            gen_random_uuid(), p_auth_user_id, p_employee_id, p_institution_id,
            COALESCE(NULLIF(p_full_name, ''), split_part(p_email, '@', 1)),
            lower(p_email), NULLIF(p_phone, ''),
            'active', 'id', 'system'
        )
        RETURNING id INTO v_profile_id;
    END IF;

    -- Role assignment (cek manual karena unique constraint memuat kolom nullable)
    SELECT id INTO v_role_id FROM public.roles WHERE code = v_role_code LIMIT 1;
    IF v_role_id IS NOT NULL THEN
        v_is_global := v_role_code IN ('super_admin', 'pembina_yayasan');
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_profile_id AND role_id = v_role_id
        ) THEN
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type)
            VALUES (
                v_profile_id,
                v_role_id,
                CASE WHEN v_is_global THEN NULL ELSE p_institution_id END,
                CASE WHEN v_is_global THEN 'global' ELSE 'institution' END
            );
        END IF;
    END IF;

    RETURN v_profile_id;
END;
$$;

-- 4. TRIGGER FUNCTION (pengganti versi 014)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        PERFORM public.upsert_provisioned_profile(
            NEW.id,
            NEW.email,
            COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
            NEW.raw_user_meta_data->>'phone',
            NEW.raw_user_meta_data->>'role_code',
            public.resolve_provisioning_institution(NEW.raw_user_meta_data->>'institution_id'),
            public.resolve_provisioning_employee(NEW.raw_user_meta_data->>'employee_id', NEW.email)
        );
    EXCEPTION WHEN OTHERS THEN
        -- Jangan pernah menggagalkan pembuatan user auth karena provisioning profil
        RAISE WARNING 'handle_new_auth_user: provisioning profil gagal untuk % (%): %',
            NEW.email, SQLSTATE, SQLERRM;
    END;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 5. RPC: provision_user_account (pengganti versi 014, signature sama)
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
BEGIN
    IF auth.uid() IS NOT NULL AND NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak membuat akun pengguna.';
    END IF;

    v_inst_id := public.resolve_provisioning_institution(p_institution_id::TEXT);
    v_emp_id := public.resolve_provisioning_employee(p_employee_id::TEXT, p_email);

    v_profile_id := public.upsert_provisioned_profile(
        p_auth_user_id, p_email, p_full_name, p_phone, p_role_code, v_inst_id, v_emp_id
    );

    RETURN jsonb_build_object(
        'profile_id', v_profile_id,
        'auth_user_id', p_auth_user_id,
        'email', lower(p_email),
        'full_name', p_full_name,
        'role_code', p_role_code,
        'institution_id', v_inst_id,
        'employee_id', v_emp_id
    );
END;
$$;

-- 6. RPC: sync_bulk_user_accounts (pengganti versi 014, signature sama)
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
BEGIN
    IF auth.uid() IS NOT NULL AND NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak melakukan sinkronisasi massal.';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_accounts)
    LOOP
        v_email := lower(v_item->>'email');
        v_auth_id := NULL;

        IF v_item->>'auth_user_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            SELECT id INTO v_auth_id FROM auth.users WHERE id = (v_item->>'auth_user_id')::UUID;
        END IF;
        IF v_auth_id IS NULL THEN
            SELECT id INTO v_auth_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;
        END IF;

        PERFORM public.upsert_provisioned_profile(
            v_auth_id,
            v_email,
            v_item->>'full_name',
            v_item->>'phone',
            v_item->>'role_code',
            public.resolve_provisioning_institution(v_item->>'institution_id'),
            public.resolve_provisioning_employee(v_item->>'employee_id', v_email)
        );

        v_processed_count := v_processed_count + 1;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'processed_count', v_processed_count);
END;
$$;

-- 7. Batasi eksekusi helper internal (hanya dipanggil dari trigger/RPC SECURITY DEFINER)
REVOKE ALL ON FUNCTION public.resolve_provisioning_institution(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_provisioning_employee(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_provisioned_profile(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
