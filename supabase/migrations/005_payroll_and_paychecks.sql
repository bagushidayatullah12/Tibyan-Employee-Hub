-- Migration: 005_payroll_and_paychecks.sql
-- Description: Hijri payroll periods, staging import, payroll rows, paychecks, items, lock/cancel/reissue, RLS, and audit triggers

-- 1. PAYROLL PERIODS (Berbasis bulan Hijriah)
CREATE TABLE IF NOT EXISTS public.payroll_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    hijri_month INTEGER NOT NULL CHECK (hijri_month BETWEEN 1 AND 12),
    hijri_month_name TEXT NOT NULL,
    hijri_year INTEGER NOT NULL CHECK (hijri_year >= 1400),
    period_code TEXT NOT NULL, -- e.g. "1447-10-IKH"
    gregorian_start DATE NOT NULL,
    gregorian_end DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'processing', 'published', 'locked', 'closed')),
    published_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_period_code UNIQUE (institution_id, period_code),
    CONSTRAINT chk_period_dates CHECK (gregorian_end >= gregorian_start)
);

-- Ensure foundational institutions exist for foreign key integrity
INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Ponpes At Tibyan Ikhwan', 'ikhwan', 'ikhwan', 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan', '+62 812-1111-2222', 'ikhwan@tibyan.sch.id', true),
    ('22222222-2222-2222-2222-222222222222', 'Ponpes At Tibyan Akhwat', 'akhwat', 'akhwat', 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan', '+62 812-3333-4444', 'akhwat@tibyan.sch.id', true)
ON CONFLICT (id) DO NOTHING;

-- Seed initial Hijri period for Ikhwan and Akhwat (Syawwal 1447 H)
INSERT INTO public.payroll_periods (id, institution_id, hijri_month, hijri_month_name, hijri_year, period_code, gregorian_start, gregorian_end, status)
VALUES
    ('70000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 10, 'Syawwal', 1447, '1447-10-IKH', '2026-04-01', '2026-04-30', 'published'),
    ('70000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 10, 'Syawwal', 1447, '1447-10-AKH', '2026-04-01', '2026-04-30', 'published'),
    ('70000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 11, 'Dzulqa''dah', 1447, '1447-11-IKH', '2026-05-01', '2026-05-30', 'open'),
    ('70000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 11, 'Dzulqa''dah', 1447, '1447-11-AKH', '2026-05-01', '2026-05-30', 'open')
ON CONFLICT (institution_id, period_code) DO NOTHING;

-- 2. PAYROLL IMPORTS (Staging import file metadata & summary)
CREATE TABLE IF NOT EXISTS public.payroll_imports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_id UUID NOT NULL REFERENCES public.payroll_periods(id) ON DELETE RESTRICT,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    file_path TEXT,
    file_name TEXT NOT NULL,
    file_hash TEXT,
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    total_gross NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_net NUMERIC(15, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'staged' CHECK (status IN ('staged', 'validated', 'published', 'failed', 'cancelled')),
    summary_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. PAYROLL ROWS (Staging raw row parsing, matching, and validation)
CREATE TABLE IF NOT EXISTS public.payroll_rows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_id UUID NOT NULL REFERENCES public.payroll_imports(id) ON DELETE CASCADE,
    row_number INTEGER NOT NULL,
    source_code TEXT, -- NIP / Code from spreadsheet
    source_name TEXT NOT NULL, -- Name from spreadsheet
    matched_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    match_status TEXT NOT NULL DEFAULT 'matched' CHECK (match_status IN ('matched', 'manual_resolution_needed', 'unmatched')),
    earnings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    deductions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    gross NUMERIC(15, 2) NOT NULL DEFAULT 0,
    deductions NUMERIC(15, 2) NOT NULL DEFAULT 0,
    net NUMERIC(15, 2) NOT NULL DEFAULT 0,
    has_errors BOOLEAN NOT NULL DEFAULT false,
    errors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_import_row UNIQUE (import_id, row_number)
);

-- 4. PAYCHECKS (Slip gaji resmi diterbitkan per pegawai)
CREATE TABLE IF NOT EXISTS public.paychecks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    period_id UUID NOT NULL REFERENCES public.payroll_periods(id) ON DELETE RESTRICT,
    import_id UUID REFERENCES public.payroll_imports(id) ON DELETE SET NULL,
    paycheck_no TEXT NOT NULL UNIQUE,
    gross NUMERIC(15, 2) NOT NULL CHECK (gross >= 0),
    deductions NUMERIC(15, 2) NOT NULL CHECK (deductions >= 0),
    net NUMERIC(15, 2) NOT NULL CHECK (net >= 0),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'locked', 'cancelled', 'reissued')),
    reissue_of_id UUID REFERENCES public.paychecks(id) ON DELETE SET NULL,
    cancel_reason TEXT,
    cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_at TIMESTAMPTZ,
    verification_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. PAYCHECK ITEMS (Itemized breakdown pendapatan dan potongan)
CREATE TABLE IF NOT EXISTS public.paycheck_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    paycheck_id UUID NOT NULL REFERENCES public.paychecks(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN (
        'basic_salary', 'allowance_structural', 'allowance_attendance',
        'allowance_family', 'honor_teaching', 'bonus_performance',
        'deduction_tax', 'deduction_bpjs', 'deduction_absence',
        'deduction_loan', 'deduction_social', 'deduction_other'
    )),
    direction TEXT NOT NULL CHECK (direction IN ('earning', 'deduction')),
    code TEXT NOT NULL,
    label TEXT NOT NULL,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount >= 0),
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. INDEXES FOR PERFORMANCE & SEARCH
CREATE INDEX IF NOT EXISTS idx_periods_institution ON public.payroll_periods(institution_id, hijri_year, hijri_month);
CREATE INDEX IF NOT EXISTS idx_payroll_imports_period ON public.payroll_imports(period_id);
CREATE INDEX IF NOT EXISTS idx_payroll_imports_status ON public.payroll_imports(status);
CREATE INDEX IF NOT EXISTS idx_payroll_rows_import ON public.payroll_rows(import_id);
CREATE INDEX IF NOT EXISTS idx_payroll_rows_match ON public.payroll_rows(match_status);
CREATE INDEX IF NOT EXISTS idx_paychecks_employee ON public.paychecks(employee_id);
CREATE INDEX IF NOT EXISTS idx_paychecks_period ON public.paychecks(period_id);
CREATE INDEX IF NOT EXISTS idx_paychecks_institution ON public.paychecks(institution_id);
CREATE INDEX IF NOT EXISTS idx_paychecks_status ON public.paychecks(status);
CREATE INDEX IF NOT EXISTS idx_paychecks_no ON public.paychecks(paycheck_no);
CREATE INDEX IF NOT EXISTS idx_paycheck_items_paycheck ON public.paycheck_items(paycheck_id);

-- 7. AUDIT TRIGGER FOR PAYROLL ACTIONS (Publish, Lock, Cancel, Reissue)
CREATE OR REPLACE FUNCTION public.log_paycheck_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID;
    v_action TEXT;
    v_reason TEXT;
BEGIN
    v_actor_id := public.current_profile_id();

    IF TG_OP = 'INSERT' THEN
        v_action := 'PAYCHECK_PUBLISH';
        v_reason := 'Penerbitan slip gaji nomor ' || NEW.paycheck_no || ' sebesar Rp ' || NEW.net;
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'paychecks', NEW.id, NULL, to_jsonb(NEW), v_reason);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status != NEW.status THEN
            IF NEW.status = 'locked' THEN
                v_action := 'PAYCHECK_LOCK';
                v_reason := 'Slip gaji dikunci permanen (snapshot final)';
            ELSIF NEW.status = 'cancelled' THEN
                v_action := 'PAYCHECK_CANCEL';
                v_reason := COALESCE(NEW.cancel_reason, 'Pembatalan slip gaji oleh Admin Payroll');
            ELSIF NEW.status = 'reissued' THEN
                v_action := 'PAYCHECK_REISSUE';
                v_reason := 'Slip gaji diterbitkan ulang (reissue)';
            ELSE
                v_action := 'PAYCHECK_STATUS_CHANGE';
                v_reason := 'Perubahan status slip gaji dari ' || OLD.status || ' ke ' || NEW.status;
            END IF;
        ELSE
            v_action := 'PAYCHECK_UPDATE';
            v_reason := 'Pembaruan data slip gaji nomor ' || NEW.paycheck_no;
        END IF;

        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'paychecks', NEW.id, to_jsonb(OLD), to_jsonb(NEW), v_reason);
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_paycheck ON public.paychecks;
CREATE TRIGGER trg_audit_paycheck
    AFTER INSERT OR UPDATE ON public.paychecks
    FOR EACH ROW EXECUTE FUNCTION public.log_paycheck_audit();

