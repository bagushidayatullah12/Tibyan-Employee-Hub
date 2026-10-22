-- Migration: 20261022000004_leave_and_workflow.sql
-- Description: Leave types, rules, balances, requests, configurable approval workflows, delegations, notifications, and RLS

-- 1. LEAVE TYPES (Master tipe cuti & izin)
CREATE TABLE IF NOT EXISTS public.leave_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    default_quota INTEGER NOT NULL DEFAULT 12,
    requires_attachment BOOLEAN NOT NULL DEFAULT false,
    min_notice_days INTEGER NOT NULL DEFAULT 1,
    allows_retroactive BOOLEAN NOT NULL DEFAULT false,
    max_retroactive_days INTEGER NOT NULL DEFAULT 3,
    is_paid BOOLEAN NOT NULL DEFAULT true,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed master leave types
INSERT INTO public.leave_types (code, name, description, default_quota, requires_attachment, min_notice_days, allows_retroactive, max_retroactive_days, is_paid)
VALUES
    ('cuti_tahunan', 'Cuti Tahunan', 'Hak cuti tahunan reguler pegawai', 12, false, 3, false, 0, true),
    ('izin_sakit', 'Izin Sakit', 'Izin sakit dengan surat keterangan dokter jika >= 1 hari', 14, true, 0, true, 3, true),
    ('izin_keperluan_mendesak', 'Izin Keperluan Mendesak', 'Izin darurat keluarga inti atau musibah', 3, false, 0, true, 2, true),
    ('cuti_melahirkan', 'Cuti Melahirkan', 'Cuti persalinan untuk ustadzah/pegawai wanita', 90, true, 14, false, 0, true),
    ('cuti_ibadah_umrah_haji', 'Cuti Ibadah Umrah / Haji', 'Cuti pelaksanaan rukun haji atau umrah', 40, true, 30, false, 0, true),
    ('cuti_khusus_asrama', 'Cuti Pengganti Piket Asrama', 'Kompensasi bagi musyrif/pembina asrama santri', 6, false, 2, false, 0, true)
ON CONFLICT (code) DO NOTHING;

-- 2. LEAVE TYPE RULES (Konfigurasi kuota khusus per jabatan/divisi/unit)
CREATE TABLE IF NOT EXISTS public.leave_type_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    division_id UUID REFERENCES public.divisions(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES public.units(id) ON DELETE CASCADE,
    position_id UUID REFERENCES public.positions(id) ON DELETE CASCADE,
    quota INTEGER NOT NULL CHECK (quota >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. LEAVE BALANCES (Saldo cuti tahunan per pegawai)
CREATE TABLE IF NOT EXISTS public.leave_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    entitlement INTEGER NOT NULL DEFAULT 12,
    used INTEGER NOT NULL DEFAULT 0,
    pending INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_leave_balance UNIQUE (employee_id, leave_type_id, year),
    CONSTRAINT chk_leave_balance_counts CHECK (used >= 0 AND pending >= 0 AND entitlement >= 0)
);

-- 4. LEAVE REQUESTS (Pengajuan izin dan cuti)
CREATE TABLE IF NOT EXISTS public.leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_review', 'approved', 'rejected', 'cancelled')),
    attachment_id UUID REFERENCES public.employee_documents(id) ON DELETE SET NULL,
    attachment_url TEXT,
    is_retroactive BOOLEAN NOT NULL DEFAULT false,
    cancelled_at TIMESTAMPTZ,
    cancelled_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

-- 5. APPROVAL WORKFLOW INSTANCES & STEPS
CREATE TABLE IF NOT EXISTS public.approval_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL DEFAULT 'leave_request',
    entity_id UUID NOT NULL,
    current_step INTEGER NOT NULL DEFAULT 1,
    total_steps INTEGER NOT NULL DEFAULT 2,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_approval_instance UNIQUE (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS public.approval_instance_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    instance_id UUID NOT NULL REFERENCES public.approval_instances(id) ON DELETE CASCADE,
    step_number INTEGER NOT NULL,
    step_label TEXT NOT NULL,
    approver_role TEXT NOT NULL,
    assigned_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    effective_approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'skipped')),
    action_date TIMESTAMPTZ,
    notes TEXT, -- Wajib jika rejected
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_instance_step UNIQUE (instance_id, step_number)
);

-- 6. APPROVER DELEGATIONS (Delegasi wewenang persetujuan dengan tanggal efektif)
CREATE TABLE IF NOT EXISTS public.approver_delegations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delegator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    delegate_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_delegation_dates CHECK (end_date >= start_date)
);

