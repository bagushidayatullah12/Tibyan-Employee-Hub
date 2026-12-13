import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DivisionFormModal } from '../components/organization/DivisionFormModal';
import { AdminOrganizationPage } from '../pages/admin/AdminOrganizationPage';
import { organizationService } from '../modules/organization/organizationService';
import type { Employee } from '../types/employee';

const MOCK_EMPLOYEES: Employee[] = [
  {
    id: 'emp-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-200001',
    nip: '20.00.01',
    full_name: 'SUHENDRI, S.Pd.I, M.Sos.',
    gender: 'L',
    email: 'suhendri@tibyan.sch.id',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    created_at: '2026-01-01T08:00:00Z',
    updated_at: '2026-10-24T08:00:00Z',
    primary_assignment: {
      id: 'asg-001',
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-dik-kur',
      position_id: 'pos-001',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2026-01-01T08:00:00Z',
      unit: { id: 'u-dik-kur', name: 'Kurikulum & Guru MTs/MA' },
    },
  },
  {
    id: 'emp-004',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-200004',
    nip: '20.00.04',
    full_name: 'MUHAMMAD IKHSAN, S.Sos.',
    gender: 'L',
    email: 'ikhsan@tibyan.sch.id',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    created_at: '2026-01-01T08:00:00Z',
    updated_at: '2026-10-24T08:00:00Z',
    primary_assignment: {
      id: 'asg-004',
      employee_id: 'emp-004',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-tu-surat',
      position_id: 'pos-004',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2026-01-01T08:00:00Z',
      unit: { id: 'u-tu-surat', name: 'Unit Administrasi & Persuratan' },
    },
  },
  {
    id: 'emp-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-200002',
    nip: '20.00.02',
    full_name: 'FAISAL, S.Pd., M.Pd.',
    gender: 'L',
    email: 'faisal@tibyan.sch.id',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    created_at: '2026-01-01T08:00:00Z',
    updated_at: '2026-10-24T08:00:00Z',
    primary_assignment: {
      id: 'asg-002',
      employee_id: 'emp-002',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-dik-op',
      position_id: 'pos-002',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2026-01-01T08:00:00Z',
      unit: { id: 'u-dik-op', name: 'Unit Operasional Pesantren At Tibyan' },
    },
  },
];

