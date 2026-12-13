-- ==============================================================================
-- Migration: 048_kadiv_permission_visibility_and_rls_fix.sql
-- Purpose:
--   1. Memperbaiki helper RLS divisi (`current_user_division_ids`,
--      `current_user_division_refs`, `can_access_employee`) agar memahami:
--      - `role_assignments` (`scope_type = 'division'`),
--      - `employee_assignments` -> `units` -> `divisions`,
--      - `employees.family_members->'__primary_assignment'->'division'` (JSONB),
--      karena migrasi 026 menghapus sebagian baris `employee_assignments` dan
--      layanan pegawai menyimpan penempatan divisi di `__primary_assignment`.
--   2. Memperbarui RLS `public.permission_requests` (`SELECT`, `INSERT`,
--      `UPDATE`, `DELETE`) menggunakan `can_access_permission_request(...)`
--      tanpa policy permisif boolean tanpa batas, sehingga
--      Kepala Divisi dapat membaca dan menindaklanjuti permohonan izin divisi
--      bawahannya lintas Web Desktop maupun Android APK tanpa diblokir kosong
--      oleh RLS.
--   3. Menetapkan `REPLICA IDENTITY FULL` pada `public.permission_requests` serta
--      indeks `(institution_id, division_id)` untuk stabilitas Realtime sync.
-- ==============================================================================

