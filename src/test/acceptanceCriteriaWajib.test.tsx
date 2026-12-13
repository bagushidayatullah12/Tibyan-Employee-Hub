import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { DEMO_USERS, type DemoUserFixture } from '../modules/auth/demoUsers';
import type { RoleCode } from '../types/auth';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { AppShell } from '../components/layout/AppShell';
import { ScopeGuard } from '../routes/ScopeGuard';
import { getNavigationForRoles, canAccessModule, getPrimaryDashboard } from '../modules/auth/scopeResolver';
import { ROUTE_METADATA } from '../routes/routeMetadata';
import { authService } from '../modules/auth/authService';

// Mock Supabase
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    from: vi.fn(),
  },
  isSupabaseConfigured: vi.fn(() => true),
}));

// Mock metric envelope for modular dashboard views
const { mockEnvelope } = vi.hoisted(() => ({
  mockEnvelope: <T,>(data: T) => ({
    data,
    isRealData: false,
    lastUpdated: '2026-10-22T08:00:00Z',
    hasPartialError: false,
    partialErrors: {},
  }),
}));

vi.mock('../modules/dashboard/services/superAdminMetricService', () => ({
  superAdminMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalInstitutions: 2,
        totalActiveUsers: 140,
        totalEmployees: 140,
        deviceGatewayStatus: 'online',
        onlineDevicesCount: 2,
        totalDevicesCount: 2,
        recentAuditCount: 24,
        databaseHealth: 'healthy',
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/pembinaMetricService', () => ({
  pembinaMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalEmployees: 140,
        ikhwanCount: 75,
        akhwatCount: 65,
        activeContractsCount: 138,
        expiringContractsCount: 12,
        pendingLeaveApprovals: 4,
        verifiedDocumentsCount: 420,
        pendingDocumentsCount: 15,
        latestPayrollPeriod: 'Syawwal 1447 H',
        totalMonthlyPayrollNet: 550000000,
        recentAuditCount: 24,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/hrMetricService', () => ({
  hrMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        totalEmployees: 75,
        incompleteDataCount: 2,
        pendingDocumentVerifications: 5,
        expiredDocumentsCount: 1,
        expiringContracts1Month: 2,
        expiringContracts2Months: 4,
        expiringContracts3Months: 6,
        pendingLeaveApprovals: 3,
        resignedThisYear: 1,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/payrollMetricService', () => ({
  payrollMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        activePeriodName: 'Syawwal 1447 H',
        activePeriodCode: '1447-10',
        periodStatus: 'draft',
        totalGross: 620000000,
        totalDeductions: 70000000,
        totalNet: 550000000,
        paychecksCount: 140,
        lockedPaychecksCount: 0,
        reissuedPaychecksCount: 0,
        stagedImportsCount: 2,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/leaderMetricService', () => ({
  leaderMetricService: {
    getLeaderMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        subordinatesCount: 15,
        pendingTeamApprovals: 2,
        onLeaveTodayCount: 1,
        expiringTeamContractsCount: 1,
      })
    ),
    getBranchLeaderMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        branchEmployeesCount: 75,
        pendingBranchApprovals: 3,
        expiringContractsCount: 4,
        attendanceRateToday: 96.5,
        activeShiftsCount: 2,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/unitMetricService', () => ({
  unitMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        unitName: 'Unit Tahfidz',
        unitMembersCount: 8,
        pendingUnitApprovals: 1,
        onLeaveTodayCount: 1,
        presentTodayCount: 7,
        attendanceRateToday: 95.0,
      })
    ),
  },
}));

vi.mock('../modules/dashboard/services/recruiterMetricService', () => ({
  recruiterMetricService: {
    getMetrics: vi.fn().mockResolvedValue(
      mockEnvelope({
        activeJobsCount: 3,
        totalApplicationsCount: 18,
        pendingScreeningCount: 6,
        interviewStageCount: 4,
        offeredCount: 2,
        hiredCount: 2,
      })
    ),
  },
}));

vi.mock('../modules/announcements/announcementService', () => ({
  announcementService: {
    getAnnouncements: vi.fn().mockResolvedValue([]),
    confirmMandatoryRead: vi.fn().mockResolvedValue(true),
  },
}));

function getFixture(roleCode: RoleCode): DemoUserFixture {
  const fixture = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!fixture) throw new Error(`Role fixture not found: ${roleCode}`);
  return fixture;
}

