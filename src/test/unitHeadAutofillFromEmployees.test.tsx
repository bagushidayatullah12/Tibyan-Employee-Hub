import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeAutofillInput } from '../components/organization/EmployeeAutofillInput';
import { UnitFormModal } from '../components/organization/UnitFormModal';
import { AdminOrganizationPage } from '../pages/admin/AdminOrganizationPage';
import { organizationService } from '../modules/organization/organizationService';
import type { Employee } from '../types/employee';

const mockTestEmployees: Employee[] = [
  {
    id: 'emp-101',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-200101',
    nik: '1403100101010001',
    nip: '20.01.01',
    full_name: 'Ustadz Ahmad Fauzi, Lc.',
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    email: 'ahmad.fauzi@tibyan.sch.id',
    created_at: '2020-01-01T00:00:00Z',
    updated_at: '2020-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-101',
      employee_id: 'emp-101',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-dik-1',
      position_id: 'pos-1',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2020-01-01T00:00:00Z',
      unit: { id: 'u-dik-1', name: 'Kurikulum & Guru MTs/MA' },
      position: { id: 'pos-1', name: 'Guru Al-Qur\'an', code: 'POS_GURU' },
    },
  },
  {
    id: 'emp-102',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-200102',
    nik: '1403100101010002',
    nip: '20.01.02',
    full_name: 'Ustadz Muhammad Rizki, S.Pd.',
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2021-03-01',
    active: true,
    email: 'muhammad.rizki@tibyan.sch.id',
    created_at: '2021-03-01T00:00:00Z',
    updated_at: '2021-03-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-102',
      employee_id: 'emp-102',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'u-asrama',
      position_id: 'pos-2',
      is_primary: true,
      effective_from: '2021-03-01',
      created_at: '2021-03-01T00:00:00Z',
      unit: { id: 'u-asrama', name: 'Kesantrian & Asrama Ikhwan' },
      position: { id: 'pos-2', name: 'Musyrif', code: 'POS_MUSYRIF' },
    },
  },
  {
    id: 'emp-201',
    institution_id: '22222222-2222-2222-2222-222222222222',
    employee_code: 'TYB-AKH-200201',
    nik: '1403100101010003',
    nip: '20.02.01',
    full_name: 'Ustadzah Siti Fatimah, S.Ag.',
    gender: 'P',
    employment_status: 'permanent',
    joined_date: '2022-01-10',
    active: true,
    email: 'siti.fatimah@tibyan.sch.id',
    created_at: '2022-01-10T00:00:00Z',
    updated_at: '2022-01-10T00:00:00Z',
    primary_assignment: {
      id: 'asg-201',
      employee_id: 'emp-201',
      institution_id: '22222222-2222-2222-2222-222222222222',
      unit_id: 'u-akh-1',
      position_id: 'pos-3',
      is_primary: true,
      effective_from: '2022-01-10',
      created_at: '2022-01-10T00:00:00Z',
      unit: { id: 'u-akh-1', name: 'Kesantrian Akhwat' },
      position: { id: 'pos-3', name: 'Musyrifah', code: 'POS_MUSYRIFAH' },
    },
  },
];

