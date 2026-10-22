import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import {
  getPrimaryDashboard,
  getShellForRoles,
  isSuperAdmin,
} from '../modules/auth/scopeResolver';
import { DEMO_USERS, DEMO_INSTITUTIONS } from '../modules/auth/demoUsers';
import type { RoleCode } from '../types/auth';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';

import { AppShell } from '../components/layout/AppShell';

// Mock dashboard service calls
vi.mock('../modules/dashboard/dashboardService', () => ({
  dashboardService: {
    getSuperAdminMetrics: vi.fn().mockResolvedValue({
      totalInstitutions: 2,
      totalActiveUsers: 140,
      totalEmployees: 140,
      deviceGatewayStatus: 'online',
      onlineDevicesCount: 2,
      totalDevicesCount: 2,
      recentAuditCount: 24,
      databaseHealth: 'healthy',
    }),
    getPembinaDashboardMetrics: vi.fn().mockResolvedValue({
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
    }),
    getHRDashboardMetrics: vi.fn().mockResolvedValue({
      totalEmployees: 75,
      incompleteDataCount: 2,
      pendingDocumentVerifications: 5,
      expiredDocumentsCount: 1,
      expiringContracts1Month: 2,
      expiringContracts2Months: 4,
      expiringContracts3Months: 6,
      pendingLeaveApprovals: 3,
      resignedThisYear: 1,
    }),
    getPayrollDashboardMetrics: vi.fn().mockResolvedValue({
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
    }),
    getLeaderDashboardMetrics: vi.fn().mockResolvedValue({
      subordinatesCount: 15,
      pendingTeamApprovals: 2,
      onLeaveTodayCount: 1,
      expiringTeamContractsCount: 1,
    }),
    getBranchLeaderMetrics: vi.fn().mockResolvedValue({
      branchEmployeesCount: 75,
      pendingBranchApprovals: 3,
      expiringContractsCount: 4,
      attendanceRateToday: 96.5,
      activeShiftsCount: 2,
    }),
    getUnitDashboardMetrics: vi.fn().mockResolvedValue({
      unitName: 'Unit Tahfidz',
      unitMembersCount: 8,
      pendingUnitApprovals: 1,
      onLeaveTodayCount: 1,
      presentTodayCount: 7,
      attendanceRateToday: 95.0,
    }),
    getRecruiterMetrics: vi.fn().mockResolvedValue({
      activeJobsCount: 3,
      totalApplicationsCount: 18,
      pendingScreeningCount: 6,
      interviewStageCount: 4,
      offeredCount: 2,
      hiredCount: 2,
    }),
    getEmployeeDashboardMetrics: vi.fn().mockResolvedValue({
      profileCompletenessScore: 85,
      pendingLeavesCount: 0,
      remainingLeaveBalance: 12,
      verifiedDocumentsCount: 3,
      latestPaycheckNumber: 'PAY-1447-001',
      latestPaycheckNet: 4500000,
      latestPaycheckPeriod: 'Syawwal 1447 H',
    }),
  },
}));

// Helper to retrieve demo user fixture by RoleCode
function getDemoUser(code: RoleCode) {
  const user = DEMO_USERS.find((u) => u.roleCode === code);
  if (!user) throw new Error(`Demo user for role ${code} not found in DEMO_USERS`);
  return user;
}

