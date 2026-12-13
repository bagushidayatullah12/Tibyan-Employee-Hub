import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeDisciplinaryPage } from '../pages/employee/EmployeeDisciplinaryPage';
import { AdminDisciplinaryPage } from '../pages/admin/AdminDisciplinaryPage';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';
import { EmployeeHomePage } from '../pages/employee/EmployeeHomePage';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { DisciplinaryFormModal } from '../components/disciplinary/DisciplinaryFormModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { INITIAL_DISCIPLINARY_RECORDS } from '../services/disciplinaryService';
import { calculatePemutihanDate, getPemutihanDetails } from '../utils/pemutihanUtils';
import type { RoleAssignment } from '../types/auth';

const employeeRoles: RoleAssignment[] = [
  {
    id: 'role-pegawai-1',
    profile_id: 'prof-pegawai-1',
    role_id: 'r-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    scope_type: 'unit',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'role-admin-hr-1',
    profile_id: 'prof-admin-hr-1',
    role_id: 'r-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Fitur Data Pelanggaran Portal Pegawai & Pemutihan SP 1 & SP 2 (6 Bulan)', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('tibyan_disciplinary_records', JSON.stringify(INITIAL_DISCIPLINARY_RECORDS));

    act(() => {
      useUIStore.setState({ locale: 'id', activeViewMode: 'employee' });
    });
  });

  describe('1. Menu Navigasi Portal Pegawai', () => {
    it('menampilkan menu "Catatan Disiplin & SP" pada halaman menu pegawai (EmployeeMenuPage)', () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      // Pastikan menu Catatan Disiplin & SP ada di daftar menu tanpa teks keterangan kecil di bawahnya
      const disciplinaryMenu = screen.getByText('Catatan Disiplin & SP');
      expect(disciplinaryMenu).toBeInTheDocument();
      expect(
        screen.queryByText(/Riwayat teguran, surat peringatan \(SP\), dan sisa waktu pemutihan 6 bulan/i)
      ).not.toBeInTheDocument();
      expect(screen.getByText('Disiplin & Pemutihan')).toBeInTheDocument();
    });

    it('mendukung lokalisasi Bahasa Arab pada menu data pelanggaran di EmployeeMenuPage', () => {
      act(() => {
        useUIStore.setState({ locale: 'ar' });
      });

      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'ar',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      expect(screen.getByText('سجل المخالفات والتأديب')).toBeInTheDocument();
      expect(screen.getAllByText(/فترة التبييض/i).length).toBeGreaterThan(0);
    });

    it('menampilkan menu "Data Pelanggaran" pada desktop sidebar EmployeeShell', () => {
      // Set desktop view
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1200,
      });
      window.dispatchEvent(new Event('resize'));

      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
        shellKind: 'employee',
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      // Pastikan sidebar desktop memuat menu "Data Pelanggaran"
      const desktopSidebar = screen.getByTestId('employee-sidebar');
      expect(desktopSidebar).toBeInTheDocument();
      expect(screen.getByText('Data Pelanggaran')).toBeInTheDocument();
    });

    it('menampilkan kartu "Data Pelanggaran" dan banner peringatan pemutihan 6 bulan di EmployeeHomePage', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeHomePage />
        </MemoryRouter>
      );

      // Kartu Data Pelanggaran ada di dashboard beranda
      expect(await screen.findByText('Data Pelanggaran')).toBeInTheDocument();
      // Banner peringatan pemutihan 6 bulan tertampilkan
      expect(await screen.findByText(/Masa Pemutihan Otomatis 6 Bulan/i)).toBeInTheDocument();
      expect(screen.getByText(/Kelalaian Pemeriksaan Kelistrikan Gedung Asrama/i)).toBeInTheDocument();
      expect(screen.getByText(/SP 1 Aktif/i)).toBeInTheDocument();
    });
  });

  describe('2. Halaman Riwayat Pelanggaran Pegawai (EmployeeDisciplinaryPage)', () => {
    it('menampilkan riwayat pelanggaran SP 1 dan banner peringatan pemutihan 6 bulan untuk pegawai terkait', async () => {
      // emp-ikh-003 memiliki SP 1 (Kelalaian Pemeriksaan Kelistrikan Gedung Asrama)
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeDisciplinaryPage />
        </MemoryRouter>
      );

      // Header dan judul halaman
      expect(await screen.findByText('Catatan Disiplin & SP')).toBeInTheDocument();

      // Judul pelanggaran SP 1
      expect(screen.getAllByText('Kelalaian Pemeriksaan Kelistrikan Gedung Asrama').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Surat Peringatan I \(SP 1\)/i).length).toBeGreaterThan(0);

      // Banner peringatan pemutihan 6 bulan harus muncul karena ada SP aktif
      expect(screen.getByText(/Anda Memiliki Surat Peringatan \(Masa Pemutihan 6 Bulan\)/i)).toBeInTheDocument();
      expect(screen.getByText('1 SP Aktif')).toBeInTheDocument();

      // Verifikasi perhitungan sisa waktu pemutihan pada kartu SP
      expect(screen.getByText(/Masa Pemutihan \(6 Bulan\):/i)).toBeInTheDocument();
      expect(screen.getAllByText('2026-09-28').length).toBeGreaterThan(0);
      expect(screen.getAllByText('2027-03-28').length).toBeGreaterThan(0); // 6 bulan setelah 2026-09-28
      expect(screen.getByText(/Sisa Waktu Pemutihan:/i)).toBeInTheDocument();
    });

    it('menampilkan rincian lengkap dalam modal detail ketika tombol "Lihat Detail" diklik', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-003',
          full_name: 'Ahmad Fauzan Syafiq',
          email: 'fauzan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeDisciplinaryPage />
        </MemoryRouter>
      );

      const detailBtn = await screen.findByRole('button', { name: /Lihat Detail/i });
      fireEvent.click(detailBtn);

      // Modal terbuka
      expect(await screen.findByText('Rincian Catatan Kedisiplinan')).toBeInTheDocument();
      expect(screen.getByText(/Rincian Pemutihan SP \(6 Bulan\):/i)).toBeInTheDocument();
      expect(screen.getByText(/Target Tanggal Pemutihan/i)).toBeInTheDocument();
      expect(screen.getByText(/Wajib menyerahkan laporan harian checklist sarpras/i)).toBeInTheDocument();

      // Tutup modal
      const closeBtn = screen.getByRole('button', { name: /Tutup/i });
      fireEvent.click(closeBtn);
      expect(screen.queryByText('Rincian Catatan Kedisiplinan')).not.toBeInTheDocument();
    });

    it('menampilkan empty state apresiatif yang bersih ketika pegawai tidak memiliki catatan pelanggaran', async () => {
      // Pegawai tanpa pelanggaran
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-clean',
          employee_id: 'emp-clean-999',
          full_name: 'Ustadz Bersih Tanpa Sanksi',
          email: 'bersih@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-clean',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: employeeRoles,
        assignedRoles: employeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeDisciplinaryPage />
        </MemoryRouter>
      );

      // Empty state islami yang menyejukkan
      expect(await screen.findByText('Alhamdulillah, Catatan Kedisiplinan Anda Bersih')).toBeInTheDocument();
      expect(screen.getByText(/Pertahankan integritas, kedisiplinan amanah tugas, dan akhlak mulia/i)).toBeInTheDocument();
      expect(screen.getByText('Status: Teladan & Tertib')).toBeInTheDocument();
      expect(screen.queryByText(/Anda Memiliki Surat Peringatan/i)).not.toBeInTheDocument();
    });
  });

  describe('3. Portal Admin HR (AdminDisciplinaryPage) & Modal Input', () => {
    it('Admin HR dapat melihat sisa waktu pemutihan SP 1 & SP 2 pada tabel catatan disiplin', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-hr-1',
          employee_id: 'emp-hr-1',
          full_name: 'Fattah Alisyahputra, S.Pd.',
          email: 'fattah@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-user-hr',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: adminHrRoles,
        assignedRoles: adminHrRoles,
        activeRoleCode: 'admin_hr',
      });

      render(
        <MemoryRouter>
          <AdminDisciplinaryPage />
        </MemoryRouter>
      );

      // Header kolom tabel
      expect(await screen.findByText('Perkara Pelanggaran')).toBeInTheDocument();

      // Pegawai dengan SP 1 (Ahmad Fauzan Syafiq) & SP 2 (Dodi Supriatna)
      expect(await screen.findByText('Ahmad Fauzan Syafiq')).toBeInTheDocument();
      expect(screen.getByText('Dodi Supriatna')).toBeInTheDocument();

      // Tanggal pemutihan 6 bulan harus tercantum
      expect(screen.getByText('s.d. 2027-03-28')).toBeInTheDocument();
      expect(screen.getByText('s.d. 2027-02-10')).toBeInTheDocument();
    });

    it('DisciplinaryFormModal secara otomatis menyetel masa berlaku 6 bulan dan menampilkan banner pemutihan saat memilih SP 1 atau SP 2', async () => {
      const handleClose = () => {};
      const handleSuccess = () => {};

      render(
        <DisciplinaryFormModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
        />
      );

      // Buka dropdown tingkat sanksi dan pilih SP 1
      const severityTrigger = screen.getByTestId('select-severity');
      fireEvent.click(severityTrigger);

      const sp1Option = await screen.findByRole('option', { name: /Surat Peringatan I \(SP 1\)/i });
      fireEvent.click(sp1Option);

      // Banner ketentuan pemutihan 6 bulan harus muncul
      expect(await screen.findByText(/Ketentuan Pemutihan SP Yayasan \(6 Bulan\):/i)).toBeInTheDocument();
      expect(screen.getByText(/Surat Peringatan \(SP 1\) memiliki masa pemutihan resmi selama 6 bulan/i)).toBeInTheDocument();
    });
  });

  describe('4. Utilitas & Ketentuan Pemutihan (pemutihanUtils)', () => {
    it('menghitung tanggal pemutihan 6 bulan dengan benar untuk SP 1 dan SP 2', () => {
      expect(calculatePemutihanDate('2026-09-28')).toBe('2027-03-28');
      expect(calculatePemutihanDate('2026-08-10')).toBe('2027-02-10');
      expect(calculatePemutihanDate('2026-11-01')).toBe('2027-05-01');
    });

    it('menghitung sisa hari dan status pemutihan berdasarkan tanggal acuan', () => {
      const record = {
        severity: 'sp_1' as const,
        valid_from: '2026-09-28',
        valid_until: '2027-03-28',
        violation_date: '2026-09-28',
        status: 'active' as const,
      };

      // 8 November 2026
      const refDate = new Date('2026-11-08T00:00:00Z');
      const details = getPemutihanDetails(record, refDate);

      expect(details.isExpunged).toBe(false);
      expect(details.daysRemaining).toBe(140);
      expect(details.countdownTextId).toBe('4 bulan 20 hari lagi');

      // Setelah tanggal 28 Maret 2027
      const futureDate = new Date('2027-03-29T00:00:00Z');
      const futureDetails = getPemutihanDetails(record, futureDate);
      expect(futureDetails.isExpunged).toBe(true);
      expect(futureDetails.countdownTextId).toBe('Telah Diputihkan (Masa SP 6 Bulan Selesai)');
      expect(futureDetails.statusBadge.labelId).toBe('Telah Diputihkan');
    });
  });
});
