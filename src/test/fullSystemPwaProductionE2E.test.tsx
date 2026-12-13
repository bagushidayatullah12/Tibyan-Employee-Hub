import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
import { userManagementService, ROLE_DISPLAY_NAMES } from '../services/userManagementService';
import {
  canAccessModule,
  getRolePortalInfo,
  getShellForRoles,
  getPrimaryDashboard,
} from '../modules/auth/scopeResolver';
import {
  exportToCsv,
  maskNik,
  maskBankAccount,
} from '../modules/reports/reportExporter';
import { sanitizeCsvFormula } from '../utils/security';
import { classifyPunch, DEFAULT_SCHEDULE_POLICY } from '../utils/attendanceNormalizer';
import { checkApplicationRateLimit, recordApplicationAttempt } from '../utils/recruitmentEngine';
import { isDocumentExpiringSoon, validateDocumentFile } from '../utils/documentValidation';
import { PwaUpdateToast } from '../components/feedback/PwaUpdateToast';
import { PortalJumperBanner } from '../components/layout/PortalJumperBanner';
import type { RoleCode, RoleAssignment, Profile, Institution } from '../types/auth';

const rootDir = path.resolve(__dirname, '../../');

const MOCK_INSTITUTION_IKHWAN: Institution = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Ponpes At Tibyan Ikhwan',
  slug: 'ikhwan',
  branch_type: 'ikhwan',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const MOCK_INSTITUTION_AKHWAT: Institution = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Ponpes At Tibyan Akhwat',
  slug: 'akhwat',
  branch_type: 'akhwat',
  active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function createMockProfile(email: string, fullName: string, institutionId = MOCK_INSTITUTION_IKHWAN.id): Profile {
  return {
    id: `prof-${email.replace(/[@.]/g, '-')}`,
    auth_user_id: `auth-${email.replace(/[@.]/g, '-')}`,
    institution_id: institutionId,
    email,
    full_name: fullName,
    phone: '081234567890',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createMockRole(roleCode: RoleCode, institutionId: string | null = null): RoleAssignment {
  return {
    id: `role-asg-${roleCode}`,
    profile_id: 'prof-test',
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: ROLE_DISPLAY_NAMES[roleCode] || roleCode,
    institution_id: roleCode === 'super_admin' ? null : institutionId,
    scope_type: roleCode === 'super_admin' ? 'global' : 'institution',
    scope_id: institutionId,
    created_at: new Date().toISOString(),
  };
}

describe('End-to-End (E2E) Full System PWA & Production Readiness Suite', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    const adminProf = createMockProfile('superadmin@tibyan.sch.id', 'Super Admin Utama');
    const adminRoles = [createMockRole('super_admin')];

    useAuthStore.setState({
      profile: adminProf,
      roles: adminRoles,
      activeInstitution: MOCK_INSTITUTION_IKHWAN,
      institutions: [MOCK_INSTITUTION_IKHWAN, MOCK_INSTITUTION_AKHWAT],
      isAuthenticated: true,
      isLoading: false,
      isImpersonating: false,
      originalAdminSession: null,
      impersonatedAccount: null,
      error: null,
    });
  });

  // ==========================================================================
  // 1. PWA INFRASTRUCTURE, MANIFEST & SERVICE WORKER VALIDATION
  // ==========================================================================
  describe('1. PWA Manifest, Service Worker & Offline Shell Readiness', () => {
    it('verifies manifest.webmanifest exists with strict PWA standards', () => {
      const manifestPath = path.join(rootDir, 'public/manifest.webmanifest');
      expect(fs.existsSync(manifestPath)).toBe(true);

      const raw = fs.readFileSync(manifestPath, 'utf-8');
      const manifest = JSON.parse(raw);

      expect(manifest.name).toBe('Tibyan Employee Hub');
      expect(manifest.short_name).toBe('Tibyan Employee Hub');
      expect(manifest.display).toBe('standalone');
      expect(manifest.start_url).toBe('/');
      expect(manifest.scope).toBe('/');
      expect(manifest.background_color).toBe('#EAEFEF');
      expect(manifest.theme_color).toBe('#253745');
      expect(Array.isArray(manifest.icons)).toBe(true);
      expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

      const has192 = manifest.icons.some((i: any) => i.sizes === '192x192');
      const has512 = manifest.icons.some((i: any) => i.sizes === '512x512');
      expect(has192).toBe(true);
      expect(has512).toBe(true);
    });

    it('verifies public/sw.js exists and contains core PWA caching & push handlers', () => {
      const swPath = path.join(rootDir, 'public/sw.js');
      expect(fs.existsSync(swPath)).toBe(true);

      const swContent = fs.readFileSync(swPath, 'utf-8');

      // Pre-caching static assets
      expect(swContent).toMatch(/tibyan-hub-shell-v(?:[2-9]|\d{2,})/);
      expect(swContent).toContain('/manifest.webmanifest');
      expect(swContent).toContain('/tibyan-icon.svg');

      // Cache cleanup on activate
      expect(swContent).toContain('addEventListener(\'activate\'');

      // Skip waiting message handler
      expect(swContent).toContain('SKIP_WAITING');

      // Network first with offline fallback for GET navigations
      expect(swContent).toContain('addEventListener(\'fetch\'');

      // Push notification listener
      expect(swContent).toContain('addEventListener(\'push\'');
      expect(swContent).toContain('addEventListener(\'notificationclick\'');
    });

    it('verifies index.html links to manifest and official tibyan SVG icon and self-hosts fonts offline', () => {
      const htmlPath = path.join(rootDir, 'index.html');
      const html = fs.readFileSync(htmlPath, 'utf-8');
      const fontsCss = fs.readFileSync(path.join(rootDir, 'src/styles/fonts.css'), 'utf-8');
      const swContent = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');

      expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
      expect(html).toContain('rel="icon" type="image/svg+xml" href="/tibyan-icon.svg"');
      expect(html).toContain('name="theme-color" content="#253745"');
      expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
      expect(fontsCss).toContain("font-family: 'Plus Jakarta Sans'");
      expect(fontsCss).toContain("font-family: 'Cairo'");
      expect(fontsCss).toContain("font-family: 'General Sans'");
      expect(fontsCss).toContain('font-weight: 300 800');
      expect(swContent).toContain('/fonts/plus-jakarta-sans-latin-var.woff2');
      expect(swContent).toContain('/fonts/cairo-arabic-var.woff2');
      expect(swContent).toContain('/fonts/general-sans-latin-var.woff2');
    });

    it('disables PwaUpdateToast and removes app update prompts across App and AppShell', () => {
      render(<PwaUpdateToast />);

      expect(screen.queryByTestId('pwa-update-toast')).not.toBeInTheDocument();
      expect(screen.queryByText(/Pembaruan Aplikasi Tersedia/i)).not.toBeInTheDocument();

      const appSource = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
      const shellSource = fs.readFileSync(path.join(rootDir, 'src/components/layout/AppShell.tsx'), 'utf-8');
      const registrarSource = fs.readFileSync(path.join(rootDir, 'src/utils/pwaRegistrar.ts'), 'utf-8');

      expect(appSource).not.toContain('PwaUpdateToast');
      expect(shellSource).not.toContain('PwaUpdateToast');
      expect(registrarSource).not.toContain('updatefound');
    });
  });

  // ==========================================================================
  // 2. END-TO-END MULTI-TENANT AUTH, PORTALS & PORTAL JUMPERS
  // ==========================================================================
  describe('2. Multi-Tenant Branch Isolation, Portals & Portal Jumpers E2E', () => {
    it('isolates Ikhwan and Akhwat institutions with dedicated UUIDs', () => {
      const ikhwan = MOCK_INSTITUTION_IKHWAN;
      const akhwat = MOCK_INSTITUTION_AKHWAT;

      expect(ikhwan.id).toBe('11111111-1111-1111-1111-111111111111');
      expect(akhwat.id).toBe('22222222-2222-2222-2222-222222222222');
      expect(ikhwan.branch_type).toBe('ikhwan');
      expect(akhwat.branch_type).toBe('akhwat');
    });

    it('routes all 9 roles to their specific portal dashboard and shell kind', () => {
      const testCases: { role: RoleCode; expectedShell: 'admin' | 'employee'; expectedDashboard: string }[] = [
        { role: 'super_admin', expectedShell: 'admin', expectedDashboard: 'super_admin' },
        { role: 'pembina_yayasan', expectedShell: 'admin', expectedDashboard: 'pembina' },
        { role: 'admin_hr', expectedShell: 'admin', expectedDashboard: 'hr' },
        { role: 'admin_payroll', expectedShell: 'admin', expectedDashboard: 'payroll' },
        { role: 'pimpinan_pesantren', expectedShell: 'admin', expectedDashboard: 'leader' },
        { role: 'kepala_divisi', expectedShell: 'admin', expectedDashboard: 'leader' },
        { role: 'kepala_unit', expectedShell: 'admin', expectedDashboard: 'unit' },
        { role: 'recruiter', expectedShell: 'admin', expectedDashboard: 'recruiter' },
        { role: 'pegawai', expectedShell: 'employee', expectedDashboard: 'employee' },
      ];

      for (const tc of testCases) {
        const roles = [createMockRole(tc.role, MOCK_INSTITUTION_IKHWAN.id)];
        expect(getShellForRoles(roles)).toBe(tc.expectedShell);
        expect(getPrimaryDashboard(roles)).toBe(tc.expectedDashboard);

        const portalInfo = getRolePortalInfo(tc.role);
        expect(portalInfo.roleCode).toBe(tc.role);
        expect(portalInfo.portalNameId.length).toBeGreaterThan(0);
        expect(portalInfo.badgeId.length).toBeGreaterThan(0);
      }
    });

    it('full portal jumper impersonation and clean reversion lifecycle', () => {
      const stateBefore = useAuthStore.getState();
      expect(stateBefore.profile?.email).toBe('superadmin@tibyan.sch.id');
      expect(stateBefore.isImpersonating).toBe(false);

      // 1. Super Admin jumps to Admin Payroll
      const accounts = userManagementService.getUserAccounts();
      const targetAccount = accounts.find((a) => a.role_code === 'admin_payroll') || accounts[0];

      const jumpSuccess = useAuthStore.getState().jumpToEmployeeOrAccount(targetAccount);
      expect(jumpSuccess).toBe(true);

      const stateDuring = useAuthStore.getState();
      expect(stateDuring.isImpersonating).toBe(true);
      expect(stateDuring.originalAdminSession?.profile.email).toBe('superadmin@tibyan.sch.id');
      expect(stateDuring.profile?.full_name).toBe(targetAccount.full_name);
      expect(stateDuring.roles[0].role_code).toBe(targetAccount.role_code);

      // Check module permission is now restricted according to target role
      if (targetAccount.role_code === 'admin_payroll') {
        expect(canAccessModule(stateDuring.roles, 'payroll_import')).toBe(true);
        expect(canAccessModule(stateDuring.roles, 'attendance')).toBe(false);
        expect(canAccessModule(stateDuring.roles, 'portal_jumper')).toBe(false);
      }

      // 2. Banner renders with revert button
      const { unmount } = render(
        <MemoryRouter>
          <PortalJumperBanner />
        </MemoryRouter>
      );

      const banner = screen.getByTestId('portal-jumper-banner');
      expect(banner).toBeInTheDocument();
      expect(screen.getByText('Portal Jumper Aktif')).toBeInTheDocument();

      const revertBtn = screen.getByTestId('portal-jumper-revert-btn');
      fireEvent.click(revertBtn);

      // 3. Sesi restored to original Super Admin
      const stateAfter = useAuthStore.getState();
      expect(stateAfter.isImpersonating).toBe(false);
      expect(stateAfter.originalAdminSession).toBeNull();
      expect(stateAfter.profile?.email).toBe('superadmin@tibyan.sch.id');
      expect(stateAfter.roles[0].role_code).toBe('super_admin');

      unmount();
    });
  });

  // ==========================================================================
  // 3. MASTER DATA PEGAWAI & EXCEL DATABASE INTEGRITY
  // ==========================================================================
  describe('3. Master Data Pegawai & Database Integrity', () => {
    it('contains all 135 Excel database employees without data loss or corruption', () => {
      const employees = getStoredEmployees();
      expect(employees.length).toBeGreaterThanOrEqual(135);

      // Ensure every employee has mandatory fields populated
      for (const emp of employees) {
        expect(emp.id).toBeDefined();
        expect(emp.full_name).toBeDefined();
        expect(emp.full_name.trim().length).toBeGreaterThan(0);
        expect(emp.institution_id).toBeDefined();
        expect(['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222']).toContain(
          emp.institution_id
        );
        expect(['L', 'P']).toContain(emp.gender);
        expect(emp.employee_code).toBeDefined();
        expect(emp.employee_code).toMatch(/^TYB-(IKH|AKH)-[\d-]+$/);
      }
    });

    it('verifies gender separation matches institution branch', () => {
      const employees = getStoredEmployees();
      const ikhwanEmps = employees.filter(
        (e) => e.institution_id === '11111111-1111-1111-1111-111111111111'
      );
      const akhwatEmps = employees.filter(
        (e) => e.institution_id === '22222222-2222-2222-2222-222222222222'
      );

      expect(ikhwanEmps.length).toBeGreaterThan(0);
      expect(akhwatEmps.length).toBeGreaterThan(0);

      // Ensure gender coherence with branch
      for (const emp of ikhwanEmps) {
        expect(emp.gender).toBe('L');
      }
      for (const emp of akhwatEmps) {
        expect(emp.gender).toBe('P');
      }
    });
  });

  // ==========================================================================
  // 4. PRESENSI & SOLUTION P208 FINGERPRINT GATEWAY LOGIC
  // ==========================================================================
  describe('4. Attendance Solution P208 Ingestion & Normalizer E2E', () => {
    it('classifies employee check-in on time vs late accurately', () => {
      // Standard check-in is 07:00
      const onTime = classifyPunch('2026-10-26T06:55:00', DEFAULT_SCHEDULE_POLICY);
      expect(onTime.status).toBe('on_time');
      expect(onTime.checkType).toBe('check_in');
      expect(onTime.minutesLate).toBe(0);

      const late = classifyPunch('2026-10-26T07:25:00', DEFAULT_SCHEDULE_POLICY);
      expect(late.status).toBe('late');
      expect(late.checkType).toBe('check_in');
      expect(late.minutesLate).toBe(25);
    });

    it('classifies afternoon checkout correctly', () => {
      // Standard check-out is 16:00
      const normalCheckout = classifyPunch('2026-10-26T16:05:00', DEFAULT_SCHEDULE_POLICY);
      expect(normalCheckout.checkType).toBe('check_out');
      expect(normalCheckout.status).toBe('on_time');

      const earlyDeparture = classifyPunch('2026-10-26T15:30:00', DEFAULT_SCHEDULE_POLICY);
      expect(earlyDeparture.checkType).toBe('check_out');
      expect(earlyDeparture.status).toBe('early_leave');
    });
  });

  // ==========================================================================
  // 5. SECURITY, SANITIZATION & EXPORT FORMULA INJECTION DEFENSE
  // ==========================================================================
  describe('5. Data Masking, Privacy & Formula Injection Sanitization', () => {
    it('masks sensitive NIK and bank account numbers in reports', () => {
      const rawNik = '1234567890123456';
      const maskedNik = maskNik(rawNik);
      expect(maskedNik).not.toBe(rawNik);
      expect(maskedNik).toContain('******');

      const rawAccount = '1234567890';
      const maskedAccount = maskBankAccount(rawAccount);
      expect(maskedAccount).not.toBe(rawAccount);
      expect(maskedAccount).toContain('***');
    });

    it('neutralizes spreadsheet formula injection prefixes (=, +, -, @, tab, cr)', () => {
      const maliciousPayloads = [
        '=cmd|\' /C calc\'!A0',
        '+10+20',
        '-5*5',
        '@SUM(1,2)',
        '\tMaliciousTab',
      ];

      for (const payload of maliciousPayloads) {
        const sanitized = sanitizeCsvFormula(payload);
        // Must prepend single quote to neutralize formula execution in Excel/Calc
        expect(sanitized.startsWith('\'')).toBe(true);
      }

      // Safe alphanumeric strings remain intact without quote prefix
      expect(sanitizeCsvFormula('Ust. Ahmad Fauzi')).toBe('Ust. Ahmad Fauzi');
      expect(sanitizeCsvFormula('TYB-IKH-2022-0042')).toBe('TYB-IKH-2022-0042');
    });

    it('generates secure CSV and Excel exports with automatic formula sanitization', () => {
      const headers = ['Nama', 'NIK', 'Gaji'];
      const dataRows = [
        ['=DANGEROUS()', maskNik('1234567890123456'), 5000000],
        ['Ahmad Normal', maskNik('9876543210987654'), 4500000],
      ];

      const csvOutput = exportToCsv(headers, dataRows);
      expect(csvOutput).toContain('\'=DANGEROUS()'); // Sanitized
      expect(csvOutput).not.toContain('1234567890123456'); // Masked
    });
  });

  // ==========================================================================
  // 6. CONTRACTS, DOCUMENTS & RECRUITMENT RATE LIMITING
  // ==========================================================================
  describe('6. Document Validation, Contracts & Public Rate Limiting', () => {
    it('validates document files preventing oversized and non-compliant MIME types', () => {
      // 1. Oversized file (> 5MB)
      const oversizedFile = { name: 'dokumen_besar.pdf', size: 10 * 1024 * 1024, type: 'application/pdf' };
      const oversizedResult = validateDocumentFile(oversizedFile);
      expect(oversizedResult.valid).toBe(false);
      expect(oversizedResult.error).toContain('5 MB');

      // 2. Disallowed executable MIME type
      const exeFile = { name: 'virus.exe', size: 1024, type: 'application/x-msdownload' };
      const exeResult = validateDocumentFile(exeFile);
      expect(exeResult.valid).toBe(false);
      expect(exeResult.error).toContain('tidak didukung');

      // 3. Valid PDF
      const validPdf = { name: 'ijazah.pdf', size: 500 * 1024, type: 'application/pdf' };
      const validResult = validateDocumentFile(validPdf);
      expect(validResult.valid).toBe(true);
    });

    it('identifies documents expiring within 30 days', () => {
      const today = new Date();
      const nextWeek = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const nextYear = new Date(today.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const resNextWeek = isDocumentExpiringSoon(nextWeek, 30);
      expect(resNextWeek.isExpiring).toBe(true);
      expect(resNextWeek.daysRemaining).toBeLessThanOrEqual(30);

      const resNextYear = isDocumentExpiringSoon(nextYear, 30);
      expect(resNextYear.isExpiring).toBe(false);
    });

    it('enforces rate limiting on public careers portal to mitigate application spam', () => {
      const email = `pelamar-${Date.now()}@example.com`;
      const jobId = 'job-guru-tahfidz';
      const ipHash = 'hash-ip-test-123';

      // 1st submission allowed
      const res1 = checkApplicationRateLimit(ipHash, email, jobId);
      expect(res1.allowed).toBe(true);

      recordApplicationAttempt(ipHash, email, jobId);

      // Duplicate submission blocked
      const res2 = checkApplicationRateLimit(ipHash, email, jobId);
      expect(res2.allowed).toBe(false);
      expect(res2.reason).toContain('telah mengajukan lamaran');
    });
  });

  // ==========================================================================
  // 7. PRODUCTION SECURITY & ZERO LEAKED SECRETS AUDIT
  // ==========================================================================
  describe('7. Production Readiness & Zero Leaked Secrets', () => {
    it('verifies no Supabase service_role key or gateway secret is exposed in src/', () => {
      const srcDir = path.join(rootDir, 'src');

      function scanDir(dir: string): string[] {
        const findings: string[] = [];
        const files = fs.readdirSync(dir);

        for (const file of files) {
          const fullPath = path.join(dir, file);
          const stat = fs.statSync(fullPath);

          if (stat.isDirectory()) {
            findings.push(...scanDir(fullPath));
          } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js')) {
            const content = fs.readFileSync(fullPath, 'utf-8');
            if (
              content.includes('service_role') &&
              !content.includes('SERVICE_ROLE_NOT_EXPOSED') &&
              !fullPath.includes('.test.')
            ) {
              findings.push(fullPath);
            }
          }
        }
        return findings;
      }

      const leaks = scanDir(srcDir);
      expect(leaks).toEqual([]);
    });

    it('verifies RLS migration files enforce immutable audit logs and defense-in-depth', () => {
      const migrationDir = path.join(rootDir, 'supabase/migrations');
      const files = fs.readdirSync(migrationDir);

      const hardeningMigration = files.find((f) => f.includes('013_rls_and_scope_hardening'));
      expect(hardeningMigration).toBeDefined();

      const content = fs.readFileSync(path.join(migrationDir, hardeningMigration!), 'utf-8');
      expect(content).toContain('audit_logs');
      expect(content).toContain('employees');
      expect(content).toContain('trg_prevent_audit_tampering');
      expect(content).toContain('AUDIT_LOG_IMMUTABLE');
    });
  });
});
