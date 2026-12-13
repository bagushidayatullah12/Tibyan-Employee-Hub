import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  organizationService,
  getStandardUnitsForDivision,
} from '../modules/organization/organizationService';
import { AdminOrganizationPage } from '../pages/admin/AdminOrganizationPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';

describe('Organization Service CRUD & Dropdown Mapping', () => {
  const branchKey = 'ikhwan_test';

  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults(branchKey);
  });

  it('initializes with 5 default divisions and 0 units ready for admin configuration', () => {
    const divisions = organizationService.getDivisions(branchKey);
    expect(divisions.length).toBe(5);

    const totalUnits = divisions.reduce((acc, d) => acc + d.units.length, 0);
    expect(totalUnits).toBe(0);

    const tuDiv = divisions.find((d) => d.name.includes('Administrasi & Tata Usaha'));
    expect(tuDiv).toBeDefined();
    expect(tuDiv?.units.length).toBe(0);
  });

  it('provides standard unit templates dynamically mapped per division', () => {
    // Divisi 1: Administrasi & Tata Usaha
    const tuUnits = getStandardUnitsForDivision('div-1');
    expect(tuUnits.some((u) => u.code === 'TU_HR' && u.name.includes('Kepegawaian'))).toBe(true);
    expect(tuUnits.some((u) => u.code === 'TU_KEU' && u.name.includes('Keuangan'))).toBe(true);

    // Divisi 2: Akademik & Kurikulum
    const akadUnits = getStandardUnitsForDivision('div-2');
    expect(akadUnits.some((u) => u.code === 'AKAD_TAHFIDZ')).toBe(true);
    expect(akadUnits.some((u) => u.code === 'AKAD_UMUM')).toBe(true);

    // Divisi 3: Pendidikan & Kepengasuhan
    const pndUnits = getStandardUnitsForDivision('div-3');
    expect(pndUnits.some((u) => u.code === 'PND_ASRAMA')).toBe(true);

    // Divisi 4: Humas & Dakwah
    const humUnits = getStandardUnitsForDivision('div-4');
    expect(humUnits.some((u) => u.code === 'HUM_MEDIA')).toBe(true);

    // Divisi 5: Sarana & Prasarana
    const sarUnits = getStandardUnitsForDivision('div-5');
    expect(sarUnits.some((u) => u.code === 'SAR_DAPUR')).toBe(true);
    expect(sarUnits.some((u) => u.code === 'SAR_MAINT')).toBe(true);
  });

  it('adds a new unit into an existing division', () => {
    const divisions = organizationService.getDivisions(branchKey);
    const targetDiv = divisions[0];

    const newUnit = organizationService.addUnit(
      {
        divisionId: targetDiv.id,
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
        employeeCount: 2,
        description: 'Staf HR dan data kepegawaian yayasan',
      },
      branchKey
    );

    expect(newUnit.code).toBe('TU_HR');

    const reloaded = organizationService.getDivisions(branchKey);
    const updatedDiv = reloaded.find((d) => d.id === targetDiv.id);
    expect(updatedDiv?.units.some((u) => u.code === 'TU_HR')).toBe(true);
  });

  it('updates an existing unit within the same division', () => {
    const divisions = organizationService.getDivisions(branchKey);
    const targetDiv = divisions[0];

    const initialUnit = organizationService.addUnit(
      {
        divisionId: targetDiv.id,
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
        employeeCount: 2,
      },
      branchKey
    );

    const success = organizationService.updateUnit(
      {
        divisionId: targetDiv.id,
        unitId: initialUnit.id,
        name: 'Unit Kepegawaian & HR Pusat',
        headName: 'Ustadz Ahmad Fauzi, S.Pd.I',
        employeeCount: 6,
      },
      branchKey
    );

    expect(success).toBe(true);

    const reloaded = organizationService.getDivisions(branchKey);
    const updated = reloaded[0].units.find((u) => u.id === initialUnit.id);
    expect(updated?.name).toBe('Unit Kepegawaian & HR Pusat');
    expect(updated?.headName).toBe('Ustadz Ahmad Fauzi, S.Pd.I');
    expect(updated?.employeeCount).toBe(6);
  });

  it('can move a unit to another division during edit', () => {
    const divisions = organizationService.getDivisions(branchKey);
    const sourceDiv = divisions[0];
    const targetDiv = divisions[1];

    const unit = organizationService.addUnit(
      {
        divisionId: sourceDiv.id,
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
        employeeCount: 0,
      },
      branchKey
    );

    const success = organizationService.updateUnit(
      {
        divisionId: targetDiv.id,
        unitId: unit.id,
        name: unit.name,
      },
      branchKey
    );

    expect(success).toBe(true);

    const reloaded = organizationService.getDivisions(branchKey);
    const updatedSource = reloaded.find((d) => d.id === sourceDiv.id);
    const updatedTarget = reloaded.find((d) => d.id === targetDiv.id);

    expect(updatedSource?.units.some((u) => u.id === unit.id)).toBe(false);
    expect(updatedTarget?.units.some((u) => u.id === unit.id)).toBe(true);
  });

  it('deletes a unit from a division', () => {
    const divisions = organizationService.getDivisions(branchKey);
    const targetDiv = divisions[0];

    const unit = organizationService.addUnit(
      {
        divisionId: targetDiv.id,
        name: 'Tata Usaha & Sekretariat',
        code: 'TU_SEKRET',
        headName: 'FAROUQ ALFARITSI, S.Pd.',
        employeeCount: 0,
      },
      branchKey
    );

    const success = organizationService.deleteUnit(targetDiv.id, unit.id, branchKey);
    expect(success).toBe(true);

    const reloaded = organizationService.getDivisions(branchKey);
    const updatedDiv = reloaded.find((d) => d.id === targetDiv.id);
    expect(updatedDiv?.units.some((u) => u.id === unit.id)).toBe(false);
  });

  it('adds, updates, and deletes a division', () => {
    // 1. Add
    const createdDiv = organizationService.addDivision(
      {
        name: '6. Divisi Pengembangan Wakaf & Aset',
        headName: 'Ustadz H. Burhanuddin',
        description: 'Pengembangan wakaf produktif dan kemandirian ekonomi santri',
      },
      branchKey
    );

    expect(createdDiv.name).toBe('6. Divisi Pengembangan Wakaf & Aset');
    let reloaded = organizationService.getDivisions(branchKey);
    expect(reloaded.length).toBe(6);

    // 2. Update
    const updated = organizationService.updateDivision(
      {
        divisionId: createdDiv.id,
        name: '6. Divisi Wakaf & Kemandirian Pesantren',
        headName: 'Dr. H. Burhanuddin, M.A.',
      },
      branchKey
    );
    expect(updated).toBe(true);

    reloaded = organizationService.getDivisions(branchKey);
    const found = reloaded.find((d) => d.id === createdDiv.id);
    expect(found?.name).toBe('6. Divisi Wakaf & Kemandirian Pesantren');
    expect(found?.headName).toBe('Dr. H. Burhanuddin, M.A.');

    // 3. Delete
    const deleted = organizationService.deleteDivision(createdDiv.id, branchKey);
    expect(deleted).toBe(true);
    reloaded = organizationService.getDivisions(branchKey);
    expect(reloaded.length).toBe(5);
  });
});

