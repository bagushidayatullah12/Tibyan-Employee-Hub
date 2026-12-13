-- ==============================================================================
-- Migration: 044_cross_device_data_and_notification_read_sync.sql
-- Description:
--   Sinkronisasi penuh lintas perangkat (Web PWA <-> Android APK):
--   1. Tabel `public.notification_read_receipts` + RLS per-profil + RPC
--      `mark_notifications_read_for_caller()` & `get_my_notification_read_ids()`
--      agar status dibaca & angka badge lonceng (mis. 7 vs 9+) identik secara
--      real-time antara Browser Web dan APK untuk notifikasi personal maupun
--      broadcast/role/pengumuman tanpa saling menimpa antar pengguna.
--   2. Pembaruan `poll_native_push_notifications()` agar notifikasi yang sudah
--      dibaca di Web tidak ikut terbaca sebagai belum dibaca oleh APK.
--   3. Trigger kanonikalisasi `trg_canonicalize_employee_reference()` pada tabel
--      transaksi utama (`permission_requests`, `leave_requests`,
--      `employee_leave_quota_overrides`, `employee_kpi_records`,
--      `disciplinary_records`) sehingga ID deterministik (mis. emp-095 -> ...0095)
--      otomatis terpetakan ke UUID canonical di `public.employees` (...005f)
--      tanpa gagal FK/RLS.
--   4. Publikasi `supabase_realtime` + `REPLICA IDENTITY FULL` pada seluruh tabel
--      transaksi utama agar mutasi INSERT/UPDATE/DELETE langsung memicu
--      sinkronisasi di semua perangkat.
-- Idempotent: aman dijalankan berulang kali di Supabase SQL Editor.
-- ==============================================================================

-- 1. Tabel Per-User Read Receipts untuk Notifikasi Lintas Perangkat
CREATE TABLE IF NOT EXISTS public.notification_read_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id TEXT NOT NULL,
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_notification_read_receipt UNIQUE (notification_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_read_receipts_profile
    ON public.notification_read_receipts(profile_id, read_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_read_receipts_notif
    ON public.notification_read_receipts(notification_id);

ALTER TABLE public.notification_read_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notification_read_receipts FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notification_read_receipts TO authenticated;

DROP POLICY IF EXISTS "notification_read_receipts_select_own" ON public.notification_read_receipts;
CREATE POLICY "notification_read_receipts_select_own"
    ON public.notification_read_receipts FOR SELECT
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND profile_id = public.current_profile_id()
    );

DROP POLICY IF EXISTS "notification_read_receipts_insert_own" ON public.notification_read_receipts;
CREATE POLICY "notification_read_receipts_insert_own"
    ON public.notification_read_receipts FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND profile_id = public.current_profile_id()
        AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = profile_id
              AND p.auth_user_id = auth.uid()
              AND p.status = 'active'
        )
    );

DROP POLICY IF EXISTS "notification_read_receipts_update_own" ON public.notification_read_receipts;
CREATE POLICY "notification_read_receipts_update_own"
    ON public.notification_read_receipts FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND profile_id = public.current_profile_id()
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND profile_id = public.current_profile_id()
    );

DROP POLICY IF EXISTS "notification_read_receipts_delete_own" ON public.notification_read_receipts;
CREATE POLICY "notification_read_receipts_delete_own"
    ON public.notification_read_receipts FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND profile_id = public.current_profile_id()
    );

