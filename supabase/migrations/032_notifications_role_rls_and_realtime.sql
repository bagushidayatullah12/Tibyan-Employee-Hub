-- supabase/migrations/032_notifications_role_rls_and_realtime.sql
-- Role-Targeted RLS Hardening and Realtime Synchronization for PWA Push Notifications

-- Ensure prerequisite columns exist for maximum idempotency and self-healing
ALTER TABLE public.notifications 
    ADD COLUMN IF NOT EXISTS target_role TEXT,
    ADD COLUMN IF NOT EXISTS target_scope TEXT DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS target_id TEXT;

-- 1. SELECT Policy: Support role-based notifications, employee IDs, direct profile IDs, and broadcasts
DROP POLICY IF EXISTS "Users view relevant notifications" ON public.notifications;

CREATE POLICY "Users view relevant notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        -- User's profile ID directly
        recipient_id::text = public.current_profile_id()::text
        -- Or employee ID matches the user's linked employee record
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        -- Or broadcast target for all users
        OR recipient_id::text = 'broadcast-target'
        OR recipient_id::text = 'all'
        -- Or role-targeted notifications matching user's assigned roles via role_assignments
        OR (
            recipient_id::text LIKE 'role:%'
            AND (
                public.has_role(SUBSTRING(recipient_id::text FROM 6))
                OR SUBSTRING(recipient_id::text FROM 6) IN (
                    SELECT r.code FROM public.roles r
                    JOIN public.role_assignments ra ON ra.role_id = r.id
                    JOIN public.profiles p ON p.id = ra.profile_id
                    WHERE p.auth_user_id = auth.uid()
                )
            )
        )
        OR (
            target_role IS NOT NULL
            AND (
                public.has_role(target_role)
                OR target_role IN (
                    SELECT r.code FROM public.roles r
                    JOIN public.role_assignments ra ON ra.role_id = r.id
                    JOIN public.profiles p ON p.id = ra.profile_id
                    WHERE p.auth_user_id = auth.uid()
                )
            )
        )
        -- Or Super Admin / Pembina Yayasan has visibility
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
    );

-- 2. Verify publication in supabase_realtime
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' 
          AND schemaname = 'public' 
          AND tablename = 'notifications'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        NULL;
END $$;
