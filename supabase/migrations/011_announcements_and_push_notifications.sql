-- supabase/migrations/011_announcements_and_push_notifications.sql
-- Announcements & PWA Push Notifications Module for Yayasan Ponpes At Tibyan
-- Supports:
-- 1. Targeted announcements (Yayasan, Cabang, Divisi, Unit, Jabatan, Pegawai)
-- 2. Mandatory read & read receipts
-- 3. In-App notifications for 10 catalog events
-- 4. Deduplication, delivery status, retry, and PWA push subscriptions

-- Helper Functions (Idempotent definitions for self-contained execution)
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.current_user_institution_ids()
RETURNS TABLE (institution_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_super_admin() OR public.is_pembina_yayasan() THEN
        RETURN QUERY SELECT id FROM public.institutions WHERE active = true;
    ELSE
        RETURN QUERY
        SELECT DISTINCT inst_id FROM (
            SELECT p.institution_id AS inst_id
            FROM public.profiles p
            WHERE p.auth_user_id = auth.uid() AND p.status = 'active'
            UNION
            SELECT ra.institution_id AS inst_id
            FROM public.role_assignments ra
            JOIN public.profiles p ON p.id = ra.profile_id
            WHERE p.auth_user_id = auth.uid()
              AND p.status = 'active'
              AND ra.institution_id IS NOT NULL
        ) AS user_institutions
        WHERE inst_id IS NOT NULL;
    END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.current_user_institution_ids() TO authenticated, anon;

-- Ensure foundational institutions exist for foreign key integrity
INSERT INTO public.institutions (id, name, slug, branch_type, address, phone, email, active)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Ponpes At Tibyan Ikhwan', 'ikhwan', 'ikhwan', 'Jl. Pesantren No. 1, Kampus Ikhwan At Tibyan', '+62 812-1111-2222', 'ikhwan@tibyan.sch.id', true),
    ('22222222-2222-2222-2222-222222222222', 'Ponpes At Tibyan Akhwat', 'akhwat', 'akhwat', 'Jl. Pesantren No. 2, Kampus Akhwat At Tibyan', '+62 812-3333-4444', 'akhwat@tibyan.sch.id', true)
ON CONFLICT (id) DO NOTHING;

-- 1. Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE, -- NULL for Yayasan-wide (global)
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_scope TEXT NOT NULL CHECK (target_scope IN ('yayasan', 'institution', 'division', 'unit', 'position', 'employee')),
    target_id UUID, -- division_id, unit_id, position_id, or employee_id
    image_url TEXT,
    attachment_url TEXT,
    attachment_name TEXT,
    priority TEXT NOT NULL CHECK (priority IN ('low', 'normal', 'urgent')) DEFAULT 'normal',
    starts_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    ends_at TIMESTAMPTZ NOT NULL,
    is_mandatory_read BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')) DEFAULT 'published',
    author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. Announcement Read Receipts Table
CREATE TABLE IF NOT EXISTS public.announcement_read_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    confirmed_read_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE(announcement_id, user_id)
);

-- 3. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL DEFAULT 'general',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')) DEFAULT 'medium',
    entity_type TEXT,
    entity_id TEXT,
    deduplication_key TEXT,
    delivery_channel TEXT NOT NULL CHECK (delivery_channel IN ('in_app', 'push', 'both')) DEFAULT 'in_app',
    delivery_status TEXT NOT NULL CHECK (delivery_status IN ('pending', 'delivered', 'failed')) DEFAULT 'delivered',
    retry_count INT NOT NULL DEFAULT 0,
    read_at TIMESTAMPTZ,
    action_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Ensure all notification columns exist whether notifications table was created in 004 or 011
ALTER TABLE public.notifications 
    ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS event_type TEXT,
    ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium',
    ADD COLUMN IF NOT EXISTS entity_type TEXT,
    ADD COLUMN IF NOT EXISTS entity_id TEXT,
    ADD COLUMN IF NOT EXISTS deduplication_key TEXT,
    ADD COLUMN IF NOT EXISTS delivery_channel TEXT DEFAULT 'in_app',
    ADD COLUMN IF NOT EXISTS delivery_status TEXT DEFAULT 'delivered',
    ADD COLUMN IF NOT EXISTS retry_count INT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS action_url TEXT;

-- Backfill event_type from legacy type column if type exists
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'type'
    ) THEN
        UPDATE public.notifications SET event_type = type WHERE event_type IS NULL;
    END IF;
    UPDATE public.notifications SET event_type = 'general' WHERE event_type IS NULL;
END $$;