describe('AdminOrganizationPage Interactive Editing & Dropdown Behavior', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');

    useAuthStore.setState({
      profile: {
        id: 'usr-admin-1',
        auth_user_id: 'usr-admin-1',
        email: 'superadmin@attibyan.id',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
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

  it('renders summary KPIs with 0 initial units and empty state indicators', () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Title and KPI check
    expect(screen.getByText(/Struktur Organisasi Yayasan/i)).toBeDefined();
    expect(screen.getAllByText(/5 Divisi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/0 Unit/i).length).toBeGreaterThanOrEqual(1);

    // Empty state message on divisions
    expect(screen.getAllByText(/Belum ada unit kerja di bawah divisi ini/i).length).toBe(5);
  });

  it('allows adding a unit via the unit dropdown corresponding to selected division', async () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Click global add unit button
    const addUnitBtn = screen.getByRole('button', { name: /Tambah Unit \/ Departemen/i });
    fireEvent.click(addUnitBtn);

    // Modal opens
    expect(screen.getByText(/Tambah Unit \/ Departemen Baru/i)).toBeDefined();

    // The unit select is present
    const unitSelect = document.getElementById('unit-name-select') as HTMLSelectElement;
    expect(unitSelect).toBeDefined();

    // Initial division is div-1 (Administrasi & Tata Usaha)
    // Select "Unit Kepegawaian & HR"
    fireEvent.change(unitSelect, { target: { value: 'Unit Kepegawaian & HR' } });

    // The code input is auto-filled with TU_HR
    const codeInput = document.getElementById('unit-code-input') as HTMLInputElement;
    expect(codeInput.value).toBe('TU_HR');

    // Submit form
    const submitBtn = screen.getByRole('button', { name: /Tambahkan Unit/i });
    fireEvent.click(submitBtn);

    // Unit now appears in tree view and success message is displayed
    await waitFor(() => {
      expect(screen.getByText('TU_HR')).toBeDefined();
      expect(screen.getAllByText(/Unit Kepegawaian & HR/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/berhasil ditambahkan/i)).toBeDefined();
    });
  });

  it('dynamically changes unit dropdown options when parent division is switched', async () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Open add unit modal
    const addUnitBtn = screen.getByRole('button', { name: /Tambah Unit \/ Departemen/i });
    fireEvent.click(addUnitBtn);

    const divisionSelect = document.getElementById('unit-division-select') as HTMLSelectElement;
    const unitSelect = document.getElementById('unit-name-select') as HTMLSelectElement;

    // Switch division to div-2 (Akademik & Kurikulum)
    fireEvent.change(divisionSelect, { target: { value: 'div-2' } });

    // Options inside unitSelect should now include AKAD_TAHFIDZ and AKAD_UMUM
    const optionTexts = Array.from(unitSelect.options).map((opt) => opt.text);
    expect(optionTexts.some((t) => t.includes('Kurikulum Diniyah & Tahfidz'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Kurikulum Pelajaran Umum'))).toBe(true);

    // Select "Unit Kurikulum Pelajaran Umum"
    fireEvent.change(unitSelect, { target: { value: 'Unit Kurikulum Pelajaran Umum' } });

    const codeInput = document.getElementById('unit-code-input') as HTMLInputElement;
    expect(codeInput.value).toBe('AKAD_UMUM');

    // Submit form
    const submitBtn = screen.getByRole('button', { name: /Tambahkan Unit/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('AKAD_UMUM')).toBeDefined();
      expect(screen.getAllByText(/Unit Kurikulum Pelajaran Umum/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('supports custom unit name input via "+ Input Unit Kustom / Lainnya..."', async () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    const addUnitBtn = screen.getByRole('button', { name: /Tambah Unit \/ Departemen/i });
    fireEvent.click(addUnitBtn);

    const unitSelect = document.getElementById('unit-name-select') as HTMLSelectElement;

    // Select custom option
    fireEvent.change(unitSelect, { target: { value: '__custom__' } });

    // Custom input appears
    const customInput = document.getElementById('unit-name-input') as HTMLInputElement;
    expect(customInput).toBeDefined();

    fireEvent.change(customInput, { target: { value: 'Unit Laboratorium Bahasa & Komputer' } });
    const codeInput = document.getElementById('unit-code-input') as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: 'LAB_BAHASA' } });

    const submitBtn = screen.getByRole('button', { name: /Tambahkan Unit/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('LAB_BAHASA')).toBeDefined();
      expect(screen.getAllByText(/Unit Laboratorium Bahasa & Komputer/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('allows editing an existing unit via the "Kelola" button', async () => {
    // Add a unit first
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

    // Find and click "Kelola" button for Unit Kepegawaian & HR
    const kelolaButtons = screen.getAllByRole('button', { name: /Kelola/i });
    fireEvent.click(kelolaButtons[0]);

    // Edit modal opens prefilled
    expect(screen.getByText(/Edit Unit \/ Departemen/i)).toBeDefined();

    // Change head name
    const headInput = screen.getByPlaceholderText(/Contoh: Ustadz Ahmad Fauzi/i);
    fireEvent.change(headInput, { target: { value: 'Ustadz Ahmad Fauzi, S.Pd.' } });

    // Save changes
    const saveBtn = screen.getByRole('button', { name: /Simpan Perubahan Unit/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(/Ustadz Ahmad Fauzi, S.Pd./i)).toBeDefined();
      expect(screen.getByText(/berhasil diperbarui/i)).toBeDefined();
    });
  });

  it('deletes a unit when confirmed via native modal confirm', async () => {
    // Add a unit first
    organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Keuangan & Kasir',
        code: 'TU_KEU',
        headName: 'M. NASHIRUDDIN AL BANI, S.Sos.',
        employeeCount: 0,
      },
      'ikhwan'
    );

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Unit Keuangan & Kasir/i)).toBeDefined();
    expect(screen.getByText('TU_KEU')).toBeDefined();

    const deleteUnitButtons = screen.getAllByRole('button', { name: /Hapus Unit/i });
    fireEvent.click(deleteUnitButtons[0]);

    // Simulate modal confirm
    useNativeModalStore.getState().handleConfirm();

    await waitFor(() => {
      expect(screen.queryByText('TU_KEU')).toBeNull();
      expect(screen.getByText(/berhasil dihapus dari struktur organisasi/i)).toBeDefined();
    });
  });

  it('displays staff members when unit is configured with assigned synthetic members', async () => {
    // Add TU_HR unit and assign two synthetic members (emp-001 as head, emp-002 as staff)
    const unit = organizationService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Kepegawaian & HR',
        code: 'TU_HR',
        headName: 'AHMAD ZAKI, S.Pd.I, M.Sos.',
        employeeCount: 2,
      },
      'ikhwan'
    );
    await organizationService.addStaffToUnit(unit.id, 'emp-001', {
      positionName: 'Kepala Unit HR',
      divisionId: 'div-1',
      branchIdOrSlug: 'ikhwan',
    });
    await organizationService.addStaffToUnit(unit.id, 'emp-002', {
      positionName: 'Staf HR',
      divisionId: 'div-1',
      branchIdOrSlug: 'ikhwan',
    });

    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Staff members of Unit Kepegawaian & HR (TU_HR) are visible
    expect(screen.getAllByText(/AHMAD ZAKI, S.Pd.I, M.Sos./i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/FARHAN HAKIM, S.Pd., M.Pd./i)).toBeDefined();

    // Toggle global "Sembunyikan Semua Anggota Unit" button
    const globalToggleBtn = screen.getByRole('button', {
      name: /Sembunyikan Semua Anggota Unit/i,
    });
    fireEvent.click(globalToggleBtn);

    // Non-head staff member in TU_HR should now be hidden
    expect(screen.queryByText(/FARHAN HAKIM, S.Pd., M.Pd./i)).toBeNull();

    // Click individual unit toggle button for Unit Kepegawaian & HR to re-open its member list
    const unitToggleBtn = screen.getByRole('button', {
      name: /Daftar anggota Unit Kepegawaian & HR/i,
    });
    fireEvent.click(unitToggleBtn);

    expect(screen.getByText(/FARHAN HAKIM, S.Pd., M.Pd./i)).toBeDefined();
  });
});
