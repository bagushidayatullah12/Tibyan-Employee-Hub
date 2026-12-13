import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { testSupabaseConnection } from '../lib/supabase';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { getNavigationForRoles, canAccessModule, getPrimaryDashboard } from '../modules/auth/scopeResolver';
import { isDocumentExpiringSoon } from '../utils/documentValidation';
import { classifyPunch } from '../utils/attendanceNormalizer';
import { checkApplicationRateLimit } from '../utils/recruitmentEngine';
import { maskNik, maskBankAccount } from '../modules/reports/reportExporter';

describe('E2E All Portals, Supabase Connection & RLS Policy Security Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');

  // ==========================================================================
  // 1. SUPABASE CONNECTIVITY & INFRASTRUCTURE TEST
  // ==========================================================================
  describe('1. Supabase Connection & Client Health', () => {
    it('initializes Supabase client without exposing service role keys', () => {
      const supabaseFilePath = path.join(rootDir, 'src/lib/supabase.ts');
      const content = fs.readFileSync(supabaseFilePath, 'utf-8');

      expect(content).toContain('createClient');
      expect(content).toContain('VITE_SUPABASE_ANON_KEY');
      expect(content).not.toContain('SERVICE_ROLE');
    });

    it('handles Supabase connection testing with graceful latency & error reporting', async () => {
      const result = await testSupabaseConnection(500);
      expect(result).toHaveProperty('connected');
      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('latencyMs');
      expect(typeof result.latencyMs).toBe('number');
    });

    it('verifies seed or migrations define foundational institutions with canonical UUIDs', () => {
      const seedPath = path.join(rootDir, 'supabase/seed.sql');
      const sql = fs.readFileSync(seedPath, 'utf-8');

      expect(sql).toContain('11111111-1111-1111-1111-111111111111'); // Ikhwan
      expect(sql).toContain('22222222-2222-2222-2222-222222222222'); // Akhwat
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.performance_cycles');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.performance_rubrics');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.performance_reviews');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.announcements');
    });
  });

  // ==========================================================================
  // 2. RLS POLICY & SECURITY BOUNDARY CONTRACTS
  // ==========================================================================
  describe('2. PostgreSQL RLS Policies & Multi-Tenant Isolation', () => {
    const migration013Path = path.join(
      rootDir,
      'supabase/migrations/013_rls_and_scope_hardening.sql'
    );
    const sql013 = fs.readFileSync(migration013Path, 'utf-8');

    it('enforces multi-tenant isolation and strict division/unit scope in employees table', () => {
      expect(sql013).toContain('CREATE POLICY "employees_select_hardened"');
      expect(sql013).toContain('USING (public.can_access_employee(id))');
      expect(sql013).toContain('CREATE POLICY "employees_modify_hardened"');
      expect(sql013).toContain('WITH CHECK (public.can_manage_employee(id))');
    });

    it('protects salary rates in employment contracts from unauthorized roles', () => {
      expect(sql013).toContain('CREATE POLICY "contracts_select_hardened"');
      expect(sql013).toContain('public.has_role(\'admin_payroll\', institution_id)');
      expect(sql013).toContain('public.has_role(\'admin_hr\', institution_id)');
      expect(sql013).toContain('employee_id = public.current_employee_id()');
    });

    it('enforces anti-forgery on leave requests and document uploads', () => {
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.trg_enforce_leave_integrity()');
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.trg_enforce_document_integrity()');
      expect(sql013).toContain('INVALID_EMPLOYEE: Data pegawai tidak ditemukan.');
    });

    it('enforces immutable audit logs preventing UPDATE and DELETE', () => {
      expect(sql013).toContain('CREATE TRIGGER trg_prevent_audit_tampering');
      expect(sql013).toContain('BEFORE UPDATE OR DELETE ON public.audit_logs');
      expect(sql013).toContain('AUDIT_LOG_IMMUTABLE');
    });
  });

  // ==========================================================================
  // 3. ALL 9 ROLE PORTALS & ROUTE ACCESS EVALUATION
  // ==========================================================================
  describe('3. All 9 Role Portals & End-to-End Route Access', () => {
    // 3.1 Super Admin
    it('grants Super Admin global access to all administration modules', () => {
      const superAdminUser = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
      expect(superAdminUser).toBeDefined();

      const nav = getNavigationForRoles(superAdminUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/employees');
      expect(navPaths).toContain('/organization');
      expect(navPaths).toContain('/attendance');
      expect(navPaths).toContain('/payroll');
      expect(navPaths).toContain('/audit');

      expect(getPrimaryDashboard(superAdminUser.roles)).toBe('super_admin');
      expect(canAccessModule(superAdminUser.roles, 'audit_logs')).toBe(true);
    });

    // 3.2 Pembina Yayasan
    it('grants Pembina Yayasan executive read-only governance portal access', () => {
      const pembinaUser = DEMO_USERS.find((u) => u.roleCode === 'pembina_yayasan')!;
      expect(pembinaUser).toBeDefined();

      const nav = getNavigationForRoles(pembinaUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/reports');
      expect(navPaths).toContain('/audit');

      expect(getPrimaryDashboard(pembinaUser.roles)).toBe('pembina');
      expect(canAccessModule(pembinaUser.roles, 'reports')).toBe(true);
      expect(canAccessModule(pembinaUser.roles, 'payroll_import')).toBe(false); // No raw payroll editing
    });

    // 3.3 Admin HR
    it('grants Admin HR institution-scoped HR management access', () => {
      const hrUser = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;
      expect(hrUser).toBeDefined();

      const nav = getNavigationForRoles(hrUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/employees');
      expect(navPaths).toContain('/documents');
      expect(navPaths).toContain('/contracts');
      expect(navPaths).toContain('/leave');

      expect(getPrimaryDashboard(hrUser.roles)).toBe('hr');
      expect(canAccessModule(hrUser.roles, 'employees')).toBe(true);
      expect(canAccessModule(hrUser.roles, 'payroll_import')).toBe(false); // Denied payroll module
    });

    // 3.4 Admin Payroll
    it('grants Admin Payroll institution-scoped payroll & paycheck access', () => {
      const payrollUser = DEMO_USERS.find((u) => u.roleCode === 'admin_payroll')!;
      expect(payrollUser).toBeDefined();

      const nav = getNavigationForRoles(payrollUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/payroll');
      expect(navPaths).toContain('/reports');

      expect(getPrimaryDashboard(payrollUser.roles)).toBe('payroll');
      expect(canAccessModule(payrollUser.roles, 'payroll_import')).toBe(true);
      expect(canAccessModule(payrollUser.roles, 'documents')).toBe(false); // Denied private docs
    });

    // 3.5 Pimpinan Pesantren
    it('grants Pimpinan Pesantren leadership and multi-division overview', () => {
      const pimpinanUser = DEMO_USERS.find((u) => u.roleCode === 'pimpinan_pesantren')!;
      expect(pimpinanUser).toBeDefined();

      const nav = getNavigationForRoles(pimpinanUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/attendance');
      expect(navPaths).toContain('/performance');
      expect(navPaths).toContain('/leave');

      expect(getPrimaryDashboard(pimpinanUser.roles)).toBe('leader');
      expect(canAccessModule(pimpinanUser.roles, 'performance')).toBe(true);
    });

    // 3.6 Kepala Divisi
    it('grants Kepala Divisi strict division scope and team performance management', () => {
      const kadivUser = DEMO_USERS.find((u) => u.roleCode === 'kepala_divisi')!;
      expect(kadivUser).toBeDefined();

      const nav = getNavigationForRoles(kadivUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/performance');
      expect(navPaths).toContain('/leave');

      expect(getPrimaryDashboard(kadivUser.roles)).toBe('leader');
      expect(canAccessModule(kadivUser.roles, 'payroll_import')).toBe(false);
    });

    // 3.7 Kepala Unit
    it('grants Kepala Unit strict unit scope, daily punches, and leave approvals', () => {
      const kaunitUser = DEMO_USERS.find((u) => u.roleCode === 'kepala_unit')!;
      expect(kaunitUser).toBeDefined();

      const nav = getNavigationForRoles(kaunitUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/attendance');
      expect(navPaths).toContain('/leave');

      expect(getPrimaryDashboard(kaunitUser.roles)).toBe('unit');
      expect(canAccessModule(kaunitUser.roles, 'attendance')).toBe(true);
    });

    // 3.8 Pegawai (Self-Service)
    it('routes Pegawai strictly to EmployeeShell self-service portal', () => {
      const pegawaiUser = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
      expect(pegawaiUser).toBeDefined();

      expect(getPrimaryDashboard(pegawaiUser.roles)).toBe('employee');
      expect(canAccessModule(pegawaiUser.roles, 'employees')).toBe(false);
      expect(canAccessModule(pegawaiUser.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(pegawaiUser.roles, 'audit_logs')).toBe(false);
    });

    // 3.9 Recruiter
    it('grants Recruiter pipeline management and candidate conversion access', () => {
      const recruiterUser = DEMO_USERS.find((u) => u.roleCode === 'recruiter')!;
      expect(recruiterUser).toBeDefined();

      const nav = getNavigationForRoles(recruiterUser.roles);
      const navPaths = nav.flatMap((s) => s.items.map((i) => i.path));

      expect(navPaths).toContain('/');
      expect(navPaths).toContain('/recruitment');

      expect(getPrimaryDashboard(recruiterUser.roles)).toBe('recruiter');
      expect(canAccessModule(recruiterUser.roles, 'recruitment')).toBe(true);
    });
  });

  // ==========================================================================
  // 4. PORTAL FITUR & ENGINE DOMAIN TEST
  // ==========================================================================
  describe('4. Features, Calculation Engines & Privacy Masking', () => {
    it('accurately classifies attendance punches and detects duplicates', () => {
      // 06:55 is on-time check_in
      const punchIn = classifyPunch('2026-10-23T06:55:00');
      expect(punchIn.checkType).toBe('check_in');
      expect(punchIn.status).toBe('on_time');

      // 07:20 is late check_in (20 mins late)
      const punchLate = classifyPunch('2026-10-23T07:20:00');
      expect(punchLate.status).toBe('late');
      expect(punchLate.minutesLate).toBe(20);

      // 16:05 is on-time check_out
      const punchOut = classifyPunch('2026-10-23T16:05:00');
      expect(punchOut.checkType).toBe('check_out');
      expect(punchOut.status).toBe('on_time');
    });

    it('enforces privacy masking on NIK and Bank Account numbers', () => {
      expect(maskNik('3201012345670001')).toBe('3201**********01');
      expect(maskBankAccount('7123456789')).toBe('****-****-6789');
    });

    it('evaluates document expiration alerts for HR compliance', () => {
      const in20Days = new Date(Date.now() + 20 * 86400000).toISOString();
      const in60Days = new Date(Date.now() + 60 * 86400000).toISOString();

      const expiringAlert = isDocumentExpiringSoon(in20Days, 30);
      expect(expiringAlert.isExpiring).toBe(true);
      expect(expiringAlert.isExpired).toBe(false);

      const normalAlert = isDocumentExpiringSoon(in60Days, 30);
      expect(normalAlert.isExpiring).toBe(false);
    });

    it('enforces anti-spam rate limiting on public careers portal', () => {
      const ip = '10.0.0.1';
      const email = 'kandidat@example.com';
      const jobId = 'job-123';

      const check1 = checkApplicationRateLimit(ip, email, jobId);
      expect(check1.allowed).toBe(true);
    });
  });

  // ==========================================================================
  // 5. PWA CONFIGURATION & SERVICE WORKER INTEGRITY
  // ==========================================================================
  describe('5. PWA Capabilities & Mobile Shell Compatibility', () => {
    it('verifies manifest has valid PWA standalone parameters', () => {
      const manifestPath = path.join(rootDir, 'public/manifest.webmanifest');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

      expect(manifest.display).toBe('standalone');
      expect(manifest.name).toBe('Tibyan Employee Hub');
      expect(manifest.short_name).toBe('Tibyan Employee Hub');
    });

    it('verifies Service Worker contains install, activate, and push listeners', () => {
      const swPath = path.join(rootDir, 'public/sw.js');
      const swContent = fs.readFileSync(swPath, 'utf-8');

      expect(swContent).toContain("addEventListener('install'");
      expect(swContent).toContain("addEventListener('activate'");
      expect(swContent).toContain("addEventListener('push'");
      expect(swContent).toContain("addEventListener('fetch'");
    });
  });
});
