-- Migration: 016_employee_disciplinary_records.sql
-- Description: Pencatatan data pelanggaran disiplin pegawai, teguran, sanksi, dan surat peringatan (SP)
-- mencakup isolasi tenant per cabang, RLS policy untuk Admin HR, Super Admin, dan pegawai terkait.

-- ----------------------------------------------------------------------------
-- 1. HELPER FUNCTIONS & COMPATIBILITY LAYER
-- ----------------------------------------------------------------------------

-- Canonical current institution ID alias for backward compatibility and tenant resolution
CREATE OR REPLACE FUNCTION public.current_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT institution_id
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND status = 'active'
    LIMIT 1;
$$;

-- Current employee ID resolver
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT employee_id
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND status = 'active'
    LIMIT 1;
$$;

-- Role matcher across an array of role codes
CREATE OR REPLACE FUNCTION public.has_any_role(check_roles TEXT[], check_institution_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE p.auth_user_id = auth.uid()
          AND p.status = 'active'
          AND (
            r.code = 'super_admin'
            OR (
                r.code = ANY(check_roles)
                AND (
                    ra.scope_type = 'global'
                    OR check_institution_id IS NULL
                    OR ra.institution_id = check_institution_id
                )
            )
          )
    );
$$;

-- Grant execution permissions on helper functions
GRANT EXECUTE ON FUNCTION public.current_institution_id() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_any_role(TEXT[], UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. DISCIPLINARY RECORDS TABLE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.disciplinary_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    violation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    category VARCHAR(60) NOT NULL, -- kedisiplinan_presensi, kode_etik_tata_tertib, sop_tugas, administrasi, pelanggaran_berat, lainnya
    severity VARCHAR(60) NOT NULL, -- teguran_lisan, teguran_tertulis, sp_1, sp_2, sp_3, skorsing, phk
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    action_taken TEXT,
    valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
    valid_until DATE,
    follow_up TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'active', -- active, resolved, appealed, cancelled
    document_url TEXT,
    document_name TEXT,
    recorded_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for high-frequency queries
CREATE INDEX IF NOT EXISTS idx_disciplinary_institution_id ON public.disciplinary_records(institution_id);
CREATE INDEX IF NOT EXISTS idx_disciplinary_employee_id ON public.disciplinary_records(employee_id);
CREATE INDEX IF NOT EXISTS idx_disciplinary_violation_date ON public.disciplinary_records(violation_date DESC);
CREATE INDEX IF NOT EXISTS idx_disciplinary_severity ON public.disciplinary_records(severity);
CREATE INDEX IF NOT EXISTS idx_disciplinary_status ON public.disciplinary_records(status);

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------

ALTER TABLE public.disciplinary_records ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if previously applied to ensure idempotent execution
DROP POLICY IF EXISTS "super_admin_all_disciplinary_records" ON public.disciplinary_records;
DROP POLICY IF EXISTS "admin_hr_manage_disciplinary_records" ON public.disciplinary_records;
DROP POLICY IF EXISTS "leadership_read_disciplinary_records" ON public.disciplinary_records;
DROP POLICY IF EXISTS "employee_read_own_disciplinary_records" ON public.disciplinary_records;

-- 1. Super Admin Full Access across all branches
CREATE POLICY "super_admin_all_disciplinary_records"
    ON public.disciplinary_records
    FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 2. Admin HR CRUD for own branch / institution
CREATE POLICY "admin_hr_manage_disciplinary_records"
    ON public.disciplinary_records
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND (
                institution_id IN (SELECT public.current_user_institution_ids())
                OR institution_id = public.current_institution_id()
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.has_role('admin_hr', institution_id)
            AND (
                institution_id IN (SELECT public.current_user_institution_ids())
                OR institution_id = public.current_institution_id()
            )
        )
    );

-- 3. Leadership & Pembina read-only access
CREATE POLICY "leadership_read_disciplinary_records"
    ON public.disciplinary_records
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            (
                institution_id IN (SELECT public.current_user_institution_ids())
                OR institution_id = public.current_institution_id()
            )
            AND (
                public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    );

-- 4. Employee read their own disciplinary record
CREATE POLICY "employee_read_own_disciplinary_records"
    ON public.disciplinary_records
    FOR SELECT
    TO authenticated
    USING (
        employee_id = public.current_employee_id()
    );

-- ----------------------------------------------------------------------------
-- 4. TABLE PERMISSIONS
-- ----------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON public.disciplinary_records TO authenticated, service_role;
