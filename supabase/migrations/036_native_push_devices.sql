-- supabase/migrations/036_native_push_devices.sql
-- Native Android APK background push: per-device poll tokens (hash only), revocable, read-only scope.
-- The raw token is returned ONCE to the registering client; only its SHA-256 hash is stored.
-- Used by Edge Function `push-poll` so the APK can fetch notifications while the app is closed,
-- without holding a user JWT and without exposing service-role access.

CREATE TABLE IF NOT EXISTS public.native_push_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID REFERENCES public.institutions(id) ON DELETE SET NULL,
    token_hash TEXT NOT NULL UNIQUE,
    device_label TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_native_push_devices_profile_active
    ON public.native_push_devices(profile_id, is_active);

ALTER TABLE public.native_push_devices ENABLE ROW LEVEL SECURITY;

-- Clients may only SEE their own device rows (never the hash is useful without the raw token).
-- No INSERT/UPDATE/DELETE policies: all writes go through the SECURITY DEFINER RPCs below.
DROP POLICY IF EXISTS "View own native push devices" ON public.native_push_devices;
CREATE POLICY "View own native push devices"
    ON public.native_push_devices FOR SELECT
    TO authenticated
    USING (profile_id = public.current_profile_id() OR public.is_super_admin());

REVOKE ALL ON public.native_push_devices FROM anon;
GRANT SELECT ON public.native_push_devices TO authenticated;
GRANT ALL ON public.native_push_devices TO service_role;

-- Register a device and return the raw token once. Keeps at most 5 active devices per profile.
CREATE OR REPLACE FUNCTION public.register_native_push_device(
    p_device_label TEXT DEFAULT NULL,
    p_profile_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_profile_id UUID := NULL;
    v_inst_id UUID := NULL;
    v_token TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    -- Same profile resolution order as upsert_my_push_subscription (UI profile first, then session profile)
    IF p_profile_id IS NOT NULL THEN
        SELECT id, institution_id INTO v_profile_id, v_inst_id
        FROM public.profiles WHERE id = p_profile_id LIMIT 1;
    END IF;
    IF v_profile_id IS NULL THEN
        v_profile_id := public.current_profile_id();
        SELECT institution_id INTO v_inst_id FROM public.profiles WHERE id = v_profile_id;
    END IF;
    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    -- Cap active devices per profile (revoke oldest beyond 4, so the new one makes 5)
    UPDATE public.native_push_devices d
    SET is_active = false, revoked_at = now()
    WHERE d.id IN (
        SELECT id FROM public.native_push_devices
        WHERE profile_id = v_profile_id AND is_active
        ORDER BY created_at DESC
        OFFSET 4
    );

    v_token := encode(extensions.gen_random_bytes(32), 'hex');

    INSERT INTO public.native_push_devices (profile_id, institution_id, token_hash, device_label)
    VALUES (
        v_profile_id,
        v_inst_id,
        encode(extensions.digest(v_token, 'sha256'), 'hex'),
        left(COALESCE(p_device_label, 'android-apk'), 120)
    );

    RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_native_push_device(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_native_push_device(TEXT, UUID) TO authenticated, service_role;

-- Revoke a device token (logout). Matches by raw token hash so only the holder can revoke it.
CREATE OR REPLACE FUNCTION public.revoke_native_push_device(p_token TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    UPDATE public.native_push_devices
    SET is_active = false, revoked_at = now()
    WHERE token_hash = encode(extensions.digest(COALESCE(p_token, ''), 'sha256'), 'hex')
      AND is_active;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_native_push_device(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_native_push_device(TEXT) TO anon, authenticated, service_role;
