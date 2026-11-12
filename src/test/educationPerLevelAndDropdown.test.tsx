// src/test/educationPerLevelAndDropdown.test.tsx
// Comprehensive test suite for Per-Jenjang Education History, Dropdown Visibility, and Removal of "Lc." from S1

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { EmployeeProfilePage } from '../pages/employee/EmployeeProfilePage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { saveStoredEmployees, getStoredEmployees } from '../modules/employees/initialEmployees';
import type { Employee, EducationRecord } from '../types/employee';

vi.mock('../modules/employees/employeeService', () => ({
  employeeService: {
    createEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-created' }),
    updateEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-updated' }),
  },
}));

describe('Riwayat Pendidikan Per-Jenjang & Dropdown Jenjang Pendidikan Terakhir', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      isAuthenticated: true,
      roles: [
        {
          id: 'role-pegawai',
          profile_id: 'prof-suhendri',
          role_id: 'r-pegawai',
          role_code: 'pegawai',
          role_name: 'Pegawai',
          scope_type: 'institution',
          institution_id: '11111111-1111-1111-1111-111111111111',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      shellKind: 'employee',
      profile: {
        id: 'prof-suhendri',
        auth_user_id: 'auth-suhendri',
        full_name: 'SUHENDRI, S.Pd.I., M.Sos.',
        email: 'suhendri@attibyan.sch.id',
        employee_id: 'emp-ikhwan-suhendri',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    });
  });

  describe('1. Verifikasi Penghapusan Gelar "Lc." dari Strata 1 (S1) pada Dropdown', () => {
    it('memastikan dropdown Jenjang Pendidikan Terakhir TIDAK lagi memuat "Lc." pada opsi S1', () => {
      render(
        <EmployeeFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Pindah ke Tab 5: Riwayat Pendidikan
      const tab5 = screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i });
      fireEvent.click(tab5);

      // Buka dropdown Jenjang Pendidikan Terakhir
      const dropdownTrigger = screen.getByRole('combobox', { name: /Jenjang Pendidikan Terakhir/i });
      expect(dropdownTrigger).toBeInTheDocument();
      fireEvent.click(dropdownTrigger);

      // Dapatkan semua opsi dari listbox
      const listbox = screen.getByRole('listbox');
      expect(listbox).toBeInTheDocument();

      // Cari elemen opsi S1
      const optionS1 = within(listbox).getByText(/S1 \(Sarjana\)/i);
      expect(optionS1).toBeInTheDocument();

      // Pastikan label S1 TIDAK mengandung teks "Lc."
      expect(optionS1.textContent).not.toContain('Lc.');
      expect(optionS1.textContent).toBe('S1 (Sarjana)');
    });
  });

  describe('2. Verifikasi Visibilitas dan Visualisasi Dropdown Jenjang Pendidikan Terakhir', () => {
    it('memastikan container dropdown memiliki fullWidth dan styling visual yang jelas tanpa clipping', () => {
      render(
        <EmployeeFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Pindah ke Tab 5
      fireEvent.click(screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i }));

      const dropdownTrigger = screen.getByRole('combobox', { name: /Jenjang Pendidikan Terakhir/i });
      // Trigger harus memiliki class w-full
      expect(dropdownTrigger.className).toContain('w-full');

      // Buka dropdown
      fireEvent.click(dropdownTrigger);

      const listbox = screen.getByRole('listbox');
      expect(listbox).toBeInTheDocument();

      // Listbox harus memiliki styling solid opaque --nx-surface, full width, border, dan nx shadow-menu
      expect(listbox.className).toContain('bg-[var(--nx-surface)]');
      expect(listbox.className).toContain('border');
      expect(listbox.className).toContain('shadow-[var(--nx-shadow-menu)]');
      expect(listbox.className).toContain('w-full');
    });

    it('memastikan dropdown pada setiap baris jenjang menggunakan NativeSelect (native app based) dan bukan select bawaan chrome', () => {
      render(
        <EmployeeFormModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      );

      // Pindah ke Tab 5
      fireEvent.click(screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i }));

      // Klik Tambah Jenjang
      fireEvent.click(screen.getByRole('button', { name: /Tambah Jenjang/i }));

      // Pastikan ada combobox untuk Jenjang Pendidikan 1
      const perJenjangCombobox = screen.getByRole('combobox', { name: /Jenjang Pendidikan 1/i });
      expect(perJenjangCombobox).toBeInTheDocument();

      // Buka dropdown
      fireEvent.click(perJenjangCombobox);

      // Pastikan menu listbox custom terbuka dengan styling native-app
      const listbox = screen.getByRole('listbox');
      expect(listbox).toBeInTheDocument();
      expect(listbox.className).toContain('bg-[var(--nx-surface)]');
      expect(listbox.className).toContain('shadow-[var(--nx-shadow-menu)]');

      // Pilih opsi Pondok Pesantren
      const optionPesantren = within(listbox).getByText(/Pondok Pesantren \(Kulliyatul Mu'allimin\)/i);
      fireEvent.click(optionPesantren);

      // Combobox sekarang menampilkan Pondok Pesantren
      expect(screen.getByRole('combobox', { name: /Jenjang Pendidikan 1/i })).toHaveTextContent(/Pondok Pesantren/i);
    });
  });

  describe('3. Verifikasi Riwayat Pendidikan Dibuat Per-Jenjang (Lengkap)', () => {
    it('memungkinkan pegawai menambahkan beberapa jenjang pendidikan (S1, SMA, Pesantren) secara berurutan dan lengkap', async () => {
      const handleSuccess = vi.fn();
      const handleClose = vi.fn();

      render(
        <EmployeeFormModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
        />
      );

      // Isi data wajib Tab 1
      fireEvent.change(screen.getByPlaceholderText('e.g. Ustadz Abdullah, S.Pd.I.'), {
        target: { value: 'SUHENDRI, S.Pd.I., M.Sos.' },
      });
      fireEvent.change(screen.getByPlaceholderText('320101XXXXXXXXXX'), {
        target: { value: '1271011505920001' },
      });

      // Pindah ke Tab 5
      fireEvent.click(screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i }));

      // Pastikan ada bagian "Riwayat Pendidikan Per-Jenjang (Lengkap)"
      expect(screen.getByText(/Riwayat Pendidikan Per-Jenjang \(Lengkap\)/i)).toBeInTheDocument();

      // Klik tombol "+ Tambah Jenjang"
      const addLevelBtn = screen.getByRole('button', { name: /Tambah Jenjang/i });
      fireEvent.click(addLevelBtn); // Menambahkan jenjang 1 (S1)

      // Tambahkan jenjang kedua
      fireEvent.click(addLevelBtn); // Menambahkan jenjang 2

      // Pastikan kontrol "Tandai Terakhir" dan radio button tidak ada (dihapus agar tidak membingungkan pegawai)
      expect(screen.queryByText(/Tandai Terakhir/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: /Tandai Terakhir/i })).not.toBeInTheDocument();
      expect(screen.queryByTitle(/Hapus jenjang ini/i)).not.toBeInTheDocument();

      // Ambil semua input lembaga
      const institutionInputs = screen.getAllByPlaceholderText(/UIN Sumatera Utara \/ Ponpes Gontor/i);
      expect(institutionInputs.length).toBe(2);

      // Isi jenjang 1: S1 UIN Sumatera Utara
      fireEvent.change(institutionInputs[0], { target: { value: 'UIN Sumatera Utara' } });
      const majorInputs = screen.getAllByPlaceholderText(/PAI \/ IPA \/ Hadits/i);
      fireEvent.change(majorInputs[0], { target: { value: 'Pendidikan Agama Islam' } });
      const gradInputs = screen.getAllByPlaceholderText('e.g. 2018');
      // note: gradInputs[0] is in Card 1, gradInputs[1] is in record 1, gradInputs[2] is in record 2
      const recordGradInputs = gradInputs.filter((inp) => inp.closest('.grid')?.className.includes('sm:grid-cols-12'));
      fireEvent.change(recordGradInputs[0], { target: { value: '2016' } });

      // Isi jenjang 2: SMA / Pondok Pesantren
      fireEvent.change(institutionInputs[1], { target: { value: 'Pondok Pesantren Modern Gontor' } });
      fireEvent.change(majorInputs[1], { target: { value: 'Kulliyatul Muallimin Al-Islamiyah' } });
      fireEvent.change(recordGradInputs[1], { target: { value: '2012' } });

      // Submit form
      const form = screen.getByRole('dialog').querySelector('form')!;
      fireEvent.submit(form);

      await waitFor(() => {
        expect(handleSuccess).toHaveBeenCalledTimes(1);
      });

      const savedEmployee: Employee = handleSuccess.mock.calls[0][0];

      // Verifikasi array education_records tersimpan lengkap
      expect(savedEmployee.education_records).toBeDefined();
      expect(savedEmployee.education_records!.length).toBe(2);

      expect(savedEmployee.education_records![0].institution_name).toBe('UIN Sumatera Utara');
      expect(savedEmployee.education_records![0].major).toBe('Pendidikan Agama Islam');
      expect(savedEmployee.education_records![0].graduation_year).toBe('2016');

      expect(savedEmployee.education_records![1].institution_name).toBe('Pondok Pesantren Modern Gontor');
      expect(savedEmployee.education_records![1].major).toBe('Kulliyatul Muallimin Al-Islamiyah');
      expect(savedEmployee.education_records![1].graduation_year).toBe('2012');

      // Verifikasi string summary juga terbentuk rapi
      expect(savedEmployee.education).toContain('UIN Sumatera Utara');
      expect(savedEmployee.education).toContain('Gontor');
    });

    it('menampilkan riwayat per-jenjang dengan badge level pada EmployeeProfilePage', async () => {
      // Siapkan pegawai mock dengan riwayat pendidikan per-jenjang
      const mockRecords: EducationRecord[] = [
        {
          id: 'edu-s1',
          level: 'S1',
          institution_name: 'Universitas Islam Negeri Sumatera Utara',
          major: 'Pendidikan Agama Islam',
          graduation_year: '2016',
          degree_title: 'S.Pd.I.',
          is_highest: true,
        },
        {
          id: 'edu-ponpes',
          level: 'Pondok Pesantren',
          institution_name: 'Pondok Pesantren Darussalam Gontor',
          major: 'KMI (Kulliyatul Muallimin)',
          graduation_year: '2012',
          is_highest: false,
        },
      ];

      // Update employee emp-001 di list master agar memenuhi syarat length >= 135
      const currentList = getStoredEmployees();
      const updatedList = currentList.map((emp) =>
        emp.id === 'emp-001'
          ? {
              ...emp,
              education:
                'S1 Pendidikan Agama Islam - Universitas Islam Negeri Sumatera Utara (2016); Pondok Pesantren Darussalam Gontor (2012)',
              education_records: mockRecords,
            }
          : emp
      );
      saveStoredEmployees(updatedList);

      // Set user yang sedang login adalah emp-001
      useAuthStore.setState({
        profile: {
          id: 'prof-suhendri',
          auth_user_id: 'auth-suhendri',
          full_name: 'SUHENDRI, S.Pd.I, M.Sos.',
          email: 'suhendri.s.pd.i.m.sos@tibyan.sch.id',
          employee_id: 'emp-001',
          institution_id: '11111111-1111-1111-1111-111111111111',
          status: 'active',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      });

      // 1. Render portal pegawai EmployeeProfilePage
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Verifikasi judul tab pendidikan atau badge jenjang muncul
      const pendidikanTab = screen.getByRole('tab', { name: /5\. Riwayat Pendidikan|Riwayat Pendidikan/i });
      fireEvent.click(pendidikanTab);

      // Pastikan kedua institusi muncul dalam tampilan per-jenjang
      expect(screen.getAllByText('Universitas Islam Negeri Sumatera Utara').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Pondok Pesantren Darussalam Gontor').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('2 Jenjang Tercatat')).toBeInTheDocument();
      expect(screen.getAllByText(/2016/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/2012/).length).toBeGreaterThanOrEqual(1);
    });
  });
});
