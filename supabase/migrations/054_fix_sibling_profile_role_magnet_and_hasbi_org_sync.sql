-- ==============================================================================
-- Migration: 054_fix_sibling_profile_role_magnet_and_hasbi_org_sync.sql
-- Description:
--   1. Hardens public.set_profile_roles so every role update across Manajemen
--      Pengguna atomically synchronizes ALL sibling profile rows belonging to the
--      same employee (matched by employee_id, exact full_name, or email aliases),
--      eliminating "magnetic" resurrection of removed roles from legacy @tibyan.sch.id rows.
--   2. Cleans up HASBI ASHSIDIQQI, S.Pd. sibling profile role discrepancies
--      (removes stale kepala_divisi from legacy row bd6a2b42-... and aligns all
--      his profile rows to ['kepala_unit', 'pegawai']), links his canonical
--      @attibyan.sch.id profile to employee bbbbbbbb-0020-0000-0000-000000000014,
--      and ensures Divisi 2 & Divisi 3 heads retain kepala_divisi.
--   3. Cleans any duplicate memberIds entry for a unit's own headName in
--      app_master_configs (org_divisions_ikhwan/akhwat) and re-runs
--      public.sync_org_structure_to_employees(NULL).
-- ==============================================================================

-- 1. Upgrade public.set_profile_roles to keep ALL sibling profile rows consistent
CREATE OR REPLACE FUNCTION public.set_profile_roles(
    p_profile_id UUID,
    p_role_codes TEXT[],
    p_institution_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
    v_actor_profile_id UUID;
    v_target_email TEXT;
    v_target_emp_id UUID;
    v_target_full_name TEXT;
    v_target_email_base TEXT;
    v_inst_id UUID;
    v_before_roles TEXT[] := ARRAY[]::TEXT[];
    v_assigned TEXT[] := ARRAY[]::TEXT[];
    v_sibling_profile_ids UUID[] := ARRAY[]::UUID[];
    v_sib_id UUID;
    v_r_code TEXT;
    v_role_id UUID;
    v_super_admin_role_id UUID;
    v_is_global BOOLEAN;
    v_other_super_admin_count INTEGER;
BEGIN
    -- 1.1 Validasi sesi autentikasi & otorisasi Super Admin
    IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin terautentikasi yang berhak mengubah penugasan peran.';
    END IF;

    v_actor_profile_id := public.current_profile_id();

    -- Self-heal: pastikan profil aktif milik Super Admin pemanggil memiliki baris super_admin di role_assignments
    IF v_actor_profile_id IS NOT NULL THEN
        SELECT id INTO v_super_admin_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;
        IF v_super_admin_role_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments
            WHERE profile_id = v_actor_profile_id AND role_id = v_super_admin_role_id
        ) THEN
            INSERT INTO public.role_assignments (
                profile_id, role_id, institution_id, scope_type, scope_id, created_by
            ) VALUES (
                v_actor_profile_id, v_super_admin_role_id, NULL, 'global', NULL, v_actor_profile_id
            );
        END IF;
    END IF;

    -- 1.2 Validasi input role_codes tidak kosong
    IF p_role_codes IS NULL OR array_length(p_role_codes, 1) IS NULL OR array_length(p_role_codes, 1) = 0 THEN
        RAISE EXCEPTION 'INVALID_ROLES: Pengguna wajib memiliki minimal satu peran aktif.';
    END IF;

    -- 1.3 Ambil identitas lengkap profil target
    SELECT email, employee_id, full_name, COALESCE(p_institution_id, institution_id)
    INTO v_target_email, v_target_emp_id, v_target_full_name, v_inst_id
    FROM public.profiles
    WHERE id = p_profile_id
    LIMIT 1;

    IF v_target_email IS NULL THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profil dengan ID % tidak ditemukan.', p_profile_id;
    END IF;

    IF v_inst_id IS NULL THEN
        SELECT id INTO v_inst_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
    END IF;

    v_target_email_base := regexp_replace(split_part(lower(trim(v_target_email)), '@', 1), '(\.\d+|\.s\..*)$', '');

    -- Kumpulkan seluruh sibling active profile rows milik pegawai yang sama
    SELECT COALESCE(array_agg(DISTINCT p.id), ARRAY[p_profile_id])
    INTO v_sibling_profile_ids
    FROM public.profiles p
    WHERE p.id = p_profile_id
       OR (
           p.status <> 'inactive'
           AND (
               (v_target_emp_id IS NOT NULL AND p.employee_id = v_target_emp_id)
               OR (
                   NULLIF(trim(coalesce(v_target_full_name, '')), '') IS NOT NULL
                   AND lower(trim(p.full_name)) = lower(trim(v_target_full_name))
               )
               OR (
                   v_target_email_base IS NOT NULL
                   AND length(v_target_email_base) >= 5
                   AND v_target_email_base LIKE '%.%'
                   AND regexp_replace(split_part(lower(trim(p.email)), '@', 1), '(\.\d+|\.s\..*)$', '') = v_target_email_base
                   AND (v_inst_id IS NULL OR p.institution_id IS NULL OR p.institution_id = v_inst_id)
               )
           )
       );

    IF v_sibling_profile_ids IS NULL OR array_length(v_sibling_profile_ids, 1) IS NULL THEN
        v_sibling_profile_ids := ARRAY[p_profile_id];
    END IF;

    -- 1.4 Validasi seluruh kode peran terdaftar di public.roles
    FOREACH v_r_code IN ARRAY p_role_codes
    LOOP
        IF NOT EXISTS (SELECT 1 FROM public.roles WHERE code = v_r_code) THEN
            RAISE EXCEPTION 'INVALID_ROLE_CODE: Kode peran "%" tidak terdaftar di sistem.', v_r_code;
        END IF;
    END LOOP;

    -- 1.5 Ambil daftar peran sebelum perubahan untuk audit log
    SELECT COALESCE(array_agg(r.code ORDER BY r.code), ARRAY[]::TEXT[])
    INTO v_before_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = p_profile_id;

    -- 1.6 Proteksi pencabutan Super Admin terakhir di sistem (mengecualikan sibling rows milik orang yang sama)
    IF ('super_admin' = ANY(v_before_roles)) AND NOT ('super_admin' = ANY(p_role_codes)) THEN
        SELECT count(DISTINCT p.id)
        INTO v_other_super_admin_count
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE r.code = 'super_admin'
          AND p.status = 'active'
          AND NOT (p.id = ANY(v_sibling_profile_ids));

        IF COALESCE(v_other_super_admin_count, 0) < 1 THEN
            RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.';
        END IF;
    END IF;

    -- 1.7 Kumpulkan daftar role_codes kanonik unik yang valid
    FOREACH v_r_code IN ARRAY p_role_codes
    LOOP
        IF NOT (v_r_code = ANY(v_assigned)) THEN
            v_assigned := array_append(v_assigned, v_r_code);
        END IF;
    END LOOP;

    -- 1.8 Ganti penugasan peran secara atomik pada profil target DAN seluruh sibling profile rows
    FOREACH v_sib_id IN ARRAY v_sibling_profile_ids
    LOOP
        FOREACH v_r_code IN ARRAY v_assigned
        LOOP
            SELECT id INTO v_role_id
            FROM public.roles
            WHERE code = v_r_code
            LIMIT 1;

            IF v_role_id IS NOT NULL THEN
                v_is_global := v_r_code IN ('super_admin', 'pembina_yayasan');
                IF NOT EXISTS (
                    SELECT 1 FROM public.role_assignments
                    WHERE profile_id = v_sib_id AND role_id = v_role_id
                ) THEN
                    INSERT INTO public.role_assignments (
                        profile_id,
                        role_id,
                        institution_id,
                        scope_type,
                        scope_id,
                        created_by
                    ) VALUES (
                        v_sib_id,
                        v_role_id,
                        CASE WHEN v_is_global THEN NULL ELSE v_inst_id END,
                        CASE WHEN v_is_global THEN 'global' ELSE 'institution' END,
                        CASE WHEN v_is_global THEN NULL ELSE v_inst_id END,
                        v_actor_profile_id
                    );
                END IF;
            END IF;
        END LOOP;

        DELETE FROM public.role_assignments
        WHERE profile_id = v_sib_id
          AND role_id NOT IN (
              SELECT id FROM public.roles WHERE code = ANY(v_assigned)
          );
    END LOOP;

    -- 1.9 Catat ke public.audit_logs (append-only)
    INSERT INTO public.audit_logs (
        actor_id,
        action,
        entity_type,
        entity_id,
        before_json,
        after_json,
        reason
    ) VALUES (
        v_actor_profile_id,
        'ROLE_ASSIGNMENTS_UPDATED',
        'profile',
        p_profile_id,
        jsonb_build_object('email', v_target_email, 'role_codes', to_jsonb(v_before_roles)),
        jsonb_build_object('email', v_target_email, 'role_codes', to_jsonb(v_assigned), 'synced_profiles', to_jsonb(v_sibling_profile_ids)),
        COALESCE(NULLIF(trim(p_reason), ''), 'Perubahan penugasan peran melalui Manajemen Pengguna')
    );

    RETURN jsonb_build_object(
        'success', true,
        'profile_id', p_profile_id,
        'email', v_target_email,
        'before_roles', v_before_roles,
        'assigned_roles', v_assigned,
        'synced_profile_count', array_length(v_sibling_profile_ids, 1)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_profile_roles(UUID, TEXT[], UUID, TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_profile_roles(UUID, TEXT[], UUID, TEXT) TO authenticated, service_role;

-- 2. Pembersihan data duplikat / sibling HASBI ASHSIDIQQI, S.Pd. & penegasan Kepala Divisi 2 & 3
DO $$
DECLARE
    v_hasbi_emp_id CONSTANT UUID := 'bbbbbbbb-0020-0000-0000-000000000014';
    v_hasbi_canonical_prof_id UUID;
    v_hasbi_profile_ids UUID[];
    v_ka_unit_role_id UUID;
    v_pegawai_role_id UUID;
    v_ka_div_role_id UUID;
    v_ikhwan_id CONSTANT UUID := '11111111-1111-1111-1111-111111111111';
    v_sib_id UUID;
    v_div_head_prof_id UUID;
    v_div_head_emp_name TEXT;
BEGIN
    SELECT id INTO v_ka_unit_role_id FROM public.roles WHERE code = 'kepala_unit' LIMIT 1;
    SELECT id INTO v_pegawai_role_id FROM public.roles WHERE code = 'pegawai' LIMIT 1;
    SELECT id INTO v_ka_div_role_id FROM public.roles WHERE code = 'kepala_divisi' LIMIT 1;

    -- 2.1 Hubungkan profil kanonik @attibyan.sch.id milik HASBI ASHSIDIQQI, S.Pd. ke employee bbbbbbbb-0020-...
    SELECT id INTO v_hasbi_canonical_prof_id
    FROM public.profiles
    WHERE id = 'c11cabce-bb0a-40be-b268-5de61fe315a3'
       OR lower(email) = 'hasbi.ashsidiqqi.005@attibyan.sch.id'
    LIMIT 1;

    IF v_hasbi_canonical_prof_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.employees WHERE id = v_hasbi_emp_id)
       AND NOT EXISTS (
           SELECT 1 FROM public.profiles
           WHERE employee_id = v_hasbi_emp_id
             AND id <> v_hasbi_canonical_prof_id
             AND status = 'active'
       )
    THEN
        UPDATE public.profiles
        SET employee_id = v_hasbi_emp_id,
            updated_at = NOW()
        WHERE id = v_hasbi_canonical_prof_id
          AND employee_id IS DISTINCT FROM v_hasbi_emp_id;
    END IF;

    -- 2.2 Samakan peran seluruh profil saudara HASBI ASHSIDIQQI, S.Pd. menjadi ['kepala_unit', 'pegawai']
    --     dan cabut peran kepala_divisi yang terbawa dari baris lama hasbi.ashsidiqqi@tibyan.sch.id
    SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::UUID[])
    INTO v_hasbi_profile_ids
    FROM public.profiles
    WHERE id IN (
        'c11cabce-bb0a-40be-b268-5de61fe315a3',
        'bd6a2b42-bb0a-4bbd-80c3-b4e4a6720f86',
        '1fe12052-c891-4560-8b6c-9eea63f0cad4'
    )
       OR employee_id = v_hasbi_emp_id
       OR lower(trim(full_name)) = 'hasbi ashsidiqqi, s.pd.'
       OR lower(email) IN (
           'hasbi.ashsidiqqi.005@attibyan.sch.id',
           'hasbi.ashsidiqqi@tibyan.sch.id',
           'hasbi.ashsidiqqi.005@tibyan.sch.id',
           'hasbi.ashsidiqqi.s.pd@tibyan.sch.id'
       );

    FOREACH v_sib_id IN ARRAY COALESCE(v_hasbi_profile_ids, ARRAY[]::UUID[])
    LOOP
        IF v_ka_unit_role_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments WHERE profile_id = v_sib_id AND role_id = v_ka_unit_role_id
        ) THEN
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
            VALUES (v_sib_id, v_ka_unit_role_id, v_ikhwan_id, 'institution', v_ikhwan_id);
        END IF;

        IF v_pegawai_role_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.role_assignments WHERE profile_id = v_sib_id AND role_id = v_pegawai_role_id
        ) THEN
            INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
            VALUES (v_sib_id, v_pegawai_role_id, v_ikhwan_id, 'institution', v_ikhwan_id);
        END IF;

        DELETE FROM public.role_assignments
        WHERE profile_id = v_sib_id
          AND role_id NOT IN (
              SELECT id FROM public.roles WHERE code IN ('kepala_unit', 'pegawai')
          );
    END LOOP;

    -- 2.3 Pastikan sibling profile milik HASBI ASIDDIK SIREGAR, S.Pd., M.Pd., Gr. (Kepala Divisi 3)
    --     juga selaras dengan profil kanonik @attibyan.sch.id miliknya (['kepala_divisi', 'pegawai']),
    --     tanpa memaksa peran tambahan pada akun Pimpinan Pesantren.
    IF v_ka_div_role_id IS NOT NULL THEN
        FOR v_div_head_prof_id IN
            SELECT p.id
            FROM public.profiles p
            WHERE p.status = 'active'
              AND lower(trim(p.full_name)) = lower(trim('HASBI ASIDDIK SIREGAR, S.Pd., M.Pd., Gr.'))
        LOOP
            IF NOT EXISTS (
                SELECT 1 FROM public.role_assignments
                WHERE profile_id = v_div_head_prof_id AND role_id = v_ka_div_role_id
            ) THEN
                INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)
                VALUES (v_div_head_prof_id, v_ka_div_role_id, v_ikhwan_id, 'institution', v_ikhwan_id);
            END IF;
        END LOOP;
    END IF;
