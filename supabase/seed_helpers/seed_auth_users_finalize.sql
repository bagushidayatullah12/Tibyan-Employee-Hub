-- ==============================================================================
-- Finalisasi seed akun: sinkronkan seluruh auth.users domain yayasan ke
-- public.profiles + public.role_assignments (via helper migration 015),
-- lalu hapus helper seed sementara.
-- Relasi akun <-> pegawai disimpan di public.profiles.employee_id
-- (public.employees tidak memiliki kolom user_id).
-- ==============================================================================
DO $$
DECLARE
    r RECORD;
    v_total INT := 0;
    v_profiles INT := 0;
BEGIN
    FOR r IN
        SELECT id, email, raw_user_meta_data AS meta
        FROM auth.users
        WHERE lower(email) LIKE '%@attibyan.sch.id' OR lower(email) LIKE '%@tibyan.sch.id'
    LOOP
        v_total := v_total + 1;
        IF public.upsert_provisioned_profile(
            r.id,
            r.email,
            COALESCE(r.meta->>'full_name', split_part(r.email, '@', 1)),
            r.meta->>'phone',
            r.meta->>'role_code',
            public.resolve_provisioning_institution(r.meta->>'institution_id'),
            public.resolve_provisioning_employee(r.meta->>'employee_id', r.email)
        ) IS NOT NULL THEN
            v_profiles := v_profiles + 1;
        END IF;
    END LOOP;

    RAISE NOTICE 'ALHAMDULILLAH: % akun ada di auth.users, % tersinkron ke public.profiles.', v_total, v_profiles;
END $$;

DROP FUNCTION IF EXISTS public.seed_tibyan_auth_user(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);