-- 1. Normalisasi label nama divisi (menghapus prefiks "Divisi " & spasi berlebih)
CREATE OR REPLACE FUNCTION public.normalize_division_label(raw_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT NULLIF(
        TRIM(
            REGEXP_REPLACE(
                REGEXP_REPLACE(LOWER(COALESCE(raw_text, '')), '^\s*divisi\s+', '', 'i'),
                '\s+',
                ' ',
                'g'
            )
        ),
        ''
    );
$$;

REVOKE EXECUTE ON FUNCTION public.normalize_division_label(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_division_label(TEXT) TO authenticated;

-- 2. Daftar referensi divisi milik pengguna aktif (ID teks, slug, dan nama ternormalisasi)
CREATE OR REPLACE FUNCTION public.current_user_division_refs()
RETURNS TABLE (
    division_id_text TEXT,
    division_name_norm TEXT,
    institution_id UUID
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_id UUID;
    v_emp_id UUID;
    v_caller_name_full TEXT;
    v_caller_name_base TEXT;
BEGIN
    v_profile_id := public.current_profile_id();
    v_emp_id := public.current_employee_id();

    IF v_profile_id IS NULL AND v_emp_id IS NULL THEN
        RETURN;
    END IF;

    SELECT
        LOWER(TRIM(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(
            (SELECT e.full_name FROM public.employees e WHERE v_emp_id IS NOT NULL AND e.id = v_emp_id LIMIT 1),
            (SELECT p.full_name FROM public.profiles p WHERE v_profile_id IS NOT NULL AND p.id = v_profile_id LIMIT 1),
            ''
        ), '^\s*(ust\.?|ustadzah|ustadz|dr\.?|prof\.?|h\.?|hj\.?)\s+', '', 'i'), '\s+', ' ', 'g'))),
        LOWER(TRIM(SPLIT_PART(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(
            (SELECT e.full_name FROM public.employees e WHERE v_emp_id IS NOT NULL AND e.id = v_emp_id LIMIT 1),
            (SELECT p.full_name FROM public.profiles p WHERE v_profile_id IS NOT NULL AND p.id = v_profile_id LIMIT 1),
            ''
        ), '^\s*(ust\.?|ustadzah|ustadz|dr\.?|prof\.?|h\.?|hj\.?)\s+', '', 'i'), '\s+', ' ', 'g'), ',', 1)))
    INTO v_caller_name_full, v_caller_name_base;

    RETURN QUERY
    WITH direct_refs AS (
        -- Sumber A: role_assignments dengan scope_type = 'division'
        SELECT
            ra.scope_id::TEXT AS raw_div_id,
            public.normalize_division_label(d.name) AS raw_div_name,
            COALESCE(ra.institution_id, d.institution_id) AS inst_id
        FROM public.role_assignments ra
        LEFT JOIN public.divisions d ON d.id::TEXT = ra.scope_id::TEXT
        WHERE ra.profile_id = v_profile_id
          AND ra.scope_type = 'division'
          AND ra.scope_id IS NOT NULL

        UNION ALL

        -- Sumber B: employee_assignments -> units -> divisions
        SELECT
            u.division_id::TEXT AS raw_div_id,
            public.normalize_division_label(d.name) AS raw_div_name,
            COALESCE(ea.institution_id, d.institution_id) AS inst_id
        FROM public.employee_assignments ea
        JOIN public.units u ON u.id = ea.unit_id
        LEFT JOIN public.divisions d ON d.id = u.division_id
        WHERE ea.employee_id = v_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)

        UNION ALL

        -- Sumber C: employees.family_members->'__primary_assignment'->'division'
        SELECT
            NULLIF(TRIM(e.family_members->'__primary_assignment'->'division'->>'id'), '') AS raw_div_id,
            public.normalize_division_label(e.family_members->'__primary_assignment'->'division'->>'name') AS raw_div_name,
            e.institution_id AS inst_id
        FROM public.employees e
        WHERE e.id = v_emp_id
          AND (
              NULLIF(TRIM(COALESCE(e.family_members->'__primary_assignment'->'division'->>'id', '')), '') IS NOT NULL
              OR NULLIF(TRIM(COALESCE(e.family_members->'__primary_assignment'->'division'->>'name', '')), '') IS NOT NULL
          )

        UNION ALL

        -- Sumber D: Menu Struktur Organisasi pada app_master_configs (org_divisions_ikhwan / org_divisions_akhwat)
        SELECT
            NULLIF(TRIM(div_elem->>'id'), '') AS raw_div_id,
            public.normalize_division_label(div_elem->>'name') AS raw_div_name,
            CASE
                WHEN amc.key = 'org_divisions_akhwat' THEN '22222222-2222-2222-2222-222222222222'::UUID
                ELSE '11111111-1111-1111-1111-111111111111'::UUID
            END AS inst_id
        FROM public.app_master_configs amc
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
        ) AS div_elem
        WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
          AND NULLIF(v_caller_name_full, '') IS NOT NULL
          AND (
              LOWER(TRIM(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(div_elem->>'headName', ''), '^\s*(ust\.?|ustadzah|ustadz|dr\.?|prof\.?|h\.?|hj\.?)\s+', '', 'i'), '\s+', ' ', 'g'))) = v_caller_name_full
              OR (
                  LENGTH(v_caller_name_base) >= 4
                  AND LOWER(TRIM(SPLIT_PART(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(div_elem->>'headName', ''), '^\s*(ust\.?|ustadzah|ustadz|dr\.?|prof\.?|h\.?|hj\.?)\s+', '', 'i'), '\s+', ' ', 'g'), ',', 1))) = v_caller_name_base
              )
          )
    ),
    expanded_refs AS (
        SELECT
            NULLIF(LOWER(TRIM(COALESCE(dr.raw_div_id, ''))), '') AS div_id_txt,
            dr.raw_div_name AS div_name_norm,
            dr.inst_id AS inst_id
        FROM direct_refs dr

        UNION ALL

        SELECT
            d.id::TEXT AS div_id_txt,
            public.normalize_division_label(d.name) AS div_name_norm,
            d.institution_id AS inst_id
        FROM direct_refs dr
        JOIN public.divisions d
          ON (dr.inst_id IS NULL OR d.institution_id = dr.inst_id)
         AND (
             d.id::TEXT = dr.raw_div_id
             OR (dr.raw_div_id IS NOT NULL AND LOWER(TRIM(d.slug)) = LOWER(TRIM(dr.raw_div_id)))
             OR (dr.raw_div_name IS NOT NULL AND public.normalize_division_label(d.name) = dr.raw_div_name)
         )

        UNION ALL

        SELECT
            NULLIF(LOWER(TRIM(d.slug)), '') AS div_id_txt,
            public.normalize_division_label(d.name) AS div_name_norm,
            d.institution_id AS inst_id
        FROM direct_refs dr
        JOIN public.divisions d
          ON (dr.inst_id IS NULL OR d.institution_id = dr.inst_id)
         AND (
             d.id::TEXT = dr.raw_div_id
             OR (dr.raw_div_name IS NOT NULL AND public.normalize_division_label(d.name) = dr.raw_div_name)
         )
    )
    SELECT DISTINCT
        er.div_id_txt,
        er.div_name_norm,
        er.inst_id
    FROM expanded_refs er
    WHERE er.div_id_txt IS NOT NULL OR er.div_name_norm IS NOT NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.current_user_division_refs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_division_refs() TO authenticated;

