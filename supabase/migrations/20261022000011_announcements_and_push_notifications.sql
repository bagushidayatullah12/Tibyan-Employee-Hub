-- supabase/migrations/20261022000011_announcements_and_push_notifications.sql
-- Announcements & PWA Push Notifications Module for Yayasan Ponpes At Tibyan
-- Supports:
-- 1. Targeted announcements (Yayasan, Cabang, Divisi, Unit, Jabatan, Pegawai)
-- 2. Mandatory read & read receipts
-- 3. In-App notifications for 10 catalog events
-- 4. Deduplication, delivery status, retry, and PWA push subscriptions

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
    event_type TEXT NOT NULL,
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

-- Announcements RLS
CREATE POLICY "View published announcements in scope"
    ON public.announcements FOR SELECT
    TO authenticated
    USING (
        status = 'published'
        AND starts_at <= timezone('utc'::text, now())
        AND ends_at >= timezone('utc'::text, now())
    );

CREATE POLICY "Manage announcements within scope"
    ON public.announcements FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.role_assignments ra
            WHERE ra.user_id = auth.uid()
            AND (
                ra.role_code IN ('super_admin', 'pembina_yayasan')
                OR (ra.institution_id = announcements.institution_id AND ra.role_code IN ('admin_hr', 'kepala_cabang', 'kepala_divisi'))
            )
        )
    );

-- Read Receipts RLS
CREATE POLICY "Users insert their own read receipt"
    ON public.announcement_read_receipts FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users and HR view read receipts"
    ON public.announcement_read_receipts FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.role_assignments ra
            WHERE ra.user_id = auth.uid()
            AND ra.role_code IN ('super_admin', 'pembina_yayasan', 'admin_hr')
        )
    );

-- Notifications RLS
CREATE POLICY "Users view own notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (recipient_id = auth.uid());

CREATE POLICY "Users update own notification read status"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (recipient_id = auth.uid());

-- Push Subscriptions RLS
CREATE POLICY "Users manage own push subscriptions"
    ON public.push_subscriptions FOR ALL
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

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
