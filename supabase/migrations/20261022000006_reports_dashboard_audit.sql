-- Migration: 20261022000006_reports_dashboard_audit.sql
-- Description: Enhanced RLS policies for audit logs and report scopes across roles

-- 1. ENHANCED AUDIT LOGS SELECT POLICY FOR ROLE MATRIX
DROP POLICY IF EXISTS "audit_logs_select_scoped" ON public.audit_logs;
CREATE POLICY "audit_logs_select_scoped"
    ON public.audit_logs FOR SELECT
    TO authenticated
    USING (
        -- Super Admin and Pembina Yayasan have global visibility
        public.is_super_admin()
        OR public.is_pembina_yayasan()
        -- Admin HR can view HR mutations, profiles, assignments, documents, contracts, leaves
        OR (public.has_role('admin_hr') AND entity_type IN (
            'employees', 'employee_documents', 'employment_contracts',
            'leave_requests', 'role_assignments', 'profiles', 'units', 'positions'
        ))
        -- Admin Payroll can view paycheck and payroll period mutations
        OR (public.has_role('admin_payroll') AND entity_type IN (
            'paychecks', 'payroll_periods', 'payroll_imports', 'employees'
        ))
        -- Branch Heads, Div Heads, Unit Heads can view scoped employee & leave audits
        OR ((public.has_role('kepala_cabang') OR public.has_role('kepala_divisi') OR public.has_role('kepala_unit'))
            AND entity_type IN ('employees', 'leave_requests', 'employment_contracts')
        )
        -- Self: users can always view audit logs where they were the actor
        OR actor_id = public.current_profile_id()
    );

-- 2. INDEXES TO ACCELERATE REPORTING AND AUDIT AGGREGATIONS
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created ON public.audit_logs(entity_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_employees_status_institution ON public.employees(institution_id, employment_status);
CREATE INDEX IF NOT EXISTS idx_contracts_status_end_date ON public.employment_contracts(status, end_date);
CREATE INDEX IF NOT EXISTS idx_leave_status_dates ON public.leave_requests(status, start_date, end_date);
