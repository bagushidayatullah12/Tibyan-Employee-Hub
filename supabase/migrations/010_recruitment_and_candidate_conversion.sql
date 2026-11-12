-- supabase/migrations/010_recruitment_and_candidate_conversion.sql
-- Recruitment & Public Careers Module for Yayasan Ponpes At Tibyan
-- Supports:
-- 1. Public job postings & career portal
-- 2. Public applicant submission without login
-- 3. File validation, rate limiting, and unique application number
-- 4. 5-stage pipeline: administrasi -> shortlist -> wawancara -> tes_praktik -> keputusan
-- 5. Conversion of hired candidates to employee profiles without re-entry
-- 6. Role-based scope (Super Admin, Admin HR, Kepala Divisi terkait)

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

-- 1. Job Postings Table
CREATE TABLE IF NOT EXISTS public.job_postings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    division_id UUID REFERENCES public.divisions(id) ON DELETE SET NULL,
    unit_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
    position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    branch TEXT NOT NULL CHECK (branch IN ('ikhwan', 'akhwat', 'all')),
    employment_type TEXT NOT NULL CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'internship', 'honorary')),
    headcount INT NOT NULL DEFAULT 1,
    description TEXT NOT NULL,
    requirements TEXT,
    responsibilities TEXT,
    compensation_range TEXT,
    deadline DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'closed', 'archived')) DEFAULT 'published',
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. Applications Table
CREATE TABLE IF NOT EXISTS public.applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES public.job_postings(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    application_no TEXT NOT NULL UNIQUE,
    applicant_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('L', 'P')),
    branch_preference TEXT NOT NULL CHECK (branch_preference IN ('ikhwan', 'akhwat')),
    unit_preference_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
    education TEXT,
    cover_letter TEXT,
    cv_path TEXT NOT NULL,
    cv_file_name TEXT,
    cv_file_size INT,
    cv_mime_type TEXT,
    status TEXT NOT NULL CHECK (status IN ('applied', 'screening', 'shortlist', 'interview', 'practical_test', 'offered', 'hired', 'rejected', 'withdrawn', 'converted')) DEFAULT 'applied',
    pipeline_stage TEXT NOT NULL CHECK (pipeline_stage IN ('administrasi', 'shortlist', 'wawancara', 'tes_praktik', 'keputusan')) DEFAULT 'administrasi',
    stage_notes TEXT,
    interview_score NUMERIC(5,2),
    practical_score NUMERIC(5,2),
    decision_reason TEXT,
    converted_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    converted_at TIMESTAMPTZ,
    converted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Application Rate Limits Table (for IP / Client Throttling)
CREATE TABLE IF NOT EXISTS public.application_rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip_hash TEXT NOT NULL,
    email TEXT NOT NULL,
    attempt_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Create Indexes
CREATE INDEX IF NOT EXISTS idx_job_postings_status_deadline ON public.job_postings(status, deadline);
CREATE INDEX IF NOT EXISTS idx_job_postings_inst_branch ON public.job_postings(institution_id, branch);
CREATE INDEX IF NOT EXISTS idx_applications_job_id ON public.applications(job_id);
CREATE INDEX IF NOT EXISTS idx_applications_institution_id ON public.applications(institution_id);
CREATE INDEX IF NOT EXISTS idx_applications_stage_status ON public.applications(pipeline_stage, status);
CREATE INDEX IF NOT EXISTS idx_applications_email ON public.applications(email);
CREATE INDEX IF NOT EXISTS idx_applications_app_no ON public.applications(application_no);
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_time ON public.application_rate_limits(ip_hash, attempt_time);

-- Enable RLS
ALTER TABLE public.job_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_rate_limits ENABLE ROW LEVEL SECURITY;

-- RLS Policies for job_postings:
-- Public can view active published job postings
CREATE POLICY "Public view published job postings"
    ON public.job_postings FOR SELECT
    TO anon, authenticated
    USING (status = 'published' AND deadline >= CURRENT_DATE);

-- Internal roles can view all job postings within scope
CREATE POLICY "Internal view all job postings"
    ON public.job_postings FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_cabang') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_divisi') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
    );

-- HR & Super Admin can manage job postings
CREATE POLICY "HR manage job postings"
    ON public.job_postings FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
    );

-- RLS Policies for applications:
-- Public (anon) can insert application without login
CREATE POLICY "Public apply for job"
    ON public.applications FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

-- Internal roles can view and update applications based on Matriks Hak Akses
CREATE POLICY "Internal view applications"
    ON public.applications FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (public.has_role('admin_hr') AND institution_id IN (SELECT public.current_user_institution_ids()))
        OR (public.has_role('kepala_cabang') AND institution_id IN (SELECT public.current_user_institution_ids()))
        OR (public.has_role('kepala_divisi') AND institution_id IN (SELECT public.current_user_institution_ids()))
    );

