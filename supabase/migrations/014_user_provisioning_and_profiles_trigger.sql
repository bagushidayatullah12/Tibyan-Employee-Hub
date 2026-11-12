-- ==============================================================================
-- Migration: 014_user_provisioning_and_profiles_trigger.sql
-- Description: Automatic User Provisioning Trigger on auth.users, Profiles & Role Assignments RLS Policies, and Provisioning RPCs
-- ==============================================================================

-- 1. TRIGGER FUNCTION: handle_new_auth_user
-- Automatically provisions public.profiles and public.role_assignments whenever a user is created in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_institution_id UUID;
    v_role_id UUID;
    v_role_code TEXT;
    v_full_name TEXT;
    v_phone TEXT;
    v_emp_id UUID;
    v_profile_id UUID;
    v_raw_inst TEXT;
    v_raw_emp TEXT;
BEGIN
    -- Read metadata from auth.users raw_user_meta_data
    v_full_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        split_part(NEW.email, '@', 1)
    );
    v_phone := NEW.raw_user_meta_data->>'phone';
    v_role_code := COALESCE(NEW.raw_user_meta_data->>'role_code', 'pegawai');

    -- Determine institution_id
    v_raw_inst := NEW.raw_user_meta_data->>'institution_id';
    IF v_raw_inst IS NOT NULL AND v_raw_inst ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_institution_id := v_raw_inst::UUID;
    ELSE
        -- Default to Ikhwan if not explicitly specified
        SELECT id INTO v_institution_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
        IF v_institution_id IS NULL THEN
            v_institution_id := '11111111-1111-1111-1111-111111111111'::UUID;
        END IF;
    END IF;

    -- Check if employee_id passed
    v_raw_emp := NEW.raw_user_meta_data->>'employee_id';
    IF v_raw_emp IS NOT NULL AND v_raw_emp ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_emp_id := v_raw_emp::UUID;
    ELSE
        -- Try to match employee by email
        SELECT id INTO v_emp_id FROM public.employees WHERE lower(email) = lower(NEW.email) LIMIT 1;
    END IF;

    -- Upsert profile record
    INSERT INTO public.profiles (
        id,
        auth_user_id,
        employee_id,
        institution_id,
        full_name,
        email,
        phone,
        status,
        preferred_language,
        preferred_theme
    )
    VALUES (
        gen_random_uuid(),
        NEW.id,
        v_emp_id,
        v_institution_id,
        v_full_name,
        NEW.email,
        v_phone,
        'active',
        'id',
        'system'
    )
    ON CONFLICT (auth_user_id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        employee_id = COALESCE(EXCLUDED.employee_id, public.profiles.employee_id),
        institution_id = COALESCE(EXCLUDED.institution_id, public.profiles.institution_id),
        updated_at = now()
    RETURNING id INTO v_profile_id;

    -- Assign role if valid role code found
    SELECT id INTO v_role_id FROM public.roles WHERE code = v_role_code LIMIT 1;
    IF v_role_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        INSERT INTO public.role_assignments (
            profile_id,
            role_id,
            institution_id,
            scope_type
        )
        VALUES (
            v_profile_id,
            v_role_id,
            CASE WHEN v_role_code IN ('super_admin', 'pembina_yayasan') THEN NULL ELSE v_institution_id END,
            CASE WHEN v_role_code IN ('super_admin', 'pembina_yayasan') THEN 'global' ELSE 'institution' END
        )
        ON CONFLICT DO NOTHING;
    END IF;

    -- Link employee to profile if employee was found
    IF v_emp_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        UPDATE public.employees
        SET user_id = v_profile_id,
            email = NEW.email,
            updated_at = now()
        WHERE id = v_emp_id AND (user_id IS NULL OR user_id = v_profile_id);
    END IF;

    RETURN NEW;
END;
$$;

-- 2. ATTACH TRIGGER TO auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 3. PERMISSIVE INSERT POLICIES FOR ADMIN USER CREATION
-- Allow Super Admin and Admin HR to insert/upsert into public.profiles
DROP POLICY IF EXISTS "profiles_insert_scoped" ON public.profiles;
CREATE POLICY "profiles_insert_scoped"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr', institution_id)
        OR auth_user_id = auth.uid()
    );

-- Allow Super Admin and Admin HR to insert/assign roles in public.role_assignments
DROP POLICY IF EXISTS "role_assignments_insert_scoped" ON public.role_assignments;
CREATE POLICY "role_assignments_insert_scoped"
    ON public.role_assignments FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr', institution_id)
    );

