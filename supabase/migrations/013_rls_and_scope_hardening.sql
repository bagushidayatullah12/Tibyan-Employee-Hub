-- Migration: 013_rls_and_scope_hardening.sql
-- Description: Comprehensive hardening of Row Level Security (RLS), multi-tenant isolation, 
-- division/unit scoping, non-recursive security definer helpers, client-forgery prevention, 
-- approval workflows security, private storage lockdown, and privilege escalation defense.

-- ============================================================================
-- 1. SECURITY DEFINER HELPER FUNCTIONS (IDEMPOTENT, NON-RECURSIVE, SEARCH_PATH=PUBLIC)
-- ============================================================================

-- 1.1 Canonical Profile ID
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- 1.2 Canonical Employee ID
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- 1.3 Super Admin Checker
CREATE OR REPLACE FUNCTION public.is_super_admin()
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
          AND r.code = 'super_admin'
    );
$$;

-- 1.4 Pembina Yayasan Checker (Cross-branch aggregate/policy)
CREATE OR REPLACE FUNCTION public.is_pembina_yayasan()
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
          AND r.code = 'pembina_yayasan'
    );
$$;

-- 1.5 Role Checker with optional institution filter
CREATE OR REPLACE FUNCTION public.has_role(check_role_code TEXT, check_institution_id UUID DEFAULT NULL)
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
                r.code = check_role_code
                AND (
                    ra.scope_type = 'global'
                    OR check_institution_id IS NULL
                    OR ra.institution_id = check_institution_id
                )
            )
          )
    );
$$;

