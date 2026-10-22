-- Migration: 20261022000003_documents_and_contracts.sql
-- Description: Private storage, document categories, employee documents, verification workflow, employment contracts, expiry reminders, RLS, and audit triggers

-- 1. HELPER: current_employee_id()
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT employee_id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- 2. DOCUMENT CATEGORIES (Master categories)
CREATE TABLE IF NOT EXISTS public.document_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    is_required BOOLEAN NOT NULL DEFAULT false,
    has_expiry BOOLEAN NOT NULL DEFAULT false,
    default_expiry_reminder_days INTEGER NOT NULL DEFAULT 30,
    allowed_mime_types TEXT[] NOT NULL DEFAULT ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    max_size_bytes BIGINT NOT NULL DEFAULT 5242880, -- 5 MB
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed initial standard categories
INSERT INTO public.document_categories (code, name, description, is_required, has_expiry, default_expiry_reminder_days)
VALUES
    ('ktp_kk', 'KTP & Kartu Keluarga', 'Identitas kependudukan resmi WNI', true, false, 0),
    ('ijazah', 'Ijazah & Transkrip Nilai', 'Dokumen pendidikan formal terakhir', true, false, 0),
    ('sertifikat_syahadah', 'Sertifikat & Syahadah', 'Sertifikat keahlian, tahfidz, atau sanad keilmuan', false, false, 0),
    ('npwp', 'NPWP / Bukti Potong Pajak', 'Nomor Pokok Wajib Pajak untuk kepatuhan fiskal', false, false, 0),
    ('bpjs_kesehatan', 'Kartu BPJS Kesehatan', 'Kepesertaan jaminan kesehatan nasional', false, false, 0),
    ('bpjs_ketenagakerjaan', 'Kartu BPJS Ketenagakerjaan', 'Kepesertaan jaminan sosial ketenagakerjaan', false, false, 0),
    ('sk_pengangkatan', 'Surat Keputusan (SK)', 'SK pengangkatan, mutasi, atau penugasan', false, true, 30),
    ('surat_sehat', 'Surat Keterangan Sehat', 'Surat dokter / bebas narkoba', false, true, 30),
    ('kontrak_kerja', 'Kontrak Kerja (PKWT/PKWTT)', 'Dokumen legal perjanjian kerja', false, true, 90),
    ('lainnya', 'Dokumen Pendukung Lainnya', 'Berkas administrasi pelengkap', false, false, 0)
ON CONFLICT (code) DO NOTHING;

-- 3. EMPLOYEE DOCUMENTS (Private storage metadata & verification lifecycle)
CREATE TABLE IF NOT EXISTS public.employee_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    category_id UUID REFERENCES public.document_categories(id) ON DELETE RESTRICT,
    category_code TEXT NOT NULL,
    title TEXT NOT NULL,
    file_path TEXT NOT NULL, -- Path inside private storage bucket: e.g. "institution_id/employee_id/category/uuid_filename.ext"
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880), -- Maksimum 5 MB
    verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected', 'expired')),
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    rejection_reason TEXT,
    expires_at TIMESTAMPTZ,
    expiry_reminder_days INTEGER NOT NULL DEFAULT 30,
    is_latest BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. EMPLOYMENT CONTRACTS (Multi-contract history & reminder schedule)
CREATE TABLE IF NOT EXISTS public.employment_contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    contract_no TEXT NOT NULL,
    contract_type TEXT NOT NULL CHECK (contract_type IN ('pkwt', 'pkwtt', 'magang', 'probation', 'part_time', 'honor')),
    start_date DATE NOT NULL,
    end_date DATE, -- NULL for permanent (pkwtt)
    effective_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'expiring_soon', 'expired', 'renewed', 'terminated')),
    file_id UUID REFERENCES public.employee_documents(id) ON DELETE SET NULL,
    approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    salary_rate NUMERIC(15, 2),
    notes TEXT,
    reminder_sent_3mo BOOLEAN NOT NULL DEFAULT false,
    reminder_sent_2mo BOOLEAN NOT NULL DEFAULT false,
    reminder_sent_1mo BOOLEAN NOT NULL DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_contract_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

