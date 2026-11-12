-- ==============================================================================
-- Migration: 028_bidirectional_cloud_sync.sql
-- Description:
--   1. Tabel `public.app_master_configs` untuk sinkronisasi terpusat key-value
--      struktur organisasi, master konfigurasi kepegawaian, kuota cuti unit,
--      periode cuti tahunan, dan tombstone akun/pegawai yang dihapus.
--   2. Tabel `public.permission_requests` untuk permohonan izin harian & fingerprint
--      dengan RLS berjenjang (Pegawai, Kadiv, Admin HR, Super Admin).
--   3. Ekstensi kolom-kolom profil pegawai pada `public.employees`.
--   4. RPC `public.update_user_account_admin` untuk pembaruan profil & kata sandi
--      pengguna secara atomik lintas environment (auth.users & public.profiles).
--   5. RPC `public.set_app_master_config` untuk penyimpanan konfigurasi aman.
--   6. Penambahan tabel-tabel utama ke publikasi `supabase_realtime`.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ==============================================================================
-- 1. TABEL `public.app_master_configs` (Terpusat untuk SSOT Konfigurasi)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.app_master_configs (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    description TEXT,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS untuk app_master_configs
ALTER TABLE public.app_master_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_master_configs_select_all" ON public.app_master_configs;
CREATE POLICY "app_master_configs_select_all"
    ON public.app_master_configs FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "app_master_configs_manage_admin" ON public.app_master_configs;
CREATE POLICY "app_master_configs_manage_admin"
    ON public.app_master_configs FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

GRANT SELECT ON public.app_master_configs TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON public.app_master_configs TO authenticated, service_role;

-- Helper RPC untuk set_app_master_config (SECURITY DEFINER)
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
    IF auth.uid() IS NOT NULL AND NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi aplikasi.';
    END IF;

    v_actor_profile_id := public.current_profile_id();

    INSERT INTO public.app_master_configs (key, value, description, updated_by, updated_at)
    VALUES (p_key, p_value, p_description, v_actor_profile_id, now())
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        description = COALESCE(EXCLUDED.description, app_master_configs.description),
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

    RETURN jsonb_build_object('success', true, 'key', p_key);
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_app_master_config(TEXT, JSONB, TEXT) TO authenticated, service_role, anon;

-- Inisialisasi key bawaan bila belum ada
INSERT INTO public.app_master_configs (key, value, description)
VALUES
    ('deleted_account_tombstones', '[]'::jsonb, 'Daftar tombstone ID/email akun yang dihapus agar tidak muncul kembali'),
    ('deleted_employee_tombstones', '[]'::jsonb, 'Daftar tombstone ID/kode pegawai yang dihapus agar tidak muncul kembali'),
    ('email_domain_config', '{"allowedDomains":["tibyan.sch.id"],"allowAnyDomain":true}'::jsonb, 'Pengaturan validasi domain email resmi yayasan'),
    ('unit_custom_leave_quotas', '{}'::jsonb, 'Penyesuaian kuota cuti tahunan per unit kerja'),
    ('annual_leave_period', '{"startDay":1,"startMonth":1,"endDay":31,"endMonth":12}'::jsonb, 'Rentang waktu periode cuti tahunan yayasan')
ON CONFLICT (key) DO NOTHING;

-- ==============================================================================
-- 2. TABEL `public.permission_requests` (Izin Harian & Presensi Solution P208)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.permission_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE,
    employee_code TEXT,
    employee_name TEXT NOT NULL,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    institution_name TEXT,
    division_id TEXT NOT NULL,
    division_name TEXT NOT NULL,
    unit_id TEXT,
    unit_name TEXT,
    position_name TEXT,
    permission_type TEXT NOT NULL, -- leave_office, leave_campus, skip_fingerprint, late_fingerprint
    date DATE NOT NULL,
    start_time TEXT,
    end_time TEXT,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending, pending_hr, pending_kadiv, approved, rejected, cancelled
    also_skip_fingerprint BOOLEAN NOT NULL DEFAULT false,
    approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approver_name TEXT,
    approver_role TEXT,
    approver_division_id TEXT,
    approver_notes TEXT,
    action_at TIMESTAMPTZ,
    kadiv_approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    kadiv_approver_name TEXT,
    kadiv_action_at TIMESTAMPTZ,
    kadiv_notes TEXT,
    kadiv_status TEXT,
    hr_approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    hr_approver_name TEXT,
    hr_action_at TIMESTAMPTZ,
    hr_notes TEXT,
    hr_status TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index performa query izin
CREATE INDEX IF NOT EXISTS idx_perm_req_institution ON public.permission_requests(institution_id);
CREATE INDEX IF NOT EXISTS idx_perm_req_employee ON public.permission_requests(employee_id);
CREATE INDEX IF NOT EXISTS idx_perm_req_date ON public.permission_requests(date DESC);
CREATE INDEX IF NOT EXISTS idx_perm_req_status ON public.permission_requests(status);
CREATE INDEX IF NOT EXISTS idx_perm_req_type ON public.permission_requests(permission_type);

-- RLS untuk permission_requests
ALTER TABLE public.permission_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "permission_requests_select" ON public.permission_requests;
CREATE POLICY "permission_requests_select"
    ON public.permission_requests FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (public.has_role('admin_hr', institution_id) AND (institution_id IN (SELECT public.current_user_institution_ids()) OR institution_id = public.current_institution_id()))
        OR (public.has_role('kepala_cabang', institution_id) AND (institution_id IN (SELECT public.current_user_institution_ids()) OR institution_id = public.current_institution_id()))
        OR public.has_role('kepala_divisi', institution_id)
        OR employee_id = public.current_employee_id()
        OR employee_id IN (SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid())
    );

