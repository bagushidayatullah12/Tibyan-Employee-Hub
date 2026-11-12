-- Migration: 008_work_schedules_and_attendance_rules.sql
-- Description: Work schedules, shifts (kantor tetap, mengajar, pagi/sore/malam, piket, fleksibel), assignments, attendance overrides, and audit

-- Helper Functions (Idempotent definitions for self-contained execution)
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

-- 1. SHIFT TYPES TABLE
CREATE TABLE IF NOT EXISTS public.shift_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    schedule_category TEXT NOT NULL CHECK (schedule_category IN ('kantor_tetap', 'jam_mengajar', 'shift_pagi', 'shift_sore', 'shift_malam', 'piket', 'fleksibel')),
    start_time TIME,
    end_time TIME,
    is_overnight BOOLEAN NOT NULL DEFAULT false,
    tolerance_late_minutes INTEGER NOT NULL DEFAULT 15,
    min_work_hours NUMERIC(4,2) DEFAULT 8.0,
    check_in_window_start TIME,
    check_in_window_end TIME,
    check_out_window_start TIME,
    check_out_window_end TIME,
    break_duration_minutes INTEGER DEFAULT 60,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. SCHEDULE ASSIGNMENTS TABLE (Per Employee, Unit, or Position)
CREATE TABLE IF NOT EXISTS public.schedule_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    shift_type_id UUID NOT NULL REFERENCES public.shift_types(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('employee', 'unit', 'position')),
    target_id UUID NOT NULL,
    days_of_week INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5,6}', -- 1=Senin ... 6=Sabtu, 0=Ahad
    effective_from DATE NOT NULL,
    effective_to DATE,
    notes TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. ATTENDANCE OVERRIDES TABLE (Manual Adjustments with Mandatory Reason & Audit)
CREATE TABLE IF NOT EXISTS public.attendance_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attendance_record_id UUID,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    override_type TEXT NOT NULL CHECK (override_type IN ('hadir_manual', 'izin', 'sakit', 'cuti', 'dinas_luar', 'lupa_checkout', 'lembur_approved', 'koreksi_jam')),
    original_status TEXT,
    new_status TEXT NOT NULL,
    original_check_in TIMESTAMPTZ,
    original_check_out TIMESTAMPTZ,
    adjusted_check_in TIMESTAMPTZ,
    adjusted_check_out TIMESTAMPTZ,
    reason TEXT NOT NULL,
    approved_by UUID NOT NULL REFERENCES public.profiles(id),
    attachment_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. ENHANCE ATTENDANCE RECORDS TABLE (Defensive table creation if not already present)
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    device_event_id UUID,
    date DATE NOT NULL,
    check_type TEXT NOT NULL CHECK (check_type IN ('check_in', 'check_out', 'break_out', 'break_in', 'overtime_in', 'overtime_out')),
    occurred_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL DEFAULT 'fingerprint' CHECK (source IN ('fingerprint', 'manual_adjustment', 'mobile_gps')),
    status TEXT NOT NULL DEFAULT 'on_time' CHECK (status IN ('on_time', 'late', 'early_leave', 'overtime', 'unmatched')),
    minutes_late INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_employee_day_check UNIQUE (employee_id, date, check_type)
);

