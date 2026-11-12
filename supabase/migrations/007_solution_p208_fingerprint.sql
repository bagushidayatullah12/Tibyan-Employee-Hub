-- Migration: 007_solution_p208_fingerprint.sql
-- Description: Solution P208 Fingerprint Gateway, Device Config, Mappings, Raw Event Quarantine, and Attendance Normalization

-- Security Definer Helper: Current User Single Primary Institution ID
CREATE OR REPLACE FUNCTION public.current_user_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT institution_id FROM public.profiles WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
$$;

-- 1. FINGERPRINT DEVICES TABLE
CREATE TABLE IF NOT EXISTS public.fingerprint_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    vendor TEXT NOT NULL DEFAULT 'Solution',
    model TEXT NOT NULL DEFAULT 'P208',
    local_identifier TEXT NOT NULL UNIQUE,
    ip_address TEXT,
    status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline', 'warning', 'maintenance')),
    api_key_hash TEXT,
    last_heartbeat TIMESTAMPTZ,
    last_sync_at TIMESTAMPTZ,
    pending_outbox_count INTEGER NOT NULL DEFAULT 0,
    dead_letter_count INTEGER NOT NULL DEFAULT 0,
    firmware_version TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. FINGERPRINT EMPLOYEE MAPPINGS TABLE
CREATE TABLE IF NOT EXISTS public.fingerprint_employee_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID NOT NULL REFERENCES public.fingerprint_devices(id) ON DELETE CASCADE,
    device_user_id TEXT NOT NULL,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_by UUID REFERENCES public.profiles(id),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_device_employee_mapping UNIQUE (device_id, device_user_id)
);

-- 3. FINGERPRINT RAW EVENTS TABLE (Quarantine & Idempotency)
CREATE TABLE IF NOT EXISTS public.fingerprint_raw_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID NOT NULL REFERENCES public.fingerprint_devices(id) ON DELETE CASCADE,
    transaction_id TEXT NOT NULL,
    device_user_id TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processed', 'quarantined', 'duplicate', 'error')),
    quarantine_reason TEXT,
    idempotency_key TEXT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ,
    CONSTRAINT uq_device_transaction UNIQUE (device_id, transaction_id)
);

-- 4. ATTENDANCE RECORDS TABLE (Normalized Attendance)
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    device_event_id UUID REFERENCES public.fingerprint_raw_events(id) ON DELETE SET NULL,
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

-- 5. INDEXES
CREATE INDEX IF NOT EXISTS idx_fp_devices_inst ON public.fingerprint_devices(institution_id);
CREATE INDEX IF NOT EXISTS idx_fp_devices_status ON public.fingerprint_devices(status);
CREATE INDEX IF NOT EXISTS idx_fp_mappings_device_user ON public.fingerprint_employee_mappings(device_id, device_user_id);
CREATE INDEX IF NOT EXISTS idx_fp_mappings_employee ON public.fingerprint_employee_mappings(employee_id);
CREATE INDEX IF NOT EXISTS idx_fp_raw_events_device_tx ON public.fingerprint_raw_events(device_id, transaction_id);
CREATE INDEX IF NOT EXISTS idx_fp_raw_events_status ON public.fingerprint_raw_events(processing_status);
CREATE INDEX IF NOT EXISTS idx_fp_raw_events_occurred ON public.fingerprint_raw_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_att_records_emp_date ON public.attendance_records(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_att_records_inst_date ON public.attendance_records(institution_id, date);
CREATE INDEX IF NOT EXISTS idx_att_records_status ON public.attendance_records(status);

-- 6. SEED DEVICES (One Solution P208 per Branch)
-- Ensure foundational institutions exist for foreign key integrity
INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Ponpes At Tibyan Ikhwan', 'ikhwan', 'ikhwan', 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan', '+62 812-1111-2222', 'ikhwan@tibyan.sch.id', true),
    ('22222222-2222-2222-2222-222222222222', 'Ponpes At Tibyan Akhwat', 'akhwat', 'akhwat', 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan', '+62 812-3333-4444', 'akhwat@tibyan.sch.id', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.fingerprint_devices (
    id,
    institution_id,
    name,
    vendor,
    model,
    local_identifier,
    ip_address,
    status,
    firmware_version,
    metadata
) VALUES
    (
        'a0000000-0000-0000-0000-000000000001',
        '11111111-1111-1111-1111-111111111111',
        'Solution P208 — Kampus Ikhwan',
        'Solution',
        'P208',
        'p208-ikhwan-01',
        '192.168.10.208',
        'online',
        'P208-FW-v2.1.04',
        '{"location": "Pintu Utama Kantor TU Ikhwan", "mac": "00:1A:79:B1:01:2A"}'::jsonb
    ),
    (
        'b0000000-0000-0000-0000-000000000002',
        '22222222-2222-2222-2222-222222222222',
        'Solution P208 — Kampus Akhwat',
        'Solution',
        'P208',
        'p208-akhwat-01',
        '192.168.20.208',
        'online',
        'P208-FW-v2.1.04',
        '{"location": "Pintu Utama Kantor TU Akhwat", "mac": "00:1A:79:B1:02:3B"}'::jsonb
    )
