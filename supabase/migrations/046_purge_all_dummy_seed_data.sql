-- ==============================================================================
-- Migration: 046_purge_all_dummy_seed_data.sql
-- Description:
--   1. Purges all residual dummy / sample seed records from production tables
--      (e.g. EMP-IKH-010 Ustadz Muhammad Ridwan, Al-Hafizh; EMP-IKH-012;
--      sample announcements, sample paychecks, sample performance reviews,
--      sample contracts/documents, sample fingerprint/attendance fixtures),
--      while strictly protecting ALL real Ponpes At Tibyan (TYB-*) employees
--      and real user profiles (including reused aaaaaaaa-0001..0012 profiles).
--   2. Records purged dummy employee IDs/codes into deleted_employee_tombstones
--      in app_master_configs so stale offline PWA / Android APK caches prune them
--      on next sync.
--   3. Provides SECURITY DEFINER RPC `delete_employee_admin` so authorized admins
--      can cleanly delete non-payroll employees with full FK cleanup & audit log.
-- Idempotent: safe to run repeatedly in Supabase SQL Editor.
-- ==============================================================================

-- 0. FIX `audit_official_letters_mutation()` BEFORE ANY DELETE ON `official_letters`
-- (Migration 040 referenced NEW.* when TG_OP = 'DELETE', which raises SQLSTATE 55000.)
CREATE OR REPLACE FUNCTION public.audit_official_letters_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_action TEXT;
    v_before JSONB;
    v_after JSONB;
    v_entity_id UUID;
    v_reason TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_action := 'official_letter_created';
        v_before := NULL;
        v_after := to_jsonb(NEW);
        v_entity_id := NEW.id;
        v_reason := COALESCE(NEW.rejection_reason, NEW.purpose, 'official_letter_workflow');
    ELSIF TG_OP = 'UPDATE' THEN
        v_action := CASE
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'issued' THEN 'official_letter_issued'
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'rejected' THEN 'official_letter_rejected'
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'revoked' THEN 'official_letter_revoked'
            ELSE 'official_letter_updated'
        END;
        v_before := to_jsonb(OLD);
        v_after := to_jsonb(NEW);
        v_entity_id := NEW.id;
        v_reason := COALESCE(NEW.rejection_reason, NEW.purpose, 'official_letter_workflow');
    ELSE
        v_action := 'official_letter_deleted';
        v_before := to_jsonb(OLD);
        v_after := NULL;
        v_entity_id := OLD.id;
        v_reason := COALESCE(OLD.rejection_reason, OLD.purpose, 'official_letter_deleted');
    END IF;

    INSERT INTO public.audit_logs (
        actor_id,
        action,
        entity_type,
        entity_id,
        before_json,
        after_json,
        reason
    )
    VALUES (
        public.current_profile_id(),
        v_action,
        'official_letter',
        v_entity_id,
        v_before,
        v_after,
        v_reason
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

-- 1. PURGE ALL RESIDUAL DUMMY / SEED DATA (PRESERVING REAL TYB-* STAFF)
DO $$
DECLARE
    v_dummy_emp_ids UUID[] := ARRAY[]::UUID[];
    v_dummy_profile_ids UUID[] := ARRAY[]::UUID[];
    v_seed_ann_ids UUID[] := ARRAY[
        'a0000000-0000-0000-0000-000000000001'::UUID,
        'a0000000-0000-0000-0000-000000000002'::UUID,
        'a0000000-0000-0000-0000-000000000003'::UUID,
        'a1000000-0000-0000-0000-000000000001'::UUID,
        'a1000000-0000-0000-0000-000000000002'::UUID
    ];
    v_existing_tombstones JSONB := '[]'::JSONB;
    v_extra_tombstones JSONB := '[
        "bbbbbbbb-0010-0000-0000-000000000010",
        "bbbbbbbb-0012-0000-0000-000000000012",
        "emp-ikh-010",
        "emp-ikh-012",
        "muhammad.ridwan.1010@attibyan.sch.id",
        "ridwan.hafizh@tibyan.sch.id",
        "abdullah.halim@tibyan.sch.id",
        "abdullah.halim.1012@attibyan.sch.id"
    ]'::JSONB;
