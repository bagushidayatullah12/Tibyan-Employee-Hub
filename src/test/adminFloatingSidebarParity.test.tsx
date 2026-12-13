import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { EmployeeShell } from '@/components/layout/EmployeeShell';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import type { RoleCode } from '@/types/auth';

const NON_EMPLOYEE_PORTALS: RoleCode[] = [
  'super_admin',
  'pembina_yayasan',
  'admin_hr',
  'admin_payroll',
  'pimpinan_pesantren',
  'kepala_divisi',
  'kepala_unit',
  'recruiter',
];

function getDemoUser(roleCode: RoleCode) {
  const found = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!found) {
    throw new Error(`Demo user not found: ${roleCode}`);
  }
  return found;
}

describe('Floating Card Sidebar & Pill Nav Button Parity across Non-Employee Portals', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });
    useUIStore.setState({ isSidebarOpen: true, locale: 'id', theme: 'light' });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it('matches EmployeeShell floating card geometry (md:p-4 md:gap-4, rounded-[24px], 4-side border) across all 8 non-employee portals', () => {
    const emp = getDemoUser('pegawai');
    act(() => {
      useAuthStore.setState({
        profile: emp.profile,
        roles: emp.roles,
        assignedRoles: emp.roles,
        activeRoleCode: emp.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'employee',
      });
    });

    const empRender = render(
      <MemoryRouter initialEntries={['/']}>
        <EmployeeShell />
      </MemoryRouter>
    );
    const empRoot = empRender.container.firstElementChild as HTMLElement;
    const empSidebar = screen.getByTestId('employee-sidebar');
    expect(empRoot.className).toContain('md:p-4');
    expect(empRoot.className).toContain('md:gap-4');
    expect(empSidebar.className).toContain('rounded-[24px]');
    expect(empSidebar.className).toContain('h-full');
    cleanup();

    for (const roleCode of NON_EMPLOYEE_PORTALS) {
      const user = getDemoUser(roleCode);
      act(() => {
        useAuthStore.setState({
          profile: user.profile,
          roles: user.roles,
          assignedRoles: user.roles,
          activeRoleCode: user.roleCode,
          activeInstitution: DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
          shellKind: 'admin',
        });
      });

      const { container } = render(
        <MemoryRouter initialEntries={['/']}>
          <AdminShell />
        </MemoryRouter>
      );

      const rootEl = container.firstElementChild as HTMLElement;
      const sidebar = screen.getByTestId('admin-sidebar');

      // Shell insets sidebar off top/start/bottom bezels
      expect(rootEl.className, `${roleCode} root must have md:p-4`).toContain('md:p-4');
      expect(rootEl.className, `${roleCode} root must have md:gap-4`).toContain('md:gap-4');

      // Sidebar renders as floating rounded card without flush border-e
      expect(sidebar.className).toContain('rounded-[24px]');
      expect(sidebar.className).toContain('border');
      expect(sidebar.className).toContain('border-black/10');
      expect(sidebar.className).toContain('dark:border-white/15');
      expect(sidebar.className).toContain('h-full');
      expect(sidebar.className).toContain('overflow-hidden');
      expect(sidebar.className).not.toContain('border-e ');

      cleanup();
    }
  });

  it('renders rounded-full pill menu buttons and NavGeoBadge medallion on active item matching Employee portal across all 8 non-employee portals', () => {
    for (const roleCode of NON_EMPLOYEE_PORTALS) {
      const user = getDemoUser(roleCode);
      act(() => {
        useAuthStore.setState({
          profile: user.profile,
          roles: user.roles,
          assignedRoles: user.roles,
          activeRoleCode: user.roleCode,
          activeInstitution: DEMO_INSTITUTIONS[0],
          institutions: DEMO_INSTITUTIONS,
          shellKind: 'admin',
        });
        useUIStore.setState({ isSidebarOpen: true });
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
        </MemoryRouter>
      );

      const sidebar = screen.getByTestId('admin-sidebar');
      const links = within(sidebar).getAllByRole('link');
      expect(links.length).toBeGreaterThan(0);

      for (const link of links) {
        expect(link.className).toContain('rounded-full');
        expect(link.className).toContain('min-h-[44px]');
        expect(link.className).not.toContain('rounded-[12px]');
        expect(link.className).not.toContain('neuo-sidebar-nav-item');
      }

      // Active link renders dynamic pill style and single NavGeoBadge medallion
      const activeMedallions = sidebar.querySelectorAll('[data-nx-active-medallion="true"]');
      expect(activeMedallions).toHaveLength(1);
      const activeSvg = activeMedallions[0].querySelector('svg') as SVGElement | null;
      expect(activeSvg?.style.fill).toBe('var(--nx-sidebar-accent)');

      const activeLink = activeMedallions[0].closest('a') as HTMLElement | null;
      expect(activeLink).not.toBeNull();
      expect(activeLink?.style.background).toBe('var(--nx-sidebar-active-bg)');
      expect(activeLink?.style.borderColor).toBe('var(--nx-sidebar-active-border)');

      cleanup();
    }
  });

  it('preserves circular pill nav buttons with centered NavGeoBadge when sidebar is collapsed and supports Arabic RTL', () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: adminHr.profile,
        roles: adminHr.roles,
        assignedRoles: adminHr.roles,
        activeRoleCode: adminHr.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'admin',
      });
      useUIStore.setState({ isSidebarOpen: true, locale: 'ar' });
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminShell />
      </MemoryRouter>
    );

    const rootEl = container.firstElementChild as HTMLElement;
    const sidebar = screen.getByTestId('admin-sidebar');
    expect(rootEl.className).toContain('md:p-4');
    expect(rootEl.className).toContain('md:gap-4');
    expect(sidebar.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(1);

    // Collapse to 72px rail
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan sidebar' }));
    expect(sidebar.className).toContain('w-[72px]');
    expect(sidebar.className).toContain('rounded-[24px]');

    const collapsedLinks = within(sidebar).getAllByRole('link');
    for (const link of collapsedLinks) {
      expect(link.className).toContain('rounded-full');
      expect(link.className).toContain('w-11');
      expect(link.className).toContain('h-11');
    }
    expect(sidebar.querySelectorAll('[data-nx-active-medallion="true"]')).toHaveLength(1);
  });
});