ON CONFLICT (local_identifier) DO UPDATE
SET name = EXCLUDED.name, ip_address = EXCLUDED.ip_address, updated_at = now();

-- 7. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.fingerprint_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fingerprint_employee_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fingerprint_raw_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

-- 8. RLS POLICIES FOR FINGERPRINT DEVICES
CREATE POLICY "devices_select_scoped" ON public.fingerprint_devices FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR institution_id = public.current_user_institution_id()
);

CREATE POLICY "devices_manage_admin" ON public.fingerprint_devices FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
);

-- 9. RLS POLICIES FOR EMPLOYEE MAPPINGS
CREATE POLICY "mappings_select_scoped" ON public.fingerprint_employee_mappings FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR EXISTS (
        SELECT 1 FROM public.fingerprint_devices d
        WHERE d.id = device_id
        AND d.institution_id = public.current_user_institution_id()
    )
);

CREATE POLICY "mappings_manage_admin" ON public.fingerprint_employee_mappings FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (
        public.has_role('admin_hr')
        AND EXISTS (
            SELECT 1 FROM public.fingerprint_devices d
            WHERE d.id = device_id
            AND d.institution_id = public.current_user_institution_id()
        )
    )
)
WITH CHECK (
    public.is_super_admin()
    OR (
        public.has_role('admin_hr')
        AND EXISTS (
            SELECT 1 FROM public.fingerprint_devices d
            WHERE d.id = device_id
            AND d.institution_id = public.current_user_institution_id()
        )
    )
);

-- 10. RLS POLICIES FOR RAW EVENTS (Quarantine Inspection & Audit)
CREATE POLICY "raw_events_select_scoped" ON public.fingerprint_raw_events FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_pembina_yayasan()
    OR (
        public.has_role('admin_hr')
        AND EXISTS (
            SELECT 1 FROM public.fingerprint_devices d
            WHERE d.id = device_id
            AND d.institution_id = public.current_user_institution_id()
        )
    )
);

CREATE POLICY "raw_events_manage_admin" ON public.fingerprint_raw_events FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (
        public.has_role('admin_hr')
        AND EXISTS (
            SELECT 1 FROM public.fingerprint_devices d
            WHERE d.id = device_id
            AND d.institution_id = public.current_user_institution_id()
        )
    )
);

-- 11. RLS POLICIES FOR ATTENDANCE RECORDS
CREATE POLICY "attendance_select_scoped" ON public.attendance_records FOR SELECT TO authenticated
USING (
    -- Self access: Pegawai can view their own attendance
    employee_id = (SELECT p.employee_id FROM public.profiles p WHERE p.id = public.current_profile_id())
    -- Global visibility: Super Admin & Pembina Yayasan
    OR public.is_super_admin()
    OR public.is_pembina_yayasan()
    -- Admin HR & Payroll can view records in their institution
    OR ((public.has_role('admin_hr') OR public.has_role('admin_payroll') OR public.has_role('kepala_cabang'))
        AND institution_id = public.current_user_institution_id()
    )
    -- Unit / Division heads can view attendance of employees in their scope
    OR ((public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
        AND institution_id = public.current_user_institution_id()
    )
);

CREATE POLICY "attendance_manage_admin" ON public.attendance_records FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
)
WITH CHECK (
    public.is_super_admin()
    OR (public.has_role('admin_hr') AND institution_id = public.current_user_institution_id())
);