-- 5. INDEXES FOR HIGH-PERFORMANCE SEARCH & EXPIRY SCAN
CREATE INDEX IF NOT EXISTS idx_employee_docs_employee_id ON public.employee_documents(employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_docs_institution_id ON public.employee_documents(institution_id);
CREATE INDEX IF NOT EXISTS idx_employee_docs_verification_status ON public.employee_documents(verification_status);
CREATE INDEX IF NOT EXISTS idx_employee_docs_expires_at ON public.employee_documents(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_employee_docs_category_code ON public.employee_documents(category_code);

CREATE INDEX IF NOT EXISTS idx_contracts_employee_id ON public.employment_contracts(employee_id);
CREATE INDEX IF NOT EXISTS idx_contracts_institution_id ON public.employment_contracts(institution_id);
CREATE INDEX IF NOT EXISTS idx_contracts_status ON public.employment_contracts(status);
CREATE INDEX IF NOT EXISTS idx_contracts_end_date ON public.employment_contracts(end_date) WHERE end_date IS NOT NULL;

-- 6. PRIVATE SUPABASE STORAGE BUCKET CONFIGURATION
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'employee-documents',
            'employee-documents',
            false, -- STRICTLY PRIVATE BUCKET
            5242880, -- 5 MB limit
            ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = false,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    END IF;
END $$;

-- 7. AUDIT TRIGGER FOR EMPLOYEE DOCUMENTS (Upload, Verify, Reject, Replace, Delete)
CREATE OR REPLACE FUNCTION public.log_employee_document_audit()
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
        v_action := 'DOCUMENT_UPLOAD';
        v_reason := 'Pegawai atau Admin mengunggah dokumen: ' || NEW.title;
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (
            v_actor_id,
            v_action,
            'employee_documents',
            NEW.id,
            NULL,
            to_jsonb(NEW),
            v_reason
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.verification_status != NEW.verification_status THEN
            IF NEW.verification_status = 'verified' THEN
                v_action := 'DOCUMENT_VERIFY';
                v_reason := 'Verifikasi dokumen disetujui';
            ELSIF NEW.verification_status = 'rejected' THEN
                v_action := 'DOCUMENT_REJECT';
                v_reason := COALESCE(NEW.rejection_reason, 'Verifikasi dokumen ditolak');
            ELSIF NEW.verification_status = 'expired' THEN
                v_action := 'DOCUMENT_EXPIRED';
                v_reason := 'Masa berlaku dokumen telah habis';
            END IF;
        ELSIF OLD.file_path != NEW.file_path THEN
            v_action := 'DOCUMENT_REPLACE';
            v_reason := 'File dokumen diperbarui/diganti dengan berkas baru';
        ELSE
            v_action := 'DOCUMENT_UPDATE';
            v_reason := 'Perubahan metadata dokumen';
        END IF;

        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (
            v_actor_id,
            v_action,
            'employee_documents',
            NEW.id,
            to_jsonb(OLD),
            to_jsonb(NEW),
            v_reason
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        v_action := 'DOCUMENT_DELETE';
        v_reason := 'Penghapusan berkas dokumen: ' || OLD.title;
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (
            v_actor_id,
            v_action,
            'employee_documents',
            OLD.id,
            to_jsonb(OLD),
            NULL,
            v_reason
        );
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_employee_document ON public.employee_documents;
CREATE TRIGGER trg_audit_employee_document
    AFTER INSERT OR UPDATE OR DELETE ON public.employee_documents
    FOR EACH ROW EXECUTE FUNCTION public.log_employee_document_audit();

-- 8. AUDIT TRIGGER FOR CONTRACTS
CREATE OR REPLACE FUNCTION public.log_employment_contract_audit()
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
        v_action := 'CONTRACT_CREATE';
        v_reason := 'Penerbitan kontrak kerja nomor: ' || NEW.contract_no;
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'employment_contracts', NEW.id, NULL, to_jsonb(NEW), v_reason);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status != NEW.status THEN
            v_action := 'CONTRACT_STATUS_CHANGE';
            v_reason := 'Perubahan status kontrak dari ' || OLD.status || ' ke ' || NEW.status;
        ELSE
            v_action := 'CONTRACT_UPDATE';
            v_reason := 'Pembaruan data kontrak kerja nomor: ' || NEW.contract_no;
        END IF;

        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'employment_contracts', NEW.id, to_jsonb(OLD), to_jsonb(NEW), v_reason);
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        v_action := 'CONTRACT_DELETE';
        v_reason := 'Penghapusan kontrak nomor: ' || OLD.contract_no;
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason)
        VALUES (v_actor_id, v_action, 'employment_contracts', OLD.id, to_jsonb(OLD), NULL, v_reason);
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_employment_contract ON public.employment_contracts;
CREATE TRIGGER trg_audit_employment_contract
    AFTER INSERT OR UPDATE OR DELETE ON public.employment_contracts
    FOR EACH ROW EXECUTE FUNCTION public.log_employment_contract_audit();

-- 9. ROW LEVEL SECURITY (RLS) POLICIES

-- 9.1 DOCUMENT CATEGORIES (Read all authenticated, modify super_admin)
ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "document_categories_select"
    ON public.document_categories FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "document_categories_modify"
    ON public.document_categories FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 9.2 EMPLOYEE DOCUMENTS
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;

-- SELECT Policy:
-- - Super Admin & Pembina: Read according to policy
-- - Admin HR / Mudir: Read all documents in their institution
-- - Pegawai: Read ONLY own documents
CREATE POLICY "docs_select_policy"
    ON public.employee_documents FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

-- INSERT Policy:
-- - Pegawai: Insert own document in own institution
-- - Admin HR / Mudir: Insert document for employee in their institution
-- - Super Admin: Global insert
CREATE POLICY "docs_insert_policy"
    ON public.employee_documents FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            employee_id = public.current_employee_id()
            AND institution_id IN (SELECT public.current_user_institution_ids())
            AND verification_status = 'pending' -- Pegawai can only upload as pending
        )
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

