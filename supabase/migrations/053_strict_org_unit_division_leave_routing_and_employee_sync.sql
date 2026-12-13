-- ============================================================================
-- Migration: 053_strict_org_unit_division_leave_routing_and_employee_sync.sql
-- Description:
--   1. Automatically synchronizes Struktur Organisasi Yayasan configurations
--      (`org_divisions_ikhwan` / `org_divisions_akhwat` in `app_master_configs`)
--      into `public.employees` (`family_members->__primary_assignment` and
--      `personnel_status`) via trigger + immediate one-time backfill, so
--      Kepala Divisi, Kepala Unit, and Staf Anggota Unit auto-populate in
--      Data Pegawai.
--   2. Adds `public.normalize_org_person_label(TEXT)` and
--      `public.current_user_unit_refs()` helpers for unit-level RLS matching.
--   3. Tightens `public.can_access_employee(UUID)` and
--      `public.can_access_leave_request(UUID, UUID, UUID)` so `kepala_unit`
--      and `kepala_divisi` ONLY see and approve employees/leave requests from
--      their own Unit or Division (while preserving `pimpinan_pesantren`,
--      `kepala_cabang`, `admin_hr`, `pembina_yayasan`, and `super_admin`
--      oversight and active `approver_delegations`).
--   4. Strictly enforces `SECURITY DEFINER`, `SET search_path = public`,
--      least-privilege `REVOKE ALL`, and zero wildcard policies.
-- ============================================================================

ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personnel_status TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS secondary_positions TEXT[];

