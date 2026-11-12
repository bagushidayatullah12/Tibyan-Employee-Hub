-- Migration: 024_admin_hr_announcements_full_control.sql
-- Description:
--   Memberikan kontrol penuh (Full CRUD: View, Insert, Update/Revisi, Delete/Hapus)
--   kepada role Admin HR (dan Super Admin) atas seluruh pengumuman dan maklumat yayasan,
--   baik pengumuman itu dibuat oleh Admin HR maupun oleh pihak lain (Sekretariat, Pimpinan, dll.).

DO $$
BEGIN
    -- 1. Drop both legacy and hardened policies to prevent conflict
    DROP POLICY IF EXISTS "Manage announcements within scope" ON public.announcements;
    DROP POLICY IF EXISTS "announcements_manage_hardened" ON public.announcements;
    
    CREATE POLICY "announcements_manage_hardened"
        ON public.announcements FOR ALL
        TO authenticated
        USING (
            public.is_super_admin()
            OR public.is_pembina_yayasan()
            OR public.has_role('admin_hr')
            OR (public.has_role('kepala_cabang') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
            OR (public.has_role('kepala_divisi') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        )
        WITH CHECK (
            public.is_super_admin()
            OR public.is_pembina_yayasan()
            OR public.has_role('admin_hr')
            OR (public.has_role('kepala_cabang') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
            OR (public.has_role('kepala_divisi') AND (institution_id IS NULL OR institution_id IN (SELECT public.current_user_institution_ids())))
        );
END $$;
