-- Migration: 20261022000002_organization_employees.sql
-- Description: Divisions, units, positions, employees, assignments, history, and bulk import staging

-- 1. DIVISIONS (extensible hierarchy per institution)
CREATE TABLE IF NOT EXISTS public.divisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT,
    parent_id UUID REFERENCES public.divisions(id) ON DELETE SET NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_division_slug_per_institution UNIQUE (institution_id, slug)
);

-- 2. UNITS / DEPARTMENTS (attached to divisions)
CREATE TABLE IF NOT EXISTS public.units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    division_id UUID NOT NULL REFERENCES public.divisions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT,
    parent_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_unit_slug_per_division UNIQUE (division_id, slug)
);

-- 3. POSITIONS (Master positions / jabatan)
CREATE TABLE IF NOT EXISTS public.positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    level INTEGER NOT NULL DEFAULT 1,
    approval_scope TEXT NOT NULL DEFAULT 'unit' CHECK (approval_scope IN ('unit', 'division', 'institution', 'global')),
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. EMPLOYEES (Canonical employee profile)
CREATE TABLE IF NOT EXISTS public.employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    employee_code TEXT NOT NULL UNIQUE,
    nik TEXT NOT NULL UNIQUE, -- Masked in standard UI & logs
    nip TEXT,
    full_name TEXT NOT NULL,
    title_prefix TEXT,
    title_suffix TEXT,
    gender TEXT NOT NULL CHECK (gender IN ('L', 'P')),
    birth_place TEXT NOT NULL,
    birth_date DATE NOT NULL,
    marital_status TEXT NOT NULL DEFAULT 'single' CHECK (marital_status IN ('single', 'married', 'widowed', 'divorced')),
    religion TEXT NOT NULL DEFAULT 'Islam',
    blood_type TEXT CHECK (blood_type IN ('A', 'B', 'AB', 'O', NULL)),
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    address TEXT NOT NULL,
    emergency_contact JSONB, -- { name, relationship, phone }
    bank_account JSONB, -- { bank_name, account_number, account_holder }
    device_user_id TEXT, -- Fingerprint Solution P208 user ID
    employment_status TEXT NOT NULL DEFAULT 'permanent' CHECK (employment_status IN ('permanent', 'contract', 'honorary', 'intern', 'probation', 'resigned', 'terminated')),
    joined_date DATE NOT NULL,
    resign_date DATE,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Link profiles.employee_id to employees.id if not already done
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'fk_profiles_employee' AND table_name = 'profiles'
    ) THEN
        ALTER TABLE public.profiles 
        ADD CONSTRAINT fk_profiles_employee 
        FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;
    END IF;
END $$;

-- 5. EMPLOYEE ASSIGNMENTS (One institution, multiple units with manager hierarchy)
CREATE TABLE IF NOT EXISTS public.employee_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
    position_id UUID NOT NULL REFERENCES public.positions(id) ON DELETE RESTRICT,
    manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL, -- Direct / Functional Manager
    is_primary BOOLEAN NOT NULL DEFAULT false,
    effective_from DATE NOT NULL,
    effective_to DATE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID REFERENCES public.profiles(id)
);

-- 6. EMPLOYEE HISTORY (Append-only tracking with effective date & reason)
CREATE TABLE IF NOT EXISTS public.employee_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    change_type TEXT NOT NULL CHECK (change_type IN ('new_hire', 'assignment_change', 'position_change', 'status_change', 'salary_change', 'transfer', 'termination')),
    before_json JSONB,
    after_json JSONB NOT NULL,
    effective_date DATE NOT NULL,
    reason TEXT NOT NULL,
    approved_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. EMPLOYEE IMPORT BATCHES (Staging, dry-run, and reconciliation)
CREATE TABLE IF NOT EXISTS public.employee_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    error_rows INTEGER NOT NULL DEFAULT 0,
    warning_rows INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validating', 'dry_run_passed', 'dry_run_failed', 'imported', 'failed')),
    reconciliation_report JSONB,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. INDEXES FOR HIGH-PERFORMANCE QUERIES & RLS