-- 1.6 Authorized Institution IDs for current user
CREATE OR REPLACE FUNCTION public.current_user_institution_ids()
RETURNS TABLE (institution_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY SELECT id FROM public.institutions WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT inst_id FROM (
            SELECT p.institution_id AS inst_id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
            UNION
            SELECT ra.institution_id AS inst_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.institution_id IS NOT NULL
        ) AS user_institutions
        WHERE inst_id IS NOT NULL;
    END IF;
END;
$$;

-- 1.6b Single Canonical Institution ID for current user
CREATE OR REPLACE FUNCTION public.current_user_institution_id()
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

-- 1.7 Authorized Division IDs for current user (Derived from roles and assignments)
CREATE OR REPLACE FUNCTION public.current_user_division_ids()
RETURNS TABLE (division_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Super Admin and Pembina Yayasan have global visibility over all divisions
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY SELECT id FROM public.divisions WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT div_id FROM (
            -- 1. Direct role assignment to division (scope_type = 'division')
            SELECT ra.scope_id AS div_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.scope_type = 'division'
              AND ra.scope_id IS NOT NULL
            UNION
            -- 2. Institution-wide roles (Admin HR & Kepala Cabang) inherit all divisions in their institution
            SELECT d.id AS div_id
            FROM public.divisions d
            JOIN public.role_assignments ra ON ra.institution_id = d.institution_id
            JOIN public.roles r ON r.id = ra.role_id
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND d.active = true
              AND r.code IN ('admin_hr', 'kepala_cabang')
            UNION
            -- 3. Kepala Divisi assigned via employee_assignments to a unit within that division
            SELECT d.id AS div_id
            FROM public.divisions d
            JOIN public.units u ON u.division_id = d.id
            JOIN public.employee_assignments ea ON ea.unit_id = u.id
            JOIN public.profiles p ON p.employee_id = ea.employee_id
            JOIN public.role_assignments ra ON ra.profile_id = p.id
            JOIN public.roles r ON r.id = ra.role_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND r.code = 'kepala_divisi'
              AND d.active = true
        ) AS division_set
        WHERE div_id IS NOT NULL;
    END IF;
END;
$$;

-- 1.8 Authorized Unit IDs for current user (Derived from division containment & unit assignment)
CREATE OR REPLACE FUNCTION public.current_user_unit_ids()
RETURNS TABLE (unit_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Super Admin and Pembina Yayasan have global visibility over all units
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY SELECT id FROM public.units WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT u_id FROM (
            -- 1. Direct unit role assignment (scope_type = 'unit')
            SELECT ra.scope_id AS u_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.scope_type = 'unit'
              AND ra.scope_id IS NOT NULL
            UNION
            -- 2. Units belonging to authorized divisions (e.g. Kepala Divisi, Admin HR, Kepala Cabang)
            SELECT u.id AS u_id
            FROM public.units u
            WHERE u.active = true
              AND u.division_id IN (SELECT public.current_user_division_ids())
            UNION
            -- 3. Direct unit assignment from employee_assignments (e.g. Kepala Unit)
            SELECT ea.unit_id AS u_id
            FROM public.employee_assignments ea
            JOIN public.profiles p ON p.employee_id = ea.employee_id
            JOIN public.role_assignments ra ON ra.profile_id = p.id
            JOIN public.roles r ON r.id = ra.role_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND r.code = 'kepala_unit'
        ) AS unit_set
        WHERE u_id IS NOT NULL;
    END IF;
END;
$$;

-- 1.9 Scope-aware Employee Access Check: can_access_employee
-- Enforces: Super Admin (all), Pembina (all), Admin HR (institution), Admin Payroll (institution),
-- Kepala Cabang (institution), Kepala Divisi (division only!), Kepala Unit (unit only!),
-- Pegawai (self only), Direct Manager (subordinates only).
CREATE OR REPLACE FUNCTION public.can_access_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_institution UUID;
    v_is_owner BOOLEAN;
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Reject inactive / suspended profiles immediately
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE auth_user_id = auth.uid() AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- 1. Super Admin and Pembina Yayasan have cross-branch visibility
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN TRUE;
    END IF;

    -- 2. Self Access (Employee own record)
    SELECT (employee_id = target_emp_id) INTO v_is_owner
    FROM public.profiles
    WHERE auth_user_id = auth.uid() AND status = 'active'
    LIMIT 1;

    IF v_is_owner IS TRUE THEN
        RETURN TRUE;
    END IF;

    -- Fetch target employee's institution
    SELECT institution_id INTO v_target_institution
    FROM public.employees
    WHERE id = target_emp_id;

    IF v_target_institution IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 3. Admin HR, Admin Payroll, Kepala Cabang, and Recruiter have institution-scoped access
    IF public.has_role('admin_hr', v_target_institution)
       OR public.has_role('admin_payroll', v_target_institution)
       OR public.has_role('kepala_cabang', v_target_institution)
       OR public.has_role('recruiter', v_target_institution) THEN
        RETURN TRUE;
    END IF;

    -- 4. Direct Manager check
    IF EXISTS (
        SELECT 1
        FROM public.employee_assignments ea
        WHERE ea.employee_id = target_emp_id
          AND ea.manager_id = public.current_employee_id()
    ) THEN
        RETURN TRUE;
    END IF;

    -- 5. Kepala Unit: strictly subordinates assigned to units within user's unit scope
    IF public.has_role('kepala_unit', v_target_institution) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            WHERE ea.employee_id = target_emp_id
              AND ea.unit_id IN (SELECT public.current_user_unit_ids())
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    -- 6. Kepala Divisi: strictly subordinates assigned to units under user's division scope
    IF public.has_role('kepala_divisi', v_target_institution) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            JOIN public.units u ON u.id = ea.unit_id
            WHERE ea.employee_id = target_emp_id
              AND u.division_id IN (SELECT public.current_user_division_ids())
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

-- 1.10 Scope-aware Employee Management Check: can_manage_employee
-- Only Super Admin or Admin HR within institution can insert/update/delete employees
CREATE OR REPLACE FUNCTION public.can_manage_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst_id UUID;
BEGIN
    IF public.is_super_admin() THEN
        RETURN TRUE;
    END IF;

    SELECT institution_id INTO v_inst_id
    FROM public.employees
    WHERE id = target_emp_id;

    IF v_inst_id IS NOT NULL AND public.has_role('admin_hr', v_inst_id) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

-- ============================================================================
-- 2. CLIENT-SIDE FORGERY PREVENTION & DATA INTEGRITY TRIGGERS
-- ============================================================================

-- 2.1 Enforce employee creation & mutation integrity
CREATE OR REPLACE FUNCTION public.trg_enforce_employee_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        -- Insertion / Modification requires Admin HR on that institution
        IF NOT public.has_role('admin_hr', NEW.institution_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Anda tidak memiliki wewenang mengelola data pegawai di institusi ini.';
        END IF;

        -- Prevent changing institution_id on existing employee by non-super-admin
        IF TG_OP = 'UPDATE' AND OLD.institution_id IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION 'FORBIDDEN_OPERATION: Pemindahan cabang institusi pegawai hanya dapat dilakukan oleh Super Admin.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_employee_integrity ON public.employees;
CREATE TRIGGER trg_protect_employee_integrity
    BEFORE INSERT OR UPDATE ON public.employees
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_employee_integrity();

-- 2.2 Enforce employee assignment hierarchy integrity
CREATE OR REPLACE FUNCTION public.trg_enforce_assignment_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_unit_inst UUID;
    v_emp_inst UUID;
BEGIN
    -- Verify unit belongs to the same institution
    SELECT d.institution_id INTO v_unit_inst
    FROM public.units u
    JOIN public.divisions d ON d.id = u.division_id
    WHERE u.id = NEW.unit_id;

    SELECT institution_id INTO v_emp_inst
    FROM public.employees
    WHERE id = NEW.employee_id;

    IF v_unit_inst IS NULL OR v_emp_inst IS NULL OR v_unit_inst != v_emp_inst THEN
        RAISE EXCEPTION 'INVALID_HIERARCHY: Unit yang dipilih tidak berada di institusi yang sama dengan pegawai.';
    END IF;

    -- Ensure assignment institution_id matches employee institution_id
    NEW.institution_id := v_emp_inst;

    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF NOT public.has_role('admin_hr', NEW.institution_id) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Anda tidak memiliki wewenang mengubah penugasan organisasi di cabang ini.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_assignment_integrity ON public.employee_assignments;
CREATE TRIGGER trg_protect_assignment_integrity
    BEFORE INSERT OR UPDATE ON public.employee_assignments
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_assignment_integrity();

-- 2.3 Enforce leave requests anti-forgery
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
        -- If regular employee, force employee_id to be self
        IF NOT public.has_role('admin_hr') THEN
            NEW.employee_id := v_caller_emp;
        END IF;
    END IF;

    -- Automatically derive and freeze institution_id from the employee's canonical institution
    SELECT institution_id INTO v_emp_inst
    FROM public.employees
    WHERE id = NEW.employee_id;

    IF v_emp_inst IS NULL THEN
        RAISE EXCEPTION 'INVALID_EMPLOYEE: Data pegawai tidak ditemukan.';
    END IF;

    NEW.institution_id := v_emp_inst;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_leave_integrity ON public.leave_requests;
CREATE TRIGGER trg_protect_leave_integrity
    BEFORE INSERT OR UPDATE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_leave_integrity();

-- 2.4 Enforce document upload anti-forgery
CREATE OR REPLACE FUNCTION public.trg_enforce_document_integrity()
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
        -- If regular employee, force self-ownership and pending status
        IF NOT public.has_role('admin_hr') THEN
            NEW.employee_id := v_caller_emp;
            NEW.verification_status := 'pending';
        END IF;
    END IF;

    SELECT institution_id INTO v_emp_inst
    FROM public.employees
    WHERE id = NEW.employee_id;

    IF v_emp_inst IS NULL THEN
        RAISE EXCEPTION 'INVALID_EMPLOYEE: Data pegawai tidak ditemukan.';
    END IF;

    NEW.institution_id := v_emp_inst;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_document_integrity ON public.employee_documents;
CREATE TRIGGER trg_protect_document_integrity
    BEFORE INSERT OR UPDATE ON public.employee_documents
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_document_integrity();

-- 2.5 Enforce privilege escalation defense & audit immutability (Search Path Hardened)
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.role_assignments;
CREATE TRIGGER trg_prevent_privilege_escalation
    BEFORE INSERT OR UPDATE OR DELETE ON public.role_assignments
    FOR EACH ROW EXECUTE FUNCTION public.check_privilege_escalation();

CREATE OR REPLACE FUNCTION public.prevent_audit_log_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE: Log audit tidak boleh diubah atau dihapus.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_audit_tampering ON public.audit_logs;
CREATE TRIGGER trg_prevent_audit_tampering
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_tampering();

-- ============================================================================
-- 3. HARDENED ROW LEVEL SECURITY POLICIES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 3.1 EMPLOYEES & ASSIGNMENTS (Strict Division/Unit Scope & Tenant Isolation)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "employees_select_scoped" ON public.employees;
DROP POLICY IF EXISTS "employees_select_hardened" ON public.employees;
CREATE POLICY "employees_select_hardened"
    ON public.employees FOR SELECT
    TO authenticated
    USING (public.can_access_employee(id));

DROP POLICY IF EXISTS "employees_modify_hr_admin" ON public.employees;
DROP POLICY IF EXISTS "employees_modify_hardened" ON public.employees;
CREATE POLICY "employees_modify_hardened"
    ON public.employees FOR ALL
    TO authenticated
    USING (public.can_manage_employee(id))
    WITH CHECK (public.can_manage_employee(id));

DROP POLICY IF EXISTS "assignments_select_scoped" ON public.employee_assignments;
DROP POLICY IF EXISTS "assignments_select_hardened" ON public.employee_assignments;
CREATE POLICY "assignments_select_hardened"
    ON public.employee_assignments FOR SELECT
    TO authenticated
    USING (public.can_access_employee(employee_id));

DROP POLICY IF EXISTS "assignments_modify_hr_admin" ON public.employee_assignments;
DROP POLICY IF EXISTS "assignments_modify_hardened" ON public.employee_assignments;
CREATE POLICY "assignments_modify_hardened"
    ON public.employee_assignments FOR ALL
    TO authenticated
    USING (public.can_manage_employee(employee_id))
    WITH CHECK (public.can_manage_employee(employee_id));

-- ----------------------------------------------------------------------------
-- 3.2 EMPLOYMENT CONTRACTS (Protect Salary Rate & Limit to HR/Payroll/Self)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "contracts_select_policy" ON public.employment_contracts;
DROP POLICY IF EXISTS "contracts_select_hardened" ON public.employment_contracts;
CREATE POLICY "contracts_select_hardened"
    ON public.employment_contracts FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('admin_payroll', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

DROP POLICY IF EXISTS "contracts_modify_policy" ON public.employment_contracts;
DROP POLICY IF EXISTS "contracts_modify_hardened" ON public.employment_contracts;
CREATE POLICY "contracts_modify_hardened"
    ON public.employment_contracts FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

-- ----------------------------------------------------------------------------
-- 3.3 LEAVE REQUESTS (Scoped Approvals for Kadiv & Kaunit)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_hardened" ON public.leave_requests;
CREATE POLICY "leave_requests_select_hardened"
    ON public.leave_requests FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            (public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
            AND public.can_access_employee(employee_id)
        )
    );

DROP POLICY IF EXISTS "leave_requests_update" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_hardened" ON public.leave_requests;
CREATE POLICY "leave_requests_update_hardened"
    ON public.leave_requests FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            (public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
            AND public.can_access_employee(employee_id)
        )
        OR (
            employee_id = public.current_employee_id()
            AND status = 'submitted'
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            (public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
            AND public.can_access_employee(employee_id)
        )
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('submitted', 'cancelled')
        )
    );

-- ----------------------------------------------------------------------------
-- 3.4 APPROVAL INSTANCES & STEPS (Drop Insecure USING (true) & Seal Workflows)
-- ----------------------------------------------------------------------------

-- Ensure approval_instances columns exist for multi-tenant and requester isolation
ALTER TABLE public.approval_instances 
    ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS requester_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

-- Ensure approval_instance_steps has approver_id
ALTER TABLE public.approval_instance_steps
    ADD COLUMN IF NOT EXISTS approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Ensure approver_delegations has status column compatible with tests & queries
ALTER TABLE public.approver_delegations
    ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';

-- Backfill existing rows if any
DO $$
BEGIN
    -- Backfill approver_id from assigned_profile_id or effective_approver_id
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'approval_instance_steps' AND column_name = 'assigned_profile_id'
    ) THEN
        UPDATE public.approval_instance_steps 
        SET approver_id = COALESCE(effective_approver_id, assigned_profile_id)
        WHERE approver_id IS NULL;
    END IF;

    -- Backfill approver_delegations status
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'approver_delegations' AND column_name = 'active'
    ) THEN
        UPDATE public.approver_delegations
        SET status = CASE WHEN active THEN 'active' ELSE 'expired' END
        WHERE status IS NULL;
    END IF;

    -- Backfill institution_id and requester_id from leave_requests for leave workflows
    UPDATE public.approval_instances i
    SET institution_id = lr.institution_id,
        requester_id = (
            SELECT p.id 
            FROM public.profiles p 
            WHERE p.employee_id = lr.employee_id 
            LIMIT 1
        )
    FROM public.leave_requests lr
    WHERE i.entity_type = 'leave_request' 
      AND i.entity_id = lr.id 
      AND (i.institution_id IS NULL OR i.requester_id IS NULL);
END $$;

CREATE INDEX IF NOT EXISTS idx_approval_instances_institution ON public.approval_instances(institution_id);
CREATE INDEX IF NOT EXISTS idx_approval_instances_requester ON public.approval_instances(requester_id);
CREATE INDEX IF NOT EXISTS idx_approval_steps_approver ON public.approval_instance_steps(approver_id);

-- Automatic metadata synchronization triggers for new approval instances and steps
CREATE OR REPLACE FUNCTION public.sync_approval_instance_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.institution_id IS NULL OR NEW.requester_id IS NULL THEN
        IF NEW.entity_type = 'leave_request' THEN
            SELECT lr.institution_id, p.id
            INTO NEW.institution_id, NEW.requester_id
            FROM public.leave_requests lr
            LEFT JOIN public.profiles p ON p.employee_id = lr.employee_id
            WHERE lr.id = NEW.entity_id;
        END IF;
    END IF;
    IF NEW.requester_id IS NULL THEN
        NEW.requester_id := public.current_profile_id();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_approval_instance_metadata ON public.approval_instances;
CREATE TRIGGER trg_sync_approval_instance_metadata
    BEFORE INSERT ON public.approval_instances
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_approval_instance_metadata();

CREATE OR REPLACE FUNCTION public.sync_approval_step_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.approver_id IS NULL THEN
        NEW.approver_id := COALESCE(NEW.effective_approver_id, NEW.assigned_profile_id);
    END IF;
    IF NEW.assigned_profile_id IS NULL AND NEW.approver_id IS NOT NULL THEN
        NEW.assigned_profile_id := NEW.approver_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_approval_step_metadata ON public.approval_instance_steps;
CREATE TRIGGER trg_sync_approval_step_metadata
    BEFORE INSERT ON public.approval_instance_steps
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_approval_step_metadata();

DROP POLICY IF EXISTS "approval_instances_select" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_modify" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_select_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_insert_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_update_hardened" ON public.approval_instances;

CREATE POLICY "approval_instances_select_hardened"
    ON public.approval_instances FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR requester_id = public.current_profile_id()
        OR (
            institution_id IS NOT NULL
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR EXISTS (
            SELECT 1 FROM public.approval_instance_steps s
            WHERE s.instance_id = approval_instances.id
              AND (
                  s.approver_id = public.current_profile_id()
                  OR s.assigned_profile_id = public.current_profile_id()
                  OR s.effective_approver_id = public.current_profile_id()
                  OR EXISTS (
                      SELECT 1 FROM public.approver_delegations d
                      WHERE d.delegator_id = COALESCE(s.approver_id, s.assigned_profile_id)
                        AND d.delegate_id = public.current_profile_id()
                        AND (d.status = 'active' OR d.active = true)
                        AND CURRENT_DATE BETWEEN d.start_date AND d.end_date
                  )
              )
        )
    );

CREATE POLICY "approval_instances_insert_hardened"
    ON public.approval_instances FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            (requester_id IS NULL OR requester_id = public.current_profile_id())
            AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids()))
        )
        OR (
            institution_id IS NOT NULL 
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_hr', institution_id)
        )
    );

