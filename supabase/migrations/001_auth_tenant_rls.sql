-- Migration: 001_auth_tenant_rls.sql
-- Description: Core authentication, institutions, roles, role assignments, audit logs, and RLS policies

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. INSTITUTIONS (Multi-Tenant Base: Ikhwan & Akhwat)
CREATE TABLE IF NOT EXISTS public.institutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    branch_type TEXT NOT NULL CHECK (branch_type IN ('ikhwan', 'akhwat')),
    address TEXT,
    phone TEXT,
    email TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. ROLES (Master Roles according to Matriks Hak Akses)
CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    hierarchy_level INTEGER NOT NULL DEFAULT 100,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. PROFILES (Canonical user profile linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    employee_id UUID, -- Will reference public.employees in Phase 1C
    institution_id UUID NOT NULL REFERENCES public.institutions(id),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
    preferred_language TEXT NOT NULL DEFAULT 'id' CHECK (preferred_language IN ('id', 'ar')),
    preferred_theme TEXT NOT NULL DEFAULT 'system' CHECK (preferred_theme IN ('light', 'dark', 'system')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. ROLE ASSIGNMENTS (Multi-role & Scope per institution/division/unit)
CREATE TABLE IF NOT EXISTS public.role_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE, -- NULL for global super_admin & pembina
    scope_type TEXT NOT NULL DEFAULT 'institution' CHECK (scope_type IN ('global', 'institution', 'division', 'unit')),
    scope_id UUID, -- For specific division_id or unit_id
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID REFERENCES public.profiles(id),
    CONSTRAINT uq_role_assignment UNIQUE (profile_id, role_id, institution_id, scope_type, scope_id)
);

-- 6. AUDIT LOGS (Immutable append-only trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID NOT NULL,
    before_json JSONB,
    after_json JSONB,
    reason TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. INDEXES FOR PERFORMANCE & RLS
CREATE INDEX IF NOT EXISTS idx_institutions_slug ON public.institutions(slug);
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user_id ON public.profiles(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_institution_id ON public.profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);
CREATE INDEX IF NOT EXISTS idx_role_assignments_profile_id ON public.role_assignments(profile_id);
CREATE INDEX IF NOT EXISTS idx_role_assignments_role_id ON public.role_assignments(role_id);
CREATE INDEX IF NOT EXISTS idx_role_assignments_institution_id ON public.role_assignments(institution_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- 8. SECURITY DEFINER HELPER FUNCTIONS

-- 8.1 Get Profile ID for current session user
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- 8.2 Check if current user is Super Admin (Global scope)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE p.auth_user_id = auth.uid()
          AND r.code = 'super_admin'
          AND p.status = 'active'
    );
$$;

-- 8.3 Check if current user is Pembina Yayasan (Global aggregate scope)
CREATE OR REPLACE FUNCTION public.is_pembina_yayasan()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE p.auth_user_id = auth.uid()
          AND r.code = 'pembina_yayasan'
          AND p.status = 'active'
    );
$$;

-- 8.4 Check if current user has specific role, optionally scoped by institution
CREATE OR REPLACE FUNCTION public.has_role(check_role_code TEXT, check_institution_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.role_assignments ra
        JOIN public.roles r ON r.id = ra.role_id
        JOIN public.profiles p ON p.id = ra.profile_id
        WHERE p.auth_user_id = auth.uid()
          AND p.status = 'active'
          AND (
            r.code = 'super_admin'
            OR (
                r.code = check_role_code
                AND (
                    ra.scope_type = 'global'
                    OR check_institution_id IS NULL
                    OR ra.institution_id = check_institution_id
                )
            )
          )
    );
$$;

-- 8.5 Get institution IDs the current user has access to
CREATE OR REPLACE FUNCTION public.current_user_institution_ids()
RETURNS TABLE (institution_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Super Admin & Pembina Yayasan have access to all institutions
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY SELECT id FROM public.institutions WHERE active = true;
    ELSE
        -- Specific assigned institutions + home institution from profile
        RETURN QUERY
        SELECT DISTINCT inst_id FROM (
            SELECT p.institution_id AS inst_id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid()
            UNION
            SELECT ra.institution_id AS inst_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND ra.institution_id IS NOT NULL
        ) AS user_institutions
        WHERE inst_id IS NOT NULL;
    END IF;
END;
$$;

-- 9. PRIVILEGE ESCALATION DEFENSE TRIGGERS

-- 9.1 Prevent non-super_admin from creating/modifying role assignments
CREATE OR REPLACE FUNCTION public.check_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Only super_admin or postgres internal migration/seed can alter role assignments
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.role_assignments;
CREATE TRIGGER trg_prevent_privilege_escalation
    BEFORE INSERT OR UPDATE OR DELETE ON public.role_assignments
    FOR EACH ROW
    EXECUTE FUNCTION public.check_privilege_escalation();

-- 9.2 Auto-log role assignment changes to audit_logs
CREATE OR REPLACE FUNCTION public.audit_role_assignments()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    actor UUID;
BEGIN
    actor := public.current_profile_id();
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
        VALUES (actor, 'ROLE_ASSIGNED', 'role_assignment', NEW.id, to_jsonb(NEW), 'Pemberian role baru');
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, reason)
        VALUES (actor, 'ROLE_REVOKED', 'role_assignment', OLD.id, to_jsonb(OLD), 'Pencabutan role');
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_role_assignments ON public.role_assignments;
CREATE TRIGGER trg_audit_role_assignments
    AFTER INSERT OR DELETE ON public.role_assignments
    FOR EACH ROW
    EXECUTE FUNCTION public.audit_role_assignments();

-- 9.3 Enforce audit_logs immutability (No UPDATE or DELETE)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE: Log audit tidak boleh diubah atau dihapus.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_audit_tampering ON public.audit_logs;
CREATE TRIGGER trg_prevent_audit_tampering
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_audit_log_tampering();

-- 10. ROW LEVEL SECURITY (RLS) POLICIES

-- Enable RLS on all tables
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 10.1 INSTITUTIONS POLICIES
CREATE POLICY "institutions_select_all_authenticated"
    ON public.institutions FOR SELECT
    TO authenticated
    USING (active = true);

CREATE POLICY "institutions_modify_super_admin_only"
    ON public.institutions FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 10.2 ROLES POLICIES
CREATE POLICY "roles_select_all_authenticated"
    ON public.roles FOR SELECT
    TO authenticated
    USING (active = true);

CREATE POLICY "roles_modify_super_admin_only"
    ON public.roles FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 10.3 PROFILES POLICIES
-- Read policy: Super Admin & Pembina (all), Admin HR/Payroll (within institution), User (own profile)
CREATE POLICY "profiles_select_scoped"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR auth_user_id = auth.uid()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

-- Update policy:
-- 1. Self update (only non-sensitive fields)
CREATE POLICY "profiles_self_update"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth_user_id = auth.uid())
    WITH CHECK (
        auth_user_id = auth.uid()
        -- User cannot alter own institution_id or status
        AND institution_id = (SELECT p.institution_id FROM public.profiles p WHERE p.auth_user_id = auth.uid())
        AND status = (SELECT p.status FROM public.profiles p WHERE p.auth_user_id = auth.uid())
    );

-- 2. Admin HR / Super Admin update profile
CREATE POLICY "profiles_admin_update"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.has_role('admin_hr', institution_id)
    )
    WITH CHECK (
        public.is_super_admin()
        OR public.has_role('admin_hr', institution_id)
    );

-- 10.4 ROLE ASSIGNMENTS POLICIES
CREATE POLICY "role_assignments_select_scoped"
    ON public.role_assignments FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR profile_id = public.current_profile_id()
        OR institution_id IN (SELECT public.current_user_institution_ids())
    );

CREATE POLICY "role_assignments_modify_super_admin_only"
    ON public.role_assignments FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- 10.5 AUDIT LOGS POLICIES
CREATE POLICY "audit_logs_select_scoped"
    ON public.audit_logs FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
        OR actor_id = public.current_profile_id()
    );

-- Insert to audit_logs is allowed for system / triggers
CREATE POLICY "audit_logs_insert_authenticated"
    ON public.audit_logs FOR INSERT
    TO authenticated
    WITH CHECK (true);
