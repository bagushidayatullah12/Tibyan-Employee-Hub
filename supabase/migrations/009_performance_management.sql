-- Migration: 009_performance_management.sql
-- Description: Performance management, division/position rubrics, cycles, reviews, release workflow, objections, and decision support

-- Helper Functions (Idempotent definitions for self-contained execution)
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.current_user_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT institution_id
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND status = 'active'
    LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.current_user_institution_id() TO authenticated, anon;

-- Ensure foundational institutions exist for foreign key integrity
INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Ponpes At Tibyan Ikhwan', 'ikhwan', 'ikhwan', 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan', '+62 812-1111-2222', 'ikhwan@tibyan.sch.id', true),
    ('22222222-2222-2222-2222-222222222222', 'Ponpes At Tibyan Akhwat', 'akhwat', 'akhwat', 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan', '+62 812-3333-4444', 'akhwat@tibyan.sch.id', true)
ON CONFLICT (id) DO NOTHING;

-- 1. PERFORMANCE CYCLES TABLE (Monthly, Quarterly, Semi-Annual, Annual)
CREATE TABLE IF NOT EXISTS public.performance_cycles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    cycle_type TEXT NOT NULL CHECK (cycle_type IN ('monthly', 'quarterly', 'semi_annual', 'annual')),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'in_review', 'completed', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. PERFORMANCE RUBRICS TABLE (Different criteria per division / position)
CREATE TABLE IF NOT EXISTS public.performance_rubrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    division_id UUID REFERENCES public.divisions(id) ON DELETE SET NULL,
    position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    criteria_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. PERFORMANCE REVIEWS TABLE (Reviews, Scores, Grade, Recommendations, Workflow)
CREATE TABLE IF NOT EXISTS public.performance_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cycle_id UUID NOT NULL REFERENCES public.performance_cycles(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL REFERENCES public.profiles(id),
    rubric_id UUID REFERENCES public.performance_rubrics(id) ON DELETE SET NULL,
    scores_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    grade TEXT NOT NULL DEFAULT 'C' CHECK (grade IN ('A', 'B', 'C', 'D', 'E')),
    notes TEXT,
    strengths TEXT,
    improvements TEXT,
    recommendations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'released')),
    submitted_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id),
    released_at TIMESTAMPTZ,
    released_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cycle_employee_review UNIQUE (cycle_id, employee_id)
);

-- 4. PERFORMANCE OBJECTIONS TABLE (Employee Objections after Release)
CREATE TABLE IF NOT EXISTS public.performance_objections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id UUID NOT NULL REFERENCES public.performance_reviews(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    counter_arguments TEXT,
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'accepted', 'rejected')),
    resolution_notes TEXT,
    resolved_by UUID REFERENCES public.profiles(id),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. INDEXES
