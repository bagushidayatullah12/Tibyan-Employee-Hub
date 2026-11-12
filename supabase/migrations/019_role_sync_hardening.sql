-- ==============================================================================
-- Migration: 019_role_sync_hardening.sql
-- Description:
--   1. Pencabutan hak eksekusi anon pada RPC mutasi role & penegakan otorisasi
--      ketat Super Admin (auth.uid() IS NOT NULL AND public.is_super_admin()).
--   2. Pembuatan RPC kanonik `public.set_profile_roles` berbasis UUID profil
--      dengan proteksi anti-pencabutan Super Admin terakhir dan pencatatan
--      otomatis ke `public.audit_logs` (append-only).
--   3. Pembuatan view diagnostik `public.v_duplicate_profiles_by_employee`.
--   4. Konsolidasi akun/profil duplikat milik Bagus Hidayatullah, S.Pd.
--      (TYB-IKH-260040) ke email kanonik `bagus.hidayatullah.040@attibyan.sch.id`
--      tanpa menghapus data historis (alias ditandai status = 'inactive').
--   5. Penambahan unique index `uq_profiles_email_lower` dan
--      `uq_profiles_active_employee`.
--   6. Pengaktifan Supabase Realtime pada tabel `public.role_assignments`.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ==============================================================================
-- 1. PENCABUTAN GRANT ANON PADA RPC LAMA & PENGUATAN HELPER OTORISASI SUPER ADMIN
-- ==============================================================================
REVOKE EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.assign_user_roles_by_id(UUID, TEXT[], UUID) FROM anon, PUBLIC;

-- 1.1 Pastikan current_profile_id() mengembalikan profil aktif milik pengguna (atau profil kanonik pegawai yang sama)
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (
            SELECT p.id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
            LIMIT 1
        ),
        (
            SELECT p_active.id
            FROM public.profiles p_self
            JOIN public.profiles p_active ON p_active.employee_id = p_self.employee_id
            WHERE p_self.auth_user_id = auth.uid()
              AND p_self.employee_id IS NOT NULL
              AND p_active.status = 'active'
            LIMIT 1
        ),
        (
            SELECT p.id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid()
            LIMIT 1
        )
    );
$$;

-- 1.2 Perkuat public.is_super_admin() agar memeriksa:
--     a) role_assignments langsung pada profil aktif auth.uid(), ATAU
--     b) role_assignments pada profil sibling yang memiliki employee_id yang sama, ATAU
--     c) metadata terverifikasi di auth.users (role_code = 'super_admin' / role_codes ? 'super_admin')
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE r.code = 'super_admin'
          AND (
              (p.auth_user_id = auth.uid() AND p.status = 'active')
              OR (
                  p.employee_id IS NOT NULL
                  AND p.employee_id IN (
                      SELECT p_self.employee_id
                      FROM public.profiles p_self
                      WHERE p_self.auth_user_id = auth.uid()
                        AND p_self.employee_id IS NOT NULL
                  )
              )
          )
    )
    OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = auth.uid()
          AND (
              u.raw_user_meta_data->>'role_code' = 'super_admin'
              OR (
                  jsonb_typeof(u.raw_user_meta_data->'role_codes') = 'array'
                  AND (u.raw_user_meta_data->'role_codes') ? 'super_admin'
              )
          )
    );
$$;

-- 1.3 Perkuat trigger check_privilege_escalation agar mencegah penghapusan Super Admin terakhir
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_super_admin_role_id UUID;
    v_other_active_super_admins INTEGER;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
    END IF;

    IF TG_OP = 'DELETE' THEN
        SELECT id INTO v_super_admin_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;
        IF v_super_admin_role_id IS NOT NULL AND OLD.role_id = v_super_admin_role_id THEN
            IF EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.profile_id AND status = 'active') THEN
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

    RETURN NEW;
END;
$$;

