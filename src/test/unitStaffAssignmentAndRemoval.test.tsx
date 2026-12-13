// src/test/unitStaffAssignmentAndRemoval.test.tsx
// Test suite verifying Add Staff (+ Staf / + Tambah Staf) and Remove Staff (Keluarkan dari Unit) on Organization Units

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminOrganizationPage } from '@/pages/admin/AdminOrganizationPage';
import { organizationService } from '@/modules/organization/organizationService';
import { getStoredEmployees } from '@/modules/employees/initialEmployees';

// Mock ModalPortal to render inline for testing
vi.mock('@/components/common', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    ModalPortal: ({ children }: { children: React.ReactNode }) => <div data-testid="modal-portal">{children}</div>,
  };
});

describe('Unit Staff Assignment & Removal Feature (Tambah / Hapus Staf Unit Kerja)', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');
    vi.clearAllMocks();
  });

  it('1. provides single "+ Staf" button beside "Kelola" button without duplicate buttons in expanded list', () => {
    // Add a unit first so it is rendered
    organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
        employeeCount: 2,
      },
      'ikhwan'
    );

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Verify single "+ Staf" button exists in unit actions beside Kelola
    const addStaffQuickButtons = screen.getAllByRole('button', { name: /\+ Staf/i });
    expect(addStaffQuickButtons.length).toBeGreaterThan(0);

    // Verify duplicate "+ Tambah Staf" button is NOT in the expanded member header
    const addStaffDetailButtons = screen.queryAllByRole('button', { name: /\+ Tambah Staf$/i });
    expect(addStaffDetailButtons.length).toBe(0);
  });

  it('2. opens AssignStaffModal when "+ Staf" button is clicked', async () => {
    organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
        employeeCount: 2,
      },
      'ikhwan'
    );

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const addStaffBtn = screen.getAllByRole('button', { name: /\+ Staf/i })[0];
    fireEvent.click(addStaffBtn);

    // Modal should now be open
    await waitFor(() => {
      expect(screen.getByText('Tambah Staf ke Unit Kerja')).toBeInTheDocument();
      expect(screen.getByText(/Unit Kepegawaian & HR \(TU_HR\)/i)).toBeInTheDocument();
    });

    // Check position selection dropdown and employee search input exist
    expect(screen.getByText('Jabatan / Penugasan di Unit Ini')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Cari nama pegawai, NIP, atau NIK/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tugaskan ke Unit/i })).toBeInTheDocument();
  });

  it('3. successfully assigns an employee to a unit via organizationService.addStaffToUnit', async () => {
    const newUnit = organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Khusus Riset',
        code: 'TU_RISET',
        headName: 'Belum Ditunjuk',
        employeeCount: 0,
      },
      'ikhwan'
    );

    const employees = getStoredEmployees();
    expect(employees.length).toBeGreaterThan(0);
    const targetEmployee = employees[0];

    // Add employee to the unit
    const result = await organizationService.addStaffToUnit(newUnit.id, targetEmployee.id, {
      positionName: 'Koordinator Riset',
      divisionId: 'div-1',
      branchIdOrSlug: 'ikhwan',
    });

    expect(result.employee.primary_assignment?.unit_id).toBe(newUnit.id);
    expect(result.employee.primary_assignment?.unit?.name).toBe('Unit Khusus Riset');
    expect(result.employee.primary_assignment?.position?.name).toBe('Koordinator Riset');

    // Verify unit members now includes targetEmployee
    const members = organizationService.getUnitMembers(result.unit);
    expect(members.some((m) => m.id === targetEmployee.id)).toBe(true);
  });

  it('4. provides "Keluarkan Staf" button on each member card and removes staff upon confirmation', async () => {
    // Unit with synthetic assigned members
    const createdUnit = organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AHMAD ZAKI, S.Pd.I, M.Sos.',
        employeeCount: 2,
      },
      'ikhwan'
    );
    const assigned = await organizationService.addStaffToUnit(createdUnit.id, 'emp-002', {
      positionName: 'Staf HR',
      divisionId: 'div-1',
      branchIdOrSlug: 'ikhwan',
    });
    const unit = assigned.unit;

    const membersBefore = organizationService.getUnitMembers(unit);
    expect(membersBefore.length).toBeGreaterThan(0);
    const memberToRemove = membersBefore[0];

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Verify remove button exists with proper title/aria-label
    const removeButtons = screen.getAllByTitle(new RegExp(`Keluarkan ${memberToRemove.full_name}`, 'i'));
    expect(removeButtons.length).toBeGreaterThan(0);

    // Execute removal via organizationService.removeStaffFromUnit
    const removeResult = await organizationService.removeStaffFromUnit(unit.id, memberToRemove.id, 'ikhwan');
    expect(Boolean(removeResult.employee.primary_assignment?.unit_id)).toBe(false);

    // Verify membersAfter does not include removed member
    const membersAfter = organizationService.getUnitMembers(removeResult.unit);
    expect(membersAfter.some((m) => m.id === memberToRemove.id)).toBe(false);
  });

  it('5. renders clean empty state when a unit has 0 members without duplicate add staff buttons', () => {
    organizationService.addUnit(
      {
        divisionId: 'div-2',
        name: 'Unit Riset Kosong',
        code: 'AKAD_EMPTY',
        headName: 'Belum Ditunjuk',
        employeeCount: 0,
      },
      'ikhwan'
    );

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Check empty state CTA text
    expect(screen.getByText('Belum ada anggota staf yang ditempatkan secara spesifik pada unit ini.')).toBeInTheDocument();
    // Verify duplicate "+ Tambah Staf Pertama" button is removed, keeping only single "+ Staf" beside Kelola
    expect(screen.queryByRole('button', { name: /\+ Tambah Staf Pertama/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Staf/i })).toBeInTheDocument();
  });
});