DROP POLICY IF EXISTS "permission_requests_insert" ON public.permission_requests;
CREATE POLICY "permission_requests_insert"
    ON public.permission_requests FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "permission_requests_update" ON public.permission_requests;
CREATE POLICY "permission_requests_update"
    ON public.permission_requests FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr', institution_id) AND (institution_id IN (SELECT public.current_user_institution_ids()) OR institution_id = public.current_institution_id()))
        OR public.has_role('kepala_divisi', institution_id)
        OR employee_id = public.current_employee_id()
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.has_role('admin_hr', institution_id) AND (institution_id IN (SELECT public.current_user_institution_ids()) OR institution_id = public.current_institution_id()))
        OR public.has_role('kepala_divisi', institution_id)
        OR employee_id = public.current_employee_id()
    );

DROP POLICY IF EXISTS "permission_requests_delete" ON public.permission_requests;
CREATE POLICY "permission_requests_delete"
    ON public.permission_requests FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr', institution_id) AND (institution_id IN (SELECT public.current_user_institution_ids()) OR institution_id = public.current_institution_id()))
        OR (employee_id = public.current_employee_id() AND status = 'pending')
    );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.permission_requests TO authenticated, service_role;

-- ==============================================================================
-- 3. EKSTENSI KOLOM PADA TABEL `public.employees`
-- ==============================================================================
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS nickname TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS position_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS division_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS unit_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS last_education TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS major TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS alma_mater TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS graduation_year INTEGER;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS father_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS mother_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS spouse_name TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS children_count INTEGER DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS dependents_count INTEGER DEFAULT 0;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS bpjs_kesehatan TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS bpjs_ketenagakerjaan TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS npwp TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS notes TEXT;

-- ==============================================================================
-- 4. RPC `public.update_user_account_admin` (Atomic Profile & Password Sync)
-- ==============================================================================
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
SET search_path = public, extensions, auth
AS $$
DECLARE
    v_actor_profile_id UUID;
    v_auth_user_id UUID;
    v_old_profile RECORD;
    v_clean_email TEXT;