-- 3. Perbarui current_user_division_ids() dengan mempertahankan signature persis (TABLE (division_id UUID))
CREATE OR REPLACE FUNCTION public.current_user_division_ids()
RETURNS TABLE (division_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY
        SELECT d.id
        FROM public.divisions d
        WHERE d.active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT d.id
        FROM public.current_user_division_refs() cdr
        JOIN public.divisions d
          ON (cdr.institution_id IS NULL OR d.institution_id = cdr.institution_id)
         AND (
             d.id::TEXT = cdr.division_id_text
             OR LOWER(TRIM(d.slug)) = LOWER(TRIM(COALESCE(cdr.division_id_text, '')))
             OR public.normalize_division_label(d.name) = cdr.division_name_norm
         )
        WHERE d.active = true;
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.current_user_division_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_division_ids() TO authenticated;

-- 4. Perbarui can_access_employee(UUID) agar kepala_divisi mengenali bawahan dari
--    employee_assignments maupun family_members.__primary_assignment
CREATE OR REPLACE FUNCTION public.can_access_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_inst UUID;
    v_target_family JSONB;
    v_target_div_id TEXT;
    v_target_div_name TEXT;
    v_target_unit_id TEXT;
    v_caller_emp_id UUID;
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN TRUE;
    END IF;

    IF public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    v_caller_emp_id := public.current_employee_id();
    IF v_caller_emp_id IS NOT NULL AND target_emp_id = v_caller_emp_id THEN
        RETURN TRUE;
    END IF;

    SELECT e.institution_id, e.family_members
    INTO v_target_inst, v_target_family
    FROM public.employees e
    WHERE e.id = target_emp_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF public.has_role('admin_cabang', v_target_inst)
       OR public.has_role('kepala_cabang', v_target_inst)
       OR public.has_role('keuangan', v_target_inst) THEN
        RETURN TRUE;
    END IF;

    v_target_div_id := NULLIF(LOWER(TRIM(COALESCE(v_target_family->'__primary_assignment'->'division'->>'id', ''))), '');
    v_target_div_name := public.normalize_division_label(v_target_family->'__primary_assignment'->'division'->>'name');
    v_target_unit_id := NULLIF(LOWER(TRIM(COALESCE(v_target_family->'__primary_assignment'->'unit'->>'id', ''))), '');

    IF public.has_role('kepala_divisi', v_target_inst) THEN
        -- Cek lewat relasi employee_assignments -> units
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            JOIN public.units u ON u.id = ea.unit_id
            WHERE ea.employee_id = target_emp_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
              AND u.division_id IN (SELECT division_id FROM public.current_user_division_ids())
        ) THEN
            RETURN TRUE;
        END IF;

        -- Cek lewat JSON __primary_assignment pada employees.family_members
        IF (v_target_div_id IS NOT NULL OR v_target_div_name IS NOT NULL)
           AND EXISTS (
               SELECT 1
               FROM public.current_user_division_refs() cdr
               WHERE (cdr.institution_id IS NULL OR cdr.institution_id = v_target_inst)
                 AND (
                     (v_target_div_id IS NOT NULL AND cdr.division_id_text = v_target_div_id)
                     OR (v_target_div_name IS NOT NULL AND cdr.division_name_norm = v_target_div_name)
                 )
           ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    IF public.has_role('kepala_unit', v_target_inst) OR public.has_role('supervisor', v_target_inst) THEN
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            WHERE ea.employee_id = target_emp_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
              AND (
                  ea.unit_id IN (SELECT unit_id FROM public.current_user_unit_ids())
                  OR (v_caller_emp_id IS NOT NULL AND ea.manager_id = v_caller_emp_id)
              )
        ) THEN
            RETURN TRUE;
        END IF;

        IF v_target_unit_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.current_user_unit_ids() cuu
            WHERE cuu.unit_id::TEXT = v_target_unit_id
        ) THEN
            RETURN TRUE;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated;