CREATE POLICY "Internal manage applications"
    ON public.applications FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id IN (SELECT public.current_user_institution_ids()))
        OR (public.has_role('kepala_cabang') AND institution_id IN (SELECT public.current_user_institution_ids()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.has_role('admin_hr') AND institution_id IN (SELECT public.current_user_institution_ids()))
        OR (public.has_role('kepala_cabang') AND institution_id IN (SELECT public.current_user_institution_ids()))
    );

-- Seed Data: Sample Job Postings & Seed Pipeline
INSERT INTO public.job_postings (
    id, institution_id, division_id, unit_id, title, branch, employment_type, headcount,
    description, requirements, responsibilities, compensation_range, deadline, status
) VALUES
(
    'c0000000-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111', -- Ikhwan
    (SELECT id FROM public.divisions WHERE slug = 'pendidikan-ikhwan' LIMIT 1),
    (SELECT id FROM public.units WHERE slug = 'unit-tahfizh-ikhwan' LIMIT 1),
    'Guru Tahfidz Al-Qur`an & Dirosah Islamiyah',
    'ikhwan',
    'contract',
    2,
    'Yayasan Ponpes At Tibyan membuka kesempatan bagi asatidz yang berkompeten untuk mendidik dan membimbing hafalan Al-Qur`an santri putra serta mengampu materi dasar dirosah Islamiyah.',
    '- Laki-laki Muslim, bermanhaj Ahlus Sunnah wal Jamaah\n- Memiliki hafalan Al-Qur`an mutqin minimal 10 Juz (diutamakan 30 Juz)\n- Memiliki sanad bacaan Al-Qur`an (menjadi nilai tambah)\n- Pendidikan minimal S1 Keislaman / Lc / Mahad Ali\n- Bersedia tinggal di asrama bila diperlukan',
    '- Mengampu halaqah tahfidz santri putra pagi dan sore\n- Menguji mutabaah hafalan harian dan ujian juz\n- Menanamkan adab dan akhlak islami santri\n- Mengikuti pembinaan berkala asatidz',
    'Rp 4.000.000 - Rp 5.500.000 + Insentif Asrama',
    '2026-11-30',
    'published'
),
(
    'c0000000-0000-0000-0000-000000000002',
    '11111111-1111-1111-1111-111111111111', -- Ikhwan
    (SELECT id FROM public.divisions WHERE slug = 'pendidikan-ikhwan' LIMIT 1),
    (SELECT id FROM public.units WHERE slug = 'unit-asrama-ikhwan' LIMIT 1),
    'Musyrif / Pembina Asrama Santri Putra',
    'ikhwan',
    'full_time',
    3,
    'Dibutuhkan Musyrif Asrama yang siap membersamai keseharian santri putra dalam pembiasaan ibadah, penegakan tata tertib asrama, dan bimbingan kepribadian islami.',
    '- Laki-laki Muslim, belum menikah / siap mukim di asrama\n- Hafalan Al-Qur`an minimal 3 Juz\n- Pengalaman mengurus asrama pesantren minimal 1 tahun\n- Tegas, komunikatif, dan sabar membimbing remaja',
    '- Mengawal shalat lima waktu berjamaah di masjid\n- Mengontrol ketertiban kamar, piket, dan jam belajar mandiri santri\n- Mendampingi santri yang sakit dan berkoordinasi dengan wali santri\n- Menjalankan shift jaga malam dan mutabaah malam',
    'Rp 3.500.000 - Rp 4.500.000 + Fasilitas Kamar & Konsumsi',
    '2026-11-20',
    'published'
),
(
    'c0000000-0000-0000-0000-000000000003',
    '22222222-2222-2222-2222-222222222222', -- Akhwat
    (SELECT id FROM public.divisions WHERE slug = 'administrasi-akhwat' LIMIT 1),
    (SELECT id FROM public.units WHERE slug = 'unit-tu-akhwat' LIMIT 1),
    'Staf Administrasi & Tata Usaha (Akhwat)',
    'akhwat',
    'full_time',
    1,
    'Mencari staf tata usaha putri yang teliti dan mahir dalam pengelolaan surat-menyurat, pengarsipan berkas santriwati, dan administrasi pesantren putri.',
    '- Muslimah berbusana syar`i\n- Pendidikan minimal D3/S1 Administrasi / Manajemen / Terkait\n- Menguasai Microsoft Office / Google Workspace dengan baik\n- Mampu berkomunikasi santun dan rapi dalam dokumentasi',
    '- Melayani administrasi perizinan santriwati dan persuratan resmi\n- Mengelola buku induk santriwati dan berkas ijazah\n- Berkoordinasi dengan bagian keuangan dan akademik',
    'Rp 3.500.000 - Rp 4.200.000',
    '2026-11-25',
    'published'
)
ON CONFLICT (id) DO NOTHING;