-- 8. ROW LEVEL SECURITY (RLS) POLICIES

-- 8.1 PAYROLL PERIODS
ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "periods_select" ON public.payroll_periods FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "periods_modify" ON public.payroll_periods FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    );

-- 8.2 PAYROLL IMPORTS & ROWS (Staging access restricted to Admin Payroll & Super Admin)
ALTER TABLE public.payroll_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "imports_select" ON public.payroll_imports FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_payroll', institution_id)
                OR public.has_role('admin_hr', institution_id)
            )
        )
    );

CREATE POLICY "imports_modify" ON public.payroll_imports FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    );

ALTER TABLE public.payroll_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rows_select" ON public.payroll_rows FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.payroll_imports i
            WHERE i.id = payroll_rows.import_id
              AND (
                  public.has_role('admin_payroll', i.institution_id)
                  OR public.has_role('admin_hr', i.institution_id)
              )
        )
    );

CREATE POLICY "rows_modify" ON public.payroll_rows FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.payroll_imports i
            WHERE i.id = payroll_rows.import_id
              AND public.has_role('admin_payroll', i.institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.payroll_imports i
            WHERE i.id = payroll_rows.import_id
              AND public.has_role('admin_payroll', i.institution_id)
        )
    );

-- 8.3 PAYCHECKS (Strict Access Control)
ALTER TABLE public.paychecks ENABLE ROW LEVEL SECURITY;