-- 4. PWA Push Subscriptions Table
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_announcements_scope ON public.announcements(target_scope, target_id);
CREATE INDEX IF NOT EXISTS idx_announcements_dates ON public.announcements(starts_at, ends_at, status);
CREATE INDEX IF NOT EXISTS idx_read_receipts_announcement ON public.announcement_read_receipts(announcement_id);
CREATE INDEX IF NOT EXISTS idx_read_receipts_user ON public.announcement_read_receipts(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, read_at);
CREATE INDEX IF NOT EXISTS idx_notifications_dedup ON public.notifications(deduplication_key);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON public.push_subscriptions(user_id, is_active);

-- Enable RLS
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_read_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Ensure legacy constraints from 004 do not block notifications
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'institution_id'
    ) THEN
        ALTER TABLE public.notifications ALTER COLUMN institution_id DROP NOT NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'type'
    ) THEN
        ALTER TABLE public.notifications ALTER COLUMN type DROP NOT NULL;
    END IF;
END $$;

-- Announcements RLS
DROP POLICY IF EXISTS "View published announcements in scope" ON public.announcements;
CREATE POLICY "View published announcements in scope"
    ON public.announcements FOR SELECT
    TO authenticated
    USING (
        status = 'published'
        AND starts_at <= timezone('utc'::text, now())
        AND ends_at >= timezone('utc'::text, now())
    );

DROP POLICY IF EXISTS "Manage announcements within scope" ON public.announcements;
CREATE POLICY "Manage announcements within scope"
    ON public.announcements FOR ALL
    TO authenticated
    USING (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_cabang') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_divisi') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
    )
    WITH CHECK (
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR (public.has_role('admin_hr') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_cabang') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        OR (public.has_role('kepala_divisi') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
    );

-- Read Receipts RLS
DROP POLICY IF EXISTS "Users insert their own read receipt" ON public.announcement_read_receipts;
CREATE POLICY "Users insert their own read receipt"
    ON public.announcement_read_receipts FOR INSERT
    TO authenticated
    WITH CHECK (user_id = public.current_profile_id());

DROP POLICY IF EXISTS "Users and HR view read receipts" ON public.announcement_read_receipts;
CREATE POLICY "Users and HR view read receipts"
    ON public.announcement_read_receipts FOR SELECT
    TO authenticated
    USING (
        user_id = public.current_profile_id()
        OR public.is_super_admin()
        OR public.is_pembina_yayasan()
        OR public.has_role('admin_hr')
    );

-- Notifications RLS
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
CREATE POLICY "Users view own notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (recipient_id = public.current_profile_id());

DROP POLICY IF EXISTS "Users update own notification read status" ON public.notifications;
CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (recipient_id = public.current_profile_id());

-- Push Subscriptions RLS
DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users manage own push subscriptions"
    ON public.push_subscriptions FOR ALL
    TO authenticated
    USING (user_id = public.current_profile_id())
    WITH CHECK (user_id = public.current_profile_id());

-- Seed Data: Sample Announcements
INSERT INTO public.announcements (
    id, institution_id, title, body, target_scope, priority, starts_at, ends_at, is_mandatory_read, status
) VALUES
(
    'a0000000-0000-0000-0000-000000000001',
    NULL, -- Yayasan-wide (All Cabang & Asatidz)
    'Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan',
    'Assalamu`alaikum Warahmatullahi Wabarakatuh.\n\nDisampaikan kepada seluruh asatidz, musyrif, dan staf di lingkungan Ponpes At Tibyan Cabang Ikhwan dan Akhwat:\n1. Kegiatan belajar mengajar semester genap dimulai hari Senin mendatang.\n2. Seluruh wali asrama dan musyrif wajib hadir 3 hari sebelum santri kembali.\n3. Rapat koordinasi akbar yayasan akan diselenggarakan di Aula Utama.\n\nSemoga Allah Ta`ala memberkahi khidmat dan pengabdian kita semua.',
    'yayasan',
    'urgent',
    timezone('utc'::text, now()) - INTERVAL '1 day',
    timezone('utc'::text, now()) + INTERVAL '30 days',
    true, -- Mandatory Read
    'published'
),
(
    'a0000000-0000-0000-0000-000000000002',
    '11111111-1111-1111-1111-111111111111', -- Ikhwan
    'Jadwal Mutabaah Tahfidz & Tasmi` Akbar Santri Ikhwan',
    'Bismillah, agenda Tasmi` 30 Juz Sekali Duduk santri ikhwan akan berlangsung pada akhir bulan ini. Seluruh pengampu halaqah diharap mempersiapkan kartu mutabaah dan jadwal piket penyimak.',
    'institution',
    'normal',
    timezone('utc'::text, now()) - INTERVAL '2 days',
    timezone('utc'::text, now()) + INTERVAL '14 days',
    false,
    'published'
)
ON CONFLICT (id) DO NOTHING;
