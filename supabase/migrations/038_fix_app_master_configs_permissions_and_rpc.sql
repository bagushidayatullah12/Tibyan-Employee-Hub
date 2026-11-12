-- ==============================================================================
-- Migration: 038_fix_app_master_configs_permissions_and_rpc.sql
-- Description:
--   1. Perbaikan fungsi RPC `public.set_app_master_config`:
--      - Mengizinkan sinkronisasi state bersama (`shared_%`, seperti shared_permission_requests_v1,
--        shared_leave_requests_v1, shared_notifications_v1) oleh seluruh user terotentikasi.
--      - Mengembalikan status JSON `{ success: false, error: 'FORBIDDEN_SCOPE' }` secara elegan
--        alih-alih melempar PostgreSQL exception tak tertangani yang memicu HTTP 400 Bad Request di PostgREST.
--   2. Perbaikan RLS Policy pada `public.app_master_configs`:
--      - Menambahkan policy `app_master_configs_shared_state` untuk mengizinkan operasi
--        INSERT/UPDATE/SELECT pada key `shared_%` oleh seluruh user terotentikasi.
--      - Mempertahankan proteksi ketat Super Admin & Admin HR untuk seluruh master konfigurasi sistem.
--   3. Membersihkan seluruh jejak konfigurasi sementara pada tabel `public.uat_signoffs`.
-- ==============================================================================

-- 1. Helper RPC untuk set_app_master_config yang aman dan ramah PostgREST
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
    v_is_admin BOOLEAN;
BEGIN
    -- Evaluasi apakah aktor adalah Super Admin atau Admin HR
    v_is_admin := (public.is_super_admin() OR public.has_role('admin_hr'));

    -- Jika aktor bukan admin, periksa apakah key diizinkan untuk sinkronisasi state pengguna umum
    IF auth.uid() IS NOT NULL AND NOT v_is_admin THEN
        IF p_key LIKE 'shared_%' THEN
            -- Diizinkan untuk user terotentikasi
            NULL;
        ELSE
            -- Kembalikan status penolakan elegan tanpa memicu HTTP 400 Bad Request
            RETURN jsonb_build_object(
                'success', false,
                'error', 'FORBIDDEN_SCOPE',
                'message', 'Hanya Super Admin atau Admin HR yang berhak mengubah konfigurasi master sistem.',
                'key', p_key
            );
        END IF;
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

-- 2. RLS Policy untuk app_master_configs
ALTER TABLE public.app_master_configs ENABLE ROW LEVEL SECURITY;

-- Policy SELECT untuk semua
DROP POLICY IF EXISTS "app_master_configs_select_all" ON public.app_master_configs;
CREATE POLICY "app_master_configs_select_all"
    ON public.app_master_configs FOR SELECT
    TO anon, authenticated
    USING (true);

-- Policy Admin HR & Super Admin untuk seluruh konfigurasi
DROP POLICY IF EXISTS "app_master_configs_manage_admin" ON public.app_master_configs;
CREATE POLICY "app_master_configs_manage_admin"
    ON public.app_master_configs FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

-- Policy Sinkronisasi State Bersama (shared_*) untuk seluruh pengguna terotentikasi
DROP POLICY IF EXISTS "app_master_configs_shared_state" ON public.app_master_configs;
CREATE POLICY "app_master_configs_shared_state"
    ON public.app_master_configs FOR ALL
    TO authenticated
    USING (key LIKE 'shared_%')
    WITH CHECK (key LIKE 'shared_%');

GRANT SELECT ON public.app_master_configs TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON public.app_master_configs TO authenticated, service_role;

-- 3. Hapus data konfigurasi sementara yang sempat tersimpan di uat_signoffs
DELETE FROM public.uat_signoffs WHERE role_target LIKE 'cfg:%';
