-- ==============================================================================
-- TIBYAN EMPLOYEE HUB — EXTENDED EMPLOYEE COLUMNS DDL (ZERO-PII SCHEMA ONLY)
-- Migration: 020_employee_extended_columns_ddl.sql
-- Purpose:
--   Ensures the 8 extended columns on public.employees exist before migrations
--   026, 041, 042, 048, 053, and 059 reference them on a clean database rebuild.
--   Contains pure schema DDL only (zero employee rows / zero PII).
-- ==============================================================================

ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS education_records JSONB;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS family_members JSONB;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_number TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sk_date DATE;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS personnel_status TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS tenure_text TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS secondary_positions TEXT[];

-- Replace legacy unique constraint on NIK with non-unique lookup index so
-- historical/placeholder NIK records never fail unique checks during sync.
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_nik_key;
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS uq_employees_nik;
CREATE INDEX IF NOT EXISTS idx_employees_nik ON public.employees(nik);
