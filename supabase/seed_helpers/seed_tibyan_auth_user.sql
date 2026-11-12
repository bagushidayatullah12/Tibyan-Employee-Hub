-- ==============================================================================
-- Helper seed sementara: public.seed_tibyan_auth_user
-- Dipakai oleh supabase/seed_auth_users.sql dan Ekspor SQL di halaman Manajemen
-- Pengguna. Dibuat ulang setiap kali seed dijalankan, lalu di-DROP di akhir seed.
--
-- Catatan kompatibilitas GoTrue (Supabase Auth):
-- - Tidak memakai ON CONFLICT (email) karena auth.users hanya punya unique index
--   parsial pada email (error 42P10).
-- - Kolom token (confirmation_token, recovery_token, email_change_token_new,
--   email_change) diisi '' bukan NULL; NULL membuat login gagal dengan
--   "Database error querying schema".
-- - auth.identities.provider_id untuk provider email = id user (sub).
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.seed_tibyan_auth_user(
    p_id UUID,
    p_email TEXT,
    p_password_hash TEXT,
    p_full_name TEXT,
    p_role_code TEXT,
    p_institution_id UUID,
    p_employee_id TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_device_user_id TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_user_id UUID;
    v_clean_email TEXT := lower(trim(p_email));
    v_meta JSONB;
BEGIN
    v_meta := jsonb_build_object(
        'full_name', p_full_name,
        'role_code', p_role_code,
        'institution_id', p_institution_id,
        'employee_id', COALESCE(p_employee_id, ''),
        'phone', COALESCE(p_phone, ''),
        'device_user_id', COALESCE(p_device_user_id, ''),
        'email_verified', true
    );

    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = v_clean_email LIMIT 1;

    IF v_user_id IS NOT NULL THEN
        UPDATE auth.users
        SET encrypted_password = p_password_hash,
            email_confirmed_at = COALESCE(email_confirmed_at, now()),
            raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
            raw_user_meta_data = v_meta,
            confirmation_token = COALESCE(confirmation_token, ''),
            recovery_token = COALESCE(recovery_token, ''),
            email_change_token_new = COALESCE(email_change_token_new, ''),
            email_change = COALESCE(email_change, ''),
            updated_at = now()
        WHERE id = v_user_id;
    ELSE
        -- Hindari bentrok jika UUID deterministik sudah dipakai email lain
        IF p_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_id) THEN
            v_user_id := p_id;
        ELSE
            v_user_id := gen_random_uuid();
        END IF;

        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data,
            confirmation_token, recovery_token, email_change_token_new, email_change,
            created_at, updated_at
        )
        VALUES (
            v_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            v_clean_email, p_password_hash, now(),
            '{"provider":"email","providers":["email"]}'::jsonb, v_meta,
            '', '', '', '',
            now(), now()
        );
    END IF;

    -- Identitas email: hapus lalu buat ulang (tanpa ON CONFLICT)
    DELETE FROM auth.identities
    WHERE provider = 'email'
      AND (user_id = v_user_id OR provider_id = v_user_id::TEXT);

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    )
    VALUES (
        gen_random_uuid(), v_user_id,
        jsonb_build_object(
            'sub', v_user_id::TEXT,
            'email', v_clean_email,
            'email_verified', true,
            'phone_verified', false
        ),
        'email', v_user_id::TEXT, now(), now(), now()
    );

    RETURN v_user_id;
END;
$$;
