-- ==============================================================================
-- Migration: 057_pimpinan_pesantren_permission_visibility.sql
-- Purpose:
--   Menyelaraskan visibilitas baca (SELECT) tabel `public.permission_requests`
--   untuk peran `pimpinan_pesantren` sesuai scope cabang (`institution_id`) agar
--   menu Persetujuan Izin pada portal Pimpinan Pesantren dapat memantau antrean
--   & riwayat izin seluruh unit/divisi cabangnya tanpa mengubah batasan write/UPDATE
--   persetujuan (tetap milik Kepala Divisi, Admin HR, dan Super Admin).
-- Idempotent: aman dijalankan berulang kali di Supabase SQL Editor.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.can_access_permission_request(
    p_inst_id UUID,
    p_emp_id UUID,
    p_div_id TEXT,
    p_div_name TEXT,
    p_perm_type TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_emp_id UUID;
    v_req_div_id TEXT;
    v_req_div_name TEXT;
    v_has_kadiv_division_refs BOOLEAN;
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    v_caller_emp_id := public.current_employee_id();
    IF p_emp_id IS NOT NULL AND v_caller_emp_id IS NOT NULL AND p_emp_id = v_caller_emp_id THEN
        RETURN TRUE;
    END IF;

    IF p_inst_id IS NOT NULL AND (
        public.has_role('admin_hr', p_inst_id)
        OR public.has_role('admin_cabang', p_inst_id)
        OR public.has_role('kepala_cabang', p_inst_id)
        OR public.has_role('pimpinan_pesantren', p_inst_id)
        OR public.has_role('keuangan', p_inst_id)
    ) THEN
        RETURN TRUE;
    END IF;

    -- Izin dispensasi fingerprint hanya ditangani Admin HR (tidak masuk menu Kepala Divisi)
    IF COALESCE(LOWER(TRIM(p_perm_type)), '') IN ('skip_fingerprint', 'late_fingerprint') THEN
        RETURN FALSE;
    END IF;

    IF p_emp_id IS NOT NULL AND public.can_access_employee(p_emp_id) THEN
        RETURN TRUE;
    END IF;

    IF p_inst_id IS NOT NULL AND public.has_role('kepala_divisi', p_inst_id) THEN
        v_req_div_id := NULLIF(LOWER(TRIM(COALESCE(p_div_id, ''))), '');
        v_req_div_name := public.normalize_division_label(p_div_name);

        SELECT EXISTS (
            SELECT 1
            FROM public.current_user_division_refs() cdr
            WHERE cdr.institution_id IS NULL OR cdr.institution_id = p_inst_id
        )
        INTO v_has_kadiv_division_refs;

        IF v_has_kadiv_division_refs THEN
            IF EXISTS (
                SELECT 1
                FROM public.current_user_division_refs() cdr
                WHERE (cdr.institution_id IS NULL OR cdr.institution_id = p_inst_id)
                  AND (
                      (v_req_div_id IS NOT NULL AND cdr.division_id_text = v_req_div_id)
                      OR (v_req_div_name IS NOT NULL AND cdr.division_name_norm = v_req_div_name)
                  )
            ) THEN
                RETURN TRUE;
            END IF;
        ELSE
            IF p_inst_id IN (SELECT public.current_user_institution_ids()) THEN
                RETURN TRUE;
            END IF;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_permission_request(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_permission_request(UUID, UUID, TEXT, TEXT, TEXT) TO authenticated;
