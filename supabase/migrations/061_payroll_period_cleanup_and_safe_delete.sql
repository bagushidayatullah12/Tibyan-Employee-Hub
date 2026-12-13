-- ==============================================================================
-- Migration: 061_payroll_period_cleanup_and_safe_delete.sql
-- Description:
--   1. Fixes critical BEFORE DELETE trigger bug in `trg_enforce_payroll_lock_immutability()`
--      from Migration 039 where `RETURN NEW;` (NULL on DELETE) silently aborted every
--      authenticated DELETE on `payroll_periods` (even for `open` draft periods).
--   2. Refines `payroll_periods` deletion protection:
--      - Strictly forbids deleting `locked`/`closed` periods or ANY period that already
--        has issued `paychecks`.
--      - Allows authorized Super Admin / branch Admin Payroll to safely delete empty
--        periods (0 paychecks, including mistakenly created drafts or empty seeded periods).
--   3. Safely purges the 4 residual dummy seed periods from Migration 005
--      (`70000000-0000-0000-0000-000000000001..0004`) ONLY IF they have ZERO paychecks.
--   4. Adds SECURITY DEFINER RPC `public.delete_payroll_period(p_period_id, p_reason)`
--      with strict role/scope checks, unpublished staging cleanup, and append-only audit log.
-- Idempotent: safe to run repeatedly via `npx supabase db push --remote` or SQL Editor.
-- ==============================================================================

-- 1. FIX `trg_enforce_payroll_lock_immutability()` (Proper RETURN OLD on DELETE + Paycheck-aware guard)
CREATE OR REPLACE FUNCTION public.trg_enforce_payroll_lock_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old_frozen JSONB;
    v_new_frozen JSONB;
    v_has_paychecks BOOLEAN := FALSE;
BEGIN
    IF public.is_service_or_postgres_context() THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'paychecks' THEN
        IF TG_OP = 'DELETE' AND OLD.status IN ('locked', 'published', 'reissued') THEN
            RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Slip gaji final/terkunci tidak dapat dihapus.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status = 'locked' THEN
            IF NEW.status NOT IN ('locked', 'cancelled') THEN
                RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Slip gaji terkunci hanya dapat dibatalkan via cancel/reissue.';
            END IF;

            v_old_frozen := to_jsonb(OLD) - ARRAY['status', 'updated_at', 'cancelled_at', 'cancel_reason'];
            v_new_frozen := to_jsonb(NEW) - ARRAY['status', 'updated_at', 'cancelled_at', 'cancel_reason'];

            IF v_old_frozen IS DISTINCT FROM v_new_frozen THEN
                RAISE EXCEPTION 'PAYROLL_LOCKED_IMMUTABLE: Komponen angka & identitas slip gaji terkunci tidak dapat diubah.';
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'payroll_periods' THEN
        IF TG_OP = 'DELETE' THEN
            IF OLD.status IN ('locked', 'closed') THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Periode penggajian yang sudah dikunci/ditutup tidak dapat dihapus.';
            END IF;

            SELECT EXISTS (
                SELECT 1
                FROM public.paychecks pc
                WHERE pc.period_id = OLD.id
            ) INTO v_has_paychecks;

            IF v_has_paychecks THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_HAS_PAYCHECKS: Periode yang sudah memiliki slip gaji tidak dapat dihapus.';
            END IF;

            RETURN OLD;
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status IN ('locked', 'closed') THEN
            IF NEW.status NOT IN ('locked', 'closed') THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Periode penggajian yang sudah terkunci tidak dapat dibuka kembali.';
            END IF;

            v_old_frozen := to_jsonb(OLD) - ARRAY['status', 'updated_at', 'closed_at'];
            v_new_frozen := to_jsonb(NEW) - ARRAY['status', 'updated_at', 'closed_at'];

            IF v_old_frozen IS DISTINCT FROM v_new_frozen THEN
                RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Metadata periode penggajian terkunci tidak dapat diubah.';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_paychecks_lock_immutability ON public.paychecks;
CREATE TRIGGER trg_paychecks_lock_immutability
    BEFORE UPDATE OR DELETE ON public.paychecks
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_payroll_lock_immutability();

DROP TRIGGER IF EXISTS trg_payroll_periods_lock_immutability ON public.payroll_periods;
CREATE TRIGGER trg_payroll_periods_lock_immutability
    BEFORE UPDATE OR DELETE ON public.payroll_periods
    FOR EACH ROW EXECUTE FUNCTION public.trg_enforce_payroll_lock_immutability();

