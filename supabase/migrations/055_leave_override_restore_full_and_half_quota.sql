-- ==============================================================================
-- Migration: 055_leave_override_restore_full_and_half_quota.sql
-- Description:
--   Allows Admin HR / Super Admin to persist both positive (pre-system manual usage)
--   and negative (restoration/refund of full or half system-approved leave)
--   used_leave_adjustment values in public.employee_leave_quota_overrides.
-- ==============================================================================

DO $$
DECLARE
    v_constraint_name TEXT;
BEGIN
    IF to_regclass('public.employee_leave_quota_overrides') IS NOT NULL THEN
        FOR v_constraint_name IN
            SELECT con.conname
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
            JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
            WHERE nsp.nspname = 'public'
              AND rel.relname = 'employee_leave_quota_overrides'
              AND con.contype = 'c'
              AND pg_get_constraintdef(con.oid) ILIKE '%used_leave_adjustment%'
        LOOP
            EXECUTE format(
                'ALTER TABLE public.employee_leave_quota_overrides DROP CONSTRAINT IF EXISTS %I',
                v_constraint_name
            );
        END LOOP;

        ALTER TABLE public.employee_leave_quota_overrides
            ADD CONSTRAINT chk_emp_leave_override_used_adj_range
            CHECK (used_leave_adjustment >= -90 AND used_leave_adjustment <= 90);
    END IF;
END;
$$;
