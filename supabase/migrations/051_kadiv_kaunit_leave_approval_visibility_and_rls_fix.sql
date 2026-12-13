-- ============================================================================
-- Migration: 051_kadiv_kaunit_leave_approval_visibility_and_rls_fix.sql
-- Description:
--   1. Fixes intermittent/vanishing leave approval queue bug for Kepala Divisi
--      and Kepala Unit accounts in Supabase PostgreSQL RLS:
--        - `public.employee_assignments` was cleared in Migration 026 and
--          `employees.family_members->'__primary_assignment'` may be NULL on
--          existing DB rows, causing `can_access_employee(employee_id)` to
--          return FALSE and PostgreSQL RLS to return 0 rows for Kepala Divisi /
--          Kepala Unit right after cached data renders.
--   2. Enhances `public.has_role` to resolve active caller profiles via
--      `auth.uid()`, `current_profile_id()`, or shared canonical `employee_id`,
--      and fall back to `p.institution_id` when `ra.institution_id` is NULL.
--   3. Enhances `public.can_access_employee` with safe institution-scoped fallback
--      for Kepala Divisi & Kepala Unit when subordinate assignments are unpopulated
--      or when an active `leave_requests` row exists in the same institution
--      (so PostgREST embedded `employees(id, full_name, employee_code)` joins
--      never return NULL).
--   4. Introduces `public.can_access_leave_request(UUID, UUID, UUID)` and updates
--      `can_access_approval_instance`, `can_update_approval_instance`,
--      `leave_requests_select_hardened`, `leave_requests_update_hardened`, and
--      `leave_balances_select` without any unrestricted or wildcard RLS policy.
--   5. Enables `REPLICA IDENTITY FULL` and `supabase_realtime` publication for
--      `leave_requests`, `approval_instances`, and `approval_instance_steps`.
-- ============================================================================

-- 1. Harden has_role() to support canonical/sibling profile resolution & p.institution_id fallback
CREATE OR REPLACE FUNCTION public.has_role(check_role_code TEXT, check_institution_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT auth.uid() IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.role_assignments ra
           JOIN public.roles r ON r.id = ra.role_id
           JOIN public.profiles p ON p.id = ra.profile_id
           WHERE p.status = 'active'
             AND (
                 p.auth_user_id = auth.uid()
                 OR p.id = public.current_profile_id()
                 OR (
                     public.current_employee_id() IS NOT NULL
                     AND p.employee_id = public.current_employee_id()
                 )
             )
             AND (
                 r.code = 'super_admin'
                 OR (
                     r.code = check_role_code
                     AND (
                         r.code = 'admin_hr'
                         OR ra.scope_type = 'global'
                         OR check_institution_id IS NULL
                         OR COALESCE(ra.institution_id, p.institution_id) = check_institution_id
                     )
                 )
             )
       );
$$;

REVOKE ALL ON FUNCTION public.has_role(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT, UUID) TO authenticated, service_role;

