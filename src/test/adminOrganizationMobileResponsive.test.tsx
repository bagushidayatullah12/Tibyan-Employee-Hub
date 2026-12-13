import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminOrganizationPage } from '@/pages/admin/AdminOrganizationPage';
import { StaffMasterConfigManager } from '@/components/organization/StaffMasterConfigManager';
import { organizationService } from '@/modules/organization/organizationService';
import { useAuthStore } from '@/stores/useAuthStore';

describe('AdminOrganizationPage & StaffMasterConfigManager Mobile Responsive Guards', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');

    useAuthStore.setState({
      profile: {
        id: 'usr-admin-mob-1',
        auth_user_id: 'usr-admin-mob-1',
        email: 'hr@attibyan.id',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'dark',
        institution_id: '11111111-1111-1111-1111-111111111111',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ponpes-at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      isAuthenticated: true,
    });
  });

  it('prevents unit action bar overflow and keeps "+ Staf", "Kelola", staff toggle, and delete buttons bounded cleanly', () => {
    organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        employeeCount: 1,
      },
      'ikhwan'
    );
    organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Operator Pesantren & IT',
        code: 'ADM IT',
        headName: 'BAGUS HIDAYATULLAH, S.Pd.',
        employeeCount: 0,
      },
      'ikhwan'
    );

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const tuActions = screen.getByTestId('unit-actions-TU_HR');
    expect(tuActions.className).toContain('flex-wrap');
    expect(tuActions.className).toContain('w-full');
    expect(tuActions.className).toContain('lg:w-auto');
    expect(tuActions.className).toContain('min-w-0');
    expect(tuActions.parentElement?.className).toContain('flex-col');
    expect(tuActions.parentElement?.className).toContain('lg:flex-row');

    const staffToggle = screen.getByRole('button', { name: /Daftar anggota Unit Kepegawaian & HR/i });
    expect(staffToggle.className).toContain('h-8');
    expect(staffToggle.className).toContain('whitespace-nowrap');
    expect(staffToggle.innerHTML).toContain('hidden lg:inline');

    const addStaffButtons = screen.getAllByRole('button', { name: /\+ Staf/i });
    addStaffButtons.forEach((btn) => {
      expect(btn.className).toContain('h-8');
      expect(btn.className).toContain('whitespace-nowrap');
    });

    const kelolaButtons = screen.getAllByRole('button', { name: /Kelola/i });
    kelolaButtons.forEach((btn) => {
      expect(btn.className).toContain('h-8');
      expect(btn.className).toContain('whitespace-nowrap');
    });

    const deleteUnitButtons = screen.getAllByRole('button', { name: /Hapus Unit/i });
    deleteUnitButtons.forEach((btn) => {
      expect(btn.className).toContain('w-8');
      expect(btn.className).toContain('h-8');
      expect(btn.className).toContain('shrink-0');
    });
  });

  it('uses side-by-side 2-column mobile grid for main org tabs and compact 3-column KPI grid', () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const viewTabs = screen.getByTestId('org-view-tabs');
    expect(viewTabs.className).toContain('grid-cols-2');
    expect(viewTabs.className).toContain('sm:inline-flex');
    expect(viewTabs.className).not.toContain('flex-wrap');

    const divCard = screen.getByText('Divisi Utama').closest('.grid');
    expect(divCard?.className).toContain('grid-cols-3');
  });

  it('gives division headers pill unit counters and accessible 32x32 action circles', () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const editDivButtons = screen.getAllByRole('button', { name: 'Edit Divisi' });
    expect(editDivButtons[0].className).toContain('w-8');
    expect(editDivButtons[0].className).toContain('h-8');
    expect(editDivButtons[0].className).toContain('rounded-full');

    const deleteDivButtons = screen.getAllByRole('button', { name: 'Hapus Divisi' });
    expect(deleteDivButtons[0].className).toContain('w-8');
    expect(deleteDivButtons[0].className).toContain('h-8');
    expect(deleteDivButtons[0].className).toContain('rounded-full');
  });

  it('renders StaffMasterConfigManager tabs and tables with responsive mobile-first rows', () => {
    const { container } = render(
      <MemoryRouter>
        <StaffMasterConfigManager initialTab="positions" />
      </MemoryRouter>
    );

    const tabs = screen.getAllByRole('tab');
    tabs.forEach((tab) => {
      expect(tab.className).toContain('justify-between');
      expect(tab.className).toContain('sm:justify-start');
    });

    const tableRows = container.querySelectorAll('tbody tr');
    expect(tableRows.length).toBeGreaterThan(0);
    expect(tableRows[0].className).toContain('grid-cols-[minmax(0,1fr)_auto]');
    expect(tableRows[0].className).toContain('sm:table-row');

    // Switch to Tab 2 (Unit Kerja) and verify division header wraps cleanly on mobile
    const unitTab = screen.getByRole('tab', { name: /2\. Unit Kerja/i });
    fireEvent.click(unitTab);
    const addUnitInDivButtons = screen.getAllByRole('button', { name: /Tambah Unit di Divisi Ini/i });
    expect(addUnitInDivButtons[0].className).toContain('whitespace-nowrap');
    expect(addUnitInDivButtons[0].parentElement?.className).toContain('flex-col');
    expect(addUnitInDivButtons[0].parentElement?.className).toContain('sm:flex-row');
  });
});