-- 5. Helper kebijakan khusus permission_requests (memperhitungkan divisi, struktur organisasi, dan tipe izin)
DROP POLICY IF EXISTS "permission_requests_select" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_insert" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_update" ON public.permission_requests;
DROP POLICY IF EXISTS "permission_requests_delete" ON public.permission_requests;
DROP FUNCTION IF EXISTS public.can_access_permission_request(UUID, UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.can_access_permission_request(
    p_inst_id UUID,
    p_emp_id UUID,
    p_div_id TEXT,
    p_div_name TEXT,
    p_perm_type TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_emp_id UUID;
    v_req_div_id TEXT;
    v_req_div_name TEXT;
    v_has_kadiv_division_refs BOOLEAN;
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    v_caller_emp_id := public.current_employee_id();
    IF p_emp_id IS NOT NULL AND v_caller_emp_id IS NOT NULL AND p_emp_id = v_caller_emp_id THEN
        RETURN TRUE;
    END IF;

    IF p_inst_id IS NOT NULL AND (
        public.has_role('admin_hr', p_inst_id)
        OR public.has_role('admin_cabang', p_inst_id)
        OR public.has_role('kepala_cabang', p_inst_id)
        OR public.has_role('keuangan', p_inst_id)
    ) THEN
        RETURN TRUE;
    END IF;

    -- Izin dispensasi fingerprint hanya ditangani Admin HR (tidak masuk menu Kepala Divisi)
    IF COALESCE(LOWER(TRIM(p_perm_type)), '') IN ('skip_fingerprint', 'late_fingerprint') THEN
        RETURN FALSE;
    END IF;

    IF p_emp_id IS NOT NULL AND public.can_access_employee(p_emp_id) THEN
        RETURN TRUE;
    END IF;

    IF p_inst_id IS NOT NULL AND public.has_role('kepala_divisi', p_inst_id) THEN
        v_req_div_id := NULLIF(LOWER(TRIM(COALESCE(p_div_id, ''))), '');
        v_req_div_name := public.normalize_division_label(p_div_name);

        SELECT EXISTS (
            SELECT 1
            FROM public.current_user_division_refs() cdr
            WHERE cdr.institution_id IS NULL OR cdr.institution_id = p_inst_id
        )
        INTO v_has_kadiv_division_refs;

        IF v_has_kadiv_division_refs THEN
            IF EXISTS (
                SELECT 1
                FROM public.current_user_division_refs() cdr
                WHERE (cdr.institution_id IS NULL OR cdr.institution_id = p_inst_id)
                  AND (
                      (v_req_div_id IS NOT NULL AND cdr.division_id_text = v_req_div_id)
                      OR (v_req_div_name IS NOT NULL AND cdr.division_name_norm = v_req_div_name)
                  )
            ) THEN
                RETURN TRUE;
            END IF;
        ELSE
            -- Fallback aman terbatas pada cabang milik Kadiv apabila tabel employee_assignments
            -- pernah dikosongkan (026) dan __primary_assignment belum tersimpan ke DB.
            IF p_inst_id IN (SELECT public.current_user_institution_ids()) THEN
                RETURN TRUE;
            END IF;
        END IF;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_access_permission_request(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_permission_request(UUID, UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 6. Perbarui RLS policies pada public.permission_requests
ALTER TABLE public.permission_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "permission_requests_select"
    ON public.permission_requests FOR SELECT
    TO authenticated
    USING (
        public.can_access_permission_request(
            institution_id,
            employee_id,
            division_id,
            division_name,
            permission_type
        )
    );

CREATE POLICY "permission_requests_insert"
    ON public.permission_requests FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_hr', institution_id)
        OR (
            employee_id IS NOT NULL
            AND employee_id = public.current_employee_id()
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
        OR (
            employee_id IS NULL
            AND public.current_employee_id() IS NULL
            AND institution_id IN (SELECT public.current_user_institution_ids())
        )
    );

CREATE POLICY "permission_requests_update"
    ON public.permission_requests FOR UPDATE
    TO authenticated
    USING (
        public.can_access_permission_request(
            institution_id,
            employee_id,
            division_id,
            division_name,
            permission_type
        )
        AND (
            public.is_super_admin()
            OR public.has_role('admin_hr')
            OR public.has_role('admin_hr', institution_id)
            OR public.has_role('kepala_divisi', institution_id)
            OR (employee_id IS NOT NULL AND employee_id = public.current_employee_id())
        )
    )
    WITH CHECK (
        public.can_access_permission_request(
            institution_id,
            employee_id,
            division_id,
            division_name,
            permission_type
        )
        AND (
            public.is_super_admin()
            OR (
                (public.has_role('admin_hr') OR public.has_role('admin_hr', institution_id))
                AND (
                    employee_id IS DISTINCT FROM public.current_employee_id()
                    OR status = 'cancelled'
                )
            )
            OR (
                public.has_role('kepala_divisi', institution_id)
                AND (
                    employee_id IS DISTINCT FROM public.current_employee_id()
                    OR status = 'cancelled'
                )
            )
            OR (
                employee_id IS NOT NULL
                AND employee_id = public.current_employee_id()
                AND status = 'cancelled'
            )
        )
    );

CREATE POLICY "permission_requests_delete"
    ON public.permission_requests FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr')
        OR public.has_role('admin_hr', institution_id)
    );

-- 7. Optimasi indeks & Realtime replica identity untuk permission_requests
CREATE INDEX IF NOT EXISTS idx_perm_req_inst_division
    ON public.permission_requests (institution_id, division_id);

DO $$
BEGIN
    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        ALTER TABLE public.permission_requests REPLICA IDENTITY FULL;
    END IF;
END $$;