-- UPDATE Policy:
-- - Super Admin: Update all
-- - Admin HR / Mudir: Verify/Reject or update in own institution
-- - Pegawai: Can ONLY update title/notes of own document if still pending or rejected (for re-upload)
CREATE POLICY "docs_update_policy"
    ON public.employee_documents FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            employee_id = public.current_employee_id()
            AND verification_status IN ('pending', 'rejected')
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
        OR (
            employee_id = public.current_employee_id()
            AND verification_status = 'pending' -- Pegawai cannot self-verify!
        )
    );

-- DELETE Policy:
-- - Super Admin & Admin HR in branch can delete
-- - Pegawai can delete own document ONLY if status is 'pending'
CREATE POLICY "docs_delete_policy"
    ON public.employee_documents FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND public.has_role('admin_hr', institution_id)
        )
        OR (
            employee_id = public.current_employee_id()
            AND verification_status = 'pending'
        )
    );

-- 9.3 EMPLOYMENT CONTRACTS
ALTER TABLE public.employment_contracts ENABLE ROW LEVEL SECURITY;

-- SELECT Policy:
-- - Super Admin & Pembina: Read
-- - Admin HR / Mudir: Read contracts in institution
-- - Pegawai: Read own contracts only
-- - Kepala Divisi & Unit: Read contracts of subordinates in their scope
CREATE POLICY "contracts_select_policy"
    ON public.employment_contracts FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR employee_id = public.current_employee_id()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('admin_payroll', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
                OR public.has_role('kepala_divisi', institution_id)
                OR public.has_role('kepala_unit', institution_id)
            )
        )
    );

-- INSERT / UPDATE / DELETE Policy:
-- - Super Admin and Admin HR / Mudir in branch
CREATE POLICY "contracts_modify_policy"
    ON public.employment_contracts FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
        )
    );

-- 9.4 STORAGE OBJECTS POLICIES (Supabase Storage RLS)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        DROP POLICY IF EXISTS "storage_docs_select" ON storage.objects;
        CREATE POLICY "storage_docs_select"
            ON storage.objects FOR SELECT
            TO authenticated
            USING (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR public.is_pembina_yayasan()
                    OR (storage.foldername(name))[2] = (public.current_employee_id())::text
                    OR (storage.foldername(name))[1] IN (SELECT (public.current_user_institution_ids())::text)
                )
            );

        DROP POLICY IF EXISTS "storage_docs_insert" ON storage.objects;
        CREATE POLICY "storage_docs_insert"
            ON storage.objects FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR (storage.foldername(name))[2] = (public.current_employee_id())::text
                    OR (
                        (storage.foldername(name))[1] IN (SELECT (public.current_user_institution_ids())::text)
                        AND public.has_role('admin_hr', ((storage.foldername(name))[1])::uuid)
                    )
                )
            );

        DROP POLICY IF EXISTS "storage_docs_delete" ON storage.objects;
        CREATE POLICY "storage_docs_delete"
            ON storage.objects FOR DELETE
            TO authenticated
            USING (
                bucket_id = 'employee-documents'
                AND (
                    public.is_super_admin()
                    OR (
                        (storage.foldername(name))[1] IN (SELECT (public.current_user_institution_ids())::text)
                        AND public.has_role('admin_hr', ((storage.foldername(name))[1])::uuid)
                    )
                    OR (
                        (storage.foldername(name))[2] = (public.current_employee_id())::text
                        AND EXISTS (
                            SELECT 1 FROM public.employee_documents
                            WHERE file_path = name
                              AND employee_id = public.current_employee_id()
                              AND verification_status = 'pending'
                        )
                    )
                )
            );
    END IF;
END $$;