-- 4. RPC: provision_user_account
-- Callable by Super Admin or Admin HR from frontend client
CREATE OR REPLACE FUNCTION public.provision_user_account(
    p_auth_user_id UUID,
    p_full_name TEXT,
    p_email TEXT,
    p_role_code TEXT,
    p_institution_id UUID DEFAULT NULL,
    p_employee_id UUID DEFAULT NULL,
    p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inst_id UUID;
    v_role_id UUID;
    v_profile_id UUID;
    v_result JSONB;
BEGIN
    -- Verify permission
    IF auth.uid() IS NOT NULL AND NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak membuat akun pengguna.';
    END IF;

    v_inst_id := COALESCE(p_institution_id, '11111111-1111-1111-1111-111111111111'::UUID);

    -- Upsert profile
    INSERT INTO public.profiles (
        id,
        auth_user_id,
        employee_id,
        institution_id,
        full_name,
        email,
        phone,
        status,
        preferred_language,
        preferred_theme
    )
    VALUES (
        gen_random_uuid(),
        p_auth_user_id,
        p_employee_id,
        v_inst_id,
        p_full_name,
        p_email,
        p_phone,
        'active',
        'id',
        'system'
    )
    ON CONFLICT (auth_user_id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        employee_id = COALESCE(EXCLUDED.employee_id, public.profiles.employee_id),
        institution_id = COALESCE(EXCLUDED.institution_id, public.profiles.institution_id),
        updated_at = now()
    RETURNING id INTO v_profile_id;

    -- Assign role
    SELECT id INTO v_role_id FROM public.roles WHERE code = p_role_code LIMIT 1;
    IF v_role_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        INSERT INTO public.role_assignments (
            profile_id,
            role_id,
            institution_id,
            scope_type
        )
        VALUES (
            v_profile_id,
            v_role_id,
            CASE WHEN p_role_code IN ('super_admin', 'pembina_yayasan') THEN NULL ELSE v_inst_id END,
            CASE WHEN p_role_code IN ('super_admin', 'pembina_yayasan') THEN 'global' ELSE 'institution' END
        )
        ON CONFLICT DO NOTHING;
    END IF;

    -- Link employee
    IF p_employee_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
        UPDATE public.employees
        SET user_id = v_profile_id,
            email = p_email,
            updated_at = now()
        WHERE id = p_employee_id;
    END IF;

    SELECT jsonb_build_object(
        'profile_id', v_profile_id,
        'auth_user_id', p_auth_user_id,
        'email', p_email,
        'full_name', p_full_name,
        'role_code', p_role_code,
        'institution_id', v_inst_id,
        'employee_id', p_employee_id
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- 5. RPC: sync_bulk_user_accounts
-- Callable for bulk provisioning of employee accounts into profiles & role_assignments
CREATE OR REPLACE FUNCTION public.sync_bulk_user_accounts(p_accounts JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_processed_count INT := 0;
    v_profile_id UUID;
    v_role_id UUID;
    v_inst_id UUID;
    v_emp_id UUID;
    v_auth_id UUID;
    v_email TEXT;
    v_full_name TEXT;
    v_role_code TEXT;
    v_phone TEXT;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT (public.is_super_admin() OR public.has_role('admin_hr')) THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin atau Admin HR yang berhak melakukan sinkronisasi massal.';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_accounts)
    LOOP
        v_email := lower(v_item->>'email');
        v_full_name := v_item->>'full_name';
        v_role_code := COALESCE(v_item->>'role_code', 'pegawai');
        v_phone := v_item->>'phone';

        -- Auth ID
        IF v_item->>'auth_user_id' IS NOT NULL AND v_item->>'auth_user_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_auth_id := (v_item->>'auth_user_id')::UUID;
        ELSE
            SELECT id INTO v_auth_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;
        END IF;

        -- Institution ID
        IF v_item->>'institution_id' IS NOT NULL AND v_item->>'institution_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_inst_id := (v_item->>'institution_id')::UUID;
        ELSE
            SELECT id INTO v_inst_id FROM public.institutions WHERE slug = 'ikhwan' LIMIT 1;
        END IF;

        -- Employee ID
        IF v_item->>'employee_id' IS NOT NULL AND v_item->>'employee_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_emp_id := (v_item->>'employee_id')::UUID;
        ELSE
            SELECT id INTO v_emp_id FROM public.employees WHERE lower(email) = v_email LIMIT 1;
        END IF;

        -- Upsert profile
        INSERT INTO public.profiles (
            id,
            auth_user_id,
            employee_id,
            institution_id,
            full_name,
            email,
            phone,
            status,
            preferred_language,
            preferred_theme
        )
        VALUES (
            gen_random_uuid(),
            v_auth_id,
            v_emp_id,
            v_inst_id,
            v_full_name,
            v_email,
            v_phone,
            'active',
            'id',
            'system'
        )
        ON CONFLICT (auth_user_id) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            email = EXCLUDED.email,
            phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
            employee_id = COALESCE(EXCLUDED.employee_id, public.profiles.employee_id),
            institution_id = COALESCE(EXCLUDED.institution_id, public.profiles.institution_id),
            updated_at = now()
        RETURNING id INTO v_profile_id;

        -- Assign role
        SELECT id INTO v_role_id FROM public.roles WHERE code = v_role_code LIMIT 1;
        IF v_role_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
            INSERT INTO public.role_assignments (
                profile_id,
                role_id,
                institution_id,
                scope_type
            )
            VALUES (
                v_profile_id,
                v_role_id,
                CASE WHEN v_role_code IN ('super_admin', 'pembina_yayasan') THEN NULL ELSE v_inst_id END,
                CASE WHEN v_role_code IN ('super_admin', 'pembina_yayasan') THEN 'global' ELSE 'institution' END
            )
            ON CONFLICT DO NOTHING;
        END IF;

        -- Link to employee
        IF v_emp_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
            UPDATE public.employees
            SET user_id = v_profile_id,
                email = v_email,
                updated_at = now()
            WHERE id = v_emp_id;
        END IF;

        v_processed_count := v_processed_count + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'processed_count', v_processed_count
    );
END;
$$;