-- 2. RPC Atomik Tandai Dibaca Lintas Perangkat (Personal + Broadcast/Role)
CREATE OR REPLACE FUNCTION public.mark_notifications_read_for_caller(
    p_notification_ids TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_profile_id UUID;
    v_employee_id UUID;
    v_now TIMESTAMPTZ := now();
    v_clean_ids TEXT[];
    v_uuid_ids UUID[];
    v_marked_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Autentikasi wajib untuk menandai notifikasi.';
    END IF;

    SELECT p.id, p.employee_id
    INTO v_profile_id, v_employee_id
    FROM public.profiles p
    WHERE p.auth_user_id = auth.uid()
      AND p.status = 'active'
    LIMIT 1;

    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN: Profil aktif tidak ditemukan.';
    END IF;

    SELECT ARRAY(
        SELECT DISTINCT trim(x)
        FROM unnest(COALESCE(p_notification_ids, ARRAY[]::TEXT[])) AS x
        WHERE trim(x) <> ''
        LIMIT 500
    )
    INTO v_clean_ids;

    IF v_clean_ids IS NULL OR array_length(v_clean_ids, 1) IS NULL THEN
        RETURN jsonb_build_object('ok', true, 'marked_count', 0);
    END IF;

    INSERT INTO public.notification_read_receipts (notification_id, profile_id, read_at)
    SELECT nid, v_profile_id, v_now
    FROM unnest(v_clean_ids) AS nid
    ON CONFLICT (notification_id, profile_id) DO NOTHING;

    GET DIAGNOSTICS v_marked_count = ROW_COUNT;

    -- Sinkronkan juga read_at hanya pada baris notifikasi personal milik pemanggil
    -- agar notifikasi broadcast/role tetap menjaga privasi & status baca per-user.
    SELECT ARRAY(
        SELECT nid::UUID
        FROM unnest(v_clean_ids) AS nid
        WHERE nid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
    INTO v_uuid_ids;

    IF v_uuid_ids IS NOT NULL AND array_length(v_uuid_ids, 1) IS NOT NULL THEN
        UPDATE public.notifications n
        SET read_at = COALESCE(n.read_at, v_now)
        WHERE n.id = ANY(v_uuid_ids)
          AND n.read_at IS NULL
          AND n.target_role IS NULL
          AND COALESCE(NULLIF(lower(trim(n.target_scope)), ''), 'user') IN ('user', 'personal')
          AND (
              n.recipient_id = v_profile_id
              OR (v_employee_id IS NOT NULL AND n.employee_id = v_employee_id)
          );
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'marked_count', v_marked_count,
        'read_at', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_read_for_caller(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read_for_caller(TEXT[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_notification_read_ids()
RETURNS SETOF TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_profile_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN;
    END IF;

    v_profile_id := public.current_profile_id();
    IF v_profile_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT r.notification_id
    FROM public.notification_read_receipts r
    WHERE r.profile_id = v_profile_id
    ORDER BY r.read_at DESC
    LIMIT 1000;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_notification_read_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_notification_read_ids() TO authenticated, service_role;

-- 3. Perbarui poll_native_push_notifications agar menghormati status baca lintas perangkat
CREATE OR REPLACE FUNCTION public.poll_native_push_notifications(
    p_device_token TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_profile_id UUID := NULL;
    v_device_id UUID := NULL;
    v_token_clean TEXT := NULLIF(lower(trim(COALESCE(p_device_token, ''))), '');
    v_token_hash TEXT;
    v_profile RECORD;
    v_emp_code TEXT;
    v_emp_seq INTEGER;
    v_roles TEXT[] := ARRAY['pegawai'];
    v_db_roles TEXT[];
    v_items JSONB := '[]'::jsonb;
BEGIN
    IF v_token_clean IS NOT NULL THEN
        IF v_token_clean !~ '^[0-9a-f]{64}$' THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_device_token');
        END IF;

        v_token_hash := encode(extensions.digest(v_token_clean, 'sha256'), 'hex');
        SELECT d.id, d.profile_id
        INTO v_device_id, v_profile_id
        FROM public.native_push_devices d
        WHERE d.token_hash = v_token_hash
          AND d.is_active = true
        LIMIT 1;

        IF v_device_id IS NOT NULL THEN
            UPDATE public.native_push_devices
            SET last_seen_at = now()
            WHERE id = v_device_id;
        END IF;
    END IF;

    IF v_profile_id IS NULL AND auth.uid() IS NOT NULL THEN
        v_profile_id := public.current_profile_id();
    END IF;

    IF v_profile_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
    END IF;

    SELECT p.id, p.employee_id, p.institution_id, p.email, p.status
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_profile_id
      AND p.status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'profile_inactive');
    END IF;

    SELECT COALESCE(ARRAY_AGG(DISTINCT lower(r.code)), ARRAY[]::TEXT[])
    INTO v_db_roles
    FROM public.role_assignments ra
    JOIN public.roles r ON r.id = ra.role_id
    WHERE ra.profile_id = v_profile.id;

    IF v_db_roles IS NOT NULL AND array_length(v_db_roles, 1) > 0 THEN
        v_roles := ARRAY(SELECT DISTINCT unnest(ARRAY['pegawai'] || v_db_roles));
    END IF;

    IF v_profile.employee_id IS NOT NULL THEN
        v_emp_seq := public.extract_employee_seq_number(v_profile.employee_id::TEXT);
        SELECT e.employee_code INTO v_emp_code
        FROM public.employees e
        WHERE e.id = v_profile.employee_id
        LIMIT 1;
    END IF;

    SELECT COALESCE(jsonb_agg(sub.item ORDER BY sub.created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT
            n.created_at,
            jsonb_build_object(
                'id', n.id,
                'title', COALESCE(NULLIF(trim(n.title), ''), 'Tibyan Employee Hub'),
                'body', COALESCE(NULLIF(trim(n.body), ''), 'Anda memiliki notifikasi baru'),
                'action_url', CASE
                    WHEN n.action_url IS NOT NULL AND n.action_url LIKE '/%' AND n.action_url NOT LIKE '//%' THEN n.action_url
                    ELSE '/'
                END,
                'priority', COALESCE(n.priority, 'high'),
                'created_at', n.created_at
            ) AS item
        FROM public.notifications n
        WHERE n.read_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM public.notification_read_receipts nrr
              WHERE nrr.notification_id = n.id::TEXT
                AND nrr.profile_id = v_profile.id
          )
          AND n.created_at >= now() - INTERVAL '60 minutes'
          AND (
              n.recipient_id = v_profile.id
              OR (v_profile.employee_id IS NOT NULL AND (
                  n.recipient_id = v_profile.employee_id
                  OR n.employee_id = v_profile.employee_id
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.employee_id::TEXT) = v_emp_seq)
              ))
              OR (n.target_id IS NOT NULL AND (
                  n.target_id = v_profile.id::TEXT
                  OR (v_profile.employee_id IS NOT NULL AND lower(trim(n.target_id)) = lower(v_profile.employee_id::TEXT))
                  OR (v_emp_code IS NOT NULL AND lower(trim(n.target_id)) = lower(v_emp_code))
                  OR (v_emp_seq IS NOT NULL AND public.extract_employee_seq_number(n.target_id) = v_emp_seq)
              ))
              OR (
                  n.target_role IS NOT NULL
                  AND lower(trim(n.target_role)) = ANY(v_roles)
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
              )
              OR (
                  COALESCE(lower(trim(n.target_scope)), 'user') IN ('all', 'broadcast', 'yayasan', 'institution', 'division', 'unit', 'position')
                  AND (n.institution_id IS NULL OR v_profile.institution_id IS NULL OR n.institution_id = v_profile.institution_id)
              )
          )
        ORDER BY n.created_at DESC
        LIMIT 50
    ) AS sub;

    RETURN jsonb_build_object(
        'ok', true,
        'server_time', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'notifications', COALESCE(v_items, '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.poll_native_push_notifications(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_native_push_notifications(TEXT) TO anon, authenticated, service_role;

-- 4. Kanonikalisasi otomatis employee_id (mis. bbbbbbbb-0095-...0095 -> bbbbbbbb-0095-...005f)
CREATE OR REPLACE FUNCTION public.trg_canonicalize_employee_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_emp_exists BOOLEAN := FALSE;
    v_seq INTEGER;
    v_emp_code TEXT;
    v_resolved_emp_id UUID;
BEGIN
    IF NEW.employee_id IS NOT NULL THEN
        SELECT EXISTS (SELECT 1 FROM public.employees e WHERE e.id = NEW.employee_id)
        INTO v_emp_exists;

        IF v_emp_exists THEN
            RETURN NEW;
        END IF;

        v_emp_code := NULLIF(trim(COALESCE(to_jsonb(NEW)->>'employee_code', '')), '');
        IF v_emp_code IS NOT NULL THEN
            SELECT e.id INTO v_resolved_emp_id
            FROM public.employees e
            WHERE lower(e.employee_code) = lower(v_emp_code)
            LIMIT 1;
        END IF;

        IF v_resolved_emp_id IS NULL THEN
            v_seq := public.extract_employee_seq_number(NEW.employee_id::TEXT);
            IF v_seq IS NOT NULL THEN
                SELECT e.id INTO v_resolved_emp_id
                FROM public.employees e
                WHERE public.extract_employee_seq_number(e.id::TEXT) = v_seq
                LIMIT 1;
            END IF;
        END IF;

        IF v_resolved_emp_id IS NOT NULL THEN
            NEW.employee_id := v_resolved_emp_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DO $$
DECLARE
    t_name TEXT;
BEGIN
    FOREACH t_name IN ARRAY ARRAY[
        'permission_requests',
        'leave_requests',
        'employee_leave_quota_overrides',
        'employee_kpi_records',
        'disciplinary_records'
    ]
    LOOP
        IF to_regclass('public.' || t_name) IS NOT NULL THEN
            EXECUTE format('DROP TRIGGER IF EXISTS trg_canonicalize_employee_ref ON public.%I', t_name);
            EXECUTE format(
                'CREATE TRIGGER trg_canonicalize_employee_ref BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_canonicalize_employee_reference()',
                t_name
            );
        END IF;
    END LOOP;
END $$;

-- 5. Pastikan publikasi supabase_realtime + REPLICA IDENTITY FULL aktif pada seluruh tabel sinkronisasi
DO $$
DECLARE
    rt_table TEXT;
BEGIN
    FOREACH rt_table IN ARRAY ARRAY[
        'notifications',
        'notification_read_receipts',
        'permission_requests',
        'leave_requests',
        'employee_leave_quota_overrides',
        'announcements',
        'announcement_read_receipts',
        'employees',
        'profiles',
        'role_assignments',
        'employee_kpi_records',
        'work_sops',
        'disciplinary_records',
        'employment_contracts',
        'employee_documents',
        'app_master_configs'
    ]
    LOOP
        IF to_regclass('public.' || rt_table) IS NOT NULL THEN
            BEGIN
                EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', rt_table);
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;

            IF NOT EXISTS (
                SELECT 1 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = rt_table
            ) THEN
                BEGIN
                    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt_table);
                EXCEPTION WHEN OTHERS THEN
                    NULL;
                END;
            END IF;
        END IF;
    END LOOP;
END $$;
