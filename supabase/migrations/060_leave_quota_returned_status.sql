-- ==============================================================================
-- TIBYAN EMPLOYEE HUB — LEAVE QUOTA RETURNED STATUS & ANTI-DOUBLE-REFUND RPC
-- Migration: 060_leave_quota_returned_status.sql
-- Purpose:
--   1. Extends public.leave_requests.status CHECK constraint to allow 'returned'
--      so approved leave requests whose quota is refunded by Admin HR / Super Admin
--      transition cleanly from 'approved' -> 'returned' ("Dikembalikan").
--   2. Adds audit metadata columns (returned_at, returned_reason, returned_days,
--      returned_by, returned_by_name) on public.leave_requests and
--      returned_request_ids on public.employee_leave_quota_overrides.
--   3. Provides SECURITY DEFINER RPC public.return_approved_leave_request_quota
--      enforcing strict Admin HR / Super Admin authorization, idempotent
--      anti-double-refund guard, accurate leave_balances.used decrement, and
--      append-only audit_logs recording.
-- ==============================================================================

-- 1. Update status CHECK constraint & add return metadata columns on public.leave_requests
DO $$
DECLARE
    v_constraint_name TEXT;
BEGIN
    IF to_regclass('public.leave_requests') IS NOT NULL THEN
        FOR v_constraint_name IN
            SELECT con.conname
            FROM pg_constraint con
            JOIN pg_class rel ON rel.oid = con.conrelid
            JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
            WHERE nsp.nspname = 'public'
              AND rel.relname = 'leave_requests'
              AND con.contype = 'c'
              AND pg_get_constraintdef(con.oid) ILIKE '%status%'
        LOOP
            EXECUTE format(
                'ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS %I',
                v_constraint_name
            );
        END LOOP;

        ALTER TABLE public.leave_requests
            ADD CONSTRAINT chk_leave_requests_status_valid
            CHECK (status IN ('submitted', 'in_review', 'approved', 'rejected', 'cancelled', 'returned'));

        ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS returned_at TIMESTAMPTZ;
        ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS returned_reason TEXT;
        ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS returned_days INTEGER;
        ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS returned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
        ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS returned_by_name TEXT;
    END IF;
END;
$$;

-- 2. Add returned_request_ids reference array on public.employee_leave_quota_overrides
DO $$
BEGIN
    IF to_regclass('public.employee_leave_quota_overrides') IS NOT NULL THEN
        ALTER TABLE public.employee_leave_quota_overrides
            ADD COLUMN IF NOT EXISTS returned_request_ids TEXT[] NOT NULL DEFAULT '{}';
    END IF;
END;
$$;

-- 3. Backfill any pre-migration [QUOTA_RETURNED|...] rows cleanly to native status = 'returned'
UPDATE public.leave_requests
SET
    status = 'returned',
    returned_at = COALESCE(returned_at, cancelled_at, updated_at, now()),
    returned_reason = COALESCE(
        returned_reason,
        NULLIF(TRIM(REGEXP_REPLACE(COALESCE(cancelled_reason, ''), '^\[QUOTA_RETURNED[^\]]*\]\s*', '')), '')
    ),
    returned_days = COALESCE(returned_days, duration_days)
WHERE status = 'approved'
  AND cancelled_reason LIKE '[QUOTA_RETURNED%';

-- 4. Atomic SECURITY DEFINER RPC for returning final-approved leave request quota (anti-double-refund)
CREATE OR REPLACE FUNCTION public.return_approved_leave_request_quota(
    p_request_id UUID,
    p_returned_days INTEGER DEFAULT NULL,
    p_reason TEXT DEFAULT 'Pengembalian jatah cuti oleh Admin HR'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_profile_id UUID := public.current_profile_id();
    v_actor_name TEXT;
    v_req RECORD;
    v_refund_days INTEGER;
    v_clean_reason TEXT;
    v_year INTEGER;
    v_now TIMESTAMPTZ := now();
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk mengembalikan jatah cuti.';
    END IF;

    IF NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Admin HR atau Super Admin yang berhak mengembalikan jatah cuti.';
    END IF;

    SELECT * INTO v_req
    FROM public.leave_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Pengajuan cuti tidak ditemukan.';
    END IF;

    IF v_req.status = 'returned' OR COALESCE(v_req.cancelled_reason, '') LIKE '[QUOTA_RETURNED%' THEN
        RAISE EXCEPTION 'ALREADY_RETURNED: Jatah cuti untuk pengajuan ini sudah pernah dikembalikan sebelumnya.';
    END IF;

    IF v_req.status <> 'approved' THEN
        RAISE EXCEPTION 'INVALID_STATUS: Hanya pengajuan cuti berstatus Disetujui yang dapat dikembalikan jatahnya.';
    END IF;

    v_refund_days := COALESCE(p_returned_days, v_req.duration_days);
    v_refund_days := GREATEST(1, LEAST(v_req.duration_days, v_refund_days));
    v_clean_reason := COALESCE(NULLIF(TRIM(p_reason), ''), 'Pengembalian jatah cuti oleh Admin HR');
    v_year := EXTRACT(YEAR FROM v_req.start_date)::INTEGER;

    SELECT full_name INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_profile_id
    LIMIT 1;

    UPDATE public.leave_requests
    SET
        status = 'returned',
        returned_at = v_now,
        returned_reason = v_clean_reason,
        returned_days = v_refund_days,
        returned_by = v_actor_profile_id,
        returned_by_name = COALESCE(v_actor_name, 'Admin HR'),
        updated_at = v_now
    WHERE id = p_request_id;

    -- Decrement leave_balances.used safely for the exact leave_type (never below 0)
    UPDATE public.leave_balances
    SET
        used = GREATEST(0, used - v_refund_days),
        updated_at = v_now
    WHERE employee_id = v_req.employee_id
      AND leave_type_id = v_req.leave_type_id
      AND year = v_year;

    -- Record append-only audit trail
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        entity_type,
        entity_id,
        reason,
        before_json,
        after_json
    ) VALUES (
        v_actor_profile_id,
        'LEAVE_QUOTA_RETURNED',
        'leave_requests',
        p_request_id::TEXT,
        v_clean_reason,
        jsonb_build_object(
            'status', v_req.status,
            'duration_days', v_req.duration_days,
            'employee_id', v_req.employee_id
        ),
        jsonb_build_object(
            'status', 'returned',
            'returned_days', v_refund_days,
            'returned_at', v_now,
            'returned_by_name', COALESCE(v_actor_name, 'Admin HR'),
            'employee_id', v_req.employee_id
        )
    );

    RETURN jsonb_build_object(
        'ok', true,
        'request_id', p_request_id,
        'status', 'returned',
        'returned_days', v_refund_days,
        'returned_at', v_now,
        'returned_by_name', COALESCE(v_actor_name, 'Admin HR')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.return_approved_leave_request_quota(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.return_approved_leave_request_quota(UUID, INTEGER, TEXT) TO authenticated, service_role;
