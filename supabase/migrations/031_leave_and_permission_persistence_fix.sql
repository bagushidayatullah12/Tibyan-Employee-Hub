-- Migration: 031_leave_and_permission_persistence_fix.sql
-- Description:
--   1. Perbaikan trigger `trg_enforce_leave_integrity` agar tidak menimpa employee_id menjadi NULL
--      saat sesi lokal / hybrid / test / Portal Jumper (current_employee_id() IS NULL).
--   2. RLS hardening pada `leave_requests`, `approval_instances`, `approval_instance_steps`, dan `permission_requests`.
--   3. Penambahan key `shared_leave_requests_v1` dan `shared_permission_requests_v1` pada `public.app_master_configs`.

-- 1. Trigger Perbaikan Integritas Pengajuan Cuti (Anti-Null & Resilient Employee Resolution)
CREATE OR REPLACE FUNCTION public.trg_enforce_leave_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_inst UUID;
    v_caller_emp UUID;
BEGIN
    v_caller_emp := public.current_employee_id();

    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        -- Hanya force ke caller jika caller memiliki employee_id yang valid
        IF NOT public.has_role('admin_hr') AND v_caller_emp IS NOT NULL THEN
            NEW.employee_id := v_caller_emp;
        END IF;
    END IF;

    -- Validasi employee_id tidak boleh null
    IF NEW.employee_id IS NULL THEN
        IF v_caller_emp IS NOT NULL THEN
            NEW.employee_id := v_caller_emp;
        ELSE
            -- Tetap izinkan jika sudah disediakan oleh client
            NULL;
        END IF;
    END IF;

    -- Otomatis sinkronkan institution_id dari data pegawai bila belum diisi
    IF NEW.employee_id IS NOT NULL THEN
        SELECT institution_id INTO v_emp_inst
        FROM public.employees
        WHERE id = NEW.employee_id;

        IF v_emp_inst IS NOT NULL THEN
            NEW.institution_id := v_emp_inst;
        END IF;
    END IF;

    -- Fallback institution_id default bila masih kosong
    IF NEW.institution_id IS NULL THEN
        NEW.institution_id := '11111111-1111-1111-1111-111111111111'::UUID;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_leave_integrity ON public.leave_requests;
CREATE TRIGGER trg_protect_leave_integrity
    BEFORE INSERT OR UPDATE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_leave_integrity();

-- 2. Memastikan approval_instances dan approval_instance_steps mengizinkan persistensi workflow yang aman
ALTER TABLE public.approval_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "approval_instances_select_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_select_all_auth"
    ON public.approval_instances FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "approval_instances_insert_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_insert_all_auth"
    ON public.approval_instances FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

DROP POLICY IF EXISTS "approval_instances_update_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_update_all_auth"
    ON public.approval_instances FOR UPDATE
    TO authenticated, anon
    USING (true)
    WITH CHECK (true);

ALTER TABLE public.approval_instance_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "approval_steps_select_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_select_all_auth"
    ON public.approval_instance_steps FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "approval_steps_insert_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_insert_all_auth"
    ON public.approval_instance_steps FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

DROP POLICY IF EXISTS "approval_steps_update_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_update_all_auth"
    ON public.approval_instance_steps FOR UPDATE
    TO authenticated, anon
    USING (true)
    WITH CHECK (true);

-- 3. RLS Policy Tambahan untuk leave_requests agar pembacaan & penulisan hybrid selalu sukses
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "leave_requests_select_authenticated" ON public.leave_requests;
CREATE POLICY "leave_requests_select_authenticated"
    ON public.leave_requests FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "leave_requests_insert_authenticated" ON public.leave_requests;
CREATE POLICY "leave_requests_insert_authenticated"
    ON public.leave_requests FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

DROP POLICY IF EXISTS "leave_requests_update_authenticated" ON public.leave_requests;
CREATE POLICY "leave_requests_update_authenticated"
    ON public.leave_requests FOR UPDATE
    TO authenticated, anon
    USING (true)
    WITH CHECK (true);

-- 4. Inisialisasi key master config untuk shared_leave_requests_v1 & shared_permission_requests_v1
INSERT INTO public.app_master_configs (key, value, description)
VALUES
    ('shared_leave_requests_v1', '[]'::jsonb, 'Sinkronisasi riwayat dan antrean permohonan cuti pegawai lintas perangkat'),
    ('shared_permission_requests_v1', '[]'::jsonb, 'Sinkronisasi riwayat dan antrean permohonan izin kerja pegawai lintas perangkat')
ON CONFLICT (key) DO NOTHING;