CREATE INDEX IF NOT EXISTS idx_perf_cycles_status ON public.performance_cycles(status);
CREATE INDEX IF NOT EXISTS idx_perf_rubrics_div_pos ON public.performance_rubrics(division_id, position_id);
CREATE INDEX IF NOT EXISTS idx_perf_reviews_emp_cycle ON public.performance_reviews(employee_id, cycle_id);
CREATE INDEX IF NOT EXISTS idx_perf_reviews_reviewer ON public.performance_reviews(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_perf_reviews_status ON public.performance_reviews(status);
CREATE INDEX IF NOT EXISTS idx_perf_objections_review ON public.performance_objections(review_id);
CREATE INDEX IF NOT EXISTS idx_perf_objections_emp ON public.performance_objections(employee_id);

-- 6. SEED PERFORMANCE CYCLES
INSERT INTO public.performance_cycles (
    id,
    name,
    cycle_type,
    period_start,
    period_end,
    due_date,
    status
) VALUES
    (
        'd0000000-0000-0000-0000-000000000001',
        'Penilaian Kinerja Triwulan III 2026 (Juli - September)',
        'quarterly',
        '2026-07-01',
        '2026-09-30',
        '2026-10-25',
        'active'
    ),
    (
        'd0000000-0000-0000-0000-000000000002',
        'Evaluasi Bulanan Pegawai Oktober 2026',
        'monthly',
        '2026-10-01',
        '2026-10-31',
        '2026-11-05',
        'draft'
    )
ON CONFLICT (id) DO NOTHING;

-- 7. SEED RUBRICS (Pedagogik Diniyah, Asrama/Musyrif, Administrasi/TU)
INSERT INTO public.performance_rubrics (
    id,
    title,
    description,
    criteria_json,
    active
) VALUES
    (
        'e0000000-0000-0000-0000-000000000001',
        'Rubrik Penilaian Guru & Ustadz Diniyah',
        'Standar evaluasi pedagogik, hafalan Al-Qur`an, qudwah hasanah, dan kedisiplinan mengajar santri',
        '[
            {"key": "pedagogik", "label": "Kompetensi Pedagogik & Pengajaran", "weight": 25, "description": "Kemampuan menyampaikan materi kitab/pelajaran secara sistematis dan mudah dipahami"},
            {"key": "qudwah", "label": "Keteladanan & Qudwah Hasanah", "weight": 25, "description": "Keteladanan dalam akhlak, ibadah wajib/sunnah, dan adab di lingkungan pondok"},
            {"key": "hafalan", "label": "Mutabaah Hafalan & Keilmuan", "weight": 20, "description": "Kualitas mutabaah tahfidz santri dan peningkatan kapasitas keilmuan pribadi"},
            {"key": "administrasi", "label": "Tertib Administrasi & Nilai", "weight": 15, "description": "Ketepatan penyusunan RPP, jurnal mengajar, dan pengisian nilai santri"},
            {"key": "kedisiplinan", "label": "Kedisiplinan Jam Masuk & Presensi", "weight": 15, "description": "Kehadiran di kelas tepat waktu dan kepatuhan jam mengajar"}
        ]'::jsonb,
        true
    ),
    (
        'e0000000-0000-0000-0000-000000000002',
        'Rubrik Penilaian Musyrif / Kepengasuhan Asrama',
        'Standar evaluasi pembinaan santri, pendampingan halaqah, dan ketertiban asrama',
        '[
            {"key": "bimbingan", "label": "Bimbingan & Pendampingan Santri", "weight": 30, "description": "Kedekatan emosional, bimbingan adab harian, dan penyelesaian masalah santri"},
            {"key": "halaqah", "label": "Pendampingan Shalat & Halaqah", "weight": 25, "description": "Kehadiran shalat lima waktu berjamaah dan ketertiban halaqah tahfidz asrama"},
            {"key": "ketertiban", "label": "Ketertiban & Kebersihan Asrama", "weight": 20, "description": "Penegakan tata tertib asrama, piket kebersihan, dan ronda malam"},
            {"key": "komunikasi", "label": "Komunikasi dengan Orang Tua", "weight": 15, "description": "Kecepatan dan kesantunan laporan perkembangan santri kepada wali santri"},
            {"key": "kehadiran", "label": "Presensi & Shift Malam", "weight": 10, "description": "Ketertiban shift jaga malam dan piket asrama"}
        ]'::jsonb,
        true
    ),
    (
        'e0000000-0000-0000-0000-000000000003',
        'Rubrik Penilaian Staf Administrasi & Tata Usaha',
        'Standar evaluasi pelayanan, ketelitian dokumen, kecepatan respon, dan kerjasama tim',
        '[
            {"key": "pelayanan", "label": "Kualitas Pelayanan Santri & Wali", "weight": 30, "description": "Keramahan, ketanggapan, dan profesionalisme layanan administrasi"},
            {"key": "ketelitian", "label": "Ketelitian & Kerapian Arsip", "weight": 25, "description": "Akurasi data kepegawaian/santri dan ketertiban arsip digital/fisik"},
            {"key": "efisiensi", "label": "Efisiensi & Ketepatan Waktu", "weight": 20, "description": "Penyelesaian tugas administrasi sesuai batas waktu tanpa menunda"},
            {"key": "kerjasama", "label": "Inisiatif & Kerjasama Tim", "weight": 15, "description": "Kesiapan berkoordinasi lintas divisi dan unit kerja yayasan"},
            {"key": "presensi", "label": "Kedisiplinan Jam Kantor", "weight": 10, "description": "Kepatuhan jam kerja tetap kantor TU 07:30 - 16:00"}
        ]'::jsonb,
        true
    )
ON CONFLICT (id) DO NOTHING;

-- 8. ROW LEVEL SECURITY
ALTER TABLE public.performance_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_rubrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_objections ENABLE ROW LEVEL SECURITY;

-- Cycles: Authenticated users can view; Super Admin & Admin HR manage
CREATE POLICY "cycles_select_authenticated" ON public.performance_cycles FOR SELECT TO authenticated
USING (true);

CREATE POLICY "cycles_manage_admin" ON public.performance_cycles FOR ALL TO authenticated
USING (public.is_super_admin() OR public.has_role('admin_hr'))
WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

-- Rubrics: Authenticated users can view active; Admin HR & Super Admin manage
CREATE POLICY "rubrics_select_authenticated" ON public.performance_rubrics FOR SELECT TO authenticated
USING (true);

CREATE POLICY "rubrics_manage_admin" ON public.performance_rubrics FOR ALL TO authenticated
USING (public.is_super_admin() OR public.has_role('admin_hr'))
WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

-- Reviews Policy (STRICT SECURITY & RELEASE VISIBILITY BOUNDARY)
CREATE POLICY "reviews_select_scoped" ON public.performance_reviews FOR SELECT TO authenticated
USING (
    -- Super Admin & Pembina Yayasan have full view
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    -- Admin HR can view within their institution
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    -- Reviewer (Kepala Divisi / Atasan) can view reviews they authored
    OR reviewer_id = public.current_profile_id()
    -- Pegawai can ONLY see reviews of THEMSELVES and ONLY IF status is 'released'
    OR (
        employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
        AND status = 'released'
    )
);

CREATE POLICY "reviews_manage_reviewer_and_admin" ON public.performance_reviews FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    OR (public.has_role('kepala_divisi') AND reviewer_id = public.current_profile_id())
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
    OR (public.has_role('kepala_divisi') AND reviewer_id = public.current_profile_id())
);

-- Objections Policy: Employee can create objection on their released review; Reviewer & HR view and resolve
CREATE POLICY "objections_select_scoped" ON public.performance_objections FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR public.has_role('admin_hr')
    OR public.has_role('kepala_divisi')
    OR employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
);

CREATE POLICY "objections_insert_employee" ON public.performance_objections FOR INSERT TO authenticated
WITH CHECK (
    employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
    AND EXISTS (
        SELECT 1 FROM public.performance_reviews r
        WHERE r.id = review_id
        AND r.employee_id = employee_id
        AND r.status = 'released'
    )
);

CREATE POLICY "objections_resolve_admin" ON public.performance_objections FOR UPDATE TO authenticated
USING (
    public.is_super_admin()
    OR public.has_role('admin_hr')
    OR public.has_role('kepala_divisi')
);