-- 1. Person name normalizer matching client-side organizationService
CREATE OR REPLACE FUNCTION public.normalize_org_person_label(raw_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_clean TEXT;
BEGIN
    v_clean := LOWER(TRIM(COALESCE(raw_text, '')));
    IF v_clean IN ('', '-', 'n/a', 'belum ditunjuk', 'belum ada', 'belum dikonfigurasi') THEN
        RETURN NULL;
    END IF;

    -- Strip degree suffixes after comma
    v_clean := SPLIT_PART(v_clean, ',', 1);
    -- Strip common Indonesian/Arabic honorific prefixes
    v_clean := REGEXP_REPLACE(
        v_clean,
        '^\s*((ust\.?|ustadzah|ustadz|prof\.?|dr\.?|drs\.?|dra\.?|ir\.?|h\.?|hj\.)\s+)+',
        '',
        'i'
    );
    v_clean := TRIM(REGEXP_REPLACE(REGEXP_REPLACE(v_clean, '[^a-z0-9\s]', ' ', 'g'), '\s+', ' ', 'g'));

    IF LENGTH(v_clean) < 4 THEN
        RETURN NULL;
    END IF;
    RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_org_person_label(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalize_org_person_label(TEXT) TO authenticated, service_role;

-- 2. Resolve caller's managed unit references (from role_assignments, employee_assignments, JSONB, and app_master_configs)
CREATE OR REPLACE FUNCTION public.current_user_unit_refs()
RETURNS TABLE (
    unit_id_text TEXT,
    unit_code_norm TEXT,
    unit_name_norm TEXT,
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
    v_caller_norm TEXT;
BEGIN
    v_profile_id := public.current_profile_id();
    v_emp_id := public.current_employee_id();

    IF v_profile_id IS NULL AND v_emp_id IS NULL THEN
        RETURN;
    END IF;

    SELECT public.normalize_org_person_label(
        COALESCE(
            (SELECT e.full_name FROM public.employees e WHERE v_emp_id IS NOT NULL AND e.id = v_emp_id LIMIT 1),
            (SELECT p.full_name FROM public.profiles p WHERE v_profile_id IS NOT NULL AND p.id = v_profile_id LIMIT 1),
            ''
        )
    )
    INTO v_caller_norm;

    RETURN QUERY
    WITH unit_sources AS (
        -- Source A: role_assignments with scope_type = 'unit'
        SELECT
            LOWER(TRIM(ra.scope_id::TEXT)) AS u_id,
            LOWER(TRIM(COALESCE(u.slug, ''))) AS u_code,
            NULLIF(TRIM(LOWER(REGEXP_REPLACE(COALESCE(u.name, ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))), '') AS u_name,
            LOWER(TRIM(COALESCE(u.division_id::TEXT, ''))) AS d_id,
            public.normalize_division_label(d.name) AS d_name,
            COALESCE(ra.institution_id, d.institution_id) AS inst_id
        FROM public.role_assignments ra
        LEFT JOIN public.units u ON u.id::TEXT = ra.scope_id::TEXT
        LEFT JOIN public.divisions d ON d.id = u.division_id
        WHERE ra.profile_id = v_profile_id
          AND ra.scope_type = 'unit'
          AND ra.scope_id IS NOT NULL

        UNION ALL

        -- Source B: employee_assignments for caller
        SELECT
            LOWER(TRIM(ea.unit_id::TEXT)) AS u_id,
            LOWER(TRIM(COALESCE(u.slug, ''))) AS u_code,
            NULLIF(TRIM(LOWER(REGEXP_REPLACE(COALESCE(u.name, ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))), '') AS u_name,
            LOWER(TRIM(COALESCE(u.division_id::TEXT, ''))) AS d_id,
            public.normalize_division_label(d.name) AS d_name,
            COALESCE(ea.institution_id, d.institution_id) AS inst_id
        FROM public.employee_assignments ea
        LEFT JOIN public.units u ON u.id = ea.unit_id
        LEFT JOIN public.divisions d ON d.id = u.division_id
        WHERE ea.employee_id = v_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)

        UNION ALL

        -- Source C: caller employee JSONB __primary_assignment when holding kepala_unit / supervisor
        SELECT
            LOWER(TRIM(COALESCE(e.family_members->'__primary_assignment'->'unit'->>'id', e.family_members->'__primary_assignment'->>'unit_id', ''))) AS u_id,
            LOWER(TRIM(COALESCE(e.family_members->'__primary_assignment'->'unit'->>'code', ''))) AS u_code,
            NULLIF(TRIM(LOWER(REGEXP_REPLACE(COALESCE(e.family_members->'__primary_assignment'->'unit'->>'name', ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))), '') AS u_name,
            LOWER(TRIM(COALESCE(e.family_members->'__primary_assignment'->'division'->>'id', ''))) AS d_id,
            public.normalize_division_label(e.family_members->'__primary_assignment'->'division'->>'name') AS d_name,
            e.institution_id AS inst_id
        FROM public.employees e
        WHERE e.id = v_emp_id
          AND (
              public.has_role('kepala_unit', e.institution_id)
              OR public.has_role('supervisor', e.institution_id)
          )
          AND (
              NULLIF(TRIM(COALESCE(e.family_members->'__primary_assignment'->'unit'->>'id', e.family_members->'__primary_assignment'->>'unit_id', '')), '') IS NOT NULL
              OR NULLIF(TRIM(COALESCE(e.family_members->'__primary_assignment'->'unit'->>'name', '')), '') IS NOT NULL
          )

        UNION ALL

        -- Source D: app_master_configs (org_divisions_ikhwan / org_divisions_akhwat) where caller is unit headName
        SELECT
            LOWER(TRIM(COALESCE(unit_elem->>'id', ''))) AS u_id,
            LOWER(TRIM(COALESCE(unit_elem->>'code', ''))) AS u_code,
            NULLIF(TRIM(LOWER(REGEXP_REPLACE(COALESCE(unit_elem->>'name', ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))), '') AS u_name,
            LOWER(TRIM(COALESCE(div_elem->>'id', ''))) AS d_id,
            public.normalize_division_label(div_elem->>'name') AS d_name,
            CASE
                WHEN amc.key = 'org_divisions_akhwat' THEN '22222222-2222-2222-2222-222222222222'::UUID
                ELSE '11111111-1111-1111-1111-111111111111'::UUID
            END AS inst_id
        FROM public.app_master_configs amc
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
        ) AS div_elem
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(div_elem->'units') = 'array' THEN div_elem->'units' ELSE '[]'::jsonb END
        ) AS unit_elem
        WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
          AND v_caller_norm IS NOT NULL
          AND public.normalize_org_person_label(unit_elem->>'headName') = v_caller_norm
    )
    SELECT DISTINCT
        NULLIF(us.u_id, ''),
        NULLIF(us.u_code, ''),
        NULLIF(us.u_name, ''),
        NULLIF(us.d_id, ''),
        us.d_name,
        us.inst_id
    FROM unit_sources us
    WHERE NULLIF(us.u_id, '') IS NOT NULL
       OR NULLIF(us.u_code, '') IS NOT NULL
       OR NULLIF(us.u_name, '') IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.current_user_unit_refs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_unit_refs() TO authenticated, service_role;

-- 3. Automatic server-side sync from Struktur Organisasi (`app_master_configs`) into `public.employees`
CREATE OR REPLACE FUNCTION public.sync_org_structure_to_employees(p_config_key TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rec RECORD;
    v_div JSONB;
    v_unit_rec RECORD;
    v_emp RECORD;
    v_inst_id UUID;
    v_div_head_norm TEXT;
    v_unit_head_norm TEXT;
    v_new_asg JSONB;
    v_pos_obj JSONB;
    v_existing_pos JSONB;
    v_existing_pos_code TEXT;
    v_existing_pos_name TEXT;
    v_is_stale_structural BOOLEAN;
    v_next_personnel TEXT;
    v_member_id JSONB;
    v_prev_unit_name TEXT;
    v_prev_unit_id TEXT;
    v_next_secondary TEXT[];
    v_unit_in_div BOOLEAN;
BEGIN
    FOR v_rec IN
        SELECT amc.key, amc.value
        FROM public.app_master_configs amc
        WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
          AND (p_config_key IS NULL OR amc.key = p_config_key)
          AND jsonb_typeof(amc.value) = 'array'
    LOOP
        v_inst_id := CASE
            WHEN v_rec.key = 'org_divisions_akhwat' THEN '22222222-2222-2222-2222-222222222222'::UUID
            ELSE '11111111-1111-1111-1111-111111111111'::UUID
        END;

        -- Pass 1: Explicit Unit Staff memberIds
        FOR v_div IN
            SELECT value FROM jsonb_array_elements(v_rec.value)
        LOOP
            IF jsonb_typeof(v_div->'units') = 'array' THEN
                FOR v_unit_rec IN
                    SELECT value AS u FROM jsonb_array_elements(v_div->'units')
                LOOP
                    IF jsonb_typeof(v_unit_rec.u->'memberIds') = 'array' THEN
                        FOR v_member_id IN
                            SELECT value FROM jsonb_array_elements(v_unit_rec.u->'memberIds')
                        LOOP
                            FOR v_emp IN
                                SELECT id, institution_id, personnel_status, secondary_positions, joined_date, created_at, family_members
                                FROM public.employees
                                WHERE id::TEXT = TRIM(BOTH '"' FROM v_member_id::TEXT)
                                   OR LOWER(employee_code) = LOWER(TRIM(BOTH '"' FROM v_member_id::TEXT))
                                   OR (
                                       TRIM(BOTH '"' FROM v_member_id::TEXT) ~* '^emp[-_]?\d{1,4}$'
                                       AND id::TEXT LIKE 'bbbbbbbb-' || LPAD(REGEXP_REPLACE(TRIM(BOTH '"' FROM v_member_id::TEXT), '^emp[-_]?', '', 'i'), 4, '0') || '-0000-0000-%'
                                   )
                            LOOP
                                IF NOT (
                                    jsonb_typeof(v_unit_rec.u->'excludedMemberIds') = 'array'
                                    AND EXISTS (
                                        SELECT 1
                                        FROM jsonb_array_elements_text(v_unit_rec.u->'excludedMemberIds') ex
                                        WHERE LOWER(ex) = LOWER(v_emp.id::TEXT)
                                    )
                                ) THEN
                                    v_existing_pos := NULLIF(v_emp.family_members->'__primary_assignment'->'position', 'null'::jsonb);
                                    v_existing_pos_code := UPPER(TRIM(COALESCE(v_existing_pos->>'code', '')));
                                    v_existing_pos_name := LOWER(TRIM(COALESCE(v_existing_pos->>'name', '')));
                                    v_is_stale_structural :=
                                        v_existing_pos_code IN ('KA_DIV', 'KA_UNIT')
                                        OR v_existing_pos_name LIKE '%kepala divisi%'
                                        OR v_existing_pos_name LIKE '%kepala bagian%'
                                        OR v_existing_pos_name LIKE '%kepala unit%'
                                        OR v_existing_pos_name LIKE '%kepala bidang%';

                                    IF v_existing_pos IS NULL OR v_is_stale_structural OR v_existing_pos_name IN ('', '-', 'pegawai', 'staf') THEN
                                        v_pos_obj := jsonb_build_object(
                                            'id', 'pos-staf',
                                            'name', 'Staf Pelaksana',
                                            'code', 'STAF'
                                        );
                                    ELSE
                                        v_pos_obj := v_existing_pos;
                                    END IF;

                                    v_new_asg := jsonb_build_object(
                                        'id', COALESCE(v_emp.family_members->'__primary_assignment'->>'id', 'asg-' || v_emp.id::TEXT),
                                        'employee_id', v_emp.id::TEXT,
                                        'institution_id', COALESCE(v_emp.institution_id::TEXT, v_inst_id::TEXT),
                                        'unit_id', COALESCE(v_unit_rec.u->>'id', ''),
                                        'position_id', COALESCE(v_pos_obj->>'id', 'pos-staf'),
                                        'is_primary', true,
                                        'effective_from', COALESCE(v_emp.family_members->'__primary_assignment'->>'effective_from', COALESCE(v_emp.joined_date::TEXT, CURRENT_DATE::TEXT)),
                                        'created_at', COALESCE(v_emp.family_members->'__primary_assignment'->>'created_at', COALESCE(v_emp.created_at::TEXT, NOW()::TEXT)),
                                        'division', jsonb_build_object(
                                            'id', COALESCE(v_div->>'id', 'div-1'),
                                            'name', COALESCE(v_div->>'name', '')
                                        ),
                                        'unit', jsonb_build_object(
                                            'id', COALESCE(v_unit_rec.u->>'id', ''),
                                            'name', COALESCE(v_unit_rec.u->>'name', ''),
                                            'code', COALESCE(v_unit_rec.u->>'code', '')
                                        ),
                                        'position', v_pos_obj
                                    );
                                    IF v_is_stale_structural AND LOWER(TRIM(COALESCE(v_emp.personnel_status, ''))) LIKE '%struktural%' THEN
                                        v_next_personnel := 'Pegawai';
                                    ELSE
                                        v_next_personnel := COALESCE(NULLIF(TRIM(v_emp.personnel_status), ''), 'Pegawai');
                                    END IF;

                                    SELECT ARRAY_AGG(s) INTO v_next_secondary
                                    FROM UNNEST(COALESCE(v_emp.secondary_positions, ARRAY[]::TEXT[])) s
                                    WHERE LOWER(TRIM(s)) NOT LIKE 'kepala unit%';

                                    UPDATE public.employees
                                    SET family_members = jsonb_set(COALESCE(family_members, '{}'::jsonb), '{__primary_assignment}', v_new_asg, true),
                                        personnel_status = v_next_personnel,
                                        secondary_positions = v_next_secondary,
                                        updated_at = NOW()
                                    WHERE id = v_emp.id;
                                END IF;
                            END LOOP;
                        END LOOP;
                    END IF;
                END LOOP;
            END IF;
        END LOOP;

        -- Pass 2: Unit Heads (smallest member count first so largest populated unit becomes primary; others become secondary_positions)
        FOR v_unit_rec IN
            SELECT
                div_elem.value AS div_json,
                unit_elem.value AS u_json,
                CASE
                    WHEN jsonb_typeof(unit_elem.value->'memberIds') = 'array'
                    THEN jsonb_array_length(unit_elem.value->'memberIds')
                    ELSE COALESCE((unit_elem.value->>'employeeCount')::INT, 0)
                END AS member_cnt
            FROM jsonb_array_elements(v_rec.value) AS div_elem
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(div_elem.value->'units') = 'array' THEN div_elem.value->'units' ELSE '[]'::jsonb END
            ) AS unit_elem
            ORDER BY member_cnt ASC, COALESCE(unit_elem.value->>'id', '') ASC
        LOOP
            v_unit_head_norm := public.normalize_org_person_label(v_unit_rec.u_json->>'headName');
            IF v_unit_head_norm IS NOT NULL THEN
                FOR v_emp IN
                    SELECT id, institution_id, personnel_status, secondary_positions, joined_date, created_at, family_members
                    FROM public.employees
                    WHERE public.normalize_org_person_label(full_name) = v_unit_head_norm
                LOOP
                    v_pos_obj := jsonb_build_object(
                        'id', 'pos-7',
                        'name', 'Kepala Unit / Koordinator',
                        'code', 'KA_UNIT'
                    );
                    v_prev_unit_id := TRIM(COALESCE(v_emp.family_members->'__primary_assignment'->'unit'->>'id', v_emp.family_members->'__primary_assignment'->>'unit_id', ''));
                    v_prev_unit_name := TRIM(COALESCE(v_emp.family_members->'__primary_assignment'->'unit'->>'name', ''));
                    v_existing_pos_code := UPPER(TRIM(COALESCE(v_emp.family_members->'__primary_assignment'->'position'->>'code', '')));

                    SELECT ARRAY_AGG(s) INTO v_next_secondary
                    FROM UNNEST(COALESCE(v_emp.secondary_positions, ARRAY[]::TEXT[])) s
                    WHERE LOWER(TRIM(s)) <> 'kepala unit / koordinator'
                      AND LOWER(TRIM(s)) <> LOWER('Kepala Unit ' || COALESCE(v_unit_rec.u_json->>'name', ''));

                    IF v_existing_pos_code = 'KA_UNIT' AND v_prev_unit_name <> '' AND v_prev_unit_id <> COALESCE(v_unit_rec.u_json->>'id', '') THEN
                        IF NOT ('Kepala Unit ' || v_prev_unit_name = ANY(COALESCE(v_next_secondary, ARRAY[]::TEXT[]))) THEN
                            v_next_secondary := ARRAY_APPEND(COALESCE(v_next_secondary, ARRAY[]::TEXT[]), 'Kepala Unit ' || v_prev_unit_name);
                        END IF;
                    END IF;

                    v_new_asg := jsonb_build_object(
                        'id', COALESCE(v_emp.family_members->'__primary_assignment'->>'id', 'asg-' || v_emp.id::TEXT),
                        'employee_id', v_emp.id::TEXT,
                        'institution_id', COALESCE(v_emp.institution_id::TEXT, v_inst_id::TEXT),
                        'unit_id', COALESCE(v_unit_rec.u_json->>'id', ''),
                        'position_id', 'pos-7',
                        'is_primary', true,
                        'effective_from', COALESCE(v_emp.family_members->'__primary_assignment'->>'effective_from', COALESCE(v_emp.joined_date::TEXT, CURRENT_DATE::TEXT)),
                        'created_at', COALESCE(v_emp.family_members->'__primary_assignment'->>'created_at', COALESCE(v_emp.created_at::TEXT, NOW()::TEXT)),
                        'division', jsonb_build_object(
                            'id', COALESCE(v_unit_rec.div_json->>'id', 'div-1'),
                            'name', COALESCE(v_unit_rec.div_json->>'name', '')
                        ),
                        'unit', jsonb_build_object(
                            'id', COALESCE(v_unit_rec.u_json->>'id', ''),
                            'name', COALESCE(v_unit_rec.u_json->>'name', ''),
                            'code', COALESCE(v_unit_rec.u_json->>'code', '')
                        ),
                        'position', v_pos_obj
                    );
                    IF NULLIF(TRIM(v_emp.personnel_status), '') IS NULL OR LOWER(TRIM(v_emp.personnel_status)) = 'pegawai' THEN
                        v_next_personnel := 'Tenaga Struktural';
                    ELSE
                        v_next_personnel := v_emp.personnel_status;
                    END IF;

                    UPDATE public.employees
                    SET family_members = jsonb_set(COALESCE(family_members, '{}'::jsonb), '{__primary_assignment}', v_new_asg, true),
                        personnel_status = v_next_personnel,
                        secondary_positions = v_next_secondary,
                        updated_at = NOW()
                    WHERE id = v_emp.id;
                END LOOP;
            END IF;
        END LOOP;

        -- Pass 3: Division Heads (authoritative division placement; retain primary unit only if inside same division)
        FOR v_div IN
            SELECT value FROM jsonb_array_elements(v_rec.value)
        LOOP
            v_div_head_norm := public.normalize_org_person_label(v_div->>'headName');
            IF v_div_head_norm IS NOT NULL THEN
                FOR v_emp IN
                    SELECT id, institution_id, personnel_status, secondary_positions, joined_date, created_at, family_members
                    FROM public.employees
                    WHERE public.normalize_org_person_label(full_name) = v_div_head_norm
                LOOP
                    v_pos_obj := jsonb_build_object(
                        'id', 'pos-8',
                        'name', 'Kepala Bagian / Kepala Divisi',
                        'code', 'KA_DIV'
                    );
                    v_prev_unit_id := TRIM(COALESCE(v_emp.family_members->'__primary_assignment'->'unit'->>'id', v_emp.family_members->'__primary_assignment'->>'unit_id', ''));
                    v_prev_unit_name := TRIM(COALESCE(v_emp.family_members->'__primary_assignment'->'unit'->>'name', ''));
                    v_unit_in_div := jsonb_typeof(v_div->'units') = 'array' AND EXISTS (
                        SELECT 1
                        FROM jsonb_array_elements(v_div->'units') u_chk
                        WHERE COALESCE(u_chk->>'id', '') = v_prev_unit_id
                           OR LOWER(TRIM(COALESCE(u_chk->>'name', ''))) = LOWER(v_prev_unit_name)
                    );

                    v_next_secondary := v_emp.secondary_positions;
                    IF NOT v_unit_in_div AND v_prev_unit_name <> '' THEN
                        IF NOT ('Kepala Unit ' || v_prev_unit_name = ANY(COALESCE(v_next_secondary, ARRAY[]::TEXT[]))) THEN
                            v_next_secondary := ARRAY_APPEND(COALESCE(v_next_secondary, ARRAY[]::TEXT[]), 'Kepala Unit ' || v_prev_unit_name);
                        END IF;
                    END IF;

                    v_new_asg := jsonb_build_object(
                        'id', COALESCE(v_emp.family_members->'__primary_assignment'->>'id', 'asg-' || v_emp.id::TEXT),
                        'employee_id', v_emp.id::TEXT,
                        'institution_id', COALESCE(v_emp.institution_id::TEXT, v_inst_id::TEXT),
                        'position_id', 'pos-8',
                        'is_primary', true,
                        'effective_from', COALESCE(v_emp.family_members->'__primary_assignment'->>'effective_from', COALESCE(v_emp.joined_date::TEXT, CURRENT_DATE::TEXT)),
                        'created_at', COALESCE(v_emp.family_members->'__primary_assignment'->>'created_at', COALESCE(v_emp.created_at::TEXT, NOW()::TEXT)),
                        'division', jsonb_build_object(
                            'id', COALESCE(v_div->>'id', 'div-1'),
                            'name', COALESCE(v_div->>'name', '')
                        ),
                        'position', v_pos_obj
                    );
                    IF v_unit_in_div AND NULLIF(v_emp.family_members->'__primary_assignment'->'unit'->>'id', '') IS NOT NULL THEN
                        v_new_asg := v_new_asg
                            || jsonb_build_object('unit_id', v_prev_unit_id)
                            || jsonb_build_object('unit', v_emp.family_members->'__primary_assignment'->'unit');
                    END IF;

                    IF NULLIF(TRIM(v_emp.personnel_status), '') IS NULL OR LOWER(TRIM(v_emp.personnel_status)) = 'pegawai' THEN
                        v_next_personnel := 'Tenaga Struktural';
                    ELSE
                        v_next_personnel := v_emp.personnel_status;
                    END IF;

                    UPDATE public.employees
                    SET family_members = jsonb_set(COALESCE(family_members, '{}'::jsonb), '{__primary_assignment}', v_new_asg, true),
                        personnel_status = v_next_personnel,
                        secondary_positions = v_next_secondary,
                        updated_at = NOW()
                    WHERE id = v_emp.id;
                END LOOP;
            END IF;
        END LOOP;
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_org_structure_to_employees(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_org_structure_to_employees(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_sync_org_structure_to_employees()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.sync_org_structure_to_employees(NEW.key);
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_sync_org_structure_to_employees() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_app_master_configs_sync_org_employees ON public.app_master_configs;
CREATE TRIGGER trg_app_master_configs_sync_org_employees
    AFTER INSERT OR UPDATE ON public.app_master_configs
    FOR EACH ROW
    WHEN (NEW.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat'))
    EXECUTE FUNCTION public.trg_sync_org_structure_to_employees();

-- Execute immediate one-time backfill for existing production Struktur Organisasi data
SELECT public.sync_org_structure_to_employees(NULL);

-- 4. Helper: verify whether a given target employee belongs to one of the caller's configured Units or Divisions
CREATE OR REPLACE FUNCTION public.is_employee_in_caller_org_scope(
    p_target_emp_id UUID,
    p_scope_kind TEXT -- 'unit' | 'division'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_emp RECORD;
    v_target_norm_name TEXT;
    v_target_div_id TEXT;
    v_target_div_name TEXT;
    v_target_unit_id TEXT;
    v_target_unit_code TEXT;
    v_target_unit_name TEXT;
    v_org_configured BOOLEAN := FALSE;
BEGIN
    IF p_target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT
        e.id,
        e.institution_id,
        e.employee_code,
        e.full_name,
        e.family_members
    INTO v_target_emp
    FROM public.employees e
    WHERE e.id = p_target_emp_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    v_target_norm_name := public.normalize_org_person_label(v_target_emp.full_name);
    v_target_div_id := NULLIF(LOWER(TRIM(COALESCE(v_target_emp.family_members->'__primary_assignment'->'division'->>'id', ''))), '');
    v_target_div_name := public.normalize_division_label(v_target_emp.family_members->'__primary_assignment'->'division'->>'name');
    v_target_unit_id := NULLIF(LOWER(TRIM(COALESCE(v_target_emp.family_members->'__primary_assignment'->'unit'->>'id', v_target_emp.family_members->'__primary_assignment'->>'unit_id', ''))), '');
    v_target_unit_code := NULLIF(LOWER(TRIM(COALESCE(v_target_emp.family_members->'__primary_assignment'->'unit'->>'code', ''))), '');
    v_target_unit_name := NULLIF(TRIM(LOWER(REGEXP_REPLACE(COALESCE(v_target_emp.family_members->'__primary_assignment'->'unit'->>'name', ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))), '');

    IF p_scope_kind = 'division' THEN
        -- A. Relational employee_assignments -> units -> divisions
        IF EXISTS (
            SELECT 1
            FROM public.employee_assignments ea
            JOIN public.units u ON u.id = ea.unit_id
            WHERE ea.employee_id = p_target_emp_id
              AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
              AND u.division_id IN (SELECT division_id FROM public.current_user_division_ids())
        ) THEN
            RETURN TRUE;
        END IF;

        -- B. Employee JSONB __primary_assignment division vs caller divisions
        IF (v_target_div_id IS NOT NULL OR v_target_div_name IS NOT NULL)
           AND EXISTS (
               SELECT 1
               FROM public.current_user_division_refs() cdr
               WHERE (v_target_div_id IS NOT NULL AND cdr.division_id_text = v_target_div_id)
                  OR (v_target_div_name IS NOT NULL AND cdr.division_name_norm = v_target_div_name)
           ) THEN
            RETURN TRUE;
        END IF;

        -- C. Direct match inside app_master_configs (org_divisions_*) even if employee row wasn't updated yet
        IF EXISTS (
            SELECT 1
            FROM public.app_master_configs amc
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
            ) AS div_elem
            JOIN public.current_user_division_refs() cdr
              ON LOWER(TRIM(COALESCE(div_elem->>'id', ''))) = cdr.division_id_text
              OR public.normalize_division_label(div_elem->>'name') = cdr.division_name_norm
            WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
              AND (
                  (v_target_norm_name IS NOT NULL AND public.normalize_org_person_label(div_elem->>'headName') = v_target_norm_name)
                  OR EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(
                          CASE WHEN jsonb_typeof(div_elem->'units') = 'array' THEN div_elem->'units' ELSE '[]'::jsonb END
                      ) AS unit_elem
                      WHERE (v_target_unit_id IS NOT NULL AND LOWER(TRIM(COALESCE(unit_elem->>'id', ''))) = v_target_unit_id)
                         OR (v_target_unit_code IS NOT NULL AND LOWER(TRIM(COALESCE(unit_elem->>'code', ''))) = v_target_unit_code)
                         OR (v_target_unit_name IS NOT NULL AND LOWER(TRIM(REGEXP_REPLACE(COALESCE(unit_elem->>'name', ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))) = v_target_unit_name)
                         OR (v_target_norm_name IS NOT NULL AND public.normalize_org_person_label(unit_elem->>'headName') = v_target_norm_name)
                         OR (
                             jsonb_typeof(unit_elem->'memberIds') = 'array'
                             AND EXISTS (
                                 SELECT 1
                                 FROM jsonb_array_elements_text(unit_elem->'memberIds') mid
                                 WHERE LOWER(mid) = LOWER(v_target_emp.id::TEXT)
                                    OR LOWER(mid) = LOWER(COALESCE(v_target_emp.employee_code, ''))
                                    OR (
                                        mid ~* '^emp[-_]?\d{1,4}$'
                                        AND v_target_emp.id::TEXT LIKE 'bbbbbbbb-' || LPAD(REGEXP_REPLACE(mid, '^emp[-_]?', '', 'i'), 4, '0') || '-0000-0000-%'
                                    )
                             )
                         )
                  )
              )
        ) THEN
            RETURN TRUE;
        END IF;

        -- Only allow unconfigured fallback if NO org divisions with units exist AND caller has no specific division refs
        SELECT EXISTS (
            SELECT 1
            FROM public.app_master_configs amc
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
            ) AS div_elem
            WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
              AND jsonb_typeof(div_elem->'units') = 'array'
              AND jsonb_array_length(div_elem->'units') > 0
        )
        INTO v_org_configured;

        IF NOT v_org_configured
           AND NOT EXISTS (SELECT 1 FROM public.current_user_division_refs())
           AND v_target_div_id IS NULL
           AND v_target_div_name IS NULL THEN
            RETURN v_target_emp.institution_id IN (SELECT public.current_user_institution_ids());
        END IF;

        RETURN FALSE;
    END IF;

    -- p_scope_kind = 'unit'
    -- A. Relational employee_assignments
    IF EXISTS (
        SELECT 1
        FROM public.employee_assignments ea
        WHERE ea.employee_id = p_target_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
          AND ea.unit_id IN (SELECT unit_id FROM public.current_user_unit_ids())
    ) THEN
        RETURN TRUE;
    END IF;

    -- B. Employee JSONB __primary_assignment unit vs caller units
    IF (v_target_unit_id IS NOT NULL OR v_target_unit_code IS NOT NULL OR v_target_unit_name IS NOT NULL)
       AND EXISTS (
           SELECT 1
           FROM public.current_user_unit_refs() cur
           WHERE (v_target_unit_id IS NOT NULL AND cur.unit_id_text = v_target_unit_id)
              OR (v_target_unit_code IS NOT NULL AND cur.unit_code_norm = v_target_unit_code)
              OR (v_target_unit_name IS NOT NULL AND cur.unit_name_norm = v_target_unit_name)
       ) THEN
        RETURN TRUE;
    END IF;

    -- C. Direct match inside app_master_configs unit_elem (unit head or memberIds)
    IF EXISTS (
        SELECT 1
        FROM public.app_master_configs amc
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
        ) AS div_elem
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(div_elem->'units') = 'array' THEN div_elem->'units' ELSE '[]'::jsonb END
        ) AS unit_elem
        JOIN public.current_user_unit_refs() cur
          ON LOWER(TRIM(COALESCE(unit_elem->>'id', ''))) = cur.unit_id_text
          OR LOWER(TRIM(COALESCE(unit_elem->>'code', ''))) = cur.unit_code_norm
          OR LOWER(TRIM(REGEXP_REPLACE(COALESCE(unit_elem->>'name', ''), '^\s*sub\s*bagian\s+', 'unit ', 'i'))) = cur.unit_name_norm
        WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
          AND (
              (v_target_norm_name IS NOT NULL AND public.normalize_org_person_label(unit_elem->>'headName') = v_target_norm_name)
              OR (
                  jsonb_typeof(unit_elem->'memberIds') = 'array'
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements_text(unit_elem->'memberIds') mid
                      WHERE LOWER(mid) = LOWER(v_target_emp.id::TEXT)
                         OR LOWER(mid) = LOWER(COALESCE(v_target_emp.employee_code, ''))
                         OR (
                             mid ~* '^emp[-_]?\d{1,4}$'
                             AND v_target_emp.id::TEXT LIKE 'bbbbbbbb-' || LPAD(REGEXP_REPLACE(mid, '^emp[-_]?', '', 'i'), 4, '0') || '-0000-0000-%'
                         )
                  )
              )
          )
    ) THEN
        RETURN TRUE;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.app_master_configs amc
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(amc.value) = 'array' THEN amc.value ELSE '[]'::jsonb END
        ) AS div_elem
        WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
          AND jsonb_typeof(div_elem->'units') = 'array'
          AND jsonb_array_length(div_elem->'units') > 0
    )
    INTO v_org_configured;

    IF NOT v_org_configured
       AND NOT EXISTS (SELECT 1 FROM public.current_user_unit_refs())
       AND v_target_unit_id IS NULL
       AND v_target_unit_name IS NULL THEN
        RETURN v_target_emp.institution_id IN (SELECT public.current_user_institution_ids());
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.is_employee_in_caller_org_scope(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_employee_in_caller_org_scope(UUID, TEXT) TO authenticated, service_role;

-- 5. Tighten can_access_employee(UUID) using exact Unit/Division scope for Kepala Unit & Kepala Divisi
CREATE OR REPLACE FUNCTION public.can_access_employee(target_emp_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_inst UUID;
    v_caller_emp_id UUID;
BEGIN
    IF target_emp_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE auth_user_id = auth.uid() AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- Global / cross-branch HR & Foundation roles
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    -- Self access
    v_caller_emp_id := public.current_employee_id();
    IF v_caller_emp_id IS NOT NULL AND target_emp_id = v_caller_emp_id THEN
        RETURN TRUE;
    END IF;

    SELECT e.institution_id
    INTO v_target_inst
    FROM public.employees e
    WHERE e.id = target_emp_id;

    IF NOT FOUND OR v_target_inst IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Institution-level leadership & operations
    IF public.has_role('pimpinan_pesantren', v_target_inst)
       OR public.has_role('kepala_cabang', v_target_inst)
       OR public.has_role('admin_payroll', v_target_inst)
       OR public.has_role('recruiter', v_target_inst)
       OR public.has_role('admin_cabang', v_target_inst)
       OR public.has_role('keuangan', v_target_inst) THEN
        RETURN TRUE;
    END IF;

    -- Direct manager via employee_assignments.manager_id
    IF v_caller_emp_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.employee_assignments ea
        WHERE ea.employee_id = target_emp_id
          AND (ea.effective_to IS NULL OR ea.effective_to >= CURRENT_DATE)
          AND ea.manager_id = v_caller_emp_id
    ) THEN
        RETURN TRUE;
    END IF;

    -- Strict Division Head scope
    IF public.has_role('kepala_divisi', v_target_inst)
       AND public.is_employee_in_caller_org_scope(target_emp_id, 'division') THEN
        RETURN TRUE;
    END IF;

    -- Strict Unit Head scope
    IF (public.has_role('kepala_unit', v_target_inst) OR public.has_role('supervisor', v_target_inst))
       AND public.is_employee_in_caller_org_scope(target_emp_id, 'unit') THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_employee(UUID) TO authenticated, service_role;

-- 6. Tighten can_access_leave_request(p_leave_id, p_emp_id, p_inst_id) so Kepala Unit & Kepala Divisi never receive out-of-scope leave requests
CREATE OR REPLACE FUNCTION public.can_access_leave_request(
    p_leave_id UUID,
    p_emp_id UUID,
    p_inst_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_profile UUID;
    v_caller_emp UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE auth_user_id = auth.uid()
          AND status = 'active'
    ) THEN
        RETURN FALSE;
    END IF;

    -- Global & cross-branch Admin HR roles
    IF public.is_super_admin() OR public.is_pembina_yayasan() OR public.has_role('admin_hr') THEN
        RETURN TRUE;
    END IF;

    v_caller_profile := public.current_profile_id();
    v_caller_emp := public.current_employee_id();

    -- Applicant owns the request
    IF p_emp_id IS NOT NULL AND v_caller_emp IS NOT NULL AND p_emp_id = v_caller_emp THEN
        RETURN TRUE;
    END IF;

    -- Institution-wide oversight heads (Pimpinan Pesantren / Kepala Cabang only)
    IF p_inst_id IS NOT NULL
       AND p_inst_id IN (SELECT public.current_user_institution_ids())
       AND (
           public.has_role('pimpinan_pesantren', p_inst_id)
           OR public.has_role('kepala_cabang', p_inst_id)
       ) THEN
        RETURN TRUE;
    END IF;

    -- Employee hierarchy / strict unit / strict division / direct manager access
    IF p_emp_id IS NOT NULL AND public.can_access_employee(p_emp_id) THEN
        RETURN TRUE;
    END IF;

    -- Active approver delegation for caller in this institution
    IF v_caller_profile IS NOT NULL AND p_inst_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.approver_delegations ad
        WHERE ad.delegate_id = v_caller_profile
          AND ad.institution_id = p_inst_id
          AND ad.active = TRUE
          AND ad.start_date <= CURRENT_DATE
          AND ad.end_date >= CURRENT_DATE
    ) THEN
        RETURN TRUE;
    END IF;

    -- Explicitly assigned step approver
    IF v_caller_profile IS NOT NULL AND p_leave_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.approval_instances ai
        JOIN public.approval_instance_steps s ON s.instance_id = ai.id
        WHERE ai.entity_type = 'leave_request'
          AND ai.entity_id = p_leave_id
          AND (
              s.assigned_profile_id = v_caller_profile
              OR s.effective_approver_id = v_caller_profile
          )
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_leave_request(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_leave_request(UUID, UUID, UUID) TO authenticated, service_role;