-- 2. SAFELY PURGE RESIDUAL EMPTY SEED PERIODS FROM MIGRATION 005
-- Only removes the 4 synthetic seed rows when ZERO real paychecks exist for them.
DO $$
DECLARE
    v_seed_period_ids UUID[] := ARRAY[
        '70000000-0000-0000-0000-000000000001'::UUID,
        '70000000-0000-0000-0000-000000000002'::UUID,
        '70000000-0000-0000-0000-000000000003'::UUID,
        '70000000-0000-0000-0000-000000000004'::UUID
    ];
    v_empty_seed_ids UUID[] := ARRAY[]::UUID[];
BEGIN
    IF to_regclass('public.payroll_periods') IS NOT NULL AND to_regclass('public.paychecks') IS NOT NULL THEN
        SELECT COALESCE(array_agg(pp.id), ARRAY[]::UUID[])
        INTO v_empty_seed_ids
        FROM public.payroll_periods pp
        WHERE pp.id = ANY(v_seed_period_ids)
          AND NOT EXISTS (
              SELECT 1 FROM public.paychecks pc WHERE pc.period_id = pp.id
          );

        IF array_length(v_empty_seed_ids, 1) > 0 THEN
            IF to_regclass('public.payroll_imports') IS NOT NULL THEN
                DELETE FROM public.payroll_imports
                WHERE period_id = ANY(v_empty_seed_ids)
                  AND status <> 'published';
            END IF;

            DELETE FROM public.payroll_periods
            WHERE id = ANY(v_empty_seed_ids)
              AND NOT EXISTS (
                  SELECT 1 FROM public.payroll_imports pi WHERE pi.period_id = payroll_periods.id
              );
        END IF;
    END IF;
END;
$$;

-- 3. SECURE RPC FOR DELETING EMPTY PAYROLL PERIODS WITH FULL STAGING CLEANUP & AUDIT LOG
CREATE OR REPLACE FUNCTION public.delete_payroll_period(
    p_period_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_uid UUID := auth.uid();
    v_actor_profile_id UUID;
    v_period RECORD;
    v_paycheck_count INTEGER := 0;
BEGIN
    IF p_period_id IS NULL THEN
        RAISE EXCEPTION 'ID periode payroll wajib diisi.';
    END IF;

    IF v_caller_uid IS NULL AND NOT public.is_service_or_postgres_context() THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi diperlukan untuk menghapus periode payroll.';
    END IF;

    SELECT *
    INTO v_period
    FROM public.payroll_periods
    WHERE id = p_period_id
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
            OR public.has_role('admin_payroll', v_period.institution_id)
        ) THEN
            RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin Payroll cabang terkait yang berwenang menghapus periode penggajian.';
        END IF;
    END IF;

    IF v_period.status IN ('locked', 'closed') THEN
        RAISE EXCEPTION 'PAYROLL_PERIOD_LOCKED: Periode penggajian yang sudah dikunci tidak dapat dihapus.';
    END IF;

    SELECT COUNT(*)
    INTO v_paycheck_count
    FROM public.paychecks
    WHERE period_id = p_period_id;

    IF v_paycheck_count > 0 THEN
        RAISE EXCEPTION 'PAYROLL_PERIOD_HAS_PAYCHECKS: Periode ini sudah memiliki % slip gaji sehingga tidak dapat dihapus.', v_paycheck_count;
    END IF;

    -- Remove unpublished staging imports (cascades payroll_rows) before deleting period
    DELETE FROM public.payroll_imports
    WHERE period_id = p_period_id;

    DELETE FROM public.payroll_periods
    WHERE id = p_period_id;

    v_actor_profile_id := public.current_profile_id();

    IF to_regclass('public.audit_logs') IS NOT NULL THEN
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
            v_actor_profile_id,
            'PAYROLL_PERIOD_DELETE',
            'payroll_periods',
            p_period_id,
            to_jsonb(v_period),
            NULL,
            COALESCE(
                NULLIF(trim(COALESCE(p_reason, '')), ''),
                'Penghapusan periode penggajian kosong (' || v_period.hijri_month_name || ' ' || v_period.hijri_year || ' H)'
            )
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'deleted', true,
        'period_id', p_period_id,
        'period_code', v_period.period_code
    );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_payroll_period(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_payroll_period(UUID, TEXT) TO authenticated, service_role;