-- ==============================================================================
-- 2. RPC KANONIK: public.set_profile_roles
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.set_profile_roles(
    p_profile_id UUID,
    p_role_codes TEXT[],
    p_institution_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_actor_profile_id UUID;
    v_target_email TEXT;
    v_inst_id UUID;
    v_before_roles TEXT[] := ARRAY[]::TEXT[];
    v_assigned TEXT[] := ARRAY[]::TEXT[];
    v_r_code TEXT;
    v_role_id UUID;
    v_super_admin_role_id UUID;
    v_is_global BOOLEAN;
    v_other_super_admin_count INTEGER;
BEGIN
    -- 2.1 Validasi sesi autentikasi & otorisasi Super Admin
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak mengubah penugasan peran.';
    END IF;

    v_actor_profile_id := public.current_profile_id();

    -- Self-heal: pastikan profil aktif milik Super Admin pemanggil memiliki baris super_admin di role_assignments
    IF v_actor_profile_id IS NOT NULL THEN
        SELECT id INTO v_super_admin_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;
        IF v_super_admin_role_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_actor_profile_id AND role_id = v_super_admin_role_id
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id, created_by
            ) VALUES (
                v_actor_profile_id, v_super_admin_role_id, NULL, 'global', NULL, v_actor_profile_id
            );
        END IF;
    END IF;

    -- 2.2 Validasi input role_codes tidak kosong
    IF p_role_codes IS NULL OR array_length(p_role_codes, 1) IS NULL OR array_length(p_role_codes, 1) = 0 THEN
        RAISE EXCEPTION 'INVALID_ROLES: Pengguna wajib memiliki minimal satu peran aktif.';
    END IF;

    -- 2.3 Pastikan profil target ada
    SELECT email, COALESCE(p_institution_id, institution_id)
    INTO v_target_email, v_inst_id
    FROM public.profiles
    WHERE id = p_profile_id
    LIMIT 1;

    IF v_target_email IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil dengan ID % tidak ditemukan.', p_profile_id;
    END IF;

    IF v_inst_id IS NULL THEN
        SELECT id INTO v_inst_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
    END IF;

    -- 2.4 Validasi seluruh kode peran terdaftar di public.roles
    FOREACH v_r_code IN ARRAY p_role_codes
    LOOP
        IF NOT EXISTS (SELECT 1 FROM public.roles WHERE code = v_r_code) THEN
            RAISE EXCEPTION 'INVALID_ROLE_CODE: Kode peran "%" tidak terdaftar di sistem.', v_r_code;
        END IF;
    END LOOP;

    -- 2.5 Ambil daftar peran sebelum perubahan untuk audit log
    SELECT COALESCE(array_agg(r.code ORDER BY r.code), ARRAY[]::TEXT[])
    INTO v_before_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = p_profile_id;

    -- 2.6 Proteksi pencabutan Super Admin terakhir di sistem
    IF ('super_admin' = ANY(v_before_roles)) AND NOT ('super_admin' = ANY(p_role_codes)) THEN
        SELECT count(DISTINCT p.id)
        INTO v_other_super_admin_count
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE r.code = 'super_admin'
          AND p.status = 'active'
          AND p.id <> p_profile_id;

        IF COALESCE(v_other_super_admin_count, 0) < 1 THEN
            RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.';
        END IF;
    END IF;

    -- 2.7 Ganti penugasan peran secara atomik:
    --     INSERT peran baru terlebih dahulu, lalu DELETE hanya peran yang tidak lagi dipilih
    --     (mencegah kehilangan hak super_admin di tengah transaksi saat Super Admin memperbarui profilnya sendiri)
    FOREACH v_r_code IN ARRAY p_role_codes
    LOOP
        SELECT id INTO v_role_id
        FROM public.roles
        WHERE code = v_r_code
        LIMIT 1;

        IF v_role_id IS NOT NULL AND NOT (v_r_code = ANY(v_assigned)) THEN
            v_is_global := v_r_code IN ('super_admin', 'pembina_yayasan');
            IF NOT EXISTS (
                SELECT 1 FROM public.role_assignments
                WHERE profile_id = p_profile_id AND role_id = v_role_id
            ) THEN
                INSERT INTO public.role_assignments (
                    profile_id,
                    role_id,
                    institution_id,
                    scope_type,
                    scope_id,
                    created_by
                ) VALUES (
                    p_profile_id,
                    v_role_id,
                    CASE WHEN v_is_global THEN NULL ELSE v_inst_id END,
                    CASE WHEN v_is_global THEN 'global' ELSE 'institution' END,
                    CASE WHEN v_is_global THEN NULL ELSE v_inst_id END,
                    v_actor_profile_id
                );
            END IF;
            v_assigned := array_append(v_assigned, v_r_code);
        END IF;
    END LOOP;

    DELETE FROM public.role_assignments
    WHERE profile_id = p_profile_id
      AND role_id NOT IN (
          SELECT id FROM public.roles WHERE code = ANY(v_assigned)
      );

    -- 2.8 Catat ke public.audit_logs (append-only)
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        entity_type,
        entity_id,
        before_json,
        after_json,
        reason
    ) VALUES (
        v_actor_profile_id,
        'ROLE_ASSIGNMENTS_UPDATED',
        'profile',
        p_profile_id,
        jsonb_build_object('email', v_target_email, 'role_codes', to_jsonb(v_before_roles)),
        jsonb_build_object('email', v_target_email, 'role_codes', to_jsonb(v_assigned)),
        COALESCE(NULLIF(trim(p_reason), ''), 'Perubahan penugasan peran melalui Manajemen Pengguna')
    );

    RETURN jsonb_build_object(
        'success', true,
        'profile_id', p_profile_id,
        'email', v_target_email,
        'before_roles', v_before_roles,
        'assigned_roles', v_assigned
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_profile_roles(UUID, TEXT[], UUID, TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_profile_roles(UUID, TEXT[], UUID, TEXT) TO authenticated, service_role;

-- ==============================================================================
-- 3. PEMBARUAN RPC KOMPATIBILITAS (DELEGASI KE set_profile_roles)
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
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak mengatur perangkapan peran (multi-role).';
    END IF;

    SELECT id INTO v_profile_id
    FROM public.profiles
    WHERE lower(email) = v_clean_email
    ORDER BY (status = 'active') DESC, updated_at DESC
    LIMIT 1;

    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil untuk email % tidak ditemukan.', p_email;
    END IF;

    RETURN public.set_profile_roles(
        v_profile_id,
        p_role_codes,
        p_institution_id,
        'Sinkronisasi peran via assign_user_roles'
    );
END;
$$;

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
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak mengatur perangkapan peran (multi-role).';
    END IF;

    RETURN public.set_profile_roles(
        p_profile_id,
        p_role_codes,
        p_institution_id,
        'Sinkronisasi peran via assign_user_roles_by_id'
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.assign_user_roles_by_id(UUID, TEXT[], UUID) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_user_roles(TEXT, TEXT[], UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_user_roles_by_id(UUID, TEXT[], UUID) TO authenticated, service_role;

-- ==============================================================================
-- 4. VIEW DIAGNOSTIK DUPLIKAT PROFIL PER PEGAWAI
-- ==============================================================================
CREATE OR REPLACE VIEW public.v_duplicate_profiles_by_employee AS
SELECT
    e.id AS employee_id,
    e.employee_code,
    e.full_name,
    count(p.id) AS active_profile_count,
    array_agg(p.id ORDER BY p.updated_at DESC) AS profile_ids,
    array_agg(p.email ORDER BY p.updated_at DESC) AS emails
FROM public.employees e
JOIN public.profiles p ON p.employee_id = e.id AND p.status = 'active'
GROUP BY e.id, e.employee_code, e.full_name
HAVING count(p.id) > 1;

-- ==============================================================================
-- 5. KONSOLIDASI AKUN KANONIK BAGUS HIDAYATULLAH & DEDUPLIKASI PROFIL
-- ==============================================================================
DO $$
DECLARE
    v_canonical_email CONSTANT TEXT := 'bagus.hidayatullah.040@attibyan.sch.id';
    v_full_name CONSTANT TEXT := 'BAGUS HIDAYATULLAH, S.Pd.';
    v_phone CONSTANT TEXT := '081200000095';
    v_address CONSTANT TEXT := 'Alamat Dikonfigurasi via Portal';
    v_inst_id UUID := '11111111-1111-1111-1111-111111111111';
    v_emp_id UUID;
    v_canonical_user_id UUID;
    v_canonical_prof_id UUID;
    v_pwd_hash TEXT := extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf', 10));
    v_role_super_admin UUID;
    v_role_pegawai UUID;
    r_alias RECORD;
    r_dup RECORD;
BEGIN
    -- 5.1 Pastikan record pegawai kanonik (TYB-IKH-260040) menggunakan email kanonik
    SELECT id INTO v_emp_id
    FROM public.employees
    WHERE employee_code = 'TYB-IKH-260040'
       OR id = 'bbbbbbbb-0095-0000-0000-000000000095'::UUID
       OR lower(email) IN (
           v_canonical_email,
           'bagus.hidayatullah.s.pd@tibyan.sch.id',
           'tyb.ikh.260040@tibyan.sch.id'
       )
    LIMIT 1;

    IF v_emp_id IS NOT NULL THEN
        UPDATE public.employees
        SET email = v_canonical_email,
            full_name = v_full_name,
            phone = COALESCE(NULLIF(phone, ''), v_phone),
            address = COALESCE(NULLIF(address, ''), v_address),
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
            '1990-01-01'::DATE, 'single', 'Islam', v_phone, v_canonical_email, v_address,
            'contract', '2026-07-11'::DATE, '040', true
        );
    END IF;

    -- 5.2 Pastikan user di auth.users tersedia untuk email kanonik
    SELECT id INTO v_canonical_user_id
    FROM auth.users
    WHERE lower(email) = v_canonical_email
    LIMIT 1;

    IF v_canonical_user_id IS NULL THEN
        -- Jika belum ada row auth.users dengan email kanonik, buat row baru yang bersih
        v_canonical_user_id := gen_random_uuid();
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data,
            confirmation_token, recovery_token, email_change_token_new, email_change,
            created_at, updated_at
        ) VALUES (
            v_canonical_user_id,
            '00000000-0000-0000-0000-000000000000',
            'authenticated',
            'authenticated',
            v_canonical_email,
            v_pwd_hash,
            now(),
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
            '', '', '', '',
            now(), now()
        );

        DELETE FROM auth.identities
        WHERE user_id = v_canonical_user_id
           OR (provider = 'email' AND provider_id = v_canonical_email);

        INSERT INTO auth.identities (
            id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
        ) VALUES (
            gen_random_uuid(),
            v_canonical_user_id,
            jsonb_build_object('sub', v_canonical_user_id::text, 'email', v_canonical_email),
            'email',
            v_canonical_email,
            now(), now(), now()
        );
    END IF;

    -- 5.3 Pastikan profil kanonik di public.profiles tersedia dan aktif
    SELECT id INTO v_canonical_prof_id
    FROM public.profiles
    WHERE lower(email) = v_canonical_email
    ORDER BY (status = 'active') DESC, updated_at DESC
    LIMIT 1;

    IF v_canonical_prof_id IS NOT NULL THEN
        UPDATE public.profiles
        SET auth_user_id = COALESCE(v_canonical_user_id, auth_user_id),
            employee_id = v_emp_id,
            institution_id = COALESCE(institution_id, v_inst_id),
            full_name = v_full_name,
            email = v_canonical_email,
            phone = COALESCE(NULLIF(phone, ''), v_phone),
            status = 'active',
            updated_at = now()
        WHERE id = v_canonical_prof_id;
    ELSE
        v_canonical_prof_id := gen_random_uuid();
        INSERT INTO public.profiles (
            id, auth_user_id, employee_id, institution_id, full_name, email, phone,
            status, preferred_language, preferred_theme, created_at, updated_at
        ) VALUES (
            v_canonical_prof_id, v_canonical_user_id, v_emp_id, v_inst_id,
            v_full_name, v_canonical_email, v_phone,
            'active', 'id', 'system', now(), now()
        );
    END IF;

    -- 5.4 Pastikan profil kanonik memiliki minimal peran 'super_admin' dan 'pegawai'
    SELECT id INTO v_role_super_admin FROM public.roles WHERE code = 'super_admin' LIMIT 1;
    SELECT id INTO v_role_pegawai FROM public.roles WHERE code = 'pegawai' LIMIT 1;

    IF v_role_super_admin IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.role_assignments
        WHERE profile_id = v_canonical_prof_id AND role_id = v_role_super_admin
    ) THEN
        INSERT INTO public.role_assignments (
            profile_id, role_id, institution_id, scope_type, scope_id
        ) VALUES (
            v_canonical_prof_id, v_role_super_admin, NULL, 'global', NULL
        );
    END IF;

    IF v_role_pegawai IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.role_assignments
        WHERE profile_id = v_canonical_prof_id AND role_id = v_role_pegawai
    ) THEN
        INSERT INTO public.role_assignments (
            profile_id, role_id, institution_id, scope_type, scope_id
        ) VALUES (
            v_canonical_prof_id, v_role_pegawai, v_inst_id, 'institution', v_inst_id
        );
    END IF;

    -- 5.5 Salin seluruh role_assignments antara profil alias Bagus Hidayatullah dan profil kanonik,
    --     serta pastikan setiap alias memiliki super_admin + pegawai (agar sesi lama sebelum relogin
    --     tidak pernah turun ke pegawai saat hard refresh), lalu tandai profil alias sebagai 'inactive'
    FOR r_alias IN
        SELECT p.id, p.email
        FROM public.profiles p
        WHERE p.id <> v_canonical_prof_id
          AND (
              p.employee_id = v_emp_id
              OR lower(p.email) IN (
                  'bagus.hidayatullah.s.pd@tibyan.sch.id',
                  'tyb.ikh.260040@tibyan.sch.id'
              )
              OR lower(p.email) LIKE 'bagus.hidayatullah%'
          )
    LOOP
        INSERT INTO public.role_assignments (
            profile_id, role_id, institution_id, scope_type, scope_id
        )
        SELECT
            v_canonical_prof_id,
            ra.role_id,
            ra.institution_id,
            ra.scope_type,
            ra.scope_id
        FROM public.role_assignments ra
        WHERE ra.profile_id = r_alias.id
          AND NOT EXISTS (
              SELECT 1 FROM public.role_assignments existing
              WHERE existing.profile_id = v_canonical_prof_id
                AND existing.role_id = ra.role_id
          );

        IF v_role_super_admin IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = r_alias.id AND role_id = v_role_super_admin
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id
            ) VALUES (
                r_alias.id, v_role_super_admin, NULL, 'global', NULL
            );
        END IF;

        IF v_role_pegawai IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = r_alias.id AND role_id = v_role_pegawai
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id
            ) VALUES (
                r_alias.id, v_role_pegawai, v_inst_id, 'institution', v_inst_id
            );
        END IF;

        UPDATE public.profiles
        SET status = 'inactive',
            updated_at = now()
        WHERE id = r_alias.id;
    END LOOP;

    -- Perbarui raw_user_meta_data pada seluruh akun auth.users milik Bagus Hidayatullah
    UPDATE auth.users
    SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
            'full_name', v_full_name,
            'role_code', 'super_admin',
            'role_codes', jsonb_build_array('super_admin', 'pegawai'),
            'institution_id', v_inst_id,
            'employee_id', v_emp_id
        ),
        updated_at = now()
    WHERE lower(email) IN (
        v_canonical_email,
        'bagus.hidayatullah.s.pd@tibyan.sch.id',
        'tyb.ikh.260040@tibyan.sch.id'
    );

    -- 5.6 Deduplikasi aman untuk pegawai lain yang memiliki > 1 profil berstatus 'active'
    --     sebelum pembuatan partial unique index uq_profiles_active_employee
    FOR r_dup IN
        SELECT
            p.id AS duplicate_profile_id,
            first_value(p.id) OVER (
                PARTITION BY p.employee_id
                ORDER BY (p.auth_user_id IS NOT NULL) DESC, p.updated_at DESC, p.created_at DESC
            ) AS keeper_profile_id
        FROM public.profiles p
        WHERE p.employee_id IS NOT NULL
          AND p.status = 'active'
    LOOP
        IF r_dup.duplicate_profile_id <> r_dup.keeper_profile_id THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id
            )
            SELECT
                r_dup.keeper_profile_id,
                ra.role_id,
                ra.institution_id,
                ra.scope_type,
                ra.scope_id
            FROM public.role_assignments ra
            WHERE ra.profile_id = r_dup.duplicate_profile_id
              AND NOT EXISTS (
                  SELECT 1 FROM public.role_assignments existing
                  WHERE existing.profile_id = r_dup.keeper_profile_id
                    AND existing.role_id = ra.role_id
              );

            UPDATE public.profiles
            SET status = 'inactive',
                updated_at = now()
            WHERE id = r_dup.duplicate_profile_id;
        END IF;
    END LOOP;

    -- 5.7 Deduplikasi aman untuk email duplikat (case-insensitive) sebelum pembuatan uq_profiles_email_lower
    FOR r_dup IN
        SELECT
            p.id AS duplicate_profile_id,
            p.email AS duplicate_email,
            row_number() OVER (
                PARTITION BY lower(p.email)
                ORDER BY (p.status = 'active') DESC, (p.auth_user_id IS NOT NULL) DESC, p.updated_at DESC
            ) AS rn
        FROM public.profiles p
        WHERE p.email IS NOT NULL
    LOOP
        IF r_dup.rn > 1 THEN
            UPDATE public.profiles
            SET email = r_dup.duplicate_email || '.dup.' || substr(r_dup.duplicate_profile_id::text, 1, 8),
                status = 'inactive',
                updated_at = now()
            WHERE id = r_dup.duplicate_profile_id;
        END IF;
    END LOOP;
END $$;

-- ==============================================================================
-- 6. UNIQUE INDEXES UNTUK MENCEGAH DUPLIKASI DI MASA DEPAN
-- ==============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_email_lower
    ON public.profiles (lower(email));

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_active_employee
    ON public.profiles (employee_id)
    WHERE employee_id IS NOT NULL AND status = 'active';

-- ==============================================================================
-- 7. PERKUAT RLS SELECT POLICY PADA public.role_assignments AGAR PROFIL SIBLING
--    YANG TERHUBUNG KE PEGAWAI YANG SAMA DAPAT MEMBACA ROLE GLOBAL (super_admin)
-- ==============================================================================
DROP POLICY IF EXISTS "role_assignments_select_scoped" ON public.role_assignments;
CREATE POLICY "role_assignments_select_scoped"
    ON public.role_assignments FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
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
-- 8. AKTIFKAN SUPABASE REALTIME PADA TABEL public.role_assignments
-- ==============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'role_assignments'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.role_assignments;
        END IF;
    END IF;
END $$;
