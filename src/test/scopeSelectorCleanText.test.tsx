import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScopeSelector } from '@/components/common/ScopeSelector';
import { AdminTopbar } from '@/components/layout/AdminTopbar';
import { AdminShell } from '@/components/layout/AdminShell';
import { DEMO_INSTITUTIONS, DEMO_USERS } from '@/modules/auth/demoUsers';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';

function getDemoUser(roleCode: (typeof DEMO_USERS)[number]['roleCode']) {
  const user = DEMO_USERS.find((u) => u.roleCode === roleCode);
  if (!user) throw new Error(`Missing demo fixture: ${roleCode}`);
  return user;
}

describe('ScopeSelector & AdminTopbar Clean Branch Label (No Pill Shape, No Icon, Proportional Size)', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ locale: 'id', theme: 'light', isSidebarOpen: true });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders plain proportional text "Ponpes At Tibyan Ikhwan" without pill shape, border, icon, or 140px truncation for single-branch admin roles', () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: adminHr.profile,
        roles: adminHr.roles,
        assignedRoles: adminHr.roles,
        activeRoleCode: adminHr.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: [DEMO_INSTITUTIONS[0]],
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    const { container } = render(<ScopeSelector />);

    const labelEl = screen.getByTestId('scope-branch-label');
    expect(labelEl.tagName).toBe('SPAN');
    expect(labelEl.textContent).toBe('Ponpes At Tibyan Ikhwan');

    // No capsule/pill shape, border, background fill, or fixed 140px truncation
    expect(labelEl.className).not.toContain('rounded-full');
    expect(labelEl.className).not.toContain('bg-[var(--nx-surface)]');
    expect(labelEl.className).not.toContain('bg-[var(--nx-field)]');
    expect(labelEl.className).not.toContain('border');
    expect(labelEl.className).not.toContain('px-3');
    expect(labelEl.className).not.toContain('py-1.5');
    expect(labelEl.className).not.toContain('max-w-[140px]');
    expect(labelEl.className).not.toContain('hidden sm:');

    // Adjusted proportional heading scale & monochrome ink
    expect(labelEl.className).toContain('font-heading');
    expect(labelEl.className).toContain('text-[13px]');
    expect(labelEl.className).toContain('sm:text-sm');
    expect(labelEl.className).toContain('md:text-[15px]');
    expect(labelEl.className).toContain('font-semibold');
    expect(labelEl.className).toContain('text-[var(--nx-ink)]');
    expect(labelEl.className).toContain('rtl:tracking-normal');

    // No MapPin SVG icon rendered
    expect(container.querySelector('svg')).toBeNull();
  });

  it('renders AdminTopbar aligned with main content padding (px-3 sm:px-5 md:px-8) and without narrow width caps on ScopeSelector', () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: adminHr.profile,
        roles: adminHr.roles,
        assignedRoles: adminHr.roles,
        activeRoleCode: adminHr.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: [DEMO_INSTITUTIONS[0]],
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminTopbar />
      </MemoryRouter>
    );

    const header = container.querySelector('header');
    expect(header?.className).toContain('px-3');
    expect(header?.className).toContain('sm:px-5');
    expect(header?.className).toContain('md:px-8');

    const labelEl = screen.getByTestId('scope-branch-label');
    expect(labelEl).toHaveTextContent('Ponpes At Tibyan Ikhwan');
    const wrapper = labelEl.parentElement;
    expect(wrapper?.className).not.toContain('max-w-[130px]');
    expect(wrapper?.className).not.toContain('sm:max-w-[220px]');
    expect(wrapper?.className).toContain('min-w-0');
  });

  it('renders shape-free branch switcher trigger for Super Admin & Pembina while preserving branch switching', () => {
    const superAdmin = getDemoUser('super_admin');
    act(() => {
      useAuthStore.setState({
        profile: superAdmin.profile,
        roles: superAdmin.roles,
        assignedRoles: superAdmin.roles,
        activeRoleCode: superAdmin.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: DEMO_INSTITUTIONS,
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    render(<ScopeSelector />);

    const trigger = screen.getByRole('combobox', { name: /Pilih Cabang Institusi/i });
    expect(trigger).toHaveTextContent('Ponpes At Tibyan Ikhwan');
    expect(trigger.className).toContain('bg-transparent');
    expect(trigger.className).toContain('border-0');
    expect(trigger.className).not.toContain('neuo-well');
    expect(trigger.className).not.toContain('max-w-[140px]');
    expect(trigger.className).not.toContain('sm:max-w-[210px]');

    // Only the subtle ChevronDown icon exists on trigger (no MapPin icon)
    expect(trigger.querySelectorAll('svg')).toHaveLength(1);

    // Label inherits matching proportional typography
    const textSpan = trigger.querySelector('span.truncate');
    expect(textSpan?.className).toContain('font-heading');
    expect(textSpan?.className).toContain('md:text-[15px]');
    expect(textSpan?.className).toContain('font-semibold');

    // Dropdown still switches institutions smoothly
    fireEvent.click(trigger);
    const akhwatOpt = screen.getByRole('option', { name: 'Ponpes At Tibyan Akhwat' });
    fireEvent.click(akhwatOpt);
    expect(useAuthStore.getState().activeInstitution?.id).toBe(DEMO_INSTITUTIONS[1].id);
  });

  it('renders clean branch text inside AdminShell on /leave in both LTR Indonesian and RTL Arabic', () => {
    const adminHr = getDemoUser('admin_hr');
    act(() => {
      useAuthStore.setState({
        profile: adminHr.profile,
        roles: adminHr.roles,
        assignedRoles: adminHr.roles,
        activeRoleCode: adminHr.roleCode,
        activeInstitution: DEMO_INSTITUTIONS[0],
        institutions: [DEMO_INSTITUTIONS[0]],
        shellKind: 'admin',
        isAuthenticated: true,
      });
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminShell />
      </MemoryRouter>
    );

    expect(screen.getByTestId('scope-branch-label')).toHaveTextContent('Ponpes At Tibyan Ikhwan');

    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });
    rerender(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminShell />
      </MemoryRouter>
    );

    expect(screen.getByTestId('scope-branch-label')).toHaveTextContent('Ponpes At Tibyan Ikhwan');
  });
});
