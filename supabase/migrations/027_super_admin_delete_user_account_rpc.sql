-- ==============================================================================
-- Migration: 027_super_admin_delete_user_account_rpc.sql
-- Description:
--   1. Penambahan RLS Policy DELETE pada public.profiles untuk Super Admin.
--   2. Relaksasi Foreign Key Constraints referensi aktor/pembuat ke public.profiles(id)
--      menjadi ON DELETE SET NULL agar penghapusan profil tidak diblokir constraint.
--   3. RPC SECURITY DEFINER `public.delete_user_account_admin` untuk penghapusan
--      akun secara atomik dan menyeluruh dari public.role_assignments, public.profiles,
--      auth.identities, dan auth.users oleh Super Admin.
--   4. Idempoten: aman dijalankan berulang kali di SQL Editor Supabase.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ==============================================================================
-- 1. RLS POLICY DELETE PADA public.profiles
-- ==============================================================================
DROP POLICY IF EXISTS "profiles_delete_super_admin_only" ON public.profiles;
CREATE POLICY "profiles_delete_super_admin_only"
    ON public.profiles FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        AND (auth_user_id IS NULL OR auth_user_id IS DISTINCT FROM auth.uid())
    );

-- ==============================================================================
-- 2. RELAKSASI FOREIGN KEY CONSTRAINTS KE public.profiles(id)
-- ==============================================================================
DO $$
BEGIN
    -- 2.1 role_assignments.created_by
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'role_assignments'
          AND constraint_name = 'role_assignments_created_by_fkey'
    ) THEN
        ALTER TABLE public.role_assignments DROP CONSTRAINT role_assignments_created_by_fkey;
        ALTER TABLE public.role_assignments
            ADD CONSTRAINT role_assignments_created_by_fkey
            FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    -- 2.2 employee_documents created_by, verified_by
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'employee_documents'
          AND constraint_name = 'employee_documents_created_by_fkey'
    ) THEN
        ALTER TABLE public.employee_documents DROP CONSTRAINT employee_documents_created_by_fkey;
        ALTER TABLE public.employee_documents
            ADD CONSTRAINT employee_documents_created_by_fkey
            FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'employee_documents'
          AND constraint_name = 'employee_documents_verified_by_fkey'
    ) THEN
        ALTER TABLE public.employee_documents DROP CONSTRAINT employee_documents_verified_by_fkey;
        ALTER TABLE public.employee_documents
            ADD CONSTRAINT employee_documents_verified_by_fkey
            FOREIGN KEY (verified_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    -- 2.3 attendance_records verified_by
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'attendance_records'
          AND constraint_name = 'attendance_records_verified_by_fkey'
    ) THEN
        ALTER TABLE public.attendance_records DROP CONSTRAINT attendance_records_verified_by_fkey;
        ALTER TABLE public.attendance_records
            ADD CONSTRAINT attendance_records_verified_by_fkey
            FOREIGN KEY (verified_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    -- 2.4 employee_disciplinary_records recorded_by
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'employee_disciplinary_records'
          AND constraint_name = 'employee_disciplinary_records_recorded_by_fkey'
    ) THEN
        ALTER TABLE public.employee_disciplinary_records DROP CONSTRAINT employee_disciplinary_records_recorded_by_fkey;
        ALTER TABLE public.employee_disciplinary_records
            ADD CONSTRAINT employee_disciplinary_records_recorded_by_fkey
            FOREIGN KEY (recorded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    -- 2.5 employee_leave_quota_overrides created_by
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'employee_leave_quota_overrides'
          AND constraint_name = 'employee_leave_quota_overrides_created_by_fkey'
    ) THEN
        ALTER TABLE public.employee_leave_quota_overrides DROP CONSTRAINT employee_leave_quota_overrides_created_by_fkey;
        ALTER TABLE public.employee_leave_quota_overrides
            ADD CONSTRAINT employee_leave_quota_overrides_created_by_fkey
            FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;

    -- 2.6 audit_logs actor_id: Ubah ke ON DELETE SET NULL jika tabel ada dan kolom nullable
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = 'public'
          AND table_name = 'audit_logs'
          AND constraint_name = 'audit_logs_actor_id_fkey'
    ) THEN
        ALTER TABLE public.audit_logs DROP CONSTRAINT audit_logs_actor_id_fkey;
        ALTER TABLE public.audit_logs
            ADD CONSTRAINT audit_logs_actor_id_fkey
            FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;
