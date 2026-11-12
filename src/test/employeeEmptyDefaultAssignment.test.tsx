import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { INITIAL_EMPLOYEES, getStoredEmployees, STORAGE_EMPLOYEES_KEY } from '../modules/employees/initialEmployees';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { useAuthStore } from '../stores/useAuthStore';
import { staffMasterConfigService } from '../services/staffMasterConfigService';

vi.mock('@/modules/employees/employeeService', () => ({
  employeeService: {
    createEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-created' }),
    updateEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-updated' }),
    syncEmployeesFromRemote: vi.fn().mockResolvedValue([]),
    getDivisions: vi.fn().mockResolvedValue([]),
  },
}));

describe('Employee Empty Default Assignment & Clean Unconfigured State', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem(STORAGE_EMPLOYEES_KEY);

    useAuthStore.setState({
      profile: {
        id: 'u-admin-hr',
        auth_user_id: 'auth-admin-hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Fattah Alisyahputra, S.Sos.',
        email: 'admin.hr@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: [
        {
          id: 'r-admin-1',
          profile_id: 'u-admin-hr',
          role_id: 'role-admin-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          scope_id: '11111111-1111-1111-1111-111111111111',
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });
  });

  it('verifies all 135 employees in INITIAL_EMPLOYEES have no pre-configured unit, division, position, or status', () => {
    expect(INITIAL_EMPLOYEES.length).toBe(135);

    const stored = getStoredEmployees();
    expect(stored.length).toBe(135);

    // No employee should have pre-populated assignments or status
    const withAssignment = stored.filter((e) => e.primary_assignment);
    const withPersonnelStatus = stored.filter((e) => e.personnel_status);
    const withSecondaryPositions = stored.filter(
      (e) => e.secondary_positions && e.secondary_positions.length > 0
    );

    expect(withAssignment.length).toBe(0);
    expect(withPersonnelStatus.length).toBe(0);
    expect(withSecondaryPositions.length).toBe(0);

    // Verify Bagus Hidayatullah specifically
    const bagus = stored.find((e) => e.full_name.includes('BAGUS HIDAYATULLAH'));
    expect(bagus).toBeDefined();
    expect(bagus?.primary_assignment).toBeUndefined();
    expect(bagus?.personnel_status).toBeUndefined();
  });

  it('renders "Belum Ada Unit & Jabatan" and "Belum Dikonfigurasi" on AdminEmployeesPage for unconfigured employees', () => {
    render(<AdminEmployeesPage />);

    // Search for Bagus Hidayatullah to bring him into view
    const searchInput = screen.getByPlaceholderText(/Cari nama pegawai/i);
    fireEvent.change(searchInput, { target: { value: 'BAGUS HIDAYATULLAH' } });

    // In the table, Bagus Hidayatullah should show "Belum Dikonfigurasi" in the Jabatan & Unit column
    const bagusName = screen.getByText(/BAGUS HIDAYATULLAH/i);
    expect(bagusName).toBeInTheDocument();
    expect(screen.getByText('Belum Dikonfigurasi')).toBeInTheDocument();

    // Click to open detail view for Bagus Hidayatullah
    fireEvent.click(bagusName);

    // Detail view header badge should NOT display "Sub Bagian Administrasi & Persuratan — Pegawai"
    expect(screen.queryByText(/Sub Bagian Administrasi & Persuratan — Pegawai/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Unit Pesantren — Pegawai/i)).not.toBeInTheDocument();

    // Instead, it must display the clean neutral badge:
    expect(screen.getByText('Belum Ada Unit & Jabatan')).toBeInTheDocument();

    // KPI Card JABATAN & UNIT must display "Belum Dikonfigurasi"
    expect(screen.getByText('JABATAN & UNIT')).toBeInTheDocument();
    expect(screen.getAllByText('Belum Dikonfigurasi').length).toBeGreaterThanOrEqual(1);

    // Switch to Tab 2: Kepegawaian & SK
    const kepegawaianTab = screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i });
    fireEvent.click(kepegawaianTab);

    // Kepegawaian fields should show "-" for unconfigured values
    expect(screen.getByText('Divisi Induk')).toBeInTheDocument();
    expect(screen.getByText('Unit Kerja')).toBeInTheDocument();
    expect(screen.getByText('Jabatan Utama (Jabatan 1)')).toBeInTheDocument();
    expect(screen.getByText('Status Personel (Excel)')).toBeInTheDocument();

    // Not showing fake "Sub Bagian Administrasi & Persuratan"
    expect(screen.queryByText('Sub Bagian Administrasi & Persuratan')).not.toBeInTheDocument();
  });

  it('defaults form fields to empty strings with "-- Belum Dikonfigurasi --" in EmployeeFormModal and saves when configured', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();
    const bagus = INITIAL_EMPLOYEES.find((e) => e.full_name.includes('BAGUS HIDAYATULLAH'))!;

    render(
      <EmployeeFormModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
        initialEmployee={bagus}
        initialTab="kepegawaian"
      />
    );

    // Verify Tab 2 is visible
    expect(screen.getByText(/Penempatan, SK Pengangkatan & Mesin Fingerprint/i)).toBeInTheDocument();

    // Dropdown triggers should show "-- Belum Dikonfigurasi --"
    const comboboxes = screen.getAllByRole('combobox');
    const unconfiguredTriggers = comboboxes.filter((cb) => cb.textContent?.includes('-- Belum Dikonfigurasi --'));
    expect(unconfiguredTriggers.length).toBeGreaterThanOrEqual(4);

    // Pre-seed a unit in Struktur Organisasi for testing cascading dropdown selection
    staffMasterConfigService.addUnit(
      {
        divisionId: 'div-1',
        name: 'Unit Tata Usaha',
        code: 'TU_1',
      },
      'ikhwan'
    );

    // Admin HR now chooses to configure Divisi, Unit, Jabatan Utama, and Status Personel via NativeSelect dropdowns
    // 1. Open division combobox and choose Administrasi
    const divTrigger = comboboxes[0];
    fireEvent.click(divTrigger);
    const adminOption = await screen.findByRole('option', { name: /Administrasi/i });
    fireEvent.click(adminOption);

    // 2. Open unit combobox and choose Unit Tata Usaha
    const unitTrigger = comboboxes[1];
    fireEvent.click(unitTrigger);
    const tuOptions = await screen.findAllByRole('option', { name: /Tata Usaha/i });
    fireEvent.click(tuOptions[0]);

    // 3. Open Jabatan Utama (Jabatan 1) combobox and choose Guru Diniyah / Asatidz
    const posTrigger = comboboxes[2];
    fireEvent.click(posTrigger);
    const guruOption = await screen.findByRole('option', { name: /Guru Diniyah \/ Asatidz/i });
    fireEvent.click(guruOption);

    // 4. Open personnel status combobox and choose Pegawai / Staf
    const personnelTrigger = comboboxes[3];
    fireEvent.click(personnelTrigger);
    const pegawaiOption = await screen.findByRole('option', { name: /Pegawai \/ Staf/i });
    fireEvent.click(pegawaiOption);

    // Submit form
    const form = screen.getByRole('dialog').querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(handleSuccess).toHaveBeenCalledTimes(1);
    });

    const savedEmp = handleSuccess.mock.calls[0][0];
    expect(savedEmp.primary_assignment).toBeDefined();
    expect(savedEmp.primary_assignment.division.name).toContain('Administrasi');
    expect(savedEmp.primary_assignment.unit.name).toContain('Tata Usaha');
    expect(savedEmp.primary_assignment.position.name).toContain('Guru Diniyah');
    expect(savedEmp.personnel_status).toBe('Pegawai');
  });
});