-- 7. IN-APP NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    entity_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. INDEXES FOR QUERY OPTIMIZATION
CREATE INDEX IF NOT EXISTS idx_leave_balances_emp ON public.leave_balances(employee_id, year);
CREATE INDEX IF NOT EXISTS idx_leave_requests_emp ON public.leave_requests(employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_institution ON public.leave_requests(institution_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON public.leave_requests(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_approval_instances_entity ON public.approval_instances(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_approval_instance_steps_instance ON public.approval_instance_steps(instance_id, step_number);
CREATE INDEX IF NOT EXISTS idx_delegations_effective ON public.approver_delegations(delegator_id, start_date, end_date) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, created_at DESC);

-- 9. AUDIT TRIGGER FOR LEAVE REQUESTS & APPROVALS
CREATE OR REPLACE FUNCTION public.log_leave_audit()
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
        v_action := 'LEAVE_SUBMIT';
        v_reason := 'Pengajuan cuti baru durasi ' || NEW.duration_days || ' hari';
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'leave_requests', NEW.id, NULL, to_jsonb(NEW), v_reason);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status != NEW.status THEN
            IF NEW.status = 'approved' THEN
                v_action := 'LEAVE_APPROVED';
                v_reason := 'Pengajuan cuti disetujui penuh';
            ELSIF NEW.status = 'rejected' THEN
                v_action := 'LEAVE_REJECTED';
                v_reason := 'Pengajuan cuti ditolak';
            ELSIF NEW.status = 'cancelled' THEN
                v_action := 'LEAVE_CANCELLED';
                v_reason := COALESCE(NEW.cancelled_reason, 'Pengajuan cuti dibatalkan oleh pegawai');
            ELSE
                v_action := 'LEAVE_STATUS_CHANGE';
                v_reason := 'Status cuti berubah dari ' || OLD.status || ' ke ' || NEW.status;
            END IF;
        ELSE
            v_action := 'LEAVE_UPDATE';
            v_reason := 'Perubahan data pengajuan cuti';
        END IF;

        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'leave_requests', NEW.id, to_jsonb(OLD), to_jsonb(NEW), v_reason);
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_leave_request ON public.leave_requests;
CREATE TRIGGER trg_audit_leave_request
    AFTER INSERT OR UPDATE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.log_leave_audit();

-- 10. ROW LEVEL SECURITY (RLS) POLICIES

-- 10.1 LEAVE TYPES & RULES (Read-all, modify super_admin & admin_hr)
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "leave_types_select" ON public.leave_types FOR SELECT TO authenticated USING (active = true);
CREATE POLICY "leave_types_modify" ON public.leave_types FOR ALL TO authenticated
    USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

ALTER TABLE public.leave_type_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "leave_type_rules_select" ON public.leave_type_rules FOR SELECT TO authenticated USING (true);
CREATE POLICY "leave_type_rules_modify" ON public.leave_type_rules FOR ALL TO authenticated
    USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- 10.2 LEAVE BALANCES
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "leave_balances_select" ON public.leave_balances FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR employee_id = public.current_employee_id()
        OR EXISTS (
            SELECT 1 FROM public.employees e
            WHERE e.id = leave_balances.employee_id
              AND e.institution_id IN (SELECT public.current_user_institution_ids())
              AND (
                  public.has_role('admin_hr', e.institution_id)
                  OR public.has_role('kepala_cabang', e.institution_id)
                  OR public.has_role('kepala_divisi', e.institution_id)
                  OR public.has_role('kepala_unit', e.institution_id)
              )
        )
    );

CREATE POLICY "leave_balances_modify" ON public.leave_balances FOR ALL TO authenticated
    USING (public.is_super_admin() OR public.has_role('admin_hr'))
    WITH CHECK (public.is_super_admin() OR public.has_role('admin_hr'));

-- 10.3 LEAVE REQUESTS
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leave_requests_select" ON public.leave_requests FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    );

CREATE POLICY "leave_requests_insert" ON public.leave_requests FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND status = 'submitted'
        )
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_hr', institution_id)
        )
    );

CREATE POLICY "leave_requests_update" ON public.leave_requests FOR UPDATE TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
        OR (
            employee_id = public.current_employee_id()
            AND status = 'submitted' -- Pegawai hanya boleh update/cancel saat masih submitted
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
        OR (
            employee_id = public.current_employee_id()
            AND status IN ('submitted', 'cancelled')
        )
    );

-- 10.4 APPROVAL INSTANCES & STEPS
ALTER TABLE public.approval_instances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approval_instances_select" ON public.approval_instances FOR SELECT TO authenticated USING (true);
CREATE POLICY "approval_instances_modify" ON public.approval_instances FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.approval_instance_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approval_steps_select" ON public.approval_instance_steps FOR SELECT TO authenticated USING (true);
CREATE POLICY "approval_steps_modify" ON public.approval_instance_steps FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 10.5 APPROVER DELEGATIONS
ALTER TABLE public.approver_delegations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "delegations_select" ON public.approver_delegations FOR SELECT TO authenticated
    USING (
        public.is_super_admin()
        OR delegator_id = public.current_profile_id()
        OR delegate_id = public.current_profile_id()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "delegations_modify" ON public.approver_delegations FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR delegator_id = public.current_profile_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_hr', institution_id)
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR delegator_id = public.current_profile_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_hr', institution_id)
        )
    );

-- 10.6 IN-APP NOTIFICATIONS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT TO authenticated
    USING (recipient_id = public.current_profile_id());

CREATE POLICY "notifications_update" ON public.notifications FOR UPDATE TO authenticated
    USING (recipient_id = public.current_profile_id())
    WITH CHECK (recipient_id = public.current_profile_id());

CREATE POLICY "notifications_insert" ON public.notifications FOR INSERT TO authenticated
    WITH CHECK (true);
