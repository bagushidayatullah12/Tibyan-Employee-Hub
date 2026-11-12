-- Migration: 025_employee_leave_quota_overrides.sql
-- Description: Custom employee leave quota overrides for Admin HR & Super Admin
-- Allows Admin HR to override annual leave entitlement, adjust used days, and record justification for audit.

-- 1. Create table for employee leave quota overrides
CREATE TABLE IF NOT EXISTS public.employee_leave_quota_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE),
    annual_leave_quota INTEGER NOT NULL CHECK (annual_leave_quota >= 0 AND annual_leave_quota <= 90),
    used_leave_adjustment INTEGER DEFAULT 0 CHECK (used_leave_adjustment >= 0),
    notes TEXT NOT NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_emp_leave_override UNIQUE (employee_id, year)
);

-- 2. Indexes for fast query lookup
CREATE INDEX IF NOT EXISTS idx_emp_leave_override_lookup 
    ON public.employee_leave_quota_overrides(employee_id, year);

CREATE INDEX IF NOT EXISTS idx_emp_leave_override_institution 
    ON public.employee_leave_quota_overrides(institution_id);

-- 3. Row Level Security (RLS)
ALTER TABLE public.employee_leave_quota_overrides ENABLE ROW LEVEL SECURITY;

-- Select Policy: Super Admin, Admin HR, and the employee themselves
CREATE POLICY "emp_leave_overrides_select" ON public.employee_leave_quota_overrides
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.employee_id = employee_leave_quota_overrides.employee_id
        )
    );

-- Modify Policy (Insert, Update, Delete): strictly Super Admin and Admin HR
CREATE POLICY "emp_leave_overrides_modify" ON public.employee_leave_quota_overrides
    FOR ALL TO authenticated
    USING (
        public.is_super_admin() OR public.has_role('admin_hr')
    )
    WITH CHECK (
        public.is_super_admin() OR public.has_role('admin_hr')
    );

-- 4. Audit & Trigger
CREATE OR REPLACE FUNCTION public.handle_emp_leave_override_updated()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_emp_leave_override_updated ON public.employee_leave_quota_overrides;
CREATE TRIGGER trg_emp_leave_override_updated
    BEFORE UPDATE ON public.employee_leave_quota_overrides
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_emp_leave_override_updated();

COMMENT ON TABLE public.employee_leave_quota_overrides IS 'Tabel override jatah dan kuota cuti tahunan perorangan pegawai oleh Admin HR dengan pencatatan alasan audit.';