CREATE INDEX IF NOT EXISTS idx_divisions_institution_id ON public.divisions(institution_id);
CREATE INDEX IF NOT EXISTS idx_units_division_id ON public.units(division_id);
CREATE INDEX IF NOT EXISTS idx_employees_institution_id ON public.employees(institution_id);
CREATE INDEX IF NOT EXISTS idx_employees_employee_code ON public.employees(employee_code);
CREATE INDEX IF NOT EXISTS idx_employees_nik ON public.employees(nik);
CREATE INDEX IF NOT EXISTS idx_employees_device_user_id ON public.employees(institution_id, device_user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_employee ON public.employee_assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_assignments_institution ON public.employee_assignments(institution_id);
CREATE INDEX IF NOT EXISTS idx_assignments_unit ON public.employee_assignments(unit_id);
CREATE INDEX IF NOT EXISTS idx_assignments_manager ON public.employee_assignments(manager_id);
CREATE INDEX IF NOT EXISTS idx_history_employee ON public.employee_history(employee_id);
CREATE INDEX IF NOT EXISTS idx_history_effective_date ON public.employee_history(effective_date DESC);
CREATE INDEX IF NOT EXISTS idx_import_batches_institution ON public.employee_import_batches(institution_id);

-- 9. AUDIT TRIGGER FOR SENSITIVE EMPLOYEE CHANGES
CREATE OR REPLACE FUNCTION public.audit_employee_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    actor UUID;
BEGIN
    actor := public.current_profile_id();
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
        VALUES (actor, 'EMPLOYEE_CREATED', 'employee', NEW.id, to_jsonb(NEW), 'Pendaftaran pegawai baru');
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        -- Only audit if sensitive fields changed (nik, bank_account, employment_status, phone, email)
        IF OLD.nik IS DISTINCT FROM NEW.nik
           OR OLD.bank_account IS DISTINCT FROM NEW.bank_account
           OR OLD.employment_status IS DISTINCT FROM NEW.employment_status
           OR OLD.institution_id IS DISTINCT FROM NEW.institution_id THEN
            INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
            VALUES (actor, 'EMPLOYEE_SENSITIVE_UPDATE', 'employee', NEW.id, to_jsonb(OLD), to_jsonb(NEW), 'Perubahan data sensitif pegawai');
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, reason)
        VALUES (actor, 'EMPLOYEE_DELETED', 'employee', OLD.id, to_jsonb(OLD), 'Penghapusan data pegawai');
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_employee_mutation ON public.employees;
CREATE TRIGGER trg_audit_employee_mutation
    AFTER INSERT OR UPDATE OR DELETE ON public.employees
    FOR EACH ROW
    EXECUTE FUNCTION public.audit_employee_mutation();

-- 10. ROW LEVEL SECURITY (RLS) POLICIES

ALTER TABLE public.divisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_import_batches ENABLE ROW LEVEL SECURITY;

-- 10.1 DIVISIONS & UNITS
CREATE POLICY "divisions_select_scoped"
    ON public.divisions FOR SELECT
    TO authenticated
    USING (
        institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "divisions_modify_hr_admin"
    ON public.divisions FOR ALL
    TO authenticated
    USING (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    )
    WITH CHECK (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    );

CREATE POLICY "units_select_scoped"
    ON public.units FOR SELECT
    TO authenticated
    USING (
        division_id IN (
            SELECT id FROM public.divisions 
            WHERE institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "units_modify_hr_admin"
    ON public.units FOR ALL
    TO authenticated
    USING (
        public.is_super_admin() OR EXISTS (
            SELECT 1 FROM public.divisions d 
            WHERE d.id = division_id AND public.has_role('admin_hr', d.institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin() OR EXISTS (
            SELECT 1 FROM public.divisions d 
            WHERE d.id = division_id AND public.has_role('admin_hr', d.institution_id)
        )
    );

-- 10.2 POSITIONS (Master positions readable by all authenticated, modified by super_admin)
CREATE POLICY "positions_select_authenticated"
    ON public.positions FOR SELECT
    TO authenticated
    USING (active = true);

CREATE POLICY "positions_modify_super_admin"
    ON public.positions FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 10.3 EMPLOYEES POLICIES
CREATE POLICY "employees_select_scoped"
    ON public.employees FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            -- Pegawai can view own record
            id = (SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid())
        )
        OR (
            -- HR Admin, Payroll Admin, Kepala Cabang/Divisi/Unit in same institution
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('admin_payroll', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    );

CREATE POLICY "employees_modify_hr_admin"
    ON public.employees FOR ALL
    TO authenticated
    USING (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    )
    WITH CHECK (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    );

-- 10.4 EMPLOYEE ASSIGNMENTS
CREATE POLICY "assignments_select_scoped"
    ON public.employee_assignments FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = (SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid())
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "assignments_modify_hr_admin"
    ON public.employee_assignments FOR ALL
    TO authenticated
    USING (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    )
    WITH CHECK (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    );

-- 10.5 EMPLOYEE HISTORY (Append-only tracking)
CREATE POLICY "history_select_scoped"
    ON public.employee_history FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = (SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.employees e 
            WHERE e.id = employee_id AND e.institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "history_insert_hr_admin"
    ON public.employee_history FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin() OR EXISTS (
            SELECT 1 FROM public.employees e 
            WHERE e.id = employee_id AND public.has_role('admin_hr', e.institution_id)
        )
    );

-- 10.6 EMPLOYEE IMPORT BATCHES
CREATE POLICY "import_batches_select_scoped"
    ON public.employee_import_batches FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin() OR institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "import_batches_modify_hr_admin"
    ON public.employee_import_batches FOR ALL
    TO authenticated
    USING (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    )
    WITH CHECK (
        public.is_super_admin() OR public.has_role('admin_hr', institution_id)
    );
