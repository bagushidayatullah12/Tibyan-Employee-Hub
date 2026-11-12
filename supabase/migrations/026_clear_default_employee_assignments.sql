-- ==============================================================================
-- TIBYAN EMPLOYEE HUB — RESET DEFAULT EMPLOYEE ASSIGNMENTS & STATUS
-- Migration: 026_clear_default_employee_assignments.sql
-- Target Database: Supabase Cloud (bijibaewmhlbnzgnyuoe)
-- Description: Reset unconfigured default assignments, division/unit links,
--              personnel_status, and secondary_positions so employee profiles
--              remain clean and unassigned until explicitly set by Admin HR.
-- ==============================================================================

-- 1. Reset personnel_status dan secondary_positions ke NULL sebagai default
UPDATE public.employees
SET personnel_status = NULL,
    secondary_positions = NULL,
    updated_at = now()
WHERE personnel_status IS NOT NULL OR secondary_positions IS NOT NULL;

-- 2. Bersihkan penugasan placeholder (employee_assignments) default seed
DELETE FROM public.employee_assignments
WHERE is_primary = true
  AND (effective_from = '2020-01-01'::DATE OR effective_from = '2026-07-20'::DATE)
  AND created_at <= '2026-11-04T12:00:00Z';
