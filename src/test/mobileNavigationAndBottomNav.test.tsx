import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { DEMO_USERS, DEMO_INSTITUTIONS } from '../modules/auth/demoUsers';
import { AdminShell } from '../components/layout/AdminShell';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminTopbar } from '../components/layout/AdminTopbar';
import type { RoleCode } from '../types/auth';

function getDemoUser(code: RoleCode) {
  const user = DEMO_USERS.find((u) => u.roleCode === code);
  if (!user) throw new Error(`Demo user for role ${code} not found in DEMO_USERS`);
  return user;
}

describe('Exclusive Mobile Bottom Navigation & No Sidebar on Mobile', () => {
  beforeEach(() => {
    cleanup();
    useAuthStore.setState({
      profile: null,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      activeInstitution: DEMO_INSTITUTIONS[0],
      institutions: DEMO_INSTITUTIONS,
      shellKind: 'admin',
      isAuthenticated: true,
      isLoading: false,
    });
    useUIStore.setState({
      locale: 'id',
      theme: 'light',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders AdminShell with bottom navbar and without mobile sidebar drawer or hamburger trigger', () => {
    const adminFixture = getDemoUser('super_admin');
    useAuthStore.setState({
      profile: adminFixture.profile,
      roles: adminFixture.roles,
      assignedRoles: adminFixture.roles,
      activeRoleCode: adminFixture.roleCode,
      shellKind: 'admin',
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminShell />
      </MemoryRouter>
    );

    // 1. Mobile bottom navigation must be present
    const bottomNav = screen.getByTestId('admin-bottom-nav');
    expect(bottomNav).toBeInTheDocument();
    expect(bottomNav).toHaveClass('md:hidden');

    // 2. Mobile hamburger button and mobile sidebar drawer MUST NOT exist
    expect(screen.queryByTestId('admin-mobile-menu-trigger')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-mobile-sidebar')).not.toBeInTheDocument();

    // 3. Desktop sidebar must be rendered with hidden on mobile (hidden md:flex)
    const desktopSidebar = screen.getByTestId('admin-sidebar');
    expect(desktopSidebar).toBeInTheDocument();
    expect(desktopSidebar.className).toContain('hidden md:flex');
  });

  it('renders AdminTopbar without mobile hamburger trigger', () => {
    const adminFixture = getDemoUser('super_admin');
    useAuthStore.setState({
      profile: adminFixture.profile,
      roles: adminFixture.roles,
      assignedRoles: adminFixture.roles,
      activeRoleCode: adminFixture.roleCode,
      shellKind: 'admin',
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminTopbar />
      </MemoryRouter>
    );

    // No hamburger button on topbar
    expect(screen.queryByTestId('admin-mobile-menu-trigger')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/buka menu samping/i)).not.toBeInTheDocument();
  });

  it('renders AdminSidebar strictly as desktop component without mobile overlay or backdrop', () => {
    const adminFixture = getDemoUser('super_admin');
    useAuthStore.setState({
      profile: adminFixture.profile,
      roles: adminFixture.roles,
      assignedRoles: adminFixture.roles,
      activeRoleCode: adminFixture.roleCode,
      shellKind: 'admin',
      isAuthenticated: true,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AdminSidebar />
      </MemoryRouter>
    );

    expect(screen.getByTestId('admin-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('admin-sidebar').className).toContain('hidden md:flex');
    expect(screen.queryByTestId('admin-mobile-sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-mobile-backdrop')).not.toBeInTheDocument();
  });

  it('renders EmployeeShell in mobile view with exclusive bottom navigation and no sidebar drawer', () => {
    // Set viewport width to mobile (< 768px)
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
    window.dispatchEvent(new Event('resize'));

    const employeeFixture = getDemoUser('pegawai');
    useAuthStore.setState({
      profile: employeeFixture.profile,
      roles: employeeFixture.roles,
      assignedRoles: employeeFixture.roles,
      activeRoleCode: employeeFixture.roleCode,
      shellKind: 'employee',
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <EmployeeShell />
      </MemoryRouter>
    );

    // 1. Mobile bottom nav is present
    const bottomNav = screen.getByTestId('employee-bottom-nav');
    expect(bottomNav).toBeInTheDocument();

    // 2. Hamburger button and mobile drawer are strictly absent
    expect(screen.queryByTestId('employee-mobile-menu-trigger')).not.toBeInTheDocument();
    expect(screen.queryByTestId('employee-mobile-sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('employee-mobile-backdrop')).not.toBeInTheDocument();
  });

  it('renders EmployeeShell in desktop view with desktop sidebar', () => {
    // Set viewport width to desktop (>= 768px)
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1200,
    });
    window.dispatchEvent(new Event('resize'));

    const employeeFixture = getDemoUser('pegawai');
    useAuthStore.setState({
      profile: employeeFixture.profile,
      roles: employeeFixture.roles,
      assignedRoles: employeeFixture.roles,
      activeRoleCode: employeeFixture.roleCode,
      shellKind: 'employee',
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <EmployeeShell />
      </MemoryRouter>
    );

    // Desktop sidebar is present
    const desktopSidebar = screen.getByTestId('employee-sidebar');
    expect(desktopSidebar).toBeInTheDocument();
    expect(desktopSidebar.className).toContain('hidden md:flex');
  });
});