-- SELECT:
-- - Pegawai: ONLY own paychecks (status != 'draft')
-- - Admin Payroll: all paychecks in institution
-- - Admin HR / Mudir: read-only in institution
-- - Super Admin: all
CREATE POLICY "paychecks_select" ON public.paychecks FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('published', 'locked', 'reissued')
        )
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_payroll', institution_id)
                OR public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('pembina_yayasan')
            )
        )
    );

-- INSERT / UPDATE:
-- - Only Super Admin and Admin Payroll in the branch
CREATE POLICY "paychecks_modify" ON public.paychecks FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_payroll', institution_id)
        )
    );

-- 8.4 PAYCHECK ITEMS
ALTER TABLE public.paycheck_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "items_select" ON public.paycheck_items FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.paychecks p
            WHERE p.id = paycheck_items.paycheck_id
              AND (
                  (p.employee_id = public.current_employee_id() AND p.status IN ('published', 'locked', 'reissued'))
                  OR (
                      p.institution_id IN (SELECT public.current_user_institution_ids())
                      AND (
                          public.has_role('admin_payroll', p.institution_id)
                          OR public.has_role('admin_hr', p.institution_id)
                          OR public.has_role('kepala_cabang', p.institution_id)
                      )
                  )
              )
        )
    );

CREATE POLICY "items_modify" ON public.paycheck_items FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.paychecks p
            WHERE p.id = paycheck_items.paycheck_id
              AND p.institution_id IN (SELECT public.current_user_institution_ids())
              AND public.has_role('admin_payroll', p.institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.paychecks p
            WHERE p.id = paycheck_items.paycheck_id
              AND p.institution_id IN (SELECT public.current_user_institution_ids())
              AND public.has_role('admin_payroll', p.institution_id)
        )
    );
