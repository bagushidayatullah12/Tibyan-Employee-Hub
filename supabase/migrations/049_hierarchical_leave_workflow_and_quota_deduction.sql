-- ============================================================================
-- Migration: 049_hierarchical_leave_workflow_and_quota_deduction.sql
-- Description:
--   1. Enforces strict bottom-up hierarchical leave approval on PostgreSQL:
--        - Staff: Kepala Unit -> Kepala Divisi -> Pimpinan Pesantren -> Admin HR
--        - Kepala Unit: Kepala Divisi -> Pimpinan Pesantren -> Admin HR
--        - Kepala Divisi: Pimpinan Pesantren -> Admin HR
--        - Admin HR (+ Kepala Unit): Kepala Divisi -> Pimpinan Pesantren -> Admin HR
--        - Admin HR (Non-Unit Head): Pimpinan Pesantren -> Admin HR
--        - Pimpinan Pesantren / Mudir: Pembina Yayasan -> Admin HR
--   2. Prevents skipping lower steps (SEQUENTIAL_APPROVAL_REQUIRED trigger) on
--      both public.approval_instance_steps and public.approval_instances.
--   3. Preserves cross-branch Admin HR visibility/authority (047) and
--      division normalization / JSON fallback matching (048_kadiv) while adding
--      branch-scoped Pimpinan Pesantren RLS access on leave_requests,
--      leave_balances, approval_instances, and approval_instance_steps.
--   4. Blocks self-approval across managerial steps while permitting Admin HR
--      self-finalization ONLY on the final admin_hr quota-recording step after
--      all superior steps are approved.
-- ============================================================================

-- 1. Unify 047 + 048_kadiv can_access_employee with Pimpinan Pesantren scope
CREATE OR REPLACE FUNCTION public.can_access_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_inst UUID;
    v_target_family JSONB;
    v_target_div_id TEXT;
    v_target_div_name TEXT;
    v_target_unit_id TEXT;
    v_caller_emp_id UUID;
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE auth_user_id = auth.uid() AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- 1. Super Admin, Pembina Yayasan, dan Admin HR memiliki visibilitas lintas cabang
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    -- 2. Self Access
    v_caller_emp_id := public.current_employee_id();
    IF v_caller_emp_id IS NOT NULL AND target_emp_id = v_caller_emp_id THEN
        RETURN TRUE;
    END IF;

    SELECT e.institution_id, e.family_members
    INTO v_target_inst, v_target_family
    FROM public.employees e
    WHERE e.id = target_emp_id;

    IF NOT FOUND OR v_target_inst IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 3. Role cabang (Pimpinan Pesantren, Kepala Cabang, Admin Payroll, Recruiter, Admin Cabang, Keuangan)
    IF public.has_role('pimpinan_pesantren', v_target_inst)
       OR public.has_role('kepala_cabang', v_target_inst)
       OR public.has_role('admin_payroll', v_target_inst)
       OR public.has_role('recruiter', v_target_inst)
       OR public.has_role('admin_cabang', v_target_inst)
       OR public.has_role('keuangan', v_target_inst) THEN
        RETURN TRUE;
    END IF;

    -- 4. Atasan langsung via employee_assignments.manager_id
    IF v_caller_emp_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.employee_assignments ea
        WHERE ea.employee_id = target_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
          AND ea.manager_id = v_caller_emp_id
    ) THEN
        RETURN TRUE;
    END IF;

    v_target_div_id := NULLIF(LOWER(TRIM(COALESCE(v_target_family->'__primary_assignment'->'division'->>'id', ''))), '');
    v_target_div_name := public.normalize_division_label(v_target_family->'__primary_assignment'->'division'->>'name');
    v_target_unit_id := NULLIF(LOWER(TRIM(COALESCE(v_target_family->'__primary_assignment'->'unit'->>'id', ''))), '');

    -- 5. Kepala Divisi (tabel relasi maupun JSON __primary_assignment + normalisasi label)
    IF public.has_role('kepala_divisi', v_target_inst) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            JOIN public.units u ON u.id = ea.unit_id
            WHERE ea.employee_id = target_emp_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
              AND u.division_id IN (SELECT division_id FROM public.current_user_division_ids())
        ) THEN
            RETURN TRUE;
        END IF;

        IF (v_target_div_id IS NOT NULL OR v_target_div_name IS NOT NULL)
           AND EXISTS (
               SELECT 1
               FROM public.current_user_division_refs() cdr
               WHERE (cdr.institution_id IS NULL OR cdr.institution_id = v_target_inst)
                 AND (
                     (v_target_div_id IS NOT NULL AND cdr.division_id_text = v_target_div_id)
                     OR (v_target_div_name IS NOT NULL AND cdr.division_name_norm = v_target_div_name)
                 )
           ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    -- 6. Kepala Unit / Supervisor (tabel relasi maupun JSON __primary_assignment)
    IF public.has_role('kepala_unit', v_target_inst) OR public.has_role('supervisor', v_target_inst) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            WHERE ea.employee_id = target_emp_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
              AND (
                  ea.unit_id IN (SELECT unit_id FROM public.current_user_unit_ids())
                  OR (v_caller_emp_id IS NOT NULL AND ea.manager_id = v_caller_emp_id)
              )
        ) THEN
            RETURN TRUE;
        END IF;

        IF v_target_unit_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.current_user_unit_ids() cuu
            WHERE cuu.unit_id::TEXT = v_target_unit_id
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated, service_role;

