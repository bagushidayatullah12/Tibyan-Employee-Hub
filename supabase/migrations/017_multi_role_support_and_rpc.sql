-- ==============================================================================
-- Migration: 017_multi_role_support_and_rpc.sql
-- Description:
--   1. RPC Stored Procedure `assign_user_roles` untuk manajemen perangkapan peran
--      (multi-role) secara atomik dan aman dari client Supabase tanpa bentrok RLS.
--   2. Registrasi dan sinkronisasi akun Bagus Hidayatullah, S.Pd. ke auth.users,
--      public.profiles, public.employees, dan public.role_assignments dengan peran
--      ganda: 'super_admin' dan 'pegawai'.
--   3. Idempoten: aman dijalankan berulang kali di SQL Editor Supabase.
-- ==============================================================================

-- 0. Pastikan pgcrypto aktif untuk enkripsi password bcrypt
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- 0.1 Perbaikan trigger privilege escalation agar operasi DELETE pada role_assignments tidak dibatalkan secara diam-diam (RETURN OLD pada DELETE)
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

-- ==============================================================================
-- 1. RPC STORED PROCEDURE: assign_user_roles
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.assign_user_roles(
    p_email TEXT,
    p_role_codes TEXT[],
    p_institution_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_clean_email TEXT := lower(trim(p_email));
    v_profile_id UUID;
    v_inst_id UUID := p_institution_id;
    v_r_code TEXT;
    v_role_id UUID;
    v_is_global BOOLEAN;
    v_assigned TEXT[] := ARRAY[]::TEXT[];
BEGIN
    -- Validasi wewenang: hanya Super Admin terautentikasi yang boleh mengubah konfigurasi peran
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengatur perangkapan peran (multi-role).';
    END IF;

    -- Validasi parameter
    IF p_role_codes IS NULL OR array_length(p_role_codes, 1) IS NULL OR array_length(p_role_codes, 1) = 0 THEN
        RAISE EXCEPTION 'Pengguna wajib memiliki minimal satu peran aktif.';
    END IF;

    -- Cari profil berdasarkan email
    SELECT id, institution_id INTO v_profile_id, v_inst_id
    FROM public.profiles
    WHERE lower(email) = v_clean_email
    LIMIT 1;

    -- Jika profil belum ada, coba upsert otomatis
    IF v_profile_id IS NULL THEN
        IF v_inst_id IS NULL THEN
            SELECT id INTO v_inst_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
        END IF;

        BEGIN
            v_profile_id := public.upsert_provisioned_profile(
                NULL,
                v_clean_email,
                split_part(v_clean_email, '@', 1),
                NULL,
                p_role_codes[1],
                v_inst_id,
                NULL
            );
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO public.profiles (
                id, email, full_name, institution_id, status, preferred_language, preferred_theme, created_at, updated_at
            ) VALUES (
                gen_random_uuid(), v_clean_email, split_part(v_clean_email, '@', 1), v_inst_id, 'active', 'id', 'system', now(), now()
            )
            RETURNING id INTO v_profile_id;
        END;
    END IF;

    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'Profil untuk email % tidak ditemukan dan gagal dibuat.', p_email;
    END IF;

    IF p_institution_id IS NOT NULL THEN
        v_inst_id := p_institution_id;
    END IF;

    -- Hapus penugasan peran lama untuk profil ini
    DELETE FROM public.role_assignments
    WHERE profile_id = v_profile_id;

    -- Tambahkan setiap peran yang ditentukan
    FOREACH v_r_code IN ARRAY p_role_codes
    LOOP
        SELECT id INTO v_role_id
        FROM public.roles
        WHERE code = v_r_code
        LIMIT 1;

        IF v_role_id IS NOT NULL THEN
            v_is_global := v_r_code IN ('super_admin', 'pembina_yayasan');
            INSERT INTO public.role_assignments (
                profile_id,
                role_id,
                institution_id,
                scope_type,
                scope_id
            ) VALUES (
                v_profile_id,
                v_role_id,
                CASE WHEN v_is_global THEN NULL ELSE v_inst_id END,
                CASE WHEN v_is_global THEN 'global' ELSE 'institution' END,
                CASE WHEN v_is_global THEN NULL ELSE v_inst_id END
            );
            v_assigned := array_append(v_assigned, v_r_code);
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'profile_id', v_profile_id,
        'email', v_clean_email,
        'assigned_roles', v_assigned
    );
END;
$$;

