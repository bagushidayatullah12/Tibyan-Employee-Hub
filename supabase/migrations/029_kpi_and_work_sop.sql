-- Migration: 029_kpi_and_work_sop.sql
-- Description: Penambahan tabel KPI Pegawai (employee_kpi_records) dan SOP Kerja (work_sops)
-- Hak Akses:
-- 1. KPI: Tiap pegawai hanya bisa melihat KPI miliknya sendiri (Strict RLS). Admin HR & Super Admin memiliki akses kelola penuh.
-- 2. SOP Kerja: Seluruh SOP Kerja semua pegawai/jabatan/unit dapat dilihat oleh seluruh pegawai (transparan). Admin HR & Super Admin mengelola (CRUD).

-- ----------------------------------------------------------------------------
-- 1. EMPLOYEE KPI RECORDS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_kpi_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    employee_name TEXT NOT NULL,
    employee_code TEXT NOT NULL,
    division_name TEXT,
    unit_name TEXT,
    position_name TEXT,
    period_name TEXT NOT NULL, -- Contoh: "Semester Ganjil 2026/2027", "Triwulan IV 2026"
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    indicators_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    grade TEXT NOT NULL DEFAULT 'B' CHECK (grade IN ('A', 'B', 'C', 'D', 'E')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'evaluated', 'finalized')),
    evaluator_name TEXT,
    summary_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kpi_institution ON public.employee_kpi_records(institution_id);
CREATE INDEX IF NOT EXISTS idx_kpi_employee ON public.employee_kpi_records(employee_id);
CREATE INDEX IF NOT EXISTS idx_kpi_period ON public.employee_kpi_records(period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_kpi_status ON public.employee_kpi_records(status);

-- ----------------------------------------------------------------------------
-- 2. WORK SOPS TABLE (STANDAR OPERASIONAL PROSEDUR KERJA)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.work_sops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    sop_code TEXT NOT NULL, -- Contoh: "SOP-TAH-001", "SOP-ASY-002"
    title TEXT NOT NULL,
    category TEXT NOT NULL, -- 'akademik_tahfidz', 'kepengasuhan_asrama', 'administrasi_tu', 'keuangan_sarpras', 'kedisiplinan_umum', 'lainnya'
    target_scope TEXT NOT NULL DEFAULT 'all' CHECK (target_scope IN ('all', 'division', 'unit', 'position', 'employee')),
    division_name TEXT,
    unit_name TEXT,
    position_name TEXT,
    target_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    target_employee_name TEXT,
    version TEXT NOT NULL DEFAULT '1.0',
    effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
    summary TEXT NOT NULL,
    steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    document_url TEXT,
    document_name TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
    created_by_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_sops_institution ON public.work_sops(institution_id);
CREATE INDEX IF NOT EXISTS idx_work_sops_category ON public.work_sops(category);
CREATE INDEX IF NOT EXISTS idx_work_sops_target_scope ON public.work_sops(target_scope);
CREATE INDEX IF NOT EXISTS idx_work_sops_status ON public.work_sops(status);

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.employee_kpi_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_sops ENABLE ROW LEVEL SECURITY;

-- KPI POLICIES
DROP POLICY IF EXISTS "kpi_manage_admin_hr_and_super_admin" ON public.employee_kpi_records;
DROP POLICY IF EXISTS "kpi_read_leadership" ON public.employee_kpi_records;
DROP POLICY IF EXISTS "kpi_read_own_employee" ON public.employee_kpi_records;

-- Super Admin & Admin HR: kelola penuh
CREATE POLICY "kpi_manage_admin_hr_and_super_admin"
    ON public.employee_kpi_records
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    );

-- Pimpinan & Pembina: baca
CREATE POLICY "kpi_read_leadership"
    ON public.employee_kpi_records
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('pimpinan_pesantren')
        OR public.has_role('kepala_divisi')
    );

-- Pegawai: HANYA melihat KPI miliknya sendiri
CREATE POLICY "kpi_read_own_employee"
    ON public.employee_kpi_records
    FOR SELECT
    TO authenticated
    USING (
        employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
    );

-- SOP KERJA POLICIES (Seluruh pegawai dapat melihat seluruh SOP Kerja)
DROP POLICY IF EXISTS "work_sops_read_all_authenticated" ON public.work_sops;
DROP POLICY IF EXISTS "work_sops_manage_admin" ON public.work_sops;

-- Read: Terbuka untuk seluruh user terautentikasi (semua pegawai)
CREATE POLICY "work_sops_read_all_authenticated"
    ON public.work_sops
    FOR SELECT
    TO authenticated
    USING (true);

-- Manage (Insert/Update/Delete): Khusus Admin HR dan Super Admin
CREATE POLICY "work_sops_manage_admin"
    ON public.work_sops
    FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    );
