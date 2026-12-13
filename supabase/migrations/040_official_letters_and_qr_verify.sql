-- Migration: 040_official_letters_and_qr_verify.sql
-- Description: Tabel Surat Keterangan Resmi (official_letters), RLS berjenjang + anti-self-approval,
--              audit trigger, dan RPC publik verifikasi QR dokumen (verify_document_authenticity)
--              yang hanya mengembalikan inisial tersamarkan tanpa membocorkan gaji/NIK.

-- =========================================================================
-- 1. TABEL OFFICIAL_LETTERS (Surat Keterangan Kerja & SK Resmi)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.official_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
    letter_no TEXT NOT NULL UNIQUE,
    letter_type TEXT NOT NULL CHECK (
        letter_type IN (
            'sk_aktif',
            'sk_tugas',
            'sk_pengangkatan',
            'sk_mutasi',
            'sk_selesai_tugas',
            'surat_rekomendasi'
        )
    ),
    title TEXT NOT NULL,
    purpose TEXT NOT NULL,
    period_label TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'requested' CHECK (
        status IN ('requested', 'issued', 'rejected', 'revoked', 'expired')
    ),
    verification_hash TEXT NOT NULL,
    signer_name TEXT,
    signer_title TEXT,
    notes TEXT,
    rejection_reason TEXT,
    requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    issued_at TIMESTAMPTZ,
    valid_until DATE,
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================================
-- 2. INDEXES
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_official_letters_employee
    ON public.official_letters (employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_official_letters_inst_status
    ON public.official_letters (institution_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_official_letters_letter_no
    ON public.official_letters (upper(letter_no));

-- =========================================================================
-- 3. UPDATED_AT & AUDIT LOG TRIGGERS
-- =========================================================================
CREATE OR REPLACE FUNCTION public.touch_official_letters_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_official_letters_updated_at ON public.official_letters;
CREATE TRIGGER trg_official_letters_updated_at
    BEFORE UPDATE ON public.official_letters
    FOR EACH ROW
    EXECUTE FUNCTION public.touch_official_letters_updated_at();

CREATE OR REPLACE FUNCTION public.audit_official_letters_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_action TEXT;
    v_before JSONB;
    v_after JSONB;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_action := 'official_letter_created';
        v_before := NULL;
        v_after := to_jsonb(NEW);
    ELSIF TG_OP = 'UPDATE' THEN
        v_action := CASE
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'issued' THEN 'official_letter_issued'
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'rejected' THEN 'official_letter_rejected'
            WHEN OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'revoked' THEN 'official_letter_revoked'
            ELSE 'official_letter_updated'
        END;
        v_before := to_jsonb(OLD);
        v_after := to_jsonb(NEW);
    ELSE
        v_action := 'official_letter_deleted';
        v_before := to_jsonb(OLD);
        v_after := NULL;
    END IF;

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
        public.current_profile_id(),
        v_action,
        'official_letter',
        COALESCE(NEW.id, OLD.id),
        v_before,
        v_after,
        COALESCE(NEW.rejection_reason, NEW.purpose, 'official_letter_workflow')
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_official_letters ON public.official_letters;
CREATE TRIGGER trg_audit_official_letters
    AFTER INSERT OR UPDATE OR DELETE ON public.official_letters
    FOR EACH ROW
    EXECUTE FUNCTION public.audit_official_letters_mutation();

-- =========================================================================
-- 4. ROW LEVEL SECURITY (RLS) & HAK AKSES
-- =========================================================================
ALTER TABLE public.official_letters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.official_letters FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.official_letters TO authenticated;

DROP POLICY IF EXISTS "official_letters_select" ON public.official_letters;
CREATE POLICY "official_letters_select"
    ON public.official_letters FOR SELECT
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

DROP POLICY IF EXISTS "official_letters_insert" ON public.official_letters;
CREATE POLICY "official_letters_insert"
    ON public.official_letters FOR INSERT
    TO authenticated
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
            AND status = 'requested'
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

DROP POLICY IF EXISTS "official_letters_update" ON public.official_letters;
CREATE POLICY "official_letters_update"
    ON public.official_letters FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (
            institution_id IN (SELECT public.current_user_institution_ids())
            AND (
                public.has_role('admin_hr', institution_id)
                OR public.has_role('kepala_cabang', institution_id)
            )
            AND employee_id IS DISTINCT FROM public.current_employee_id()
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
            AND employee_id IS DISTINCT FROM public.current_employee_id()
        )
    );

-- =========================================================================
-- 5. HELPER MASKING NAMA & RPC VERIFIKASI PUBLIK
-- =========================================================================
CREATE OR REPLACE FUNCTION public.mask_person_initials(p_full_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_parts TEXT[];
    v_part TEXT;
    v_out TEXT[] := ARRAY[]::TEXT[];
    v_clean TEXT;
BEGIN
    v_clean := trim(COALESCE(p_full_name, ''));
    IF v_clean = '' THEN
        RETURN 'P***';
    END IF;

    v_parts := regexp_split_to_array(v_clean, '\s+');
    FOREACH v_part IN ARRAY v_parts LOOP
        IF length(v_part) > 0 THEN
            v_out := array_append(v_out, left(v_part, 1) || '***');
        END IF;
    END LOOP;

    RETURN array_to_string(v_out, ' ');
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_document_authenticity(
    p_doc_type TEXT,
    p_doc_no TEXT,
    p_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_doc_type TEXT := lower(trim(COALESCE(p_doc_type, '')));
    v_doc_no TEXT := upper(trim(COALESCE(p_doc_no, '')));
    v_hash TEXT := upper(trim(COALESCE(p_hash, '')));
    v_pay RECORD;
    v_letter RECORD;
    v_effective_status TEXT;
BEGIN
    IF v_doc_no = '' OR v_doc_type NOT IN ('paycheck', 'letter') THEN
        RETURN jsonb_build_object(
            'found', false,
            'status', 'not_found',
            'doc_type', v_doc_type,
            'doc_no', v_doc_no,
            'message', 'Nomor dokumen atau jenis dokumen tidak valid.'
        );
    END IF;

    IF v_doc_type = 'paycheck' THEN
        SELECT
            pc.paycheck_no,
            pc.status,
            pc.verification_hash,
            COALESCE(pc.published_at, pc.created_at) AS issued_at,
            emp.full_name,
            inst.name AS institution_name,
            pp.hijri_month_name,
            pp.hijri_year,
            pp.period_code
        INTO v_pay
        FROM public.paychecks pc
        JOIN public.employees emp ON emp.id = pc.employee_id
        JOIN public.institutions inst ON inst.id = pc.institution_id
        JOIN public.payroll_periods pp ON pp.id = pc.period_id
        WHERE upper(pc.paycheck_no) = v_doc_no
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'found', false,
                'status', 'not_found',
                'doc_type', 'paycheck',
                'doc_no', v_doc_no,
                'message', 'Slip gaji dengan nomor tersebut tidak ditemukan.'
            );
        END IF;

        IF v_hash <> '' AND upper(COALESCE(v_pay.verification_hash, '')) <> v_hash THEN
            RETURN jsonb_build_object(
                'found', false,
                'status', 'hash_mismatch',
                'doc_type', 'paycheck',
                'doc_no', v_pay.paycheck_no,
                'message', 'Kode verifikasi digital tidak cocok dengan dokumen resmi.'
            );
        END IF;

        v_effective_status := CASE
            WHEN v_pay.status = 'cancelled' THEN 'cancelled'
            WHEN v_pay.status IN ('published', 'locked', 'reissued') THEN 'valid'
            ELSE 'draft'
        END;

        RETURN jsonb_build_object(
            'found', true,
            'status', v_effective_status,
            'doc_type', 'paycheck',
            'doc_no', v_pay.paycheck_no,
            'title', 'Slip Gaji Resmi Elektronik',
            'holder_initials', public.mask_person_initials(v_pay.full_name),
            'institution_name', v_pay.institution_name,
            'period_label', COALESCE(v_pay.hijri_month_name || ' ' || v_pay.hijri_year || ' H', v_pay.period_code),
            'issued_at', v_pay.issued_at,
            'hash_verified', (v_hash <> '' AND upper(COALESCE(v_pay.verification_hash, '')) = v_hash),
            'message', CASE
                WHEN v_effective_status = 'valid' THEN 'Dokumen slip gaji terdaftar sah di sistem Yayasan Ponpes At Tibyan.'
                WHEN v_effective_status = 'cancelled' THEN 'Dokumen slip gaji ini telah dibatalkan atau digantikan edisi baru.'
                ELSE 'Dokumen masih berstatus draf internal.'
            END
        );
    END IF;

    -- v_doc_type = 'letter'
    SELECT
        ol.letter_no,
        ol.letter_type,
        ol.title,
        ol.status,
        ol.verification_hash,
        ol.period_label,
        ol.signer_name,
        ol.signer_title,
        ol.issued_at,
        ol.valid_until,
        emp.full_name,
        inst.name AS institution_name
    INTO v_letter
    FROM public.official_letters ol
    JOIN public.employees emp ON emp.id = ol.employee_id
    JOIN public.institutions inst ON inst.id = ol.institution_id
    WHERE upper(ol.letter_no) = v_doc_no
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'found', false,
            'status', 'not_found',
            'doc_type', 'letter',
            'doc_no', v_doc_no,
            'message', 'Surat keterangan resmi dengan nomor tersebut tidak ditemukan.'
        );
    END IF;

    IF v_hash <> '' AND upper(COALESCE(v_letter.verification_hash, '')) <> v_hash THEN
        RETURN jsonb_build_object(
            'found', false,
            'status', 'hash_mismatch',
            'doc_type', 'letter',
            'doc_no', v_letter.letter_no,
            'message', 'Kode verifikasi QR tidak cocok dengan arsip surat resmi.'
        );
    END IF;

    v_effective_status := CASE
        WHEN v_letter.status = 'revoked' THEN 'revoked'
        WHEN v_letter.status = 'rejected' THEN 'revoked'
        WHEN v_letter.status = 'expired' OR (v_letter.valid_until IS NOT NULL AND v_letter.valid_until < CURRENT_DATE) THEN 'expired'
        WHEN v_letter.status = 'issued' THEN 'valid'
        ELSE 'pending'
    END;

    RETURN jsonb_build_object(
        'found', true,
        'status', v_effective_status,
        'doc_type', 'letter',
        'doc_no', v_letter.letter_no,
        'letter_type', v_letter.letter_type,
        'title', v_letter.title,
        'holder_initials', public.mask_person_initials(v_letter.full_name),
        'institution_name', v_letter.institution_name,
        'period_label', v_letter.period_label,
        'signer_name', CASE WHEN v_effective_status = 'valid' THEN v_letter.signer_name ELSE NULL END,
        'signer_title', CASE WHEN v_effective_status = 'valid' THEN v_letter.signer_title ELSE NULL END,
        'issued_at', v_letter.issued_at,
        'valid_until', v_letter.valid_until,
        'hash_verified', (v_hash <> '' AND upper(COALESCE(v_letter.verification_hash, '')) = v_hash),
        'message', CASE
            WHEN v_effective_status = 'valid' THEN 'Surat keterangan resmi terdaftar sah dan aktif.'
            WHEN v_effective_status = 'expired' THEN 'Masa berlaku surat keterangan ini telah berakhir.'
            WHEN v_effective_status = 'revoked' THEN 'Surat keterangan ini telah dicabut atau tidak lagi berlaku.'
            ELSE 'Surat keterangan masih dalam proses pengajuan/verifikasi HR.'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_document_authenticity(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_document_authenticity(TEXT, TEXT, TEXT) TO anon, authenticated;