describe('Division Leader Autofill Component & Flow', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');
  });

  it('renders "Kepala Divisi" input with autofill indicators and matches initial head if present', () => {
    render(
      <DivisionFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        divisionToEdit={{
          id: 'div-1',
          name: '1. Divisi Administrasi & Tata Usaha',
          headName: 'MUHAMMAD IKHSAN, S.Sos.',
          description: 'Pengelolaan administrasi',
          units: [],
        }}
        employees={MOCK_EMPLOYEES}
      />
    );

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    expect(leaderInput).toBeDefined();
    expect(leaderInput.value).toBe('MUHAMMAD IKHSAN, S.Sos.');

    // Matched employee badge is shown
    const badge = screen.getByTestId('selected-leader-badge');
    expect(badge).toBeDefined();
    expect(badge.textContent).toContain('Terhubung ke Data Pegawai');
    expect(badge.textContent).toContain('TYB-IKH-200004');
    expect(badge.textContent).toContain('Unit Administrasi & Persuratan');
  });

  it('opens suggestions dropdown and filters employees as user types', async () => {
    render(
      <DivisionFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        employees={MOCK_EMPLOYEES}
      />
    );

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    expect(leaderInput.value).toBe('');

    // Focus input -> dropdown opens
    fireEvent.focus(leaderInput);
    expect(screen.getByTestId('leader-autofill-dropdown')).toBeDefined();

    // Type query "faisal"
    fireEvent.change(leaderInput, { target: { value: 'faisal' } });

    // Should show Faisal and filter out Suhendri & Ikhsan
    expect(screen.getByTestId('leader-suggestion-emp-002')).toBeDefined();
    expect(screen.queryByTestId('leader-suggestion-emp-001')).toBeNull();
    expect(screen.queryByTestId('leader-suggestion-emp-004')).toBeNull();
  });

  it('populates input and closes dropdown when an employee suggestion is clicked', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <DivisionFormModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
        employees={MOCK_EMPLOYEES}
      />
    );

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    fireEvent.focus(leaderInput);

    // Click suggestion for SUHENDRI (emp-001)
    const suhendriSuggestion = screen.getByTestId('leader-suggestion-emp-001');
    fireEvent.click(suhendriSuggestion);

    // Input value should now be SUHENDRI, S.Pd.I, M.Sos.
    expect(leaderInput.value).toBe('SUHENDRI, S.Pd.I, M.Sos.');

    // Dropdown should be closed
    expect(screen.queryByTestId('leader-autofill-dropdown')).toBeNull();

    // Matched badge should now reflect SUHENDRI
    const badge = screen.getByTestId('selected-leader-badge');
    expect(badge.textContent).toContain('TYB-IKH-200001');
    expect(badge.textContent).toContain('Kurikulum & Guru MTs/MA');
  });

  it('supports keyboard navigation (ArrowDown, Enter) to select an employee', async () => {
    render(
      <DivisionFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        employees={MOCK_EMPLOYEES}
      />
    );

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    fireEvent.focus(leaderInput);

    // Filter to "suhendri"
    fireEvent.change(leaderInput, { target: { value: 'suhendri' } });

    // Press ArrowDown to highlight first suggestion
    fireEvent.keyDown(leaderInput, { key: 'ArrowDown' });

    // Press Enter to select
    fireEvent.keyDown(leaderInput, { key: 'Enter' });

    expect(leaderInput.value).toBe('SUHENDRI, S.Pd.I, M.Sos.');
    expect(screen.queryByTestId('leader-autofill-dropdown')).toBeNull();
  });

  it('clears headName when clear button is clicked', async () => {
    render(
      <DivisionFormModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        divisionToEdit={{
          id: 'div-1',
          name: '1. Divisi Administrasi & Tata Usaha',
          headName: 'MUHAMMAD IKHSAN, S.Sos.',
          description: 'Pengelolaan administrasi',
          units: [],
        }}
        employees={MOCK_EMPLOYEES}
      />
    );

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    expect(leaderInput.value).toBe('MUHAMMAD IKHSAN, S.Sos.');

    const clearBtn = screen.getByTestId('btn-clear-leader');
    fireEvent.click(clearBtn);

    expect(leaderInput.value).toBe('');
  });

  it('allows manual/custom name input without blocking form submission', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <DivisionFormModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
        employees={MOCK_EMPLOYEES}
      />
    );

    const nameInput = screen.getByPlaceholderText(/Contoh: 6\. Divisi Pengembangan Wakaf/i);
    const leaderInput = screen.getByTestId('input-division-leader');
    const descInput = screen.getByPlaceholderText(/Jelaskan mandat utama/i);

    fireEvent.change(nameInput, { target: { value: '6. Divisi Hubungan Internasional' } });
    fireEvent.change(leaderInput, { target: { value: 'Syekh Dr. Ahmad Al-Yamani' } });
    fireEvent.change(descInput, { target: { value: 'Menangani kerjasama luar negeri' } });

    // Shows custom name hint
    expect(screen.getByText(/Nama dimasukkan secara manual/i)).toBeDefined();

    const submitBtn = screen.getByRole('button', { name: /Tambahkan Divisi/i });
    fireEvent.click(submitBtn);

    expect(handleSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '6. Divisi Hubungan Internasional',
        headName: 'Syekh Dr. Ahmad Al-Yamani',
        description: 'Menangani kerjasama luar negeri',
      }),
      false
    );
    expect(handleClose).toHaveBeenCalled();
  });

  it('integrates seamlessly with AdminOrganizationPage when editing a division leader', async () => {
    render(
      <MemoryRouter>
        <AdminOrganizationPage />
      </MemoryRouter>
    );

    // Division 1 header is rendered
    expect(screen.getAllByText(/1\. Divisi Administrasi & Tata Usaha/i).length).toBeGreaterThanOrEqual(1);

    // Click "Edit Divisi" button
    const editBtns = screen.getAllByRole('button', { name: /Edit Divisi/i });
    fireEvent.click(editBtns[0]);

    // Modal opens
    expect(screen.getByText('Edit Divisi Utama')).toBeDefined();

    const leaderInput = screen.getByTestId('input-division-leader') as HTMLInputElement;
    expect(leaderInput.value).toBe('MUHAMMAD IKHSAN, S.Sos.');

    // Toggle dropdown
    const toggleBtn = screen.getByTestId('btn-toggle-leader-dropdown');
    fireEvent.click(toggleBtn);

    // Search for synthetic emp-002 (Farhan Hakim)
    fireEvent.change(leaderInput, { target: { value: 'Farhan' } });

    // Pick Farhan Hakim
    const farhanMatches = screen.getAllByText(/FARHAN HAKIM, S.Pd., M.Pd./i);
    fireEvent.click(farhanMatches[farhanMatches.length - 1]);

    expect(leaderInput.value).toBe('FARHAN HAKIM, S.Pd., M.Pd.');

    // Submit changes
    const saveBtn = screen.getByRole('button', { name: /Simpan Perubahan Divisi/i });
    fireEvent.click(saveBtn);

    // Success feedback is displayed
    await waitFor(() => {
      expect(screen.getByText(/berhasil diperbarui/i)).toBeDefined();
    });
  });
});
