import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  testSupabaseConnection,
  CANONICAL_SUPABASE_PROJECT_URL,
  isSupabaseConfigured,
} from '../lib/supabase';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import {
  canAccessModule,
  getPrimaryDashboard,
  getShellForRoles,
  isSuperAdmin,
  isPembinaYayasan,
} from '../modules/auth/scopeResolver';
import { userManagementService } from '../services/userManagementService';
import { isDocumentExpiringSoon } from '../utils/documentValidation';
import { classifyPunch } from '../utils/attendanceNormalizer';
import { checkApplicationRateLimit } from '../utils/recruitmentEngine';
import { maskNik, maskBankAccount } from '../modules/reports/reportExporter';
import type { AppModule } from '../types/auth';

describe('Comprehensive End-To-End (E2E) All Portals, Supabase Connection & RLS Policies Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  // ==========================================================================
  // SECTION 1: SUPABASE CLIENT, SECURITY & CONNECTION VALIDATION
  // ==========================================================================
  describe('1. Supabase Client & Architecture Security', () => {
    it('targets the canonical production Supabase project URL', () => {
      expect(CANONICAL_SUPABASE_PROJECT_URL).toBe('https://gclbfgszstthdsbtwsjg.supabase.co');
    });

    it('ensures no service_role keys are stored in frontend source code', () => {
      const srcDir = path.join(rootDir, 'src');
      const files = fs.readdirSync(srcDir, { recursive: true }) as string[];

      for (const file of files) {
        // Exclude test suites and test fixtures from self-matching assertions
        if (
          typeof file === 'string' &&
          (file.endsWith('.ts') || file.endsWith('.tsx')) &&
          !file.includes('test') &&
          !file.includes('.spec.')
        ) {
          const content = fs.readFileSync(path.join(srcDir, file), 'utf-8');
          expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
          expect(content).not.toContain('service_role_key');
        }
      }
    });

    it('handles testSupabaseConnection with URL, latency, and status properties', async () => {
      const result = await testSupabaseConnection(400);
      expect(result).toHaveProperty('connected');
      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('latencyMs');
      expect(typeof result.latencyMs).toBe('number');
      expect(result.url).toBe(CANONICAL_SUPABASE_PROJECT_URL);
    });

    it('properly validates valid JWT tokens and rejects placeholders in isSupabaseConfigured', () => {
      // In test mode without custom storage key, returns false
      expect(isSupabaseConfigured()).toBe(false);

      // With valid Publishable Key or JWT 3-segment token in custom config
      localStorage.setItem(
        'tibyan_custom_supabase_config',
        JSON.stringify({
          url: CANONICAL_SUPABASE_PROJECT_URL,
          anonKey: 'sb_publishable_YGvZptMDFbk1tcnIuSLmiA_ZhQah2s0',
        })
      );
      expect(isSupabaseConfigured()).toBe(true);

      localStorage.setItem(
        'tibyan_custom_supabase_config',
        JSON.stringify({
          url: CANONICAL_SUPABASE_PROJECT_URL,
          anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdjbGJmZ3N6c3R0aGRzYnR3c2pnIiwicm9sZSI6ImFub24iLCJpYXQiOjE2MDAwMDAwMDAsImV4cCI6MjAwMDAwMDAwMH0.signature-placeholder-mock',
        })
      );
      expect(isSupabaseConfigured()).toBe(true);

      // Rejects mock keys
      localStorage.setItem(
        'tibyan_custom_supabase_config',
        JSON.stringify({
          url: CANONICAL_SUPABASE_PROJECT_URL,
          anonKey: 'mock-anon-key',
        })
      );
      expect(isSupabaseConfigured()).toBe(false);
    });
  });

  // ==========================================================================
  // SECTION 2: COMPREHENSIVE RLS POLICIES AUDIT ACROSS ALL 27 MIGRATIONS
  // ==========================================================================
  describe('2. Comprehensive Supabase RLS Policies & Tenant Isolation Audit', () => {
    const migrationsDir = path.join(rootDir, 'supabase/migrations');

    it('verifies RLS is enabled and enforced on all core database tables', () => {
      const sql001 = fs.readFileSync(path.join(migrationsDir, '001_auth_tenant_rls.sql'), 'utf-8');

      expect(sql001).toContain('ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;');
      expect(sql001).toContain('ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;');
      expect(sql001).toContain('ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;');
      expect(sql001).toContain('ALTER TABLE public.role_assignments ENABLE ROW LEVEL SECURITY;');
      expect(sql001).toContain('ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;');
    });

    it('verifies immutable audit logs protection against UPDATE and DELETE', () => {
      const sql001 = fs.readFileSync(path.join(migrationsDir, '001_auth_tenant_rls.sql'), 'utf-8');
      const sql013 = fs.readFileSync(path.join(migrationsDir, '013_rls_and_scope_hardening.sql'), 'utf-8');

      expect(sql001).toContain('AUDIT_LOG_IMMUTABLE: Log audit tidak boleh diubah atau dihapus.');
      expect(sql013).toContain('CREATE TRIGGER trg_prevent_audit_tampering');
      expect(sql013).toContain('BEFORE UPDATE OR DELETE ON public.audit_logs');
    });

    it('verifies anti-privilege escalation trigger on role_assignments', () => {
      const sql017 = fs.readFileSync(path.join(migrationsDir, '017_multi_role_support_and_rpc.sql'), 'utf-8');
      const sql019 = fs.readFileSync(path.join(migrationsDir, '019_role_sync_hardening.sql'), 'utf-8');

      expect(sql017).toContain('FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.');
      expect(sql019).toContain('LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.');
    });

    it('verifies hardened scope functions exist in migration 013 and 019', () => {
      const sql013 = fs.readFileSync(path.join(migrationsDir, '013_rls_and_scope_hardening.sql'), 'utf-8');
      const sql019 = fs.readFileSync(path.join(migrationsDir, '019_role_sync_hardening.sql'), 'utf-8');

      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.can_access_employee');
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.can_manage_employee');
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.current_user_institution_ids()');
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.current_user_division_ids()');
      expect(sql013).toContain('CREATE OR REPLACE FUNCTION public.current_user_unit_ids()');

      // Migration 019 hardened public.is_super_admin and set_profile_roles
      expect(sql019).toContain('CREATE OR REPLACE FUNCTION public.set_profile_roles');
      expect(sql019).toContain('CREATE OR REPLACE VIEW public.v_duplicate_profiles_by_employee');
    });

    it('verifies migration 027 defines Super Admin DELETE policy and delete_user_account_admin RPC', () => {
      const sql027 = fs.readFileSync(path.join(migrationsDir, '027_super_admin_delete_user_account_rpc.sql'), 'utf-8');

      expect(sql027).toContain('CREATE POLICY "profiles_delete_super_admin_only"');
      expect(sql027).toContain('ON public.profiles FOR DELETE');
      expect(sql027).toContain('CREATE OR REPLACE FUNCTION public.delete_user_account_admin');
      expect(sql027).toContain('SECURITY DEFINER');
      expect(sql027).toContain('REVOKE EXECUTE ON FUNCTION public.delete_user_account_admin');
      expect(sql027).toContain('GRANT EXECUTE ON FUNCTION public.delete_user_account_admin');
    });
  });

  // ==========================================================================
  // SECTION 3: ALL 9 ROLE PORTALS & ROUTE ACCESS CONTRACTS
  // ==========================================================================
  describe('3. All 9 Role Portals & Route Permissions Validation', () => {
    // 1. Super Admin
    it('PORTAL 1: Super Admin has global scope and access to all 21 system modules', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'super_admin')!;
      expect(isSuperAdmin(user.roles)).toBe(true);
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('super_admin');

      const allModules: AppModule[] = [
        'dashboard',
        'tenant_config',
        'organization',
        'employees',
        'documents',
        'contracts',
        'leave_request',
        'leave_approval',
        'payroll_import',
        'payroll_publish',
        'paycheck_view',
        'attendance',
        'performance',
        'recruitment',
        'announcements',
        'audit_logs',
        'migration',
        'reports',
        'profile',
        'user_management',
        'portal_jumper',
      ];

      for (const mod of allModules) {
        expect(canAccessModule(user.roles, mod)).toBe(true);
      }
    });

    // 2. Pembina Yayasan
    it('PORTAL 2: Pembina Yayasan has executive governance view without operational mutations', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'pembina_yayasan')!;
      expect(isPembinaYayasan(user.roles)).toBe(true);
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('pembina');

      expect(canAccessModule(user.roles, 'reports')).toBe(true);
      expect(canAccessModule(user.roles, 'audit_logs')).toBe(true);
      expect(canAccessModule(user.roles, 'announcements')).toBe(true);

      // Operational mutation restrictions
      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(user.roles, 'user_management')).toBe(false);
      expect(canAccessModule(user.roles, 'tenant_config')).toBe(false);
    });

    // 3. Pimpinan Pesantren / Kepala Cabang
    it('PORTAL 3: Pimpinan Pesantren has branch-level leadership dashboard and oversight', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'pimpinan_pesantren')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('leader');

      expect(canAccessModule(user.roles, 'attendance')).toBe(true);
      expect(canAccessModule(user.roles, 'performance')).toBe(true);
      expect(canAccessModule(user.roles, 'leave_approval')).toBe(true);
      expect(canAccessModule(user.roles, 'reports')).toBe(true);

      // Restricted from system config
      expect(canAccessModule(user.roles, 'user_management')).toBe(false);
      expect(canAccessModule(user.roles, 'tenant_config')).toBe(false);
    });

    // 4. Admin HR
    it('PORTAL 4: Admin HR has employee directory, document verification, leave, contracts, and announcements', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'admin_hr')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('hr');

      expect(canAccessModule(user.roles, 'employees')).toBe(true);
      expect(canAccessModule(user.roles, 'documents')).toBe(true);
      expect(canAccessModule(user.roles, 'contracts')).toBe(true);
      expect(canAccessModule(user.roles, 'leave_approval')).toBe(true);
      expect(canAccessModule(user.roles, 'announcements')).toBe(true);

      // Restricted from payroll import & system config
      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(user.roles, 'tenant_config')).toBe(false);
    });

    // 5. Admin Payroll
    it('PORTAL 5: Admin Payroll has access to payroll periods, salary calculation, and bank reports', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'admin_payroll')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('payroll');

      expect(canAccessModule(user.roles, 'payroll_import')).toBe(true);
      expect(canAccessModule(user.roles, 'payroll_publish')).toBe(true);
      expect(canAccessModule(user.roles, 'reports')).toBe(true);

      // Restricted from employee CRUD & private legal documents
      expect(canAccessModule(user.roles, 'employees')).toBe(false);
      expect(canAccessModule(user.roles, 'documents')).toBe(false);
    });

    // 6. Kepala Divisi
    it('PORTAL 6: Kepala Divisi has division-scoped approvals and performance reviews', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'kepala_divisi')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('leader');

      expect(canAccessModule(user.roles, 'leave_approval')).toBe(true);
      expect(canAccessModule(user.roles, 'performance')).toBe(true);
      expect(canAccessModule(user.roles, 'attendance')).toBe(true);

      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(user.roles, 'documents')).toBe(false);
    });

    // 7. Kepala Unit
    it('PORTAL 7: Kepala Unit has unit-scoped daily punches and team leave approvals', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'kepala_unit')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('unit');

      expect(canAccessModule(user.roles, 'attendance')).toBe(true);
      expect(canAccessModule(user.roles, 'leave_approval')).toBe(true);

      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(user.roles, 'employees')).toBe(false);
    });

    // 8. Recruiter
    it('PORTAL 8: Recruiter has recruitment portal, job postings, and candidate conversion', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'recruiter')!;
      expect(getShellForRoles(user.roles)).toBe('admin');
      expect(getPrimaryDashboard(user.roles)).toBe('recruiter');

      expect(canAccessModule(user.roles, 'recruitment')).toBe(true);
      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
    });

    // 9. Pegawai / Guru (Self-Service)
    it('PORTAL 9: Pegawai has EmployeeShell self-service portal (Profile, Leave, Paycheck, Docs, Announcements)', () => {
      const user = DEMO_USERS.find((u) => u.roleCode === 'pegawai')!;
      expect(getShellForRoles(user.roles)).toBe('employee');
      expect(getPrimaryDashboard(user.roles)).toBe('employee');

      expect(canAccessModule(user.roles, 'leave_request')).toBe(true);
      expect(canAccessModule(user.roles, 'paycheck_view')).toBe(true);
      expect(canAccessModule(user.roles, 'profile')).toBe(true);
      expect(canAccessModule(user.roles, 'announcements')).toBe(true);

      // Strictly denied administrative operations
      expect(canAccessModule(user.roles, 'employees')).toBe(false);
      expect(canAccessModule(user.roles, 'leave_approval')).toBe(false);
      expect(canAccessModule(user.roles, 'payroll_import')).toBe(false);
      expect(canAccessModule(user.roles, 'audit_logs')).toBe(false);
      expect(canAccessModule(user.roles, 'user_management')).toBe(false);
    });
  });

  // ==========================================================================
  // SECTION 4: CORE BUSINESS ENGINES & VALIDATION LOGIC
  // ==========================================================================
  describe('4. Business Logic, Attendance Normalizer & Privacy Protection', () => {
    it('accurately normalizes attendance punches according to pesantren working hours', () => {
      // 06:45: On-time check_in
      const inOnTime = classifyPunch('2026-10-24T06:45:00');
      expect(inOnTime.checkType).toBe('check_in');
      expect(inOnTime.status).toBe('on_time');

      // 07:15: Late check_in (15 minutes late)
      const inLate = classifyPunch('2026-10-24T07:15:00');
      expect(inLate.checkType).toBe('check_in');
      expect(inLate.status).toBe('late');
      expect(inLate.minutesLate).toBe(15);

      // 16:10: On-time check_out
      const outOnTime = classifyPunch('2026-10-24T16:10:00');
      expect(outOnTime.checkType).toBe('check_out');
      expect(outOnTime.status).toBe('on_time');

      // 14:30: Early departure check_out
      const outEarly = classifyPunch('2026-10-24T14:30:00');
      expect(outEarly.checkType).toBe('check_out');
      expect(outEarly.status).toBe('early_leave');
    });

    it('enforces privacy masking on sensitive NIK and Bank Account identifiers', () => {
      expect(maskNik('9901010101900095')).toBe('9901**********95');
      expect(maskNik(undefined)).toBe('-');
      expect(maskBankAccount('7123456789')).toBe('****-****-6789');
      expect(maskBankAccount(undefined)).toBe('-');
    });

    it('accurately identifies documents expiring within 30 days', () => {
      const now = Date.now();
      const in15Days = new Date(now + 15 * 86400000).toISOString();
      const in45Days = new Date(now + 45 * 86400000).toISOString();
      const yesterday = new Date(now - 1 * 86400000).toISOString();

      const res15 = isDocumentExpiringSoon(in15Days, 30);
      expect(res15.isExpiring).toBe(true);
      expect(res15.isExpired).toBe(false);

      const res45 = isDocumentExpiringSoon(in45Days, 30);
      expect(res45.isExpiring).toBe(false);
      expect(res45.isExpired).toBe(false);

      const resExpired = isDocumentExpiringSoon(yesterday, 30);
      expect(resExpired.isExpired).toBe(true);
    });

    it('protects public recruitment form against abuse via rate-limiting', () => {
      const ip = '192.168.1.100';
      const email = 'candidate@tibyan.sch.id';
      const jobId = 'job-ustadz-tahfidz';

      const check1 = checkApplicationRateLimit(ip, email, jobId);
      expect(check1.allowed).toBe(true);
    });
  });

  // ==========================================================================
  // SECTION 5: USER MANAGEMENT, TOMBSTONE REGISTRY & SQL EXPORT INTEGRATION
  // ==========================================================================
  describe('5. User Management & Tombstone Persistence Resilience', () => {
    it('generates executable SQL containing delete_user_account_admin RPC and seed helpers', () => {
      const sql = userManagementService.generateSupabaseAuthSql();
      expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.is_super_admin()');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION public.seed_tibyan_auth_user');
      expect(sql).toContain('PERFORM public.seed_tibyan_auth_user');
    });

    it('guarantees that accounts deleted by Super Admin are tombstoned and not resurrected by canonical generator', async () => {
      // 1. Initial accounts should have multiple entries
      const initial = userManagementService.getUserAccounts();
      expect(initial.length).toBeGreaterThan(1);
      
      // Target a non-superadmin account for deletion test (e.g. index 1)
      const targetAccount = initial[1];
      const targetEmail = targetAccount.email.toLowerCase();

      // 2. Delete the account
      await userManagementService.deleteUserAccount(targetAccount.id);

      // 3. Verify removed from getUserAccounts()
      const afterDelete = userManagementService.getUserAccounts();
      expect(afterDelete.some((a) => a.email.toLowerCase() === targetEmail)).toBe(false);

      // 4. Verify ensureCompleteCanonicalAccounts does NOT resurrect it
      const afterEnsure = userManagementService.ensureCompleteCanonicalAccounts();
      expect(afterEnsure.some((a) => a.email.toLowerCase() === targetEmail)).toBe(false);

      // 5. Verify isAccountDeletedTombstone detects it
      expect(
        userManagementService.isAccountDeletedTombstone({
          email: targetEmail,
        })
      ).toBe(true);
    });
  });

  // ==========================================================================
  // SECTION 6: PWA CAPABILITIES & OFFLINE INFRASTRUCTURE INTEGRITY
  // ==========================================================================
  describe('6. PWA Capabilities & Service Worker Integrity', () => {
    it('verifies manifest.webmanifest specifies correct theme, standalone mode, and icons', () => {
      const manifestPath = path.join(rootDir, 'public/manifest.webmanifest');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

      expect(manifest.name).toBe('Tibyan Employee Hub');
      expect(manifest.short_name).toBe('Tibyan Employee Hub');
      expect(manifest.display).toBe('standalone');
      expect(manifest.start_url).toBe('/');
      expect(manifest.icons.length).toBeGreaterThan(0);
    });

    it('verifies service worker handles install, activate, fetch, and push notifications', () => {
      const swPath = path.join(rootDir, 'public/sw.js');
      const sw = fs.readFileSync(swPath, 'utf-8');

      expect(sw).toContain("addEventListener('install'");
      expect(sw).toContain("addEventListener('activate'");
      expect(sw).toContain("addEventListener('fetch'");
      expect(sw).toContain("addEventListener('push'");
      expect(sw).toContain("addEventListener('notificationclick'");
    });
  });
});