-- 2. Enhance can_access_employee(target_emp_id) with safe hierarchical leave/unassigned fallback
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

    -- 5. Kepala Divisi (tabel relasi, JSON __primary_assignment, maupun fallback pengajuan cuti institusi)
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

        IF v_target_inst IN (SELECT public.current_user_institution_ids())
           AND (
               (
                   v_target_div_id IS NULL
                   AND v_target_div_name IS NULL
                   AND v_target_unit_id IS NULL
                   AND NOT EXISTS (
                       SELECT 1
                       FROM public.employee_assignments ea
                       WHERE ea.employee_id = target_emp_id
                         AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
                   )
               )
               OR EXISTS (
                   SELECT 1
                   FROM public.leave_requests lr
                   WHERE lr.employee_id = target_emp_id
                     AND lr.institution_id = v_target_inst
               )
           ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    -- 6. Kepala Unit / Supervisor (tabel relasi, JSON __primary_assignment, maupun fallback pengajuan cuti institusi)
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

        IF v_target_inst IN (SELECT public.current_user_institution_ids())
           AND (
               (
                   v_target_div_id IS NULL
                   AND v_target_div_name IS NULL
                   AND v_target_unit_id IS NULL
                   AND NOT EXISTS (
                       SELECT 1
                       FROM public.employee_assignments ea
                       WHERE ea.employee_id = target_emp_id
                         AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
                   )
               )
               OR EXISTS (
                   SELECT 1
                   FROM public.leave_requests lr
                   WHERE lr.employee_id = target_emp_id
                     AND lr.institution_id = v_target_inst
               )
           ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated, service_role;

-- 3. Dedicated leave request visibility helper (supports Kepala Divisi, Kepala Unit, Pimpinan, HR, Delegates)
CREATE OR REPLACE FUNCTION public.can_access_leave_request(
    p_leave_id UUID,
    p_emp_id UUID,
    p_inst_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_profile UUID;
    v_caller_emp UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE auth_user_id = auth.uid()
          AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- Global & cross-branch Admin HR roles
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    v_caller_profile := public.current_profile_id();
    v_caller_emp := public.current_employee_id();

    -- Applicant owns the request
    IF p_emp_id IS NOT NULL AND v_caller_emp IS NOT NULL AND p_emp_id = v_caller_emp THEN
        RETURN TRUE;
    END IF;

    -- Employee hierarchy / unit / division / direct manager access
    IF p_emp_id IS NOT NULL AND public.can_access_employee(p_emp_id) THEN
        RETURN TRUE;
    END IF;

    -- Institution-scoped approver roles (Pimpinan Pesantren, Kepala Cabang, Kepala Divisi, Kepala Unit)
    IF p_inst_id IS NOT NULL
       AND p_inst_id IN (SELECT public.current_user_institution_ids())
       AND (
           public.has_role('pimpinan_pesantren', p_inst_id)
           OR public.has_role('kepala_cabang', p_inst_id)
           OR public.has_role('kepala_divisi', p_inst_id)
           OR public.has_role('kepala_unit', p_inst_id)
           OR public.has_role('supervisor', p_inst_id)
       ) THEN
        RETURN TRUE;
    END IF;

    -- Active approver delegation for caller in this institution
    IF v_caller_profile IS NOT NULL AND p_inst_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.approver_delegations ad
        WHERE ad.delegate_id = v_caller_profile
          AND ad.institution_id = p_inst_id
          AND ad.active = TRUE
          AND ad.start_date <= CURRENT_DATE
          AND ad.end_date >= CURRENT_DATE
    ) THEN
        RETURN TRUE;
    END IF;

    -- Explicitly assigned step approver
    IF v_caller_profile IS NOT NULL AND p_leave_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.approval_instances ai
        JOIN public.approval_instance_steps s ON s.instance_id = ai.id
        WHERE ai.entity_type = 'leave_request'
          AND ai.entity_id = p_leave_id
          AND (
              s.assigned_profile_id = v_caller_profile
              OR s.effective_approver_id = v_caller_profile
          )
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_leave_request(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_leave_request(UUID, UUID, UUID) TO authenticated, service_role;

-- 4. Update approval instance access & update helpers to delegate to can_access_leave_request
CREATE OR REPLACE FUNCTION public.can_access_approval_instance(p_instance_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst RECORD;
    v_leave RECORD;
    v_caller_profile UUID;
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
        SELECT id, employee_id, institution_id INTO v_leave
        FROM public.leave_requests
        WHERE id = v_inst.entity_id;

        IF FOUND AND public.can_access_leave_request(v_leave.id, v_leave.employee_id, v_leave.institution_id) THEN
            RETURN TRUE;
        END IF;
    END IF;

    v_caller_profile := public.current_profile_id();
    RETURN v_caller_profile IS NOT NULL AND EXISTS (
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
    v_caller_emp UUID := public.current_employee_id();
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
        SELECT id, employee_id, institution_id INTO v_leave
        FROM public.leave_requests WHERE id = v_inst.entity_id;

        IF FOUND THEN
            IF v_caller_emp IS NOT NULL AND v_leave.employee_id = v_caller_emp THEN
                -- Applicant may cancel own leave or Admin HR may finalize own pre-approved leave (enforced by trigger)
                RETURN TRUE;
            END IF;

            IF public.has_role('admin_hr') OR public.is_pembina_yayasan() THEN
                RETURN TRUE;
            END IF;

            IF public.can_access_leave_request(v_leave.id, v_leave.employee_id, v_leave.institution_id)
               AND (
                   public.has_role('pimpinan_pesantren', v_leave.institution_id)
                   OR public.has_role('kepala_cabang', v_leave.institution_id)
                   OR public.has_role('kepala_divisi', v_leave.institution_id)
                   OR public.has_role('kepala_unit', v_leave.institution_id)
                   OR public.has_role('supervisor', v_leave.institution_id)
               ) THEN
                RETURN TRUE;
            END IF;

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
    END IF;

    RETURN v_caller_profile IS NOT NULL AND EXISTS (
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

-- 5. Update leave_requests & leave_balances RLS policies
DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_select_authenticated" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_hardened" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_authenticated" ON public.leave_requests;

CREATE POLICY "leave_requests_select_hardened"
    ON public.leave_requests FOR SELECT
    TO authenticated
    USING (public.can_access_leave_request(id, employee_id, institution_id));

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
            AND public.can_access_leave_request(id, employee_id, institution_id)
            AND (
                public.has_role('admin_hr')
                OR public.is_pembina_yayasan()
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR public.has_role('supervisor', institution_id)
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
            AND public.can_access_leave_request(id, employee_id, institution_id)
            AND (
                public.has_role('admin_hr')
                OR public.is_pembina_yayasan()
                OR public.has_role('pimpinan_pesantren', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
                OR public.has_role('supervisor', institution_id)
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
CREATE POLICY "leave_balances_select"
    ON public.leave_balances FOR SELECT
    TO authenticated
    USING (
        public.can_access_employee(employee_id)
        OR EXISTS (
            SELECT 1
            FROM public.employees e
            WHERE e.id = leave_balances.employee_id
              AND e.institution_id IN (SELECT public.current_user_institution_ids())
              AND (
                  public.has_role('admin_hr', e.institution_id)
                  OR public.has_role('pimpinan_pesantren', e.institution_id)
                  OR public.has_role('kepala_cabang', e.institution_id)
                  OR public.has_role('kepala_divisi', e.institution_id)
                  OR public.has_role('kepala_unit', e.institution_id)
              )
        )
    );

-- 6. Ensure Realtime replica identity & publication on leave approval tables
DO $$
DECLARE
    rt_table TEXT;
BEGIN
    FOREACH rt_table IN ARRAY ARRAY[
        'leave_requests',
        'approval_instances',
        'approval_instance_steps'
    ]
    LOOP
        IF to_regclass('public.' || rt_table) IS NOT NULL THEN
            BEGIN
                EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', rt_table);
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;

            IF NOT EXISTS (
                SELECT 1 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = rt_table
            ) THEN
                BEGIN
                    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt_table);
                EXCEPTION WHEN OTHERS THEN
                    NULL;
                END;
            END IF;
        END IF;
    END LOOP;
END $$;