ALTER TABLE public.attendance_records
    ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.shift_types(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS work_duration_minutes INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS early_leave_minutes INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS overtime_minutes INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS is_overridden BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS override_id UUID REFERENCES public.attendance_overrides(id) ON DELETE SET NULL;

-- 5. SEED MASTER SHIFTS FOR YAYASAN AT TIBYAN
INSERT INTO public.shift_types (
    id,
    code,
    name,
    description,
    schedule_category,
    start_time,
    end_time,
    is_overnight,
    tolerance_late_minutes,
    min_work_hours,
    check_in_window_start,
    check_in_window_end,
    check_out_window_start,
    check_out_window_end,
    break_duration_minutes
) VALUES
    (
        'c0000000-0000-0000-0000-000000000001',
        'KANTOR_TETAP',
        'Jadwal Kantor Tetap / Tata Usaha',
        'Jadwal kerja standar pegawai tata usaha, HR, dan administrasi yayasan',
        'kantor_tetap',
        '07:30:00',
        '16:00:00',
        false,
        15,
        8.0,
        '06:30:00',
        '09:00:00',
        '15:30:00',
        '18:30:00',
        60
    ),
    (
        'c0000000-0000-0000-0000-000000000002',
        'JAM_MENGAJAR',
        'Jam Mengajar Diniyah & Akademik',
        'Jadwal jam mengajar guru mapel umum dan ustadz diniyah',
        'jam_mengajar',
        '07:00:00',
        '14:30:00',
        false,
        10,
        7.5,
        '06:15:00',
        '08:00:00',
        '14:00:00',
        '16:30:00',
        45
    ),
    (
        'c0000000-0000-0000-0000-000000000003',
        'SHIFT_PAGI',
        'Shift Pagi (Kebersihan / Dapur / Sarpras)',
        'Shift operasional pagi unit dapur, sanitasi, dan sarana pesantren',
        'shift_pagi',
        '06:00:00',
        '14:00:00',
        false,
        10,
        8.0,
        '05:00:00',
        '07:00:00',
        '13:45:00',
        '15:30:00',
        60
    ),
    (
        'c0000000-0000-0000-0000-000000000004',
        'SHIFT_SORE',
        'Shift Sore (Operasional & Keamanan)',
        'Shift siang hingga malam untuk keamanan dan kepengasuhan sore',
        'shift_sore',
        '14:00:00',
        '22:00:00',
        false,
        15,
        8.0,
        '13:00:00',
        '15:00:00',
        '21:45:00',
        '23:30:00',
        60
    ),
    (
        'c0000000-0000-0000-0000-000000000005',
        'SHIFT_MALAM',
        'Shift Malam (Musyrif Asrama / Ronda Keamanan)',
        'Shift malam menginap di asrama santri melewati pergantian hari (midnight shift)',
        'shift_malam',
        '22:00:00',
        '06:00:00',
        true,
        15,
        8.0,
        '21:00:00',
        '23:30:00',
        '05:30:00',
        '07:30:00',
        60
    ),
    (
        'c0000000-0000-0000-0000-000000000006',
        'PIKET_ASRAMA',
        'Piket Pembinaan Santri Akhir Pekan',
        'Jadwal piket mengawal kegiatan santri hari Ahad atau libur pesantren',
        'piket',
        '08:00:00',
        '20:00:00',
        false,
        15,
        12.0,
        '07:00:00',
        '09:00:00',
        '19:45:00',
        '21:30:00',
        120
    ),
    (
        'c0000000-0000-0000-0000-000000000007',
        'FLEKSIBEL',
        'Jadwal Fleksibel (Manajemen & Pimpinan)',
        'Bebas jam kehadiran dengan target minimal 8 jam kerja per hari kerja',
        'fleksibel',
        NULL,
        NULL,
        false,
        0,
        8.0,
        '06:00:00',
        '18:00:00',
        '14:00:00',
        '23:59:00',
        60
    )
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time;

-- 6. INDEXES
CREATE INDEX IF NOT EXISTS idx_shift_types_code ON public.shift_types(code);
CREATE INDEX IF NOT EXISTS idx_shift_types_category ON public.shift_types(schedule_category);
CREATE INDEX IF NOT EXISTS idx_schedule_assignments_target ON public.schedule_assignments(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_schedule_assignments_inst ON public.schedule_assignments(institution_id);
CREATE INDEX IF NOT EXISTS idx_attendance_overrides_emp_date ON public.attendance_overrides(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_attendance_overrides_inst ON public.attendance_overrides(institution_id);

-- 7. ROW LEVEL SECURITY
ALTER TABLE public.shift_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_overrides ENABLE ROW LEVEL SECURITY;

-- Shift Types Policies
CREATE POLICY "shift_types_select_scoped" ON public.shift_types FOR SELECT TO authenticated
USING (
    institution_id IS NULL
    OR public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR institution_id = public.current_user_institution_id()
);

CREATE POLICY "shift_types_manage_admin" ON public.shift_types FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id = public.current_user_institution_id()))
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id = public.current_user_institution_id()))
);

-- Schedule Assignments Policies
CREATE POLICY "assignments_select_scoped" ON public.schedule_assignments FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR institution_id = public.current_user_institution_id()
);

CREATE POLICY "assignments_manage_admin" ON public.schedule_assignments FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
);

-- Attendance Overrides Policies
CREATE POLICY "overrides_select_scoped" ON public.attendance_overrides FOR SELECT TO authenticated
USING (
    employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
    OR public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR ((public.has_role('admin_hr') OR public.has_role('kepala_cabang')) AND institution_id = public.current_user_institution_id())
);

CREATE POLICY "overrides_manage_admin" ON public.attendance_overrides FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
);