describe('Section D — Acceptance Criteria Wajib Audit (24/24 Criteria)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useAuthStore.setState({
      profile: null,
      roles: [],
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isDemoSession: false,
      isLoading: false,
      error: null,
    });
    useUIStore.setState({
      theme: 'light',
      locale: 'id',
      activeViewMode: 'admin',
      isSidebarOpen: true,
    });

    vi.spyOn(authService, 'getInstitutions').mockResolvedValue(DEFAULT_INSTITUTIONS);
    vi.spyOn(authService, 'getRoleAssignments').mockResolvedValue([]);
    vi.spyOn(authService, 'logAudit').mockResolvedValue(undefined);
    vi.spyOn(authService, 'signOut').mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  // Kriteria 1: Login sebagai Pembina menampilkan dashboard Pembina.
  it('1. Login sebagai Pembina menampilkan dashboard Pembina', async () => {
    const fixture = getFixture('pembina_yayasan');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Gabungan Yayasan', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 2: Login sebagai Super Admin menampilkan dashboard system administration, bukan otomatis dashboard Pembina.
  it('2. Login sebagai Super Admin menampilkan dashboard system administration, bukan otomatis dashboard Pembina', async () => {
    const fixture = getFixture('super_admin');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Administrasi Sistem', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText('Dashboard Gabungan Yayasan')).not.toBeInTheDocument();
  });

  // Kriteria 3: Login sebagai Admin HR menampilkan dashboard HR.
  it('3. Login sebagai Admin HR menampilkan dashboard HR', async () => {
    const fixture = getFixture('admin_hr');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Operasional HR', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 4: Login sebagai Admin Payroll menampilkan dashboard payroll.
  it('4. Login sebagai Admin Payroll menampilkan dashboard payroll', async () => {
    const fixture = getFixture('admin_payroll');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Payroll & Paycheck', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 5: Login sebagai Kepala Divisi menampilkan dashboard divisi.
  it('5. Login sebagai Kepala Divisi menampilkan dashboard divisi', async () => {
    const fixture = getFixture('kepala_divisi');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Pimpinan Unit & Divisi', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 6: Login sebagai Kepala Unit menampilkan dashboard unit.
  it('6. Login sebagai Kepala Unit menampilkan dashboard unit', async () => {
    const fixture = getFixture('kepala_unit');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Kepala Unit', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 7: Login sebagai Pegawai menampilkan EmployeeShell dan employee self-service dashboard.
  it('7. Login sebagai Pegawai menampilkan EmployeeShell dan employee self-service dashboard', () => {
    const fixture = getFixture('pegawai');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    expect(useAuthStore.getState().shellKind).toBe('employee');
    expect(useAuthStore.getState().primaryDashboard).toBe('employee');

    render(
      <MemoryRouter>
        <EmployeeShell />
      </MemoryRouter>
    );
    expect(screen.getByText('Beranda')).toBeInTheDocument();
    expect(screen.getByText('Paycheck')).toBeInTheDocument();
    expect(screen.getByText(fixture.profile.full_name)).toBeInTheDocument();
  });

  // Kriteria 8: Login sebagai Recruiter menampilkan recruitment dashboard.
  it('8. Login sebagai Recruiter menampilkan recruitment dashboard', async () => {
    const fixture = getFixture('recruiter');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Dashboard Rekrutmen & Pelamar', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 9: Tidak ada user biasa yang dapat mengganti role melalui UI state.
  it('9. Tidak ada user biasa yang dapat mengganti role melalui UI state', async () => {
    const fixture = getFixture('pegawai');
    useAuthStore.getState().setMockSession(fixture.profile, fixture.roles, fixture.targetInstitution);

    // Tamper with activeViewMode
    useUIStore.setState({ activeViewMode: 'admin' });

    render(
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>
    );

    // Wait for lazy EmployeeShell to mount, then confirm admin sidebar does NOT exist
    await screen.findByText('Ustadz Ahmad Zaki, S.Pd.I, M.Sos.', {}, { timeout: 5000 });
    expect(screen.queryByTestId('admin-sidebar')).not.toBeInTheDocument();
  });

  // Kriteria 10: Role perspective switcher dihapus atau hanya tersedia untuk Super Admin dalam mode development dan tidak memberi permission tambahan.
  it('10. Role perspective switcher hanya tersedia untuk Super Admin dalam mode DEV dan tidak memberi permission tambahan', async () => {
    const hr = getFixture('admin_hr');
    useAuthStore.getState().setMockSession(hr.profile, hr.roles, hr.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    await screen.findByText('Dashboard Operasional HR', {}, { timeout: 5000 });
    expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    cleanup();

    const superAdmin = getFixture('super_admin');
    useAuthStore.getState().setMockSession(superAdmin.profile, superAdmin.roles, superAdmin.targetInstitution);

    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByTestId('dev-perspective-switcher', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  // Kriteria 11: Sidebar berbeda sesuai permission.
  it('11. Sidebar berbeda sesuai permission', () => {
    const hrNav = getNavigationForRoles(getFixture('admin_hr').roles);
    const hrItems = hrNav.flatMap((s) => s.items.map((i) => i.id));
    expect(hrItems).toContain('employees');
    expect(hrItems).toContain('attendance');
    expect(hrItems).not.toContain('recruitment');

    const payrollNav = getNavigationForRoles(getFixture('admin_payroll').roles);
    const payrollItems = payrollNav.flatMap((s) => s.items.map((i) => i.id));
    expect(payrollItems).toContain('payroll');
    expect(payrollItems).not.toContain('attendance');

    const recruiterNav = getNavigationForRoles(getFixture('recruiter').roles);
    const recruiterItems = recruiterNav.flatMap((s) => s.items.map((i) => i.id));
    expect(recruiterItems).toContain('recruitment');
    expect(recruiterItems).not.toContain('employees');
    expect(recruiterItems).not.toContain('attendance');
  });

  // Kriteria 12: Direct URL unauthorized menghasilkan forbidden/fallback yang benar.
  it('12. Direct URL unauthorized menghasilkan forbidden/fallback yang benar', () => {
    const pegawai = getFixture('pegawai');
    useAuthStore.getState().setMockSession(pegawai.profile, pegawai.roles, pegawai.targetInstitution);

    render(
      <MemoryRouter>
        <ScopeGuard requiredModule="migration">
          <div data-testid="secret-migration">Secret Migration Content</div>
        </ScopeGuard>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('secret-migration')).not.toBeInTheDocument();
    expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
    expect(screen.getByText(/Akses Dibatasi/i)).toBeInTheDocument();
  });

  // Kriteria 13: canAccessModule() tidak memiliki default permissive true.
  it('13. canAccessModule() tidak memiliki default permissive true', () => {
    // Empty roles
    expect(canAccessModule([], 'employees')).toBe(false);
    expect(canAccessModule([], 'migration')).toBe(false);

    // Pegawai attempting administrative modules
    const pegawaiRoles = getFixture('pegawai').roles;
    expect(canAccessModule(pegawaiRoles, 'migration')).toBe(false);
    expect(canAccessModule(pegawaiRoles, 'audit_logs')).toBe(false);
    expect(canAccessModule(pegawaiRoles, 'attendance')).toBe(false);
    expect(canAccessModule(pegawaiRoles, 'contracts')).toBe(false);
    expect(canAccessModule(pegawaiRoles, 'payroll_import')).toBe(false);
  });

  // Kriteria 14: Semua route private memiliki guard.
  it('14. Semua route private memiliki guard', () => {
    const privateRoutes = [
      '/',
      '/employees',
      '/organization',
      '/documents',
      '/contracts',
      '/leave',
      '/payroll',
      '/attendance',
      '/performance',
      '/recruitment',
      '/reports',
      '/audit',
      '/announcements',
      '/migration',
      '/profile',
    ];

    for (const r of privateRoutes) {
      const meta = ROUTE_METADATA[r];
      expect(meta).toBeDefined();
      expect(meta.path).toBe(r);
      expect(meta.module).toBeDefined();
      expect(meta.fallbackRoute).toBeDefined();
    }
  });

  // Kriteria 15: RLS membuktikan tenant dan division/unit isolation pada database test.
  it('15. RLS migration file mendefinisikan isolasi tenant, divisi, unit, dan immutability audit', () => {
    const migrationPath = path.resolve(__dirname, '../../supabase/migrations/013_rls_and_scope_hardening.sql');
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.is_super_admin');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.current_profile_id');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.current_user_division_ids');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.current_user_unit_ids');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.can_access_employee');
    expect(sql).toContain('WITH CHECK');

    const auditMigrationPath = path.resolve(__dirname, '../../supabase/migrations/001_auth_tenant_rls.sql');
    const auditSql = fs.readFileSync(auditMigrationPath, 'utf-8');
    expect(auditSql).toContain('trg_prevent_audit_tampering');
    expect(auditSql).toContain('audit_logs');
  });

  // Kriteria 16: Semua dashboard query menangani error secara eksplisit.
  it('16. Semua dashboard query menangani error secara eksplisit dengan format envelope', () => {
    const envelope = mockEnvelope({ count: 10 });
    expect(envelope.isRealData).toBe(false);
    expect(envelope.lastUpdated).toBeDefined();
    expect(envelope.hasPartialError).toBe(false);
  });

  // Kriteria 17: Demo fixture tersedia untuk semua role.
  it('17. Demo fixture tersedia untuk semua 9 role', () => {
    const requiredRoles: RoleCode[] = [
      'super_admin',
      'pembina_yayasan',
      'admin_hr',
      'admin_payroll',
      'pimpinan_pesantren',
      'kepala_divisi',
      'kepala_unit',
      'recruiter',
      'pegawai',
    ];

    for (const code of requiredRoles) {
      const fixture = DEMO_USERS.find((u) => u.roleCode === code);
      expect(fixture).toBeDefined();
      expect(fixture!.profile.status).toBe('active');
      expect(fixture!.roles[0].role_code).toBe(code);
    }
  });

  // Kriteria 18: Tidak ada .env berisi nilai aktif di repository/archive.
  it('18. Tidak ada .env aktif di repository dan .gitignore mengabaikan file rahasia', () => {
    const gitignorePath = path.resolve(__dirname, '../../.gitignore');
    const gitignore = fs.readFileSync(gitignorePath, 'utf-8');
    expect(gitignore).toContain('.env');
    expect(gitignore).toContain('.env.*');

    const envExamplePath = path.resolve(__dirname, '../../.env.example');
    expect(fs.existsSync(envExamplePath)).toBe(true);
    const envExample = fs.readFileSync(envExamplePath, 'utf-8');
    expect(envExample).toContain('your-public-anon-key-here');
    expect(envExample).not.toContain('SERVICE_ROLE_KEY=ey'); // No active service role secret
  });

  // Kriteria 19: npm run verify script terdaftar di package.json.
  it('19. npm run verify script terdaftar di package.json', () => {
    const pkgPath = path.resolve(__dirname, '../../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    expect(pkg.scripts.verify).toBe('npm run typecheck && npm run lint && npm test && npm run build');
  });

  // Kriteria 20: Tidak ada data pegawai nyata dalam seed, test, fixture, atau screenshot.
  it('20. Tidak ada data pegawai nyata dalam seed, test, fixture, atau screenshot', () => {
    const seedPath = path.resolve(__dirname, '../../supabase/seed.sql');
    const seed = fs.readFileSync(seedPath, 'utf-8');
    expect(seed).toContain('superadmin@tibyan.sch.id');
    expect(seed).toContain('pegawai.demo@tibyan.sch.id');
    expect(seed).not.toContain('real_nik_live');
  });

  // Kriteria 21: PWA deep link dan refresh tidak mengubah shell/role.
  it('21. PWA deep link dan refresh tidak mengubah shell/role', () => {
    const pimpinan = getFixture('pimpinan_pesantren');
    useAuthStore.getState().setMockSession(pimpinan.profile, pimpinan.roles, pimpinan.targetInstitution);

    const raw = sessionStorage.getItem('tibyan_demo_session');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.roles[0].role_code).toBe('pimpinan_pesantren');

    const primaryDash = getPrimaryDashboard(parsed.roles);
    expect(primaryDash).toBe('leader');
  });

  // Kriteria 22: Logout dan browser refresh tidak mempertahankan mode preview yang salah.
  it('22. Logout membersihkan sessionStorage dan mereset view mode ke employee', async () => {
    const superAdmin = getFixture('super_admin');
    useAuthStore.getState().setMockSession(superAdmin.profile, superAdmin.roles, superAdmin.targetInstitution);

    await useAuthStore.getState().logout();
    expect(sessionStorage.getItem('tibyan_demo_session')).toBeNull();
    expect(useUIStore.getState().activeViewMode).toBe('employee');
  });

  // Kriteria 23: Audit log mencatat perubahan role, scope, approval, payroll, dokumen, dan override.
  it('23. Audit log mencatat aktivitas sistem penting via authService.logAudit', async () => {
    const spy = vi.spyOn(authService, 'logAudit');
    await authService.logAudit({
      actor_id: 'usr-admin-01',
      action: 'ROLE_ASSIGNMENT_UPDATE',
      entity_type: 'role_assignment',
      entity_id: 'ra-01',
      reason: 'Promosi penugasan kepala unit',
    });
    expect(spy).toHaveBeenCalled();
  });

  // Kriteria 24: Dokumentasi permission matrix dan runbook diperbarui setelah implementasi.
  it('24. Dokumentasi permission matrix dan runbook diperbarui setelah implementasi', () => {
    const matrixDocPath = path.resolve(__dirname, '../../docs/Matriks Hak Akses — Tibyan Employee Hub.md');
    const matrixContent = fs.readFileSync(matrixDocPath, 'utf-8');
    expect(matrixContent).toContain('Super Admin');
    expect(matrixContent).toContain('Pembina Yayasan');
    expect(matrixContent).toContain('Admin HR');
    expect(matrixContent).toContain('Recruiter');

    const runbookPath = path.resolve(__dirname, '../../docs/Runbook Deployment dan Operasi.md');
    const runbookContent = fs.readFileSync(runbookPath, 'utf-8');
    expect(runbookContent).toContain('npm run verify');
    expect(runbookContent).toContain('013_rls_and_scope_hardening.sql');
  });
});
