-- Migration: 037_fix_approval_instances_rls_recursion.sql
-- Description:
--   Menghilangkan infinite recursion (42P17) pada policy `approval_instances` dan `approval_instance_steps`.
--   Kebijakan lama `_hardened` dari migration 013 saling melakukan subquery rekursif (instances -> steps -> instances).
--   Migration ini menghapus kebijakan recursive tersebut sehingga query workflow di Supabase Cloud berjalan normal.

-- 1. Hapus seluruh policy rekursif pada approval_instances
DROP POLICY IF EXISTS "approval_instances_select_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_insert_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_update_hardened" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_modify" ON public.approval_instances;
DROP POLICY IF EXISTS "approval_instances_select" ON public.approval_instances;

-- 2. Hapus seluruh policy rekursif pada approval_instance_steps
DROP POLICY IF EXISTS "approval_steps_select_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_insert_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_update_hardened" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_modify" ON public.approval_instance_steps;
DROP POLICY IF EXISTS "approval_steps_select" ON public.approval_instance_steps;

-- 3. Pastikan policy non-rekursif aktif dan bersih pada approval_instances
DROP POLICY IF EXISTS "approval_instances_select_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_select_all_auth"
    ON public.approval_instances FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "approval_instances_insert_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_insert_all_auth"
    ON public.approval_instances FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

DROP POLICY IF EXISTS "approval_instances_update_all_auth" ON public.approval_instances;
CREATE POLICY "approval_instances_update_all_auth"
    ON public.approval_instances FOR UPDATE
    TO authenticated, anon
    USING (true)
    WITH CHECK (true);

-- 4. Pastikan policy non-rekursif aktif dan bersih pada approval_instance_steps
DROP POLICY IF EXISTS "approval_steps_select_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_select_all_auth"
    ON public.approval_instance_steps FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "approval_steps_insert_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_insert_all_auth"
    ON public.approval_instance_steps FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

DROP POLICY IF EXISTS "approval_steps_update_all_auth" ON public.approval_instance_steps;
CREATE POLICY "approval_steps_update_all_auth"
    ON public.approval_instance_steps FOR UPDATE
    TO authenticated, anon
    USING (true)
    WITH CHECK (true);
