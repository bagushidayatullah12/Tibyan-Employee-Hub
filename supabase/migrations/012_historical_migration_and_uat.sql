-- supabase/migrations/012_historical_migration_and_uat.sql
-- Migration schema for Historical Data Migration (7-8 years), Staging, Reconciliation, and UAT Sign-off

-- Ensure foundational institutions exist for foreign key integrity
INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Ponpes At Tibyan Ikhwan', 'ikhwan', 'ikhwan', 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan', '+62 812-1111-2222', 'ikhwan@tibyan.sch.id', true),
    ('22222222-2222-2222-2222-222222222222', 'Ponpes At Tibyan Akhwat', 'akhwat', 'akhwat', 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan', '+62 812-3333-4444', 'akhwat@tibyan.sch.id', true)
ON CONFLICT (id) DO NOTHING;

-- 1. Source Archives (Immutable raw archive files with cryptographic checksum)
CREATE TABLE IF NOT EXISTS public.migration_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    checksum_sha256 TEXT NOT NULL,
    domain_type TEXT NOT NULL, -- 'employees', 'organizations', 'positions', 'units', 'contracts', 'leave_balances', 'payrolls', 'fingerprint_mappings', 'attendance', 'leave_history', 'performance', 'document_metadata'
    target_institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    storage_path TEXT NOT NULL,
    uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    is_masked BOOLEAN NOT NULL DEFAULT true,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. Migration Batches
CREATE TABLE IF NOT EXISTS public.migration_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID REFERENCES public.migration_sources(id) ON DELETE CASCADE,
    domain_type TEXT NOT NULL,
    batch_number TEXT NOT NULL UNIQUE,
    is_dry_run BOOLEAN NOT NULL DEFAULT true,
    status TEXT NOT NULL DEFAULT 'staged', -- 'staged', 'validating', 'validated_with_errors', 'ready_for_import', 'imported', 'reconciled', 'failed'
    total_rows INT NOT NULL DEFAULT 0,
    valid_rows INT NOT NULL DEFAULT 0,
    error_rows INT NOT NULL DEFAULT 0,
    unresolved_rows INT NOT NULL DEFAULT 0,
    executed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    executed_at TIMESTAMPTZ,
    reconciled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Migration Staging Rows
CREATE TABLE IF NOT EXISTS public.migration_staging_rows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES public.migration_batches(id) ON DELETE CASCADE,
    row_number INT NOT NULL,
    legacy_id TEXT,
    employee_code TEXT,
    raw_payload JSONB NOT NULL,
    normalized_payload JSONB,
    validation_status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'valid', 'error', 'unresolved'
    error_messages TEXT[] DEFAULT ARRAY[]::TEXT[],
    warning_messages TEXT[] DEFAULT ARRAY[]::TEXT[],
    is_duplicate BOOLEAN NOT NULL DEFAULT false,
    canonical_entity_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. Discrepancy & Reconciliation Reports
CREATE TABLE IF NOT EXISTS public.migration_discrepancies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES public.migration_batches(id) ON DELETE CASCADE,
    metric_name TEXT NOT NULL, -- e.g. 'total_employees', 'total_gross_payroll', 'active_contracts', 'total_leave_balance'
    source_expected_value NUMERIC NOT NULL,
    canonical_actual_value NUMERIC NOT NULL,
    variance NUMERIC NOT NULL,
    variance_percentage NUMERIC NOT NULL DEFAULT 0.0,
    status TEXT NOT NULL DEFAULT 'open', -- 'open', 'investigating', 'resolved', 'accepted_with_note'
    resolution_note TEXT,
    resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. UAT Checklists & Sign-Offs
CREATE TABLE IF NOT EXISTS public.uat_checklists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_target TEXT NOT NULL, -- 'hr', 'payroll', 'division_head', 'employee', 'foundation_board', 'branch_technician'
    scenario_code TEXT NOT NULL,
    scenario_title TEXT NOT NULL,
    test_steps TEXT NOT NULL,
    expected_result TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'untested', -- 'untested', 'passed', 'failed', 'blocked', 'skipped'
    severity TEXT NOT NULL DEFAULT 'medium', -- 'critical', 'high', 'medium', 'low'
    tester_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    tester_name TEXT,
    notes TEXT,
    tested_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.uat_signoffs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_target TEXT NOT NULL UNIQUE,
    signer_name TEXT NOT NULL,
    signer_title TEXT NOT NULL,
    institution_name TEXT NOT NULL DEFAULT 'Yayasan Ponpes At Tibyan',
    overall_status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved_clean', 'approved_with_notes', 'rejected'
    notes TEXT,
    signed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Indexes for high-volume historical lookups
CREATE INDEX IF NOT EXISTS idx_migration_sources_domain ON public.migration_sources(domain_type);
CREATE INDEX IF NOT EXISTS idx_migration_batches_status ON public.migration_batches(status);
CREATE INDEX IF NOT EXISTS idx_staging_rows_batch_status ON public.migration_staging_rows(batch_id, validation_status);
CREATE INDEX IF NOT EXISTS idx_staging_rows_emp_code ON public.migration_staging_rows(employee_code);
CREATE INDEX IF NOT EXISTS idx_uat_checklists_role ON public.uat_checklists(role_target);

-- Enable RLS
ALTER TABLE public.migration_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_staging_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.migration_discrepancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uat_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uat_signoffs ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Restricted to Super Admin & Admin HR
CREATE POLICY "Admin full access to migration sources"
    ON public.migration_sources
    FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

CREATE POLICY "Admin full access to migration batches"
    ON public.migration_batches
    FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

CREATE POLICY "Admin full access to staging rows"
    ON public.migration_staging_rows
    FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

CREATE POLICY "Admin full access to discrepancies"
    ON public.migration_discrepancies
    FOR ALL
    TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr') OR public.has_role('admin_payroll'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr') OR public.has_role('admin_payroll'));

CREATE POLICY "Authenticated users view UAT checklists and signoffs"
    ON public.uat_checklists
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Testers and admins update UAT checklists"
    ON public.uat_checklists
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_payroll')
        OR public.has_role('kepala_divisi')
    )
    WITH CHECK (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_payroll')
        OR public.has_role('kepala_divisi')
    );

CREATE POLICY "Authenticated users view UAT signoffs"
    ON public.uat_signoffs
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Role owners update their UAT signoff"
    ON public.uat_signoffs
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_payroll')
        OR public.has_role('kepala_divisi')
    )
    WITH CHECK (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_payroll')
        OR public.has_role('kepala_divisi')
    );