-- 2. Helper checking if caller is Admin HR finalizing their own pre-approved leave
CREATE OR REPLACE FUNCTION public.can_finalize_own_hr_leave(p_leave_request_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave_emp UUID;
    v_inst_id UUID;
    v_total_steps INTEGER;
BEGIN
    IF auth.uid() IS NULL OR p_leave_request_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT public.has_role('admin_hr') THEN
        RETURN FALSE;
    END IF;

    SELECT employee_id INTO v_leave_emp
    FROM public.leave_requests
    WHERE id = p_leave_request_id;

    IF v_leave_emp IS NULL OR v_leave_emp IS DISTINCT FROM public.current_employee_id() THEN
        RETURN FALSE;
    END IF;

    SELECT id, total_steps INTO v_inst_id, v_total_steps
    FROM public.approval_instances
    WHERE entity_type = 'leave_request'
      AND entity_id = p_leave_request_id
    LIMIT 1;

    IF v_inst_id IS NULL OR COALESCE(v_total_steps, 0) < 2 THEN
        RETURN FALSE;
    END IF;

    -- Final step must belong to admin_hr and every prior step must already be approved
    RETURN EXISTS (
        SELECT 1
        FROM public.approval_instance_steps final_step
        WHERE final_step.instance_id = v_inst_id
          AND final_step.step_number = v_total_steps
          AND final_step.approver_role = 'admin_hr'
    ) AND NOT EXISTS (
        SELECT 1
        FROM public.approval_instance_steps prev_step
        WHERE prev_step.instance_id = v_inst_id
          AND prev_step.step_number < v_total_steps
          AND prev_step.status <> 'approved'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.can_finalize_own_hr_leave(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_finalize_own_hr_leave(UUID) TO authenticated, service_role;

-- 3. Update approval instance access & update helpers with Pimpinan Pesantren & cross-branch Admin HR
CREATE OR REPLACE FUNCTION public.can_access_approval_instance(p_instance_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst RECORD;
    v_leave_emp UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    SELECT id, entity_type, entity_id INTO v_inst
    FROM public.approval_instances
    WHERE id = p_instance_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_inst.entity_type = 'leave_request' THEN
        SELECT employee_id INTO v_leave_emp FROM public.leave_requests WHERE id = v_inst.entity_id;
        IF v_leave_emp IS NOT NULL AND public.can_access_employee(v_leave_emp) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.approval_instance_steps s
        WHERE s.instance_id = p_instance_id
          AND (
              s.assigned_profile_id = public.current_profile_id()
              OR s.effective_approver_id = public.current_profile_id()
          )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_approval_instance(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_approval_instance(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_update_approval_instance(p_instance_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst RECORD;
    v_leave RECORD;
    v_caller_profile UUID := public.current_profile_id();
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() THEN
        RETURN TRUE;
    END IF;

    SELECT id, entity_type, entity_id INTO v_inst
    FROM public.approval_instances
    WHERE id = p_instance_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_inst.entity_type = 'leave_request' THEN
        SELECT employee_id, institution_id INTO v_leave
        FROM public.leave_requests WHERE id = v_inst.entity_id;

        IF v_leave.employee_id = public.current_employee_id() THEN
            -- Applicant may cancel own leave or Admin HR may finalize own pre-approved leave (checked by trigger)
            RETURN TRUE;
        END IF;

        IF public.has_role('admin_hr') OR public.is_pembina_yayasan() THEN
            RETURN TRUE;
        END IF;

        IF v_leave.employee_id IS NOT NULL AND public.can_access_employee(v_leave.employee_id) AND (
            public.has_role('pimpinan_pesantren', v_leave.institution_id)
            OR public.has_role('kepala_cabang', v_leave.institution_id)
            OR public.has_role('kepala_divisi', v_leave.institution_id)
            OR public.has_role('kepala_unit', v_leave.institution_id)
        ) THEN
            RETURN TRUE;
        END IF;

        -- Active delegation check for the institution
        IF v_caller_profile IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.approver_delegations ad
            WHERE ad.delegate_id = v_caller_profile
              AND ad.institution_id = v_leave.institution_id
              AND ad.active = TRUE
              AND ad.start_date <= CURRENT_DATE
              AND ad.end_date >= CURRENT_DATE
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.approval_instance_steps s
        WHERE s.instance_id = p_instance_id
          AND (
              s.assigned_profile_id = v_caller_profile
              OR s.effective_approver_id = v_caller_profile
          )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.can_update_approval_instance(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_update_approval_instance(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_insert_approval_instance_for_entity(p_entity_type TEXT, p_entity_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave RECORD;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    IF public.is_super_admin() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    IF p_entity_type = 'leave_request' THEN
        SELECT employee_id, institution_id INTO v_leave
        FROM public.leave_requests WHERE id = p_entity_id;
        IF NOT FOUND THEN
            RETURN FALSE;
        END IF;
        RETURN v_leave.employee_id = public.current_employee_id();
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_insert_approval_instance_for_entity(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_insert_approval_instance_for_entity(TEXT, UUID) TO authenticated, service_role;

-- 4. Update leave_requests & leave_balances RLS policies for hierarchical roles + cross-branch Admin HR
DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_authenticated" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert_authenticated" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_authenticated" ON public.leave_requests;

CREATE POLICY "leave_requests_select_hardened"
    ON public.leave_requests FOR SELECT
    TO authenticated
    USING (public.can_access_employee(employee_id));

CREATE POLICY "leave_requests_insert_hardened"
    ON public.leave_requests FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR (
            employee_id = public.current_employee_id()
            AND status = 'submitted'
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "leave_requests_update_hardened"
    ON public.leave_requests FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND (
                status IN ('submitted', 'in_review')
                OR public.can_finalize_own_hr_leave(id)
            )
        )
        OR public.can_finalize_own_hr_leave(id)
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr')
                OR public.is_pembina_yayasan()
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR EXISTS (
                    SELECT 1
                    FROM public.approver_delegations ad
                    WHERE ad.delegate_id = public.current_profile_id()
                      AND ad.institution_id = leave_requests.institution_id
                      AND ad.active = TRUE
                      AND ad.start_date <= CURRENT_DATE
                      AND ad.end_date >= CURRENT_DATE
                )
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND (
                status IN ('submitted', 'cancelled')
                OR (status = 'approved' AND public.can_finalize_own_hr_leave(id))
            )
        )
        OR (status = 'approved' AND public.can_finalize_own_hr_leave(id))
        OR (
            employee_id IS DISTINCT FROM public.current_employee_id()
            AND public.can_access_employee(employee_id)
            AND (
                public.has_role('admin_hr')
                OR public.is_pembina_yayasan()
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR EXISTS (
                    SELECT 1
                    FROM public.approver_delegations ad
                    WHERE ad.delegate_id = public.current_profile_id()
                      AND ad.institution_id = leave_requests.institution_id
                      AND ad.active = TRUE
                      AND ad.start_date <= CURRENT_DATE
                      AND ad.end_date >= CURRENT_DATE
                )
            )
        )
    );

DROP POLICY IF EXISTS "leave_balances_select" ON public.leave_balances;
DROP POLICY IF EXISTS "leave_balances_modify" ON public.leave_balances;

CREATE POLICY "leave_balances_select"
    ON public.leave_balances FOR SELECT
    TO authenticated
    USING (public.can_access_employee(employee_id));

CREATE POLICY "leave_balances_modify"
    ON public.leave_balances FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

-- 5. Strict non-skippable sequential approval & self-approval guard triggers
CREATE OR REPLACE FUNCTION public.trg_prevent_self_approval_step()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_leave_emp UUID;
    v_total_steps INTEGER;
    v_caller_emp UUID := public.current_employee_id();
    v_has_unmet_lower BOOLEAN := FALSE;
    v_has_pending_any BOOLEAN := FALSE;
    v_final_role TEXT;
BEGIN
    IF TG_TABLE_NAME = 'approval_instance_steps' THEN
        -- Enforce sequential approval progression regardless of caller role
        IF NEW.status IN ('approved', 'rejected') AND NEW.step_number > 1 THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps prev_step
                WHERE prev_step.instance_id = NEW.instance_id
                  AND prev_step.step_number < NEW.step_number
                  AND prev_step.status <> 'approved'
            ) INTO v_has_unmet_lower;

            IF v_has_unmet_lower THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Tahap % tidak dapat diproses karena tahap persetujuan sebelumnya belum disetujui.', NEW.step_number;
            END IF;
        END IF;

        IF NOT public.is_service_or_postgres_context()
           AND auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.status IN ('approved', 'rejected') THEN

            SELECT lr.employee_id, ai.total_steps
            INTO v_leave_emp, v_total_steps
            FROM public.approval_instances ai
            JOIN public.leave_requests lr ON lr.id = ai.entity_id
            WHERE ai.id = NEW.instance_id
              AND ai.entity_type = 'leave_request';

            IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                -- Aturan 4: Admin HR can ONLY finalize their own final admin_hr step after all lower steps are approved
                IF NOT (
                    NEW.status = 'approved'
                    AND NEW.approver_role = 'admin_hr'
                    AND NEW.step_number = COALESCE(v_total_steps, 0)
                    AND NOT v_has_unmet_lower
                    AND public.has_role('admin_hr')
                ) THEN
                    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memproses persetujuan cutinya sendiri sebelum seluruh persetujuan atasan selesai.';
                END IF;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'approval_instances' THEN
        -- Block jumping current_step past unmet steps
        IF TG_OP = 'UPDATE' AND NEW.current_step > OLD.current_step THEN
            IF EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
                  AND s.step_number < NEW.current_step
                  AND s.status <> 'approved'
            ) THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Tidak dapat melompat ke tahap % sebelum seluruh tahap di bawahnya disetujui.', NEW.current_step;
            END IF;
        END IF;

        -- Block finalizing instance as 'approved' until all steps are approved
        IF NEW.status = 'approved' THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
                  AND s.status <> 'approved'
            ) OR NOT EXISTS (
                SELECT 1
                FROM public.approval_instance_steps s
                WHERE s.instance_id = NEW.id
            ) INTO v_has_pending_any;

            IF v_has_pending_any THEN
                RAISE EXCEPTION 'SEQUENTIAL_APPROVAL_REQUIRED: Pengajuan belum dapat disetujui final karena masih terdapat tahapan persetujuan yang belum disetujui.';
            END IF;
        END IF;

        IF NOT public.is_service_or_postgres_context()
           AND auth.uid() IS NOT NULL
           AND NOT public.is_super_admin()
           AND NEW.status IN ('approved', 'rejected')
           AND NEW.entity_type = 'leave_request' THEN

            SELECT employee_id INTO v_leave_emp
            FROM public.leave_requests
            WHERE id = NEW.entity_id;

            IF v_leave_emp IS NOT NULL AND v_leave_emp = v_caller_emp THEN
                SELECT approver_role INTO v_final_role
                FROM public.approval_instance_steps
                WHERE instance_id = NEW.id
                  AND step_number = NEW.total_steps
                LIMIT 1;

                IF NOT (
                    NEW.status = 'approved'
                    AND v_final_role = 'admin_hr'
                    AND NOT v_has_pending_any
                    AND public.has_role('admin_hr')
                ) THEN
                    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL: Pemohon tidak diizinkan memutuskan persetujuan cutinya sendiri sebelum seluruh persetujuan atasan selesai.';
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_prevent_self_approval_step() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_prevent_self_approval_step() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_self_approval_instance ON public.approval_instances;
DROP TRIGGER IF EXISTS trg_enforce_sequential_approval_instance ON public.approval_instances;
CREATE TRIGGER trg_enforce_sequential_approval_instance
    BEFORE UPDATE ON public.approval_instances
    FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_self_approval_step();

DROP TRIGGER IF EXISTS trg_prevent_self_approval_step ON public.approval_instance_steps;
CREATE TRIGGER trg_prevent_self_approval_step
    BEFORE INSERT OR UPDATE ON public.approval_instance_steps
    FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_self_approval_step();

-- 6. Split job_postings SELECT policy for anon vs authenticated so anon never invokes internal role/division helpers
GRANT SELECT ON TABLE public.job_postings TO anon, authenticated;
DROP POLICY IF EXISTS "job_postings_select_hardened" ON public.job_postings;
DROP POLICY IF EXISTS "job_postings_select_anon" ON public.job_postings;
DROP POLICY IF EXISTS "job_postings_select_authenticated" ON public.job_postings;

CREATE POLICY "job_postings_select_anon"
    ON public.job_postings FOR SELECT
    TO anon
    USING (status = 'published');

CREATE POLICY "job_postings_select_authenticated"
    ON public.job_postings FOR SELECT
    TO authenticated
    USING (
        status = 'published'
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('recruiter', institution_id)
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            division_id IN (SELECT division_id FROM public.current_user_division_ids())
            AND public.has_role('kepala_divisi')
        )
    );

