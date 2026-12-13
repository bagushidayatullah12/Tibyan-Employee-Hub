-- ==============================================================================
-- Migration: 056_enforce_sequential_leave_campus_permission_approval.sql
-- Purpose:
--   Menegakkan alur persetujuan berjenjang (sequential 2-tier) secara ketat di
--   level database untuk jenis izin `leave_campus` (Izin Meninggalkan Komplek
--   Pesantren):
--     - Tahap 1 WAJIB diproses & disetujui oleh Kepala Divisi terlebih dahulu.
--     - Tahap 2 oleh Admin HR HANYA boleh memproses/menyetujui/menolak SETELAH
--       `kadiv_status = 'approved'`.
--     - Merehabilitasi baris `leave_campus` eksisting yang sempat menyimpang
--       (`status = 'pending_kadiv'` atau `hr_status = 'approved'` tanpa
--       persetujuan Kepala Divisi) kembali ke status menunggu Tahap 1.
-- Idempotent: aman dijalankan berulang kali di Supabase SQL Editor.
-- ==============================================================================

-- 1. Bersihkan / pulihkan baris eksisting `leave_campus` yang terlanjur diproses HR sebelum Kadiv
DO $$
BEGIN
    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        UPDATE public.permission_requests
        SET
            status = 'pending',
            kadiv_status = 'pending',
            hr_status = 'pending',
            hr_approver_id = NULL,
            hr_approver_name = NULL,
            hr_action_at = NULL,
            hr_notes = NULL,
            approver_id = CASE WHEN kadiv_approver_id IS NULL THEN NULL ELSE approver_id END,
            approver_name = CASE WHEN kadiv_approver_name IS NULL THEN NULL ELSE approver_name END,
            approver_role = CASE WHEN kadiv_approver_id IS NULL THEN NULL ELSE approver_role END,
            approver_notes = CASE WHEN kadiv_approver_id IS NULL THEN NULL ELSE approver_notes END,
            action_at = CASE WHEN kadiv_action_at IS NULL THEN NULL ELSE action_at END,
            updated_at = now()
        WHERE permission_type = 'leave_campus'
          AND (
              status = 'pending_kadiv'
              OR (
                  hr_status = 'approved'
                  AND COALESCE(kadiv_status, 'pending') <> 'approved'
                  AND status <> 'approved'
              )
          );
    END IF;
END $$;

-- 2. Trigger function penegakan alur berjenjang Tahap 1 (Kadiv) -> Tahap 2 (Admin HR)
CREATE OR REPLACE FUNCTION public.trg_enforce_permission_sequential_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_effective_kadiv_status TEXT;
    v_effective_hr_status TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.permission_type = 'leave_campus' THEN
            NEW.kadiv_status := COALESCE(NULLIF(TRIM(NEW.kadiv_status), ''), 'pending');
            NEW.hr_status := COALESCE(NULLIF(TRIM(NEW.hr_status), ''), 'pending');
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF COALESCE(NEW.permission_type, OLD.permission_type) = 'leave_campus'
           AND COALESCE(NEW.status, '') <> 'cancelled' THEN
            v_effective_kadiv_status := COALESCE(NULLIF(TRIM(NEW.kadiv_status), ''), NULLIF(TRIM(OLD.kadiv_status), ''), 'pending');
            v_effective_hr_status := COALESCE(NULLIF(TRIM(NEW.hr_status), ''), NULLIF(TRIM(OLD.hr_status), ''), 'pending');

            -- Larang Admin HR menyetujui lebih dulu (status = 'pending_kadiv' atau hr_status = 'approved' sebelum Kadiv approve)
            IF NEW.status = 'pending_kadiv'
               OR (NEW.hr_status = 'approved' AND v_effective_kadiv_status <> 'approved') THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Admin HR tidak dapat memberikan persetujuan Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan persetujuan (Tahap 1).';
            END IF;

            -- Larang status final 'approved' bila salah satu tahap (Kadiv / HR) belum menyetujui
            IF NEW.status = 'approved'
               AND (v_effective_kadiv_status <> 'approved' OR v_effective_hr_status <> 'approved') THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Izin Meninggalkan Komplek Pesantren wajib disetujui secara berjenjang oleh Kepala Divisi (Tahap 1) dan Admin HR (Tahap 2).';
            END IF;

            -- Larang Admin HR menolak lebih dulu sebelum Kepala Divisi memberikan evaluasi Tahap 1
            IF OLD.kadiv_status IS DISTINCT FROM 'approved'
               AND NEW.status = 'rejected'
               AND NEW.hr_status = 'rejected'
               AND COALESCE(NEW.kadiv_status, '') <> 'rejected' THEN
                RAISE EXCEPTION 'SEQUENTIAL_PERMISSION_APPROVAL_REQUIRED: Admin HR tidak dapat menolak Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan evaluasi Tahap 1.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_enforce_permission_sequential_approval() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trg_enforce_permission_sequential_approval() TO authenticated, service_role;

DO $$
BEGIN
    IF to_regclass('public.permission_requests') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_enforce_permission_sequential_approval ON public.permission_requests;
        CREATE TRIGGER trg_enforce_permission_sequential_approval
            BEFORE INSERT OR UPDATE ON public.permission_requests
            FOR EACH ROW
            EXECUTE FUNCTION public.trg_enforce_permission_sequential_approval();
    END IF;
END $$;
