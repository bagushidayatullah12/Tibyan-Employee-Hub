import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { EmployeeProfilePage } from '../pages/employee/EmployeeProfilePage';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';

vi.mock('../modules/employees/employeeService', () => ({
  employeeService: {
    createEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-created' }),
    updateEmployee: vi.fn().mockResolvedValue({ id: 'emp-mock-updated' }),
  },
}));

describe('Employee Self-Service Data Pegawai & Edit Feature', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      isAuthenticated: true,
      roles: [
        {
          id: 'role-1',
          profile_id: 'prof-test',
          role_id: 'r-1',
          role_code: 'pegawai',
          role_name: 'Pegawai',
          scope_type: 'institution',
          institution_id: '11111111-1111-1111-1111-111111111111',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      shellKind: 'employee',
      profile: {
        id: 'prof-test',
        auth_user_id: 'auth-test',
        full_name: 'Ustadz Abdullah Halim, S.Ag.',
        email: 'abdullah.halim@tibyan.sch.id',
        employee_id: 'emp-ikhwan-001',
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

  describe('1. Navigation Menu Data Pegawai', () => {
    it('renders "Data Pegawai" in EmployeeShell navigation', () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      // Verify "Data Pegawai" link exists in desktop and/or mobile navigation
      const navLinks = screen.getAllByRole('link', { name: /Data Pegawai/i });
      expect(navLinks.length).toBeGreaterThan(0);
      expect(navLinks[0].getAttribute('href')).toBe('/employees');
    });
  });

  describe('2. EmployeeProfilePage Data Display & Structure', () => {
    it('displays the employee header, completeness indicator, and tabs', () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Title & Header
      expect(screen.getByRole('heading', { name: /Data Pegawai/i, level: 1 })).toBeInTheDocument();
      expect(screen.getByText(/Ustadz Abdullah Halim/i)).toBeInTheDocument();

      // Edit Button
      const editBtn = screen.getByRole('button', { name: /Edit Data Diri Pegawai/i });
      expect(editBtn).toBeInTheDocument();

      // Tab buttons
      expect(screen.getByRole('tab', { name: /Ringkasan/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Identitas Pokok/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Kepegawaian & SK/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Kontak & Domisili/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Keluarga & Bank/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Riwayat Pendidikan/i })).toBeInTheDocument();
    });

    it('displays detailed Excel & Super Admin fields across tabs', () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Switch to Identitas Pokok tab
      fireEvent.click(screen.getByRole('tab', { name: /Identitas Pokok/i }));
      expect(screen.getByText(/NIK \(16 Digit\)/i)).toBeInTheDocument();
      expect(screen.getByText(/NIP \/ NIPTY/i)).toBeInTheDocument();
      expect(screen.getByText(/Tempat Lahir/i)).toBeInTheDocument();

      // Switch to Kepegawaian & SK tab
      fireEvent.click(screen.getByRole('tab', { name: /Kepegawaian & SK/i }));
      expect(screen.getByText(/Status Personel/i)).toBeInTheDocument();
      expect(screen.getByText(/Nomor SK Pengangkatan/i)).toBeInTheDocument();

      // Switch to Kontak & Domisili tab
      fireEvent.click(screen.getByRole('tab', { name: /Kontak & Domisili/i }));
      expect(screen.getAllByText(/Kontak Darurat/i).length).toBeGreaterThan(0);

      // Switch to Keluarga & Bank tab
      fireEvent.click(screen.getByRole('tab', { name: /Keluarga & Bank/i }));
      expect(screen.getByText(/Pasangan \(Suami \/ Istri\)/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Rekening Bank Penggajian/i).length).toBeGreaterThan(0);

      // Switch to Riwayat Pendidikan tab
      fireEvent.click(screen.getByRole('tab', { name: /Riwayat Pendidikan/i }));
      expect(screen.getAllByText(/Riwayat Pendidikan/i).length).toBeGreaterThan(0);
    });
  });

  describe('3. Employee Self-Service Edit Functionality', () => {
    it('opens the edit modal when "Edit Data Diri Pegawai" is clicked', () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      const editBtn = screen.getByRole('button', { name: /Edit Data Diri Pegawai/i });
      fireEvent.click(editBtn);

      // Modal dialog should be open
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/Perbarui Data Diri Pegawai/i)).toBeInTheDocument();
    });

    it('allows updating fields and saving changes locally', async () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Open Edit Modal
      fireEvent.click(screen.getByRole('button', { name: /Edit Data Diri Pegawai/i }));

      // Find form input inside modal
      const modal = screen.getByRole('dialog');
      expect(modal).toBeInTheDocument();

      // Switch to Kontak tab inside modal
      const kontakTab = within(modal).getByRole('tab', { name: /Kontak & Domisili/i });
      fireEvent.click(kontakTab);

      // Edit WhatsApp
      const waInput = within(modal).getByLabelText(/Nomor WhatsApp/i);
      fireEvent.change(waInput, { target: { value: '081234567890' } });

      // Save form
      const saveBtn = within(modal).getByRole('button', { name: /Simpan Perubahan/i });
      fireEvent.click(saveBtn);

      // Modal closes and success banner appears
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      expect(screen.getByText(/Alhamdulillah! Data diri Anda telah berhasil diperbarui/i)).toBeInTheDocument();
    });

    it('allows updating Riwayat Pendidikan and seeing the result in portal pegawai and admin HR/super admin', async () => {
      render(
        <MemoryRouter initialEntries={['/employees']}>
          <EmployeeProfilePage />
        </MemoryRouter>
      );

      // Open Edit Modal
      fireEvent.click(screen.getByRole('button', { name: /Edit Data Diri Pegawai/i }));

      const modal = screen.getByRole('dialog');
      expect(modal).toBeInTheDocument();

      // Verify Tab 5: Riwayat Pendidikan exists and switch to it
      const tab5 = within(modal).getByRole('tab', { name: /5\. Riwayat Pendidikan/i });
      expect(tab5).toBeInTheDocument();
      fireEvent.click(tab5);

      // Find Riwayat Pendidikan input in modal Tab 5
      const educationInput = within(modal).getByPlaceholderText(/S1 Pendidikan Agama Islam/i);
      expect(educationInput).toBeInTheDocument();
      fireEvent.change(educationInput, {
        target: { value: 'S1 Pendidikan Bahasa Arab (Al Azhar) & S2 Manajemen' },
      });

      // Save form
      const saveBtn = within(modal).getByRole('button', { name: /Simpan Perubahan/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // 1. Verify updated value in portal pegawai
      expect(
        screen.getByText(/S1 Pendidikan Bahasa Arab \(Al Azhar\) & S2 Manajemen/i)
      ).toBeInTheDocument();

      // 2. Verify that in Super Admin & Admin HR portal, this updated Riwayat Pendidikan is visible
      render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      expect(
        screen.getAllByText(/S1 Pendidikan Bahasa Arab \(Al Azhar\) & S2 Manajemen/i).length
      ).toBeGreaterThan(0);
    });
  });
});