BEGIN
    -- Collect dummy employees ONLY (explicitly exclude every real TYB-* employee)
    SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_dummy_emp_ids
    FROM public.employees
    WHERE COALESCE(employee_code, '') NOT ILIKE 'TYB-%'
      AND (
          id IN (
              'bbbbbbbb-0010-0000-0000-000000000010'::UUID,
              'bbbbbbbb-0012-0000-0000-000000000012'::UUID
          )
          OR employee_code ~* '^(EMP|TY)-(IKH|AKH)-[0-9]+$'
          OR lower(COALESCE(email, '')) IN (
              'superadmin@tibyan.sch.id',
              'ahmad.fauzi@tibyan.sch.id',
              'siti.maryam@tibyan.sch.id',
              'rahmat.hidayat@tibyan.sch.id',
              'luqman.hakim@tibyan.sch.id',
              'ridwan.hafizh@tibyan.sch.id',
              'abdullah.halim@tibyan.sch.id',
              'muhammad.ridwan.1010@attibyan.sch.id',
              'abdullah.halim.1012@attibyan.sch.id',
              'ahmad.fauzi.1003@attibyan.sch.id',
              'siti.maryam.1004@attibyan.sch.id',
              'rahmat.hidayat.1005@attibyan.sch.id',
              'luqman.hakim.1009@attibyan.sch.id'
          )
          OR lower(trim(full_name)) IN (
              'dr. h. muhammad ilyas, m.a.',
              'ustadz ahmad fauzi, m.pd.',
              'ustadz ahmad fauzi, lc.',
              'ustadzah siti maryam, s.pd.i',
              'ustadzah maryam, s.pd.',
              'ustadz rahmat hidayat, s.e.',
              'ustadz luqman hakim, m.ag.',
              'ustadz muhammad ridwan, al-hafizh',
              'ustadz abdullah halim, s.ag.',
              'ustadz ridwan hakim, m.pd.',
              'dodi supriatna'
          )
      );

    -- Identify strictly dummy leftover profiles (never touch reused canonical aaaaaaaa-0001..0012 or real staff)
    IF to_regclass('public.profiles') IS NOT NULL THEN
        SELECT COALESCE(array_agg(p.id), ARRAY[]::UUID[])
        INTO v_dummy_profile_ids
        FROM public.profiles p
        LEFT JOIN public.employees e ON e.id = p.employee_id
        WHERE COALESCE(e.employee_code, '') NOT ILIKE 'TYB-%'
          AND p.id NOT IN (
              'aaaaaaaa-0001-0000-0000-000000000001'::UUID,
              'aaaaaaaa-0002-0000-0000-000000000002'::UUID,
              'aaaaaaaa-0003-0000-0000-000000000003'::UUID,
              'aaaaaaaa-0004-0000-0000-000000000004'::UUID,
              'aaaaaaaa-0005-0000-0000-000000000005'::UUID,
              'aaaaaaaa-0006-0000-0000-000000000006'::UUID,
              'aaaaaaaa-0007-0000-0000-000000000007'::UUID,
              'aaaaaaaa-0008-0000-0000-000000000008'::UUID,
              'aaaaaaaa-0009-0000-0000-000000000009'::UUID,
              'aaaaaaaa-0010-0000-0000-000000000010'::UUID,
              'aaaaaaaa-0011-0000-0000-000000000011'::UUID,
              'aaaaaaaa-0012-0000-0000-000000000012'::UUID
          )
          AND (
              p.employee_id = ANY(v_dummy_emp_ids)
              OR lower(COALESCE(p.email, '')) IN (
                  'ahmad.fauzi@tibyan.sch.id',
                  'siti.maryam@tibyan.sch.id',
                  'rahmat.hidayat@tibyan.sch.id',
                  'luqman.hakim@tibyan.sch.id',
                  'ridwan.hafizh@tibyan.sch.id',
                  'abdullah.halim@tibyan.sch.id',
                  'muhammad.ridwan.1010@attibyan.sch.id',
                  'abdullah.halim.1012@attibyan.sch.id',
                  'ahmad.fauzi.1003@attibyan.sch.id',
                  'siti.maryam.1004@attibyan.sch.id',
                  'rahmat.hidayat.1005@attibyan.sch.id',
                  'luqman.hakim.1009@attibyan.sch.id'
              )
          );
    END IF;

    -- 1.1 Purge seed announcements & read receipts
    IF to_regclass('public.announcement_read_receipts') IS NOT NULL THEN
        DELETE FROM public.announcement_read_receipts
        WHERE id = 'a2000000-0000-0000-0000-000000000001'::UUID
           OR announcement_id = ANY(v_seed_ann_ids)
           OR employee_id = ANY(v_dummy_emp_ids)
           OR user_id = ANY(v_dummy_profile_ids);
    END IF;

    IF to_regclass('public.announcements') IS NOT NULL THEN
        DELETE FROM public.announcements
        WHERE id = ANY(v_seed_ann_ids);
    END IF;

    -- 1.2 Purge seed notifications
    IF to_regclass('public.notifications') IS NOT NULL THEN
        DELETE FROM public.notifications
        WHERE id IN (
            'a1000000-0000-4000-8000-000000000001'::UUID,
            'a1000000-0000-4000-8000-000000000002'::UUID,
            'a1000000-0000-4000-8000-000000000003'::UUID
        )
        OR recipient_id = ANY(v_dummy_profile_ids);
    END IF;

    -- 1.3 Purge seed employee_assignments (including cccccc01..03 from seed.sql)
    IF to_regclass('public.employee_assignments') IS NOT NULL THEN
        DELETE FROM public.employee_assignments
        WHERE id IN (
            'cccccc01-0000-0000-0000-000000000001'::UUID,
            'cccccc02-0000-0000-0000-000000000002'::UUID,
            'cccccc03-0000-0000-0000-000000000003'::UUID
        )
        OR employee_id = ANY(v_dummy_emp_ids)
        OR manager_id = ANY(v_dummy_emp_ids);
    END IF;

    -- 1.4 Purge seed documents, contracts & official letters (note: schema column is contract_no)
    IF to_regclass('public.official_letters') IS NOT NULL THEN
        DELETE FROM public.official_letters
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.employee_documents') IS NOT NULL THEN
        DELETE FROM public.employee_documents
        WHERE id IN (
            'eeeeee01-0000-0000-0000-000000000001'::UUID,
            'eeeeee02-0000-0000-0000-000000000002'::UUID,
            'eeeeee03-0000-0000-0000-000000000003'::UUID
        )
        OR employee_id = ANY(v_dummy_emp_ids)
        OR lower(COALESCE(file_name, '')) IN ('ktp_abdullah.pdf', 'ijazah_s1.pdf', 'syahadah_30juz.pdf');
    END IF;

    IF to_regclass('public.employment_contracts') IS NOT NULL THEN
        DELETE FROM public.employment_contracts
        WHERE employee_id = ANY(v_dummy_emp_ids)
           OR contract_no IN ('PKWT-IKH-2025-010', 'PKWT-IKH-2025-012');
    END IF;

    -- 1.5 Purge seed leave approvals, leave requests, leave balances, overrides, permissions, disciplinary, KPI
    IF to_regclass('public.approval_instances') IS NOT NULL AND to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.approval_instances
        WHERE entity_type IN ('leave_request', 'leave_requests')
          AND entity_id IN (
              SELECT id FROM public.leave_requests
              WHERE id IN (
                  'ffffff11-0000-0000-0000-000000000011'::UUID,
                  'ffffff12-0000-0000-0000-000000000012'::UUID
              )
              OR employee_id = ANY(v_dummy_emp_ids)
          );
    END IF;

    IF to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.leave_requests
        WHERE id IN (
            'ffffff11-0000-0000-0000-000000000011'::UUID,
            'ffffff12-0000-0000-0000-000000000012'::UUID
        )
        OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.leave_balances') IS NOT NULL THEN
        DELETE FROM public.leave_balances
        WHERE id = 'ffffff01-0000-0000-0000-000000000001'::UUID
           OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.employee_leave_quota_overrides') IS NOT NULL THEN
        DELETE FROM public.employee_leave_quota_overrides
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        DELETE FROM public.permission_requests
        WHERE employee_id = ANY(v_dummy_emp_ids)
           OR lower(COALESCE(employee_name, '')) IN (
               'ustadz abdullah halim, s.ag.',
               'ustadz muhammad ridwan, al-hafizh',
               'ustadz ahmad fauzi, m.pd.'
           );
    END IF;

    IF to_regclass('public.disciplinary_records') IS NOT NULL THEN
        DELETE FROM public.disciplinary_records
        WHERE employee_id = ANY(v_dummy_emp_ids)
           OR lower(COALESCE(document_name, '')) IN ('sp1-asrama-2026-09.pdf', 'sp2-keamanan-2026-08.pdf');
    END IF;

    IF to_regclass('public.employee_kpi_records') IS NOT NULL THEN
        DELETE FROM public.employee_kpi_records
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    -- 1.6 Purge seed sample paycheck (migration runs as postgres/service context -> permitted by trigger)
    IF to_regclass('public.paycheck_items') IS NOT NULL AND to_regclass('public.paychecks') IS NOT NULL THEN
        DELETE FROM public.paycheck_items
        WHERE paycheck_id IN (
            SELECT id FROM public.paychecks
            WHERE id = '77777701-0000-0000-0000-000000000001'::UUID
               OR paycheck_no = 'PAY-144710-IKH-012'
               OR employee_id = ANY(v_dummy_emp_ids)
        );
    END IF;

    IF to_regclass('public.paychecks') IS NOT NULL THEN
        DELETE FROM public.paychecks
        WHERE id = '77777701-0000-0000-0000-000000000001'::UUID
           OR paycheck_no = 'PAY-144710-IKH-012'
           OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.payroll_rows') IS NOT NULL THEN
        UPDATE public.payroll_rows
        SET matched_employee_id = NULL
        WHERE matched_employee_id = ANY(v_dummy_emp_ids);
    END IF;

    -- 1.7 Purge seed fingerprint mappings, schedules & attendance records for dummy employees
    IF to_regclass('public.fingerprint_employee_mappings') IS NOT NULL THEN
        DELETE FROM public.fingerprint_employee_mappings
        WHERE id = '88888801-0000-0000-0000-000000000001'::UUID
           OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.attendance_overrides') IS NOT NULL THEN
        DELETE FROM public.attendance_overrides
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.attendance_records') IS NOT NULL THEN
        DELETE FROM public.attendance_records
        WHERE id = '88888811-0000-0000-0000-000000000011'::UUID
           OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.schedule_assignments') IS NOT NULL THEN
        DELETE FROM public.schedule_assignments
        WHERE target_type = 'employee'
          AND target_id = ANY(v_dummy_emp_ids);
    END IF;

    -- 1.8 Purge seed performance objections & reviews (and orphan seed cycles/rubrics if unused)
    IF to_regclass('public.performance_objections') IS NOT NULL THEN
        DELETE FROM public.performance_objections
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.performance_reviews') IS NOT NULL THEN
        DELETE FROM public.performance_reviews
        WHERE id = '92000000-0000-0000-0000-000000000001'::UUID
           OR employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.performance_cycles') IS NOT NULL AND to_regclass('public.performance_reviews') IS NOT NULL THEN
        DELETE FROM public.performance_cycles c
        WHERE c.id IN ('90000000-0000-0000-0000-000000000001'::UUID)
          AND NOT EXISTS (SELECT 1 FROM public.performance_reviews r WHERE r.cycle_id = c.id);
    END IF;

    IF to_regclass('public.performance_rubrics') IS NOT NULL AND to_regclass('public.performance_reviews') IS NOT NULL THEN
        DELETE FROM public.performance_rubrics rb
        WHERE rb.id IN ('91000000-0000-0000-0000-000000000001'::UUID)
          AND NOT EXISTS (SELECT 1 FROM public.performance_reviews r WHERE r.rubric_id = rb.id);
    END IF;

    -- 1.9 Purge unused seed job postings
    IF to_regclass('public.job_postings') IS NOT NULL AND to_regclass('public.applications') IS NOT NULL THEN
        DELETE FROM public.job_postings j
        WHERE j.id IN (
            'c0000000-0000-0000-0000-000000000001'::UUID,
            'c0000000-0000-0000-0000-000000000002'::UUID,
            'c0000000-0000-0000-0000-000000000003'::UUID
        )
        AND NOT EXISTS (SELECT 1 FROM public.applications a WHERE a.job_id = j.id);
    END IF;

    -- 1.10 Clean references before deleting dummy employees & dummy profiles
    IF to_regclass('public.employee_history') IS NOT NULL THEN
        DELETE FROM public.employee_history WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.work_sops') IS NOT NULL THEN
        UPDATE public.work_sops
        SET target_employee_id = NULL
        WHERE target_employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.applications') IS NOT NULL THEN
        UPDATE public.applications
        SET converted_employee_id = NULL
        WHERE converted_employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF to_regclass('public.profiles') IS NOT NULL THEN
        UPDATE public.profiles
        SET employee_id = NULL
        WHERE employee_id = ANY(v_dummy_emp_ids);
    END IF;

    IF array_length(v_dummy_profile_ids, 1) > 0 THEN
        IF to_regclass('public.role_assignments') IS NOT NULL THEN
            DELETE FROM public.role_assignments WHERE profile_id = ANY(v_dummy_profile_ids);
        END IF;
        IF to_regclass('public.native_push_devices') IS NOT NULL THEN
            DELETE FROM public.native_push_devices WHERE profile_id = ANY(v_dummy_profile_ids);
        END IF;
        IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
            DELETE FROM public.push_subscriptions WHERE user_id = ANY(v_dummy_profile_ids);
        END IF;
        IF to_regclass('public.approver_delegations') IS NOT NULL THEN
            DELETE FROM public.approver_delegations
            WHERE delegator_id = ANY(v_dummy_profile_ids) OR delegate_id = ANY(v_dummy_profile_ids);
        END IF;
        IF to_regclass('public.approval_instance_steps') IS NOT NULL THEN
            UPDATE public.approval_instance_steps
            SET assigned_profile_id = NULL
            WHERE assigned_profile_id = ANY(v_dummy_profile_ids);
            UPDATE public.approval_instance_steps
            SET effective_approver_id = NULL
            WHERE effective_approver_id = ANY(v_dummy_profile_ids);
        END IF;
        IF to_regclass('public.audit_logs') IS NOT NULL THEN
            UPDATE public.audit_logs SET actor_id = NULL WHERE actor_id = ANY(v_dummy_profile_ids);
        END IF;

        IF to_regclass('public.attendance_overrides') IS NOT NULL AND to_regclass('public.performance_reviews') IS NOT NULL THEN
            DELETE FROM public.profiles p
            WHERE p.id = ANY(v_dummy_profile_ids)
              AND NOT EXISTS (
                  SELECT 1 FROM public.attendance_overrides ao WHERE ao.approved_by = p.id
              )
              AND NOT EXISTS (
                  SELECT 1 FROM public.performance_reviews pr WHERE pr.reviewer_id = p.id
              );
        ELSE
            DELETE FROM public.profiles p
            WHERE p.id = ANY(v_dummy_profile_ids);
        END IF;
    END IF;

    -- 1.11 Delete dummy employees themselves
    IF array_length(v_dummy_emp_ids, 1) > 0 THEN
        DELETE FROM public.employees WHERE id = ANY(v_dummy_emp_ids);
    END IF;

    -- 1.12 Record tombstones into app_master_configs so offline clients purge localStorage/IDB
    IF to_regclass('public.app_master_configs') IS NOT NULL THEN
        SELECT CASE
            WHEN jsonb_typeof(value) = 'array' THEN value
            ELSE '[]'::JSONB
        END
        INTO v_existing_tombstones
        FROM public.app_master_configs
        WHERE key = 'deleted_employee_tombstones'
        LIMIT 1;

        SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::JSONB)
        INTO v_existing_tombstones
        FROM (
            SELECT lower(trim(value #>> '{}')) AS elem
            FROM jsonb_array_elements(COALESCE(v_existing_tombstones, '[]'::JSONB))
            UNION
            SELECT lower(trim(value #>> '{}')) AS elem
            FROM jsonb_array_elements(v_extra_tombstones)
        ) t
        WHERE elem IS NOT NULL AND elem <> '';

        INSERT INTO public.app_master_configs (key, value, description, updated_at)
        VALUES (
            'deleted_employee_tombstones',
            v_existing_tombstones,
            'Tombstone ID/kode/email pegawai dummy & terhapus agar sinkron di PWA dan APK',
            now()
        )
        ON CONFLICT (key) DO UPDATE
        SET value = EXCLUDED.value,
            description = EXCLUDED.description,
            updated_at = now();
    END IF;
END;
$$;

-- ==============================================================================
-- 2. SECURE ADMIN RPC FOR EMPLOYEE DELETION (delete_employee_admin)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.delete_employee_admin(
    p_employee_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_uid UUID := auth.uid();
    v_caller_profile_id UUID;
    v_emp RECORD;
    v_has_final_paychecks BOOLEAN := FALSE;
BEGIN
    IF p_employee_id IS NULL THEN
        RAISE EXCEPTION 'ID pegawai wajib disertakan.';
    END IF;

    IF v_caller_uid IS NULL AND NOT public.is_service_or_postgres_context() THEN
        RAISE EXCEPTION 'Autentikasi diperlukan untuk menghapus data pegawai.';
    END IF;

    SELECT id, institution_id, employee_code, full_name, email
    INTO v_emp
    FROM public.employees
    WHERE id = p_employee_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'deleted', false,
            'reason', 'not_found'
        );
    END IF;

    IF NOT public.is_service_or_postgres_context() THEN
        IF NOT (
            public.is_super_admin()
            OR public.has_role('admin_hr', v_emp.institution_id)
        ) THEN
            RAISE EXCEPTION 'ACCESS_DENIED: Hanya Super Admin atau Admin HR cabang terkait yang berwenang menghapus data pegawai.';
        END IF;
    END IF;

    IF to_regclass('public.paychecks') IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.paychecks
            WHERE employee_id = p_employee_id
              AND status IN ('published', 'locked', 'reissued')
        )
        INTO v_has_final_paychecks;

        IF v_has_final_paychecks THEN
            RAISE EXCEPTION 'EMPLOYEE_HAS_FINAL_PAYCHECKS: Pegawai dengan riwayat slip gaji final tidak dapat dihapus permanen.';
        END IF;

        IF to_regclass('public.paycheck_items') IS NOT NULL THEN
            DELETE FROM public.paycheck_items
            WHERE paycheck_id IN (
                SELECT id FROM public.paychecks WHERE employee_id = p_employee_id
            );
        END IF;
        DELETE FROM public.paychecks WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.payroll_rows') IS NOT NULL THEN
        UPDATE public.payroll_rows
        SET matched_employee_id = NULL
        WHERE matched_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.official_letters') IS NOT NULL THEN
        DELETE FROM public.official_letters WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_assignments') IS NOT NULL THEN
        DELETE FROM public.employee_assignments
        WHERE employee_id = p_employee_id OR manager_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_history') IS NOT NULL THEN
        DELETE FROM public.employee_history WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_documents') IS NOT NULL THEN
        DELETE FROM public.employee_documents WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employment_contracts') IS NOT NULL THEN
        DELETE FROM public.employment_contracts WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.approval_instances') IS NOT NULL AND to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.approval_instances
        WHERE entity_type IN ('leave_request', 'leave_requests')
          AND entity_id IN (
              SELECT id FROM public.leave_requests WHERE employee_id = p_employee_id
          );
    END IF;

    IF to_regclass('public.leave_requests') IS NOT NULL THEN
        DELETE FROM public.leave_requests WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.leave_balances') IS NOT NULL THEN
        DELETE FROM public.leave_balances WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_leave_quota_overrides') IS NOT NULL THEN
        DELETE FROM public.employee_leave_quota_overrides WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        DELETE FROM public.permission_requests WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.disciplinary_records') IS NOT NULL THEN
        DELETE FROM public.disciplinary_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.employee_kpi_records') IS NOT NULL THEN
        DELETE FROM public.employee_kpi_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.work_sops') IS NOT NULL THEN
        UPDATE public.work_sops
        SET target_employee_id = NULL
        WHERE target_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.performance_objections') IS NOT NULL THEN
        DELETE FROM public.performance_objections WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.performance_reviews') IS NOT NULL THEN
        DELETE FROM public.performance_reviews WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.fingerprint_employee_mappings') IS NOT NULL THEN
        DELETE FROM public.fingerprint_employee_mappings WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.attendance_overrides') IS NOT NULL THEN
        DELETE FROM public.attendance_overrides WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.attendance_records') IS NOT NULL THEN
        DELETE FROM public.attendance_records WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.schedule_assignments') IS NOT NULL THEN
        DELETE FROM public.schedule_assignments
        WHERE target_type = 'employee' AND target_id = p_employee_id;
    END IF;

    IF to_regclass('public.announcement_read_receipts') IS NOT NULL THEN
        UPDATE public.announcement_read_receipts
        SET employee_id = NULL
        WHERE employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.applications') IS NOT NULL THEN
        UPDATE public.applications
        SET converted_employee_id = NULL
        WHERE converted_employee_id = p_employee_id;
    END IF;

    IF to_regclass('public.profiles') IS NOT NULL THEN
        UPDATE public.profiles
        SET employee_id = NULL
        WHERE employee_id = p_employee_id;

        IF v_caller_uid IS NOT NULL THEN
            SELECT id INTO v_caller_profile_id
            FROM public.profiles
            WHERE auth_user_id = v_caller_uid
            LIMIT 1;
        END IF;
    END IF;

    DELETE FROM public.employees WHERE id = p_employee_id;

    IF to_regclass('public.audit_logs') IS NOT NULL THEN
        INSERT INTO public.audit_logs (
            actor_id,
            action,
            entity_type,
            entity_id,
            before_json,
            reason
        ) VALUES (
            v_caller_profile_id,
            'employee.deleted',
            'employees',
            p_employee_id,
            jsonb_build_object(
                'employee_code', v_emp.employee_code,
                'full_name', v_emp.full_name,
                'email', v_emp.email
            ),
            COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Dihapus melalui Admin Data Pegawai')
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'deleted', true,
        'employee_id', p_employee_id,
        'employee_code', v_emp.employee_code
    );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_employee_admin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_employee_admin(UUID, TEXT) TO authenticated, service_role;
