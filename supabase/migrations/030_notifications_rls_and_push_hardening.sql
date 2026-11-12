-- supabase/migrations/030_notifications_rls_and_push_hardening.sql
-- Hardening RLS policies, constraints, and scope targeting for PWA Push & In-App Notifications
-- Compatible with multi-role accounts, employees, broadcast announcements, and offline synchronization

-- 1. Loosen priority constraint to support full set of application priorities
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_priority_check;
ALTER TABLE public.notifications 
    ADD CONSTRAINT notifications_priority_check 
    CHECK (priority IN ('low', 'normal', 'medium', 'high', 'urgent'));

-- 2. Add metadata columns for granular multi-tenant and role-based targeting
ALTER TABLE public.notifications 
    ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS target_scope TEXT DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS target_id TEXT,
    ADD COLUMN IF NOT EXISTS target_role TEXT;

-- 3. Relax foreign key constraints on recipient_id so it can store UUIDs, employee IDs, or broadcast identifiers
-- Safely alter column if it was constrained to public.profiles(id)
DO $$
BEGIN
    -- Drop FK on recipient_id if exists
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu 
          ON tc.constraint_name = kcu.constraint_name
        WHERE tc.table_schema = 'public' 
          AND tc.table_name = 'notifications' 
          AND kcu.column_name = 'recipient_id' 
          AND tc.constraint_type = 'FOREIGN KEY'
    ) THEN
        ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_recipient_id_fkey;
    END IF;
END $$;

-- 4. Enable Row Level Security
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for Notifications
-- A. INSERT Policy: Allow authenticated users and background workflows to create notifications
DROP POLICY IF EXISTS "Authenticated users create notifications" ON public.notifications;
CREATE POLICY "Authenticated users create notifications"
    ON public.notifications FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- B. SELECT Policy: Recipient, Employee, Role, or Institution Scope
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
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
        -- Or broadcast target for whole institution or yayasan
        OR recipient_id::text = 'broadcast-target'
        -- Or Super Admin / Pembina Yayasan has visibility
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
    );

-- C. UPDATE Policy: Users update read status of their own notifications
DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;
CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (
        recipient_id::text = public.current_profile_id()::text
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        OR public.is_super_admin()
    )
    WITH CHECK (
        recipient_id::text = public.current_profile_id()::text
        OR (
            employee_id IS NOT NULL 
            AND employee_id IN (
                SELECT p.employee_id FROM public.profiles p 
                WHERE p.id = public.current_profile_id() AND p.employee_id IS NOT NULL
            )
        )
        OR public.is_super_admin()
    );

-- 6. Add notifications table to Realtime publication if not already included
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
        -- Silently continue if publication does not exist or user lacks publication alter grants in local mode
        NULL;
END $$;