describe('Fitur Autofill Kepala Unit / Koordinator dari Data Pegawai', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');
  });

  describe('1. EmployeeAutofillInput Component', () => {
    it('menampilkan input dengan placeholder dan ikon pengguna', () => {
      const handleChange = vi.fn();
      render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value=""
          onChange={handleChange}
          placeholder="Contoh: Ustadz Ahmad Fauzi"
          employees={mockTestEmployees}
        />
      );

      const input = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute('id', 'unit-head-input');
      expect(input).toHaveAttribute('role', 'combobox');
    });

    it('membuka daftar dropdown saran pegawai saat tombol chevron diklik', () => {
      const handleChange = vi.fn();
      render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value=""
          onChange={handleChange}
          employees={mockTestEmployees}
        />
      );

      const toggleBtn = screen.getByTestId('btn-toggle-unit-head-dropdown');
      fireEvent.click(toggleBtn);

      const dropdown = screen.getByTestId('unit-head-autofill-dropdown');
      expect(dropdown).toBeInTheDocument();
      expect(screen.getByText('Ustadz Ahmad Fauzi, Lc.')).toBeInTheDocument();
      expect(screen.getByText('Ustadz Muhammad Rizki, S.Pd.')).toBeInTheDocument();
      expect(screen.getByText('Ustadzah Siti Fatimah, S.Ag.')).toBeInTheDocument();
    });

    it('memfilter daftar pegawai saat pengguna mengetik kata kunci', () => {
      let currentVal = '';
      const { rerender } = render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={currentVal}
          onChange={(val) => {
            currentVal = val;
          }}
          employees={mockTestEmployees}
        />
      );

      const input = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Rizki' } });

      rerender(
        <EmployeeAutofillInput
          id="unit-head-input"
          value="Rizki"
          onChange={() => {}}
          employees={mockTestEmployees}
        />
      );

      expect(screen.getByText('Ustadz Muhammad Rizki, S.Pd.')).toBeInTheDocument();
      expect(screen.queryByText('Ustadz Ahmad Fauzi, Lc.')).toBeNull();
    });

    it('dapat memilih pegawai dengan klik dan mengisi nama lengkap ke input', () => {
      let selectedName = '';
      let selectedEmp: any = null;

      const { rerender } = render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={selectedName}
          onChange={(val, emp) => {
            selectedName = val;
            selectedEmp = emp;
          }}
          employees={mockTestEmployees}
        />
      );

      const input = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      fireEvent.focus(input);

      const suggestion = screen.getByTestId('unit-head-suggestion-emp-101');
      fireEvent.click(suggestion);

      expect(selectedName).toBe('Ustadz Ahmad Fauzi, Lc.');
      expect(selectedEmp?.id).toBe('emp-101');

      rerender(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={selectedName}
          onChange={() => {}}
          employees={mockTestEmployees}
        />
      );

      // Verified badge appears
      const badge = screen.getByTestId('selected-unit-head-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('Terhubung ke Data Pegawai');
      expect(badge).toHaveTextContent('TYB-IKH-200101');
    });

    it('dapat membersihkan nilai input dengan tombol X', () => {
      let currentVal = 'Ustadz Ahmad Fauzi, Lc.';
      const { rerender } = render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={currentVal}
          onChange={(val) => {
            currentVal = val;
          }}
          employees={mockTestEmployees}
        />
      );

      const clearBtn = screen.getByTestId('btn-clear-unit-head');
      fireEvent.click(clearBtn);

      expect(currentVal).toBe('');

      rerender(
        <EmployeeAutofillInput
          id="unit-head-input"
          value=""
          onChange={() => {}}
          employees={mockTestEmployees}
        />
      );

      expect(screen.queryByTestId('selected-unit-head-badge')).toBeNull();
    });

    it('mendukung navigasi keyboard: ArrowDown, ArrowUp, dan Enter untuk memilih', () => {
      let selectedName = '';
      render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={selectedName}
          onChange={(val) => {
            selectedName = val;
          }}
          employees={mockTestEmployees}
        />
      );

      const input = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      fireEvent.focus(input);

      // Arrow down to highlight first item (index 0)
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      // Arrow down to highlight second item (index 1 = emp-102 Rizki)
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      // Press Enter to select
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(selectedName).toBe('Ustadz Muhammad Rizki, S.Pd.');
    });

    it('tetap mengizinkan input nama kustom bila pegawai belum terdaftar', () => {
      let customName = '';
      const { rerender } = render(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={customName}
          onChange={(val) => {
            customName = val;
          }}
          employees={mockTestEmployees}
        />
      );

      const input = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      fireEvent.change(input, { target: { value: 'Tamu Pembina Eksternal' } });
      customName = 'Tamu Pembina Eksternal';

      rerender(
        <EmployeeAutofillInput
          id="unit-head-input"
          value={customName}
          onChange={() => {}}
          employees={mockTestEmployees}
        />
      );

      expect(screen.getByDisplayValue('Tamu Pembina Eksternal')).toBeInTheDocument();
      expect(
        screen.getByText(/Nama dimasukkan secara manual \(tidak terhubung ke master data pegawai\)/i)
      ).toBeInTheDocument();
    });
  });

  describe('2. Integrasi UnitFormModal', () => {
    const mockDivisions = organizationService.getDivisions('ikhwan');

    it('menampilkan kolom Kepala Unit / Koordinator dengan label Autofill data pegawai', () => {
      render(
        <UnitFormModal
          isOpen={true}
          onClose={() => {}}
          onSuccess={() => {}}
          divisions={mockDivisions}
          employees={mockTestEmployees}
        />
      );

      expect(screen.getByText('Kepala Unit / Koordinator')).toBeInTheDocument();
      expect(screen.getByText(/Autofill data pegawai/i)).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi')).toBeInTheDocument();
    });

    it('berhasil menyimpan unit baru dengan kepala unit yang dipilih dari data pegawai', async () => {
      let savedUnit: any = null;
      render(
        <UnitFormModal
          isOpen={true}
          onClose={() => {}}
          onSuccess={(unit) => {
            savedUnit = unit;
          }}
          divisions={mockDivisions}
          initialDivisionId="div-1"
          employees={mockTestEmployees}
        />
      );

      // Pilih unit kustom
      const unitSelect = document.getElementById('unit-name-select') as HTMLSelectElement;
      fireEvent.change(unitSelect, { target: { value: '__custom__' } });

      const nameInput = document.getElementById('unit-name-input') as HTMLInputElement;
      fireEvent.change(nameInput, { target: { value: 'Unit Multimedia & IT' } });

      const codeInput = document.getElementById('unit-code-input') as HTMLInputElement;
      fireEvent.change(codeInput, { target: { value: 'IT_MEDIA' } });

      // Isi kepala unit melalui autofill
      const headInput = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      fireEvent.focus(headInput);

      // Pilih Ustadz Ahmad Fauzi
      const suggestion = screen.getByTestId('unit-head-suggestion-emp-101');
      fireEvent.click(suggestion);

      // Submit modal
      const submitBtn = screen.getByRole('button', { name: /Tambahkan Unit/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(savedUnit).not.toBeNull();
        expect(savedUnit.name).toBe('Unit Multimedia & IT');
        expect(savedUnit.code).toBe('IT_MEDIA');
        expect(savedUnit.headName).toBe('Ustadz Ahmad Fauzi, Lc.');
      });
    });

    it('memuat data kepala unit yang sudah ada saat mode edit dan menampilkan badge terverifikasi', () => {
      const unitToEdit = {
        divisionId: 'div-1',
        unit: {
          id: 'u-edit-1',
          name: 'Unit Pengasuhan Santri',
          code: 'PND_SANTRI',
          headName: 'Ustadz Ahmad Fauzi, Lc.',
          employeeCount: 4,
          description: 'Pengasuhan santri mukim',
        },
      };

      render(
        <UnitFormModal
          isOpen={true}
          onClose={() => {}}
          onSuccess={() => {}}
          divisions={mockDivisions}
          unitToEdit={unitToEdit}
          employees={mockTestEmployees}
        />
      );

      const headInput = screen.getByPlaceholderText('Contoh: Ustadz Ahmad Fauzi');
      expect(headInput).toHaveValue('Ustadz Ahmad Fauzi, Lc.');

      // Badge verified appears because name matches mock employee
      const badge = screen.getByTestId('selected-unit-head-badge');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('TYB-IKH-200101');
    });
  });

  describe('3. Integrasi Halaman AdminOrganizationPage', () => {
    it('dapat membuka modal Tambah Unit dan menggunakan fitur autofill Kepala Unit', async () => {
      render(
        <MemoryRouter>
          <AdminOrganizationPage />
        </MemoryRouter>
      );

      // Klik tombol Tambah Unit pada divisi pertama
      const addUnitButtons = screen.getAllByTitle(/Tambah unit ke/i);
      expect(addUnitButtons.length).toBeGreaterThan(0);
      fireEvent.click(addUnitButtons[0]);

      // Modal terbuka
      expect(screen.getByText('Tambah Unit / Departemen Baru')).toBeInTheDocument();
      expect(screen.getByText(/Autofill data pegawai/i)).toBeInTheDocument();

      // Klik chevron untuk membuka dropdown saran autofill
      const toggleDropdownBtn = screen.getByTestId('btn-toggle-unit-head-dropdown');
      fireEvent.click(toggleDropdownBtn);

      const dropdown = screen.getByTestId('unit-head-autofill-dropdown');
      expect(dropdown).toBeInTheDocument();
      expect(screen.getByText(/Master Pegawai/i)).toBeInTheDocument();
    });
  });
});