CREATE POLICY "approval_instances_update_hardened"
    ON public.approval_instances FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IS NOT NULL
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR EXISTS (
            SELECT 1 FROM public.approval_instance_steps s
            WHERE s.instance_id = approval_instances.id
              AND (
                  s.approver_id = public.current_profile_id()
                  OR s.assigned_profile_id = public.current_profile_id()
                  OR s.effective_approver_id = public.current_profile_id()
                  OR EXISTS (
                      SELECT 1 FROM public.approver_delegations d
                      WHERE d.delegator_id = COALESCE(s.approver_id, s.assigned_profile_id)
                        AND d.delegate_id = public.current_profile_id()
                        AND (d.status = 'active' OR d.active = true)
                        AND CURRENT_DATE BETWEEN d.start_date AND d.end_date
                  )
              )
        )
    );

DROP POLICY IF EXISTS "approval_steps_select" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_modify" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_select_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_insert_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_update_hardened" ON public.approval_instance_steps;

CREATE POLICY "approval_steps_select_hardened"
    ON public.approval_instance_steps FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR approver_id = public.current_profile_id()
        OR assigned_profile_id = public.current_profile_id()
        OR effective_approver_id = public.current_profile_id()
        OR EXISTS (
            SELECT 1 FROM public.approval_instances i
            WHERE i.id = approval_instance_steps.instance_id
              AND (
                  i.requester_id = public.current_profile_id()
                  OR (
                      i.institution_id IS NOT NULL
                      AND i.institution_id IN (SELECT public.current_user_institution_ids())
                      AND (
                          public.has_role('admin_hr', i.institution_id)
                          OR public.has_role('kepala_cabang', i.institution_id)
                      )
                  )
              )
        )
        OR EXISTS (
            SELECT 1 FROM public.approver_delegations d
            WHERE d.delegator_id = COALESCE(approval_instance_steps.approver_id, approval_instance_steps.assigned_profile_id)
              AND d.delegate_id = public.current_profile_id()
              AND (d.status = 'active' OR d.active = true)
              AND CURRENT_DATE BETWEEN d.start_date AND d.end_date
        )
    );