describe('Tahap 3 — Role-Specific Shell, Dashboard, and Home Route Resolution', () => {
  beforeEach(() => {
    useAuthStore.setState({
      profile: null,
      roles: [],
      activeInstitution: null,
      primaryDashboard: 'employee',
      shellKind: 'employee',
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
    useUIStore.setState({ activeViewMode: 'admin' });
  });


  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('1. Authoritative Role-to-Dashboard and Role-to-Shell Resolution', () => {
    it('resolves super_admin to AdminShell and super_admin dashboard', () => {
      const demo = getDemoUser('super_admin');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('super_admin');
    });

    it('resolves pembina_yayasan to AdminShell and pembina dashboard', () => {
      const demo = getDemoUser('pembina_yayasan');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('pembina');
    });

    it('resolves admin_hr to AdminShell and hr dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('admin_hr');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('hr');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves admin_payroll to AdminShell and payroll dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('admin_payroll');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('payroll');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves pimpinan_pesantren and kepala_cabang to AdminShell and leader dashboard', () => {
      const pimpinan = getDemoUser('pimpinan_pesantren');
      const cabang = getDemoUser('kepala_cabang');
      expect(getShellForRoles(pimpinan.roles)).toBe('admin');
      expect(getPrimaryDashboard(pimpinan.roles, pimpinan.profile)).toBe('leader');
      expect(getShellForRoles(cabang.roles)).toBe('admin');
      expect(getPrimaryDashboard(cabang.roles, cabang.profile)).toBe('leader');
    });

    it('resolves kepala_divisi to AdminShell and leader dashboard', () => {
      const demo = getDemoUser('kepala_divisi');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('leader');
    });

    it('resolves kepala_unit to AdminShell and unit dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('kepala_unit');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('unit');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves recruiter to AdminShell and recruiter dashboard (NEVER Pembina)', () => {
      const demo = getDemoUser('recruiter');
      expect(getShellForRoles(demo.roles)).toBe('admin');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('recruiter');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });

    it('resolves pegawai to EmployeeShell and employee dashboard (NEVER Pembina or AdminShell)', () => {
      const demo = getDemoUser('pegawai');
      expect(getShellForRoles(demo.roles)).toBe('employee');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).toBe('employee');
      expect(getPrimaryDashboard(demo.roles, demo.profile)).not.toBe('pembina');
    });
  });

  describe('2. Perspective Switcher Restriction (Defense-in-Depth)', () => {
    it('isSuperAdmin returns true ONLY for super_admin role', () => {
      expect(isSuperAdmin(getDemoUser('super_admin').roles)).toBe(true);
      expect(isSuperAdmin(getDemoUser('pembina_yayasan').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('admin_hr').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('admin_payroll').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('kepala_cabang').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('kepala_divisi').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('kepala_unit').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('recruiter').roles)).toBe(false);
      expect(isSuperAdmin(getDemoUser('pegawai').roles)).toBe(false);
    });

    it('renders dev perspective switcher when super_admin is logged in', async () => {
      const demo = getDemoUser('super_admin');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'super_admin',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const switcher = await screen.findByTestId('dev-perspective-switcher');
      expect(switcher).toBeInTheDocument();
      expect(screen.getByText('Dev Preview')).toBeInTheDocument();
      expect(screen.getByTestId('super-admin-dashboard')).toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Admin HR', async () => {
      const demo = getDemoUser('admin_hr');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'hr',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const hrDashboard = await screen.findByTestId('hr-dashboard');
      expect(hrDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Admin Payroll', async () => {
      const demo = getDemoUser('admin_payroll');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'payroll',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const payrollDashboard = await screen.findByTestId('payroll-dashboard');
      expect(payrollDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Kepala Unit', async () => {
      const demo = getDemoUser('kepala_unit');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'unit',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const unitDashboard = await screen.findByTestId('unit-dashboard');
      expect(unitDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });

    it('DOES NOT render dev perspective switcher for Recruiter', async () => {
      const demo = getDemoUser('recruiter');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'recruiter',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      );

      const recruiterDashboard = await screen.findByTestId('recruiter-dashboard');
      expect(recruiterDashboard).toBeInTheDocument();
      expect(screen.queryByTestId('dev-perspective-switcher')).not.toBeInTheDocument();
    });
  });

  describe('3. AppShell Security Boundary for Pegawai', () => {
    it('renders EmployeeShell for regular pegawai even if activeViewMode is manipulated to "admin"', () => {
      const demo = getDemoUser('pegawai');
      // Malicious attempt: Pegawai UI state is manipulated to activeViewMode = 'admin'
      useUIStore.setState({ activeViewMode: 'admin' });

      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'employee',
        shellKind: 'employee',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter>
          <AppShell />
        </MemoryRouter>
      );

      // Must render EmployeeShell navigation, NOT AdminShell sidebar!
      expect(screen.getByText('Ustadz Abdullah Halim, S.Ag.')).toBeInTheDocument();
      expect(screen.queryByText('Pusat Laporan')).not.toBeInTheDocument();
      expect(screen.queryByText('Audit Trail')).not.toBeInTheDocument();
    });
  });
});


