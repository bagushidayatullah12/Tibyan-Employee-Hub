import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { getNavigationForRoles } from '../modules/auth/scopeResolver';
import { DEMO_USERS, DEMO_INSTITUTIONS } from '../modules/auth/demoUsers';
import type { RoleCode } from '../types/auth';
import { ROUTE_METADATA, getRouteMetadata } from '../routes/routeMetadata';
import { ScopeGuard } from '../routes/ScopeGuard';
import { AdminSidebar } from '../components/layout/AdminSidebar';


// Helper to retrieve demo user fixture by RoleCode
function getDemoUser(code: RoleCode) {
  const user = DEMO_USERS.find((u) => u.roleCode === code);
  if (!user) throw new Error(`Demo user for role ${code} not found in DEMO_USERS`);
  return user;
}

// Mock dummy page component
const DummyAdminComponent = () => <div data-testid="admin-page-content">Konten Halaman Admin</div>;

describe('Tahap 4 — Role-Based Navigation dan Route Guards Matrix', () => {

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
    useUIStore.setState({ activeViewMode: 'admin', isSidebarOpen: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  describe('1. Route Metadata Verification Matrix', () => {
    it('contains comprehensive metadata for all 15 private routes', () => {
      const expectedPaths = [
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

      for (const path of expectedPaths) {
        const meta = getRouteMetadata(path);
        expect(meta).not.toBeNull();
        expect(meta?.path).toBe(path);
        expect(meta?.module).toBeDefined();
        expect(meta?.fallbackRoute).toBeDefined();
      }
    });

    it('correctly categorizes self-service routes vs admin-only routes', () => {
      expect(ROUTE_METADATA['/payroll'].hasSelfService).toBe(true);
      expect(ROUTE_METADATA['/leave'].hasSelfService).toBe(true);
      expect(ROUTE_METADATA['/documents'].hasSelfService).toBe(true);
      expect(ROUTE_METADATA['/performance'].hasSelfService).toBe(true);
      expect(ROUTE_METADATA['/profile'].hasSelfService).toBe(true);

      expect(ROUTE_METADATA['/audit'].hasSelfService).toBe(false);
      expect(ROUTE_METADATA['/migration'].hasSelfService).toBe(false);
      expect(ROUTE_METADATA['/employees'].hasSelfService).toBe(false);
      expect(ROUTE_METADATA['/organization'].hasSelfService).toBe(false);
      expect(ROUTE_METADATA['/contracts'].hasSelfService).toBe(false);
      expect(ROUTE_METADATA['/attendance'].hasSelfService).toBe(false);
    });
  });

  describe('2. Navigation Menu Rendering Matrix by Role', () => {
    it('renders all sections and items for super_admin', () => {
      const demo = getDemoUser('super_admin');
      const nav = getNavigationForRoles(demo.roles);

      const allItems = nav.flatMap((s) => s.items.map((i) => i.id));
      expect(allItems).toContain('dashboard');
      expect(allItems).toContain('employees');
      expect(allItems).toContain('organization');
      expect(allItems).toContain('documents');
      expect(allItems).toContain('contracts');
      expect(allItems).toContain('leave');
      expect(allItems).toContain('payroll');
      expect(allItems).toContain('attendance');
      expect(allItems).toContain('reports');
      expect(allItems).toContain('audit');
      expect(allItems).toContain('migration');
    });

    it('renders ONLY authorized items for admin_payroll (excludes HR, Attendance, Audit, Migration)', () => {
      const demo = getDemoUser('admin_payroll');
      const nav = getNavigationForRoles(demo.roles);

      const allItems = nav.flatMap((s) => s.items.map((i) => i.id));
      expect(allItems).toContain('dashboard');
      expect(allItems).toContain('payroll');
      expect(allItems).toContain('reports');

      expect(allItems).not.toContain('organization');
      expect(allItems).not.toContain('contracts');
      expect(allItems).not.toContain('attendance');
      expect(allItems).not.toContain('audit');
      expect(allItems).not.toContain('migration');
      expect(allItems).not.toContain('recruitment');
    });

    it('renders ONLY authorized items for recruiter (excludes Payroll, Audit, Organization, Attendance)', () => {
      const demo = getDemoUser('recruiter');
      const nav = getNavigationForRoles(demo.roles);

      const allItems = nav.flatMap((s) => s.items.map((i) => i.id));
      expect(allItems).toContain('dashboard');
      expect(allItems).toContain('recruitment');

      expect(allItems).not.toContain('payroll');
      expect(allItems).not.toContain('audit');
      expect(allItems).not.toContain('organization');
      expect(allItems).not.toContain('contracts');
      expect(allItems).not.toContain('attendance');
      expect(allItems).not.toContain('migration');
    });

    it('returns empty array for regular pegawai (handled exclusively by EmployeeShell)', () => {
      const demo = getDemoUser('pegawai');
      const nav = getNavigationForRoles(demo.roles);
      expect(nav).toEqual([]);
    });

    it('renders dynamically filtered items in AdminSidebar component', () => {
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
          <AdminSidebar />
        </MemoryRouter>
      );

      // Admin Payroll must see Payroll Hijriah
      expect(screen.getByText('Payroll Hijriah')).toBeInTheDocument();
      // Admin Payroll must NOT see Audit Trail, Presensi Solution P208, or Migrasi & UAT
      expect(screen.queryByText('Audit Trail')).not.toBeInTheDocument();
      expect(screen.queryByText('Presensi Solution P208')).not.toBeInTheDocument();
      expect(screen.queryByText('Migrasi & UAT')).not.toBeInTheDocument();
    });
  });

  describe('3. Route Guard & Direct URL Access Matrix (ScopeGuard)', () => {
    it('blocks unauthorized access to /audit and displays access denied view', () => {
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
        <MemoryRouter initialEntries={['/audit']}>
          <ScopeGuard requiredModule="audit_logs">
            <DummyAdminComponent />
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-page-content')).not.toBeInTheDocument();
    });

    it('blocks unauthorized access to /migration for recruiter', () => {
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
        <MemoryRouter initialEntries={['/migration']}>
          <ScopeGuard requiredModule="migration">
            <DummyAdminComponent />
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-page-content')).not.toBeInTheDocument();
    });

    it('blocks regular pegawai from accessing admin /attendance', () => {
      const demo = getDemoUser('pegawai');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'employee',
        shellKind: 'employee',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      render(
        <MemoryRouter initialEntries={['/attendance']}>
          <ScopeGuard requiredModule="attendance">
            <DummyAdminComponent />
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.getByTestId('scope-guard-denied')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-page-content')).not.toBeInTheDocument();
    });

    it('allows authorized Admin HR to access /employees', () => {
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
        <MemoryRouter initialEntries={['/employees']}>
          <ScopeGuard requiredModule="employees">
            <DummyAdminComponent />
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.getByTestId('admin-page-content')).toBeInTheDocument();
      expect(screen.queryByTestId('scope-guard-denied')).not.toBeInTheDocument();
    });

    it('allows authorized Admin Payroll to access /payroll admin view', () => {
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
        <MemoryRouter initialEntries={['/payroll']}>
          <ScopeGuard requiredModule="payroll_import">
            <DummyAdminComponent />
          </ScopeGuard>
        </MemoryRouter>
      );

      expect(screen.getByTestId('admin-page-content')).toBeInTheDocument();
      expect(screen.queryByTestId('scope-guard-denied')).not.toBeInTheDocument();
    });

    it('allows Super Admin full access to all protected modules', () => {
      const demo = getDemoUser('super_admin');
      useAuthStore.setState({
        profile: demo.profile,
        roles: demo.roles,
        primaryDashboard: 'super_admin',
        shellKind: 'admin',
        activeInstitution: demo.targetInstitution,
        institutions: DEMO_INSTITUTIONS,
      });

      const modules = ['employees', 'organization', 'contracts', 'attendance', 'audit_logs', 'migration'] as const;

      for (const mod of modules) {
        const { unmount } = render(
          <MemoryRouter>
            <ScopeGuard requiredModule={mod}>
              <DummyAdminComponent />
            </ScopeGuard>
          </MemoryRouter>
        );

        expect(screen.getByTestId('admin-page-content')).toBeInTheDocument();
        unmount();
      }
    });

    it('navigates back to fallback route when return button is clicked', () => {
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
        <MemoryRouter initialEntries={['/audit']}>
          <Routes>
            <Route
              path="/audit"
              element={
                <ScopeGuard requiredModule="audit_logs" fallbackRoute="/">
                  <DummyAdminComponent />
                </ScopeGuard>
              }
            />
            <Route path="/" element={<div data-testid="fallback-home">Home Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      );

      const returnBtn = screen.getByTestId('return-home-button');
      fireEvent.click(returnBtn);

      expect(screen.getByTestId('fallback-home')).toBeInTheDocument();
    });
  });
});