-- Versi pencarian berdasarkan Profile ID
CREATE OR REPLACE FUNCTION public.assign_user_roles_by_id(
    p_profile_id UUID,
    p_role_codes TEXT[],
    p_institution_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_email TEXT;
BEGIN
    SELECT email INTO v_email FROM public.profiles WHERE id = p_profile_id;
    IF v_email IS NULL THEN
        RAISE EXCEPTION 'Profil dengan ID % tidak ditemukan.', p_profile_id;
    END IF;
    RETURN public.assign_user_roles(v_email, p_role_codes, p_institution_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.assign_user_roles_by_id(UUID, TEXT[], UUID) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_user_roles_by_id(UUID, TEXT[], UUID) TO authenticated, service_role;

-- ==============================================================================
-- 2. SEED / UPSERT AKUN BAGUS HIDAYATULLAH (SUPER ADMIN MERANGKAP PEGAWAI)
-- ==============================================================================

DO $$
DECLARE
    v_user_id UUID := 'a0000000-0000-0000-0000-000000000095';
    v_emp_id UUID := 'bbbbbbbb-0095-0000-0000-000000000095';
    v_prof_id UUID := 'aaaaaaaa-0095-0000-0000-000000000095';
    v_inst_id UUID := '11111111-1111-1111-1111-111111111111'; -- Ikhwan
    v_email TEXT := 'bagus.hidayatullah.s.pd@tibyan.sch.id';
    v_full_name TEXT := 'BAGUS HIDAYATULLAH, S.Pd.';
    v_phone TEXT := '081200000095';
    v_address TEXT := 'Alamat Dikonfigurasi via Portal';
    v_pwd_hash TEXT := extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf', 10));
    v_role_super_admin UUID;
    v_role_pegawai UUID;
BEGIN
    -- 2.1 Upsert Pegawai Master (tanpa hardcoded NIK/telepon pribadi di source control)
    SELECT id INTO v_emp_id FROM public.employees
    WHERE employee_code = 'TYB-IKH-260040'
       OR lower(email) = v_email
       OR id = 'bbbbbbbb-0095-0000-0000-000000000095'::UUID
    LIMIT 1;

    IF v_emp_id IS NOT NULL THEN
        UPDATE public.employees
        SET full_name = v_full_name,
            email = v_email,
            phone = COALESCE(NULLIF(phone, ''), v_phone),
            address = COALESCE(NULLIF(address, ''), v_address),
            institution_id = v_inst_id,
            device_user_id = '040',
            active = true,
            updated_at = now()
        WHERE id = v_emp_id;
    ELSE
        v_emp_id := 'bbbbbbbb-0095-0000-0000-000000000095'::UUID;
        INSERT INTO public.employees (
            id, institution_id, employee_code, nik, nip, full_name, title_suffix,
            gender, birth_place, birth_date, marital_status, religion, phone, email, address,
            employment_status, joined_date, device_user_id, active
        ) VALUES (
            v_emp_id, v_inst_id, 'TYB-IKH-260040', '9901010101900095', '26.00.40',
            v_full_name, 'S.Pd.', 'L', 'Kota Simulasi',
            '1990-01-01'::DATE, 'single', 'Islam', v_phone, v_email, v_address,
            'contract', '2026-07-11'::DATE, '040', true
        );
    END IF;

    -- 2.2 Upsert Auth User di auth.users (jangan menimpa password produksi yang sudah ada)
    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;
    IF v_user_id IS NOT NULL THEN
        UPDATE auth.users
        SET email_confirmed_at = COALESCE(email_confirmed_at, now()),
            raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
            raw_user_meta_data = jsonb_build_object(
                'full_name', v_full_name,
                'role_code', 'super_admin',
                'role_codes', jsonb_build_array('super_admin', 'pegawai'),
                'institution_id', v_inst_id,
                'employee_id', v_emp_id,
                'phone', v_phone,
                'device_user_id', '040',
                'email_verified', true
            ),
            updated_at = now()
        WHERE id = v_user_id;
    ELSE
        v_user_id := 'a0000000-0000-0000-0000-000000000095';
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data,
            confirmation_token, recovery_token, email_change_token_new, email_change,
            created_at, updated_at
        )
        VALUES (
            v_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            v_email, v_pwd_hash, now(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            jsonb_build_object(
                'full_name', v_full_name,
                'role_code', 'super_admin',
                'role_codes', jsonb_build_array('super_admin', 'pegawai'),
                'institution_id', v_inst_id,
                'employee_id', v_emp_id,
                'phone', v_phone,
                'device_user_id', '040',
                'email_verified', true
            ),
            '', '', '', '', now(), now()
        );
    END IF;

    -- 2.3 Upsert auth.identities
    DELETE FROM auth.identities WHERE user_id = v_user_id;
    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email', v_user_id::text, now(), now(), now()
    );

    -- 2.4 Upsert public.profiles
    SELECT id INTO v_prof_id FROM public.profiles
    WHERE lower(email) = v_email
       OR auth_user_id = v_user_id
       OR id = 'aaaaaaaa-0095-0000-0000-000000000095'::UUID
    LIMIT 1;
    IF v_prof_id IS NOT NULL THEN
        UPDATE public.profiles
        SET auth_user_id = v_user_id,
            employee_id = v_emp_id,
            institution_id = v_inst_id,
            full_name = v_full_name,
            phone = v_phone,
            status = 'active',
            updated_at = now()
        WHERE id = v_prof_id;
    ELSE
        v_prof_id := 'aaaaaaaa-0095-0000-0000-000000000095';
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email, phone,
            status, preferred_language, preferred_theme, created_at, updated_at
        ) VALUES (
            v_prof_id, v_user_id, v_emp_id, v_inst_id, v_full_name, v_email, v_phone,
            'active', 'id', 'system', now(), now()
        );
    END IF;

    -- 2.5 Assign Roles: Super Admin (Global) dan Pegawai (Institution)
    SELECT id INTO v_role_super_admin FROM public.roles WHERE code = 'super_admin' LIMIT 1;
    SELECT id INTO v_role_pegawai FROM public.roles WHERE code = 'pegawai' LIMIT 1;

    DELETE FROM public.role_assignments WHERE profile_id = v_prof_id;

    IF v_role_super_admin IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_prof_id AND role_id = v_role_super_admin
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id
            ) VALUES (
                v_prof_id, v_role_super_admin, NULL, 'global', NULL
            );
        END IF;
    END IF;

    IF v_role_pegawai IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_prof_id AND role_id = v_role_pegawai
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id
            ) VALUES (
                v_prof_id, v_role_pegawai, v_inst_id, 'institution', v_inst_id
            );
        END IF;
    END IF;

    RAISE NOTICE 'ALHAMDULILLAH: Akun Bagus Hidayatullah (Super Admin + Pegawai) berhasil disinkronkan ke Supabase.';
END $$;
