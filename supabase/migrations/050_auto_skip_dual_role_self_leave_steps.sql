-- ============================================================================
-- Migration: 050_auto_skip_dual_role_self_leave_steps.sql
-- Description:
--   1. Ensures dual-role employees holding Kepala Unit and/or Kepala Divisi
--      (e.g., Super Admin + Kepala Unit + Pegawai, or Pegawai + Kepala Divisi)
--      never remain stuck waiting on their own Kepala Unit / Kepala Divisi step.
--   2. Fixes trg_enforce_leave_integrity() from 013 so approving UPDATE queries
--      by Kepala Unit / Kepala Divisi / Pimpinan Pesantren preserve
--      OLD.employee_id instead of overwriting leave_requests.employee_id.
--   3. Adds SECURITY DEFINER RPC `public.reconcile_self_held_leave_steps` that
--      verifies authoritative `public.role_assignments` and
--      `public.employee_assignments` -> `public.positions` (matching by
--      profiles.employee_id, normalized email, or normalized full_name), marks redundant pending `kepala_unit`
--      / `kepala_divisi` steps as automatically approved, and advances
--      `current_step` to the next real superior step (never skipping
--      `pimpinan_pesantren` or final `admin_hr` quota deduction).
--   4. Preserves SEQUENTIAL_APPROVAL_REQUIRED and FORBIDDEN_SELF_APPROVAL in
--      `trg_prevent_self_approval_step()` for all direct client writes.
--   5. Executes a one-time backfill to unblock any currently pending in-flight
--      requests whose applicant already holds Kepala Unit or Kepala Divisi.
-- ============================================================================

-- 1. Fix 013 trg_enforce_leave_integrity so UPDATEs never overwrite employee_id
CREATE OR REPLACE FUNCTION public.trg_enforce_leave_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_inst UUID;
    v_caller_emp UUID := public.current_employee_id();
    v_is_trusted_reconcile BOOLEAN :=
        COALESCE(current_setting('tibyan.reconciling_self_steps', true), '') = '1';
BEGIN
    IF NOT v_is_trusted_reconcile
       AND NOT public.is_service_or_postgres_context()
       AND auth.uid() IS NOT NULL
       AND NOT public.is_super_admin() THEN
        IF TG_OP = 'INSERT' THEN
            IF NOT public.has_role('admin_hr') THEN
                NEW.employee_id := v_caller_emp;
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            -- Prevent approvers or requesters from tampering with applicant ownership on UPDATE
            NEW.employee_id := OLD.employee_id;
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

REVOKE ALL ON FUNCTION public.trg_enforce_leave_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trg_enforce_leave_integrity() TO authenticated, service_role;

-- 2. Sequential & self-approval trigger (permits trusted reconcile RPC flag only)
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
    v_is_trusted_reconcile BOOLEAN :=
        COALESCE(current_setting('tibyan.reconciling_self_steps', true), '') = '1';
BEGIN
    IF TG_TABLE_NAME = 'approval_instance_steps' THEN
        -- Enforce sequential approval progression regardless of caller role
        IF NEW.status IN ('approved', 'rejected')
           AND NEW.step_number > 1
           AND NOT v_is_trusted_reconcile THEN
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

        IF NOT v_is_trusted_reconcile
           AND NOT public.is_service_or_postgres_context()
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
        IF TG_OP = 'UPDATE'
           AND NEW.current_step > OLD.current_step
           AND NOT v_is_trusted_reconcile THEN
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

        IF NOT v_is_trusted_reconcile
           AND NOT public.is_service_or_postgres_context()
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