BEGIN
    -- Otorisasi: Harus terautentikasi dan memiliki role super_admin atau admin_hr
    IF auth.uid() IS NULL OR NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak mengubah data akun pengguna.';
    END IF;

    v_actor_profile_id := public.current_profile_id();
    v_clean_email := lower(trim(p_email));

    SELECT * INTO v_old_profile FROM public.profiles WHERE id = p_profile_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Profil pengguna dengan ID % tidak ditemukan.', p_profile_id;
    END IF;

    v_auth_user_id := v_old_profile.auth_user_id;

    -- 1. Perbarui data pada public.profiles
    UPDATE public.profiles
    SET full_name = COALESCE(NULLIF(trim(p_full_name), ''), full_name),
        email = COALESCE(NULLIF(v_clean_email, ''), email),
        phone = COALESCE(trim(p_phone), phone),
        institution_id = COALESCE(p_institution_id, institution_id),
        employee_id = p_employee_id,
        status = COALESCE(p_status, status),
        updated_at = now()
    WHERE id = p_profile_id;

    -- 2. Jika profil terhubung ke auth.users, sinkronkan data ke auth.users
    IF v_auth_user_id IS NOT NULL THEN
        IF v_clean_email <> '' AND v_clean_email <> lower(v_old_profile.email) THEN
            UPDATE auth.users
            SET email = v_clean_email,
                email_confirmed_at = COALESCE(email_confirmed_at, now()),
                updated_at = now()
            WHERE id = v_auth_user_id;

            UPDATE auth.identities
            SET identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_clean_email)),
                updated_at = now()
            WHERE user_id = v_auth_user_id AND provider = 'email';
        END IF;

        IF p_new_password IS NOT NULL AND length(trim(p_new_password)) >= 6 THEN
            UPDATE auth.users
            SET encrypted_password = extensions.crypt(trim(p_new_password), extensions.gen_salt('bf')),
                updated_at = now()
            WHERE id = v_auth_user_id;
        END IF;

        IF p_status IN ('suspended', 'inactive') THEN
            UPDATE auth.users
            SET raw_app_meta_data = jsonb_set(COALESCE(raw_app_meta_data, '{}'::jsonb), '{account_status}', to_jsonb(p_status)),
                updated_at = now()
            WHERE id = v_auth_user_id;
        END IF;
    END IF;

    -- 3. Catat audit log
    BEGIN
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
            'USER_ACCOUNT_UPDATED',
            'user_account',
            p_profile_id,
            to_jsonb(v_old_profile),
            jsonb_build_object(
                'full_name', p_full_name,
                'email', v_clean_email,
                'phone', p_phone,
                'institution_id', p_institution_id,
                'employee_id', p_employee_id,
                'status', p_status,
                'password_reset', (p_new_password IS NOT NULL AND length(trim(p_new_password)) >= 6)
            ),
            COALESCE(p_reason, 'Pembaruan data akun pengguna oleh Administrator')
        );
    EXCEPTION WHEN OTHERS THEN
        -- Abaikan jika tabel audit log memiliki kendala
    END;

    RETURN jsonb_build_object(
        'success', true,
        'profile_id', p_profile_id,
        'auth_user_id', v_auth_user_id,
        'status', p_status
    );
END;
$$;
GRANT EXECUTE ON FUNCTION public.update_user_account_admin(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ==============================================================================
-- 5. DAFTARKAN SELURUH TABEL UTAMA KE PUBLIKASI `supabase_realtime`
-- ==============================================================================
DO $$
DECLARE
    v_tables TEXT[] := ARRAY[
        'employees',
        'profiles',
        'role_assignments',
        'app_master_configs',
        'permission_requests',
        'leave_requests',
        'employee_leave_quota_overrides',
        'employment_contracts',
        'employee_documents',
        'disciplinary_records',
        'announcements',
        'payroll_periods',
        'paychecks',
        'performance_reviews',
        'performance_objections',
        'job_postings',
        'applications'
    ];
    t TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;

    FOREACH t IN ARRAY v_tables LOOP
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
            BEGIN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
            EXCEPTION WHEN duplicate_object THEN
                NULL;
            WHEN OTHERS THEN
                NULL;
            END;
        END IF;
    END LOOP;
END $$;