CREATE POLICY "approval_steps_insert_hardened"
    ON public.approval_instance_steps FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.approval_instances i
            WHERE i.id = approval_instance_steps.instance_id
              AND (
                  i.requester_id = public.current_profile_id()
                  OR i.institution_id IN (SELECT public.current_user_institution_ids())
              )
        )
    );

CREATE POLICY "approval_steps_update_hardened"
    ON public.approval_instance_steps FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR approver_id = public.current_profile_id()
        OR assigned_profile_id = public.current_profile_id()
        OR effective_approver_id = public.current_profile_id()
        OR EXISTS (
            SELECT 1 FROM public.approval_instances i
            WHERE i.id = approval_instance_steps.instance_id
              AND i.institution_id IS NOT NULL
              AND i.institution_id IN (SELECT public.current_user_institution_ids())
              AND public.has_role('admin_hr', i.institution_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.approver_delegations d
            WHERE d.delegator_id = COALESCE(approval_instance_steps.approver_id, approval_instance_steps.assigned_profile_id)
              AND d.delegate_id = public.current_profile_id()
              AND (d.status = 'active' OR d.active = true)
              AND CURRENT_DATE BETWEEN d.start_date AND d.end_date
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR approver_id = public.current_profile_id()
        OR assigned_profile_id = public.current_profile_id()
        OR effective_approver_id = public.current_profile_id()
        OR EXISTS (
            SELECT 1 FROM public.approval_instances i
            WHERE i.id = approval_instance_steps.instance_id
              AND i.institution_id IS NOT NULL
              AND i.institution_id IN (SELECT public.current_user_institution_ids())
              AND public.has_role('admin_hr', i.institution_id)
        )
        OR EXISTS (
            SELECT 1 FROM public.approver_delegations d
            WHERE d.delegator_id = COALESCE(approval_instance_steps.approver_id, approval_instance_steps.assigned_profile_id)
              AND d.delegate_id = public.current_profile_id()
              AND (d.status = 'active' OR d.active = true)
              AND CURRENT_DATE BETWEEN d.start_date AND d.end_date
        )
    );

-- ----------------------------------------------------------------------------
-- 3.5 ATTENDANCE RECORDS (Scoped to Division & Unit Heads)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "attendance_select_scoped" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_select_hardened" ON public.attendance_records;
CREATE POLICY "attendance_select_hardened"
    ON public.attendance_records FOR SELECT
    TO authenticated
    USING (
        employee_id = public.current_employee_id()
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('admin_payroll', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            (public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
            AND public.can_access_employee(employee_id)
        )
    );

-- ----------------------------------------------------------------------------
-- 3.6 RECRUITMENT & CANDIDATE CONVERSION (Fix Joins & Add Recruiter Role)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Internal view applications" ON public.applications;
DROP POLICY IF EXISTS "Internal manage applications" ON public.applications;
DROP POLICY IF EXISTS "applications_select_hardened" ON public.applications;
DROP POLICY IF EXISTS "applications_manage_hardened" ON public.applications;

CREATE POLICY "applications_select_hardened"
    ON public.applications FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('recruiter', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR EXISTS (
            SELECT 1 FROM public.job_postings jp
            WHERE jp.id = applications.job_id
              AND jp.division_id IN (SELECT public.current_user_division_ids())
              AND public.has_role('kepala_divisi')
        )
    );

CREATE POLICY "applications_manage_hardened"
    ON public.applications FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('recruiter', institution_id)
            )
        )
        OR EXISTS (
            SELECT 1 FROM public.job_postings jp
            WHERE jp.id = applications.job_id
              AND jp.division_id IN (SELECT public.current_user_division_ids())
              AND public.has_role('kepala_divisi')
        )
    );

