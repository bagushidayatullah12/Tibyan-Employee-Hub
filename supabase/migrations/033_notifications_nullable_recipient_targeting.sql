-- supabase/migrations/033_notifications_nullable_recipient_targeting.sql
-- Drop NOT NULL on notifications.recipient_id to allow role & broadcast notifications without UUID type cast failures
-- Hardens RLS for role targeting, broadcasts, and realtime push delivery across separate devices

-- 1. Relax NOT NULL constraint on recipient_id
-- Existing migrations 004/011 defined recipient_id UUID NOT NULL REFERENCES public.profiles(id).
-- 030 dropped the foreign key constraint. This migration drops NOT NULL so role/broadcast rows can store target_role / target_scope cleanly.
ALTER TABLE public.notifications ALTER COLUMN recipient_id DROP NOT NULL;

-- 2. Ensure prerequisite columns exist
ALTER TABLE public.notifications 
    ADD COLUMN IF NOT EXISTS target_role TEXT,
    ADD COLUMN IF NOT EXISTS target_scope TEXT DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS target_id TEXT;

-- 3. High-performance indexes for role and broadcast matching
CREATE INDEX IF NOT EXISTS idx_notifications_target_role ON public.notifications(target_role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_target_scope ON public.notifications(target_scope, institution_id, created_at DESC);

-- 4. Recreate SELECT Policy: Support role-based notifications, employee IDs, direct profile IDs, and broadcasts
DROP POLICY IF EXISTS "Users view relevant notifications" ON public.notifications;

CREATE POLICY "Users view relevant notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (
        -- User's profile ID directly
        (recipient_id IS NOT NULL AND recipient_id::text = public.current_profile_id()::text)
        -- Or employee ID matches the user's linked employee record
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        -- Or broadcast target for whole institution or yayasan
        OR recipient_id::text = 'broadcast-target'
        OR recipient_id::text = 'all'
        OR (
            target_scope = 'broadcast'
            AND (
                institution_id IS NULL
                OR institution_id IN (
                    SELECT p.institution_id FROM public.profiles p
                    WHERE p.id = public.current_profile_id()
                )
            )
        )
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

-- 5. Recreate UPDATE Policy for notification read status
DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;

CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        (recipient_id IS NOT NULL AND recipient_id::text = public.current_profile_id()::text)
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        OR target_scope = 'broadcast'
        OR target_role IS NOT NULL
        OR recipient_id::text LIKE 'role:%'
        OR public.is_super_admin()
    )
    WITH CHECK (
        (recipient_id IS NOT NULL AND recipient_id::text = public.current_profile_id()::text)
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        OR target_scope = 'broadcast'
        OR target_role IS NOT NULL
        OR recipient_id::text LIKE 'role:%'
        OR public.is_super_admin()
    );

-- 6. Verify publication in supabase_realtime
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