END $$;

-- ==============================================================================
-- 3. RPC STORED PROCEDURE: public.delete_user_account_admin
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.delete_user_account_admin(
    p_profile_id UUID DEFAULT NULL,
    p_email TEXT DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_actor_profile_id UUID;
    v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
    v_super_admin_role_id UUID;
    v_target_profile_ids UUID[] := ARRAY[]::UUID[];
    v_target_auth_user_ids UUID[] := ARRAY[]::UUID[];
    v_deleted_emails TEXT[] := ARRAY[]::TEXT[];
    v_prof_id UUID;
    v_auth_id UUID;
    v_target_email TEXT;
    v_is_self_delete BOOLEAN := false;
BEGIN
    -- 3.1 Validasi sesi autentikasi & otorisasi Super Admin
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak menghapus akun pengguna.';
    END IF;

    v_actor_profile_id := public.current_profile_id();

    -- Self-heal peran Super Admin pemanggil jika belum tercatat di role_assignments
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

    -- 3.2 Kumpulkan semua profile_id yang cocok berdasarkan p_profile_id, p_email, atau p_employee_id
    FOR v_prof_id, v_auth_id, v_target_email IN
        SELECT p.id, p.auth_user_id, lower(p.email)
        FROM public.profiles p
        WHERE (p_profile_id IS NOT NULL AND p.id = p_profile_id)
           OR (v_clean_email <> '' AND lower(p.email) = v_clean_email)
           OR (p_employee_id IS NOT NULL AND p.employee_id = p_employee_id)
    LOOP
        -- Cegah penghapusan akun milik Super Admin yang sedang aktif
        IF v_auth_id IS NOT NULL AND v_auth_id = auth.uid() THEN
            v_is_self_delete := true;
        ELSE
            IF NOT (v_prof_id = ANY(v_target_profile_ids)) THEN
                v_target_profile_ids := array_append(v_target_profile_ids, v_prof_id);
            END IF;
            IF v_auth_id IS NOT NULL AND NOT (v_auth_id = ANY(v_target_auth_user_ids)) THEN
                v_target_auth_user_ids := array_append(v_target_auth_user_ids, v_auth_id);
            END IF;
            IF v_target_email IS NOT NULL AND NOT (v_target_email = ANY(v_deleted_emails)) THEN
                v_deleted_emails := array_append(v_deleted_emails, v_target_email);
            END IF;
        END IF;
    END LOOP;

    -- Juga periksa apakah ada user di auth.users dengan email tersebut jika belum ditemukan di profiles
    IF v_clean_email <> '' THEN
        FOR v_auth_id IN
            SELECT u.id FROM auth.users u WHERE lower(u.email) = v_clean_email
        LOOP
            IF v_auth_id = auth.uid() THEN
                v_is_self_delete := true;
            ELSE
                IF NOT (v_auth_id = ANY(v_target_auth_user_ids)) THEN
                    v_target_auth_user_ids := array_append(v_target_auth_user_ids, v_auth_id);
                END IF;
                IF NOT (v_clean_email = ANY(v_deleted_emails)) THEN
                    v_deleted_emails := array_append(v_deleted_emails, v_clean_email);
                END IF;
            END IF;
        END LOOP;
    END IF;

    IF v_is_self_delete AND array_length(v_target_profile_ids, 1) IS NULL AND array_length(v_target_auth_user_ids, 1) IS NULL THEN
        RAISE EXCEPTION 'SELF_DELETE_FORBIDDEN: Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.';
    END IF;

    IF array_length(v_target_profile_ids, 1) IS NULL AND array_length(v_target_auth_user_ids, 1) IS NULL THEN
        -- Profil tidak ditemukan di database cloud, kembalikan status idempoten
        RETURN jsonb_build_object(
            'success', true,
            'message', 'Akun tidak ditemukan di database cloud atau sudah dihapus sebelumnya.',
            'deleted_profiles_count', 0,
            'deleted_auth_users_count', 0
        );
    END IF;

    -- 3.3 Catat ke audit_logs sebelum penghapusan data
    BEGIN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            entity_type,
            entity_id,
            before_json,
            reason
        ) VALUES (
            v_actor_profile_id,
            'USER_ACCOUNT_DELETED',
            'user_account',
            COALESCE(p_profile_id, v_target_profile_ids[1], gen_random_uuid()),
            jsonb_build_object(
                'profile_ids', to_jsonb(v_target_profile_ids),
                'auth_user_ids', to_jsonb(v_target_auth_user_ids),
                'emails', to_jsonb(v_deleted_emails),
                'employee_id', p_employee_id
            ),
            COALESCE(NULLIF(trim(p_reason), ''), 'Penghapusan akun pengguna oleh Super Admin')
        );
    EXCEPTION WHEN OTHERS THEN
        -- Jangan gagalkan penghapusan bila pencatatan audit gagal karena FK/skema
        RAISE WARNING 'Gagal mencatat audit log penghapusan akun: %', SQLERRM;
    END;

    -- 3.4 Lepas tautan employee_id pada profiles sebelum penghapusan
    UPDATE public.profiles
    SET employee_id = NULL
    WHERE id = ANY(v_target_profile_ids);

    -- 3.5 Hapus role_assignments terkait
    DELETE FROM public.role_assignments
    WHERE profile_id = ANY(v_target_profile_ids);

    -- 3.6 Hapus notifikasi & delegasi terkait jika ada
    DELETE FROM public.notifications
    WHERE recipient_id = ANY(v_target_profile_ids);

    DELETE FROM public.approver_delegations
    WHERE delegator_id = ANY(v_target_profile_ids) OR delegate_id = ANY(v_target_profile_ids);

    -- 3.7 Hapus baris di public.profiles
    BEGIN
        DELETE FROM public.profiles
        WHERE id = ANY(v_target_profile_ids);
    EXCEPTION WHEN OTHERS THEN
        -- Jika foreign key historis memblokir hard delete, lakukan soft-purge permanen
        UPDATE public.profiles
        SET status = 'inactive',
            auth_user_id = NULL,
            employee_id = NULL,
            email = 'deleted.' || substr(gen_random_uuid()::text, 1, 8) || '.' || email,
            updated_at = now()
        WHERE id = ANY(v_target_profile_ids);
    END;

    -- 3.8 Hapus identitas dan user di auth.users & auth.identities
    IF array_length(v_target_auth_user_ids, 1) > 0 THEN
        DELETE FROM auth.identities
        WHERE user_id = ANY(v_target_auth_user_ids);

        DELETE FROM auth.users
        WHERE id = ANY(v_target_auth_user_ids);
    END IF;

    -- Jika ada identitas berdasarkan email
    IF array_length(v_deleted_emails, 1) > 0 THEN
        DELETE FROM auth.identities
        WHERE provider = 'email' AND provider_id = ANY(v_deleted_emails);
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'deleted_profiles_count', COALESCE(array_length(v_target_profile_ids, 1), 0),
        'deleted_auth_users_count', COALESCE(array_length(v_target_auth_user_ids, 1), 0),
        'deleted_emails', v_deleted_emails
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_user_account_admin(UUID, TEXT, UUID, TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user_account_admin(UUID, TEXT, UUID, TEXT) TO authenticated, service_role;