DROP POLICY IF EXISTS "Public view published job postings" ON public.job_postings;
DROP POLICY IF EXISTS "HR manage job postings" ON public.job_postings;
DROP POLICY IF EXISTS "job_postings_select_hardened" ON public.job_postings;
DROP POLICY IF EXISTS "job_postings_manage_hardened" ON public.job_postings;

CREATE POLICY "job_postings_select_hardened"
    ON public.job_postings FOR SELECT
    TO anon, authenticated
    USING (
        status = 'published'
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('recruiter', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            division_id IN (SELECT public.current_user_division_ids())
            AND public.has_role('kepala_divisi')
        )
    );

CREATE POLICY "job_postings_manage_hardened"
    ON public.job_postings FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('recruiter', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('recruiter', institution_id)
            )
        )
    );

-- ----------------------------------------------------------------------------
-- 3.7 ANNOUNCEMENTS & NOTIFICATIONS (Fix Broken Role Joins & Recipient Checks)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "View published announcements in scope" ON public.announcements;
DROP POLICY IF EXISTS "Manage announcements within scope" ON public.announcements;
DROP POLICY IF EXISTS "announcements_select_hardened" ON public.announcements;
DROP POLICY IF EXISTS "announcements_manage_hardened" ON public.announcements;

CREATE POLICY "announcements_select_hardened"
    ON public.announcements FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (
            status = 'published'
            AND starts_at <= timezone('utc'::text, now())
            AND ends_at >= timezone('utc'::text, now())
            AND (
                target_scope = 'yayasan'
                OR (target_scope = 'institution' AND institution_id IN (SELECT public.current_user_institution_ids()))
                OR (target_scope = 'division' AND target_id IN (SELECT public.current_user_division_ids()))
                OR (target_scope = 'unit' AND target_id IN (SELECT public.current_user_unit_ids()))
                OR (target_scope = 'employee' AND target_id = public.current_employee_id())
            )
        )
    );