END;
$$;

-- 3. Bersihkan duplikasi ID Kepala Unit dari array memberIds di app_master_configs (org_divisions_ikhwan)
UPDATE public.app_master_configs amc
SET value = (
    SELECT jsonb_agg(
        jsonb_set(
            div_elem,
            '{units}',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        CASE
                            WHEN jsonb_typeof(unit_elem->'memberIds') = 'array'
                                 AND public.normalize_org_person_label(unit_elem->>'headName') IS NOT NULL
                            THEN jsonb_set(
                                unit_elem,
                                '{memberIds}',
                                COALESCE(
                                    (
                                        SELECT jsonb_agg(mid)
                                        FROM jsonb_array_elements(unit_elem->'memberIds') AS mid
                                        WHERE NOT EXISTS (
                                            SELECT 1
                                            FROM public.employees e
                                            WHERE public.normalize_org_person_label(e.full_name) = public.normalize_org_person_label(unit_elem->>'headName')
                                              AND (
                                                  e.id::TEXT = TRIM(BOTH '"' FROM mid::TEXT)
                                                  OR LOWER(e.employee_code) = LOWER(TRIM(BOTH '"' FROM mid::TEXT))
                                              )
                                        )
                                    ),
                                    '[]'::jsonb
                                ),
                                true
                            )
                            ELSE unit_elem
                        END
                    )
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(div_elem->'units') = 'array' THEN div_elem->'units' ELSE '[]'::jsonb END
                    ) AS unit_elem
                ),
                '[]'::jsonb
            ),
            true
        )
    )
    FROM jsonb_array_elements(amc.value) AS div_elem
),
    updated_at = NOW()
WHERE amc.key IN ('org_divisions_ikhwan', 'org_divisions_akhwat')
  AND jsonb_typeof(amc.value) = 'array';

-- 4. Jalankan penyelarasan Struktur Organisasi Yayasan -> public.employees
SELECT public.sync_org_structure_to_employees(NULL);