-- 3. Trusted reconciler RPC to auto-approve redundant self-held Kepala Unit / Kepala Divisi steps
CREATE OR REPLACE FUNCTION public.reconcile_self_held_leave_steps(p_leave_request_id UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_req RECORD;
    v_step RECORD;
    v_has_unit BOOLEAN;
    v_has_div BOOLEAN;
    v_has_branch BOOLEAN;
    v_pos_unit BOOLEAN;
    v_pos_div BOOLEAN;
    v_pos_branch BOOLEAN;
    v_changed_instance BOOLEAN;
    v_next_pending INTEGER;
    v_total_updated INTEGER := 0;
BEGIN
    -- Trusted transaction-local flag inspected ONLY by trigger functions in this transaction
    PERFORM set_config('tibyan.reconciling_self_steps', '1', true);

    FOR v_req IN
        SELECT lr.id AS leave_id,
               lr.employee_id,
               lr.status AS leave_status,
               ai.id AS instance_id,
               ai.current_step
        FROM public.leave_requests lr
        JOIN public.approval_instances ai
          ON ai.entity_type = 'leave_request' AND ai.entity_id = lr.id
        WHERE lr.status IN ('submitted', 'in_review')
          AND (p_leave_request_id IS NULL OR lr.id = p_leave_request_id)
    LOOP
        v_has_unit := FALSE;
        v_has_div := FALSE;
        v_has_branch := FALSE;
        v_pos_unit := FALSE;
        v_pos_div := FALSE;
        v_pos_branch := FALSE;

        -- Resolve applicant roles directly from authoritative profiles + role_assignments
        SELECT
            COALESCE(BOOL_OR(r.code = 'kepala_unit'), FALSE),
            COALESCE(BOOL_OR(r.code = 'kepala_divisi'), FALSE),
            COALESCE(BOOL_OR(r.code IN ('pimpinan_pesantren', 'kepala_cabang')), FALSE)
        INTO v_has_unit, v_has_div, v_has_branch
        FROM public.profiles p
        JOIN public.role_assignments ra ON ra.profile_id = p.id
        JOIN public.roles r ON r.id = ra.role_id
        LEFT JOIN public.employees e ON e.id = v_req.employee_id
        WHERE p.status = 'active'
          AND (
              p.employee_id = v_req.employee_id
              OR (e.email IS NOT NULL AND lower(trim(p.email)) = lower(trim(e.email)))
              OR (e.full_name IS NOT NULL AND lower(trim(p.full_name)) = lower(trim(e.full_name)))
          );

        -- Also inspect active structural position assignments (employee_assignments -> positions)
        SELECT
            COALESCE(BOOL_OR(lower(pos.name) LIKE '%kepala unit%'), FALSE),
            COALESCE(BOOL_OR(lower(pos.name) LIKE '%kepala divisi%' OR lower(pos.name) LIKE '%kepala bagian%'), FALSE),
            COALESCE(BOOL_OR(lower(pos.name) LIKE '%pimpinan%' OR lower(pos.name) LIKE '%mudir%' OR lower(pos.name) LIKE '%kepala cabang%'), FALSE)
        INTO v_pos_unit, v_pos_div, v_pos_branch
        FROM public.employee_assignments ea
        JOIN public.positions pos ON pos.id = ea.position_id
        WHERE ea.employee_id = v_req.employee_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE);

        v_has_unit := COALESCE(v_has_unit, FALSE) OR COALESCE(v_pos_unit, FALSE);
        v_has_div := COALESCE(v_has_div, FALSE) OR COALESCE(v_pos_div, FALSE);
        v_has_branch := COALESCE(v_has_branch, FALSE) OR COALESCE(v_pos_branch, FALSE);

        IF NOT (v_has_unit OR v_has_div OR v_has_branch) THEN
            CONTINUE;
        END IF;

        v_changed_instance := FALSE;

        FOR v_step IN
            SELECT id, approver_role, step_number
            FROM public.approval_instance_steps
            WHERE instance_id = v_req.instance_id
              AND status = 'pending'
            ORDER BY step_number ASC
        LOOP
            IF (v_step.approver_role = 'kepala_unit' AND (v_has_unit OR v_has_div OR v_has_branch))
               OR (v_step.approver_role = 'kepala_divisi' AND (v_has_div OR v_has_branch)) THEN
                UPDATE public.approval_instance_steps
                SET status = 'approved',
                    action_date = COALESCE(action_date, NOW()),
                    updated_at = NOW(),
                    notes = COALESCE(
                        notes,
                        CASE
                            WHEN v_step.approver_role = 'kepala_divisi'
                                THEN 'Disetujui otomatis (pemohon merangkap peran Kepala Divisi)'
                            ELSE 'Disetujui otomatis (pemohon merangkap peran Kepala Unit)'
                        END
                    )
                WHERE id = v_step.id;

                v_changed_instance := TRUE;
            END IF;
        END LOOP;

        IF v_changed_instance THEN
            SELECT MIN(step_number)
            INTO v_next_pending
            FROM public.approval_instance_steps
            WHERE instance_id = v_req.instance_id
              AND status = 'pending';

            IF v_next_pending IS NOT NULL THEN
                UPDATE public.approval_instances
                SET current_step = v_next_pending,
                    updated_at = NOW()
                WHERE id = v_req.instance_id;

                UPDATE public.leave_requests
                SET status = 'in_review',
                    updated_at = NOW()
                WHERE id = v_req.leave_id
                  AND status = 'submitted';
            END IF;

            v_total_updated := v_total_updated + 1;
        END IF;
    END LOOP;

    PERFORM set_config('tibyan.reconciling_self_steps', '0', true);
    RETURN v_total_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_self_held_leave_steps(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_self_held_leave_steps(UUID) TO authenticated, service_role;

-- Backfill any existing in-flight requests held by dual-role Kepala Unit / Kepala Divisi accounts
SELECT public.reconcile_self_held_leave_steps(NULL);