CREATE POLICY "announcements_manage_hardened"
    ON public.announcements FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

-- Ensure notifications has employee_id before creating policies
ALTER TABLE public.notifications 
    ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;
DROP POLICY IF EXISTS "notifications_select_hardened" ON public.notifications;
DROP POLICY IF EXISTS "notifications_update_hardened" ON public.notifications;

CREATE POLICY "notifications_select_hardened"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        recipient_id = public.current_profile_id()
        OR employee_id = public.current_employee_id()
    );

CREATE POLICY "notifications_update_hardened"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        recipient_id = public.current_profile_id()
        OR employee_id = public.current_employee_id()
    )
    WITH CHECK (
        recipient_id = public.current_profile_id()
        OR employee_id = public.current_employee_id()
    );

-- ----------------------------------------------------------------------------
-- 3.8 HISTORICAL MIGRATION & UAT (Replace non-existent user_roles with role_assignments)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
    IF to_regclass('public.migration_sources') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admin full access to migration sources" ON public.migration_sources;
        DROP POLICY IF EXISTS "migration_sources_admin_only" ON public.migration_sources;
        CREATE POLICY "migration_sources_admin_only"
            ON public.migration_sources FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr'))
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));
    END IF;

    IF to_regclass('public.migration_batches') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admin full access to migration batches" ON public.migration_batches;
        DROP POLICY IF EXISTS "migration_batches_admin_only" ON public.migration_batches;
        CREATE POLICY "migration_batches_admin_only"
            ON public.migration_batches FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr'))
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));
    END IF;

    IF to_regclass('public.migration_staging_rows') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admin full access to staging rows" ON public.migration_staging_rows;
        DROP POLICY IF EXISTS "staging_rows_admin_only" ON public.migration_staging_rows;
        CREATE POLICY "staging_rows_admin_only"
            ON public.migration_staging_rows FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr'))
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));
    END IF;

    IF to_regclass('public.migration_discrepancies') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admin full access to discrepancies" ON public.migration_discrepancies;
        DROP POLICY IF EXISTS "discrepancies_admin_only" ON public.migration_discrepancies;
        CREATE POLICY "discrepancies_admin_only"
            ON public.migration_discrepancies FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr'))
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));
    END IF;

    IF to_regclass('public.uat_checklists') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Admin and UAT tester checklist access" ON public.uat_checklists;
        DROP POLICY IF EXISTS "uat_checklists_scoped" ON public.uat_checklists;
        CREATE POLICY "uat_checklists_scoped"
            ON public.uat_checklists FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr') OR public.is_pembina_yayasan())
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));
    END IF;

    IF to_regclass('public.uat_signoffs') IS NOT NULL THEN
        DROP POLICY IF EXISTS "Signoff view and sign" ON public.uat_signoffs;
        DROP POLICY IF EXISTS "uat_signoffs_scoped" ON public.uat_signoffs;
        CREATE POLICY "uat_signoffs_scoped"
            ON public.uat_signoffs FOR ALL
            TO authenticated
            USING (public.is_super_admin() OR public.has_role('admin_hr') OR public.is_pembina_yayasan())
            WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr') OR public.is_pembina_yayasan());
    END IF;
END $$;

-- ============================================================================
-- 4. PRIVATE SUPABASE STORAGE BUCKET HARDENING (CLOSE RECURSIVE/CROSS-TENANT LEAK)
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        DROP POLICY IF EXISTS "storage_docs_select" ON storage.objects;
        DROP POLICY IF EXISTS "storage_docs_insert" ON storage.objects;
        DROP POLICY IF EXISTS "storage_docs_delete" ON storage.objects;

        -- SELECT:
        -- 1. Super Admin and Pembina Yayasan
        -- 2. Owner of document: (storage.foldername(name))[2] matches user's employee_id
        -- 3. Admin HR or Kepala Cabang in that institution: folder institution matches and user has role
        CREATE POLICY "storage_docs_select"
            ON storage.objects FOR SELECT
            TO authenticated
            USING (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR public.is_pembina_yayasan()
                    OR (storage.foldername(name))[2] = (public.current_employee_id())::text
                    OR (
                        ((storage.foldername(name))[1])::uuid IN (SELECT public.current_user_institution_ids())
                        AND (
                            public.has_role('admin_hr', ((storage.foldername(name))[1])::uuid)
                            OR public.has_role('kepala_cabang', ((storage.foldername(name))[1])::uuid)
                        )
                    )
                )
            );

        -- INSERT:
        -- 1. Super Admin
        -- 2. Owner uploading into own folder within authorized institution
        -- 3. Admin HR of that institution
        CREATE POLICY "storage_docs_insert"
            ON storage.objects FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR (
                        (storage.foldername(name))[2] = (public.current_employee_id())::text
                        AND ((storage.foldername(name))[1])::uuid IN (SELECT public.current_user_institution_ids())
                    )
                    OR (
                        ((storage.foldername(name))[1])::uuid IN (SELECT public.current_user_institution_ids())
                        AND public.has_role('admin_hr', ((storage.foldername(name))[1])::uuid)
                    )
                )
            );

        -- DELETE:
        -- 1. Super Admin
        -- 2. Admin HR in that institution
        -- 3. Owner only if the document record in database is still 'pending'
        CREATE POLICY "storage_docs_delete"
            ON storage.objects FOR DELETE
            TO authenticated
            USING (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR (
                        ((storage.foldername(name))[1])::uuid IN (SELECT public.current_user_institution_ids())
                        AND public.has_role('admin_hr', ((storage.foldername(name))[1])::uuid)
                    )
                    OR (
                        (storage.foldername(name))[2] = (public.current_employee_id())::text
                        AND EXISTS (
                            SELECT 1 FROM public.employee_documents
                            WHERE file_path = name
                              AND employee_id = public.current_employee_id()
                              AND verification_status = 'pending'
                        )
                    )
                )
            );
    END IF;
END $$;

-- ============================================================================
-- 5. FUNCTION EXECUTION GRANTS & REVOCATION (PRINCIPLE OF LEAST PRIVILEGE)
-- ============================================================================

REVOKE EXECUTE ON FUNCTION public.current_profile_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_employee_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_pembina_yayasan() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_role(TEXT, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_user_institution_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_user_institution_ids() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_user_division_ids() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_user_unit_ids() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_manage_employee(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_pembina_yayasan() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_institution_id() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.current_user_institution_ids() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.current_user_division_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_unit_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_employee(UUID) TO authenticated, service_role;

