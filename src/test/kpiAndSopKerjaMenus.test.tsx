import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';
import { EmployeeKpiPage } from '../pages/employee/EmployeeKpiPage';
import { AdminKpiPage } from '../pages/admin/AdminKpiPage';
import { SopKerjaPage } from '../pages/shared/SopKerjaPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { INITIAL_KPI_RECORDS, calculateKpiScore, KPI_STORAGE_KEY } from '../services/kpiService';
import { INITIAL_WORK_SOPS, SOP_STORAGE_KEY } from '../services/sopService';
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

describe('Fitur Menu KPI & SOP Kerja (Navigasi, Hak Akses, & Transparansi)', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify(INITIAL_KPI_RECORDS));
    localStorage.setItem(SOP_STORAGE_KEY, JSON.stringify(INITIAL_WORK_SOPS));

    act(() => {
      useUIStore.setState({ locale: 'id', activeViewMode: 'employee' });
    });
  });

  describe('1. Navigasi Menu KPI & SOP Kerja', () => {
    it('menampilkan menu "KPI Saya" dan "SOP Kerja" pada desktop sidebar EmployeeShell', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1200,
      });
      window.dispatchEvent(new Event('resize'));

      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-002',
          full_name: 'Ustadz Zulkifli Harahap, Lc.',
          email: 'zulkifli@tibyan.sch.id',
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

      const desktopSidebar = screen.getByTestId('employee-sidebar');
      expect(desktopSidebar).toBeInTheDocument();
      expect(screen.getByText('KPI Saya')).toBeInTheDocument();
      expect(screen.getByText('SOP Kerja')).toBeInTheDocument();
    });

    it('menampilkan menu "KPI Pegawai" dan "SOP Kerja" pada sidebar AdminSidebar untuk Admin HR', () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-admin-1',
          full_name: 'Admin HR Ikhwan',
          email: 'hr.ikhwan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-admin-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: adminHrRoles,
        assignedRoles: adminHrRoles,
        activeRoleCode: 'admin_hr',
        shellKind: 'admin',
      });

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
        </MemoryRouter>
      );

      expect(screen.getByText('KPI Pegawai')).toBeInTheDocument();
      expect(screen.getByText('SOP Kerja')).toBeInTheDocument();
    });

    it('menampilkan menu KPI dan SOP Kerja di halaman menu mobile EmployeeMenuPage', () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-002',
          full_name: 'Ustadz Zulkifli Harahap, Lc.',
          email: 'zulkifli@tibyan.sch.id',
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

      const secondaryList = screen.getByTestId('menu-secondary-list');
      expect(secondaryList).toBeInTheDocument();
      expect(screen.getByText('KPI Pegawai')).toBeInTheDocument();
      expect(screen.getByText('SOP Kerja')).toBeInTheDocument();
      expect(
        screen.queryByText(/Direktori standar prosedur kerja resmi seluruh pegawai pesantren/i)
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Indikator kinerja mandiri & bobot nilai/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Informasi resmi yayasan & agenda internal/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Tema, bahasa, waktu sholat & notifikasi/i)).not.toBeInTheDocument();
      // Teks keterangan pada 4 tile utama di atas tetap utuh
      expect(screen.getByText(/Izin keluar kantor & dispensasi absensi/i)).toBeInTheDocument();
    });
  });

  describe('2. Hak Akses & Privasi Menu KPI (/kpi)', () => {
    it('pegawai HANYA dapat melihat KPI miliknya sendiri di EmployeeKpiPage', async () => {
      // Ustadz Zulkifli Harahap (emp-ikh-002) login
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-002',
          full_name: 'Ustadz Zulkifli Harahap, Lc.',
          email: 'zulkifli@tibyan.sch.id',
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
          <EmployeeKpiPage />
        </MemoryRouter>
      );

      // Harus menampilkan data KPI Zulkifli
      expect(await screen.findByText('95.8')).toBeInTheDocument();
      expect(screen.getByText('Rapor Capaian KPI Mandiri')).toBeInTheDocument();
      expect(screen.getByText(/Tingkat Kehadiran Shalat Subuh Berjamaah/i)).toBeInTheDocument();

      // TIDAK BOLEH menampilkan data KPI pegawai lain (Ahmad Fauzan Syafiq / Nurul Hidayah)
      expect(screen.queryByText('Ahmad Fauzan Syafiq')).not.toBeInTheDocument();
      expect(screen.queryByText('Nurul Hidayah')).not.toBeInTheDocument();
      expect(screen.queryByText('89.9')).not.toBeInTheDocument();
    });

    it('Admin HR dapat melihat seluruh data KPI pegawai di AdminKpiPage dan memiliki tombol tetapkan baru', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-admin-1',
          full_name: 'Admin HR Ikhwan',
          email: 'hr.ikhwan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-admin-1',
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
          <AdminKpiPage />
        </MemoryRouter>
      );

      // Admin HR dapat melihat semua data KPI
      expect(await screen.findByText('Ustadz Zulkifli Harahap, Lc.')).toBeInTheDocument();
      expect(screen.getByText('Ahmad Fauzan Syafiq')).toBeInTheDocument();
      expect(screen.getByText('Tetapkan KPI Baru')).toBeInTheDocument();
    });
  });

  describe('3. Hak Akses Transparan Menu SOP Kerja (/sop)', () => {
    it('seluruh pegawai dapat melihat SEMUA SOP Kerja di SopKerjaPage secara transparan', async () => {
      // Login sebagai pegawai biasa
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-ikh-002',
          full_name: 'Ustadz Zulkifli Harahap, Lc.',
          email: 'zulkifli@tibyan.sch.id',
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
          <SopKerjaPage />
        </MemoryRouter>
      );

      // Seluruh SOP dapat dilihat oleh pegawai
      expect(await screen.findByText(/Standar Operasional Halaqah Tahfidz & Mutabaah/i)).toBeInTheDocument();
      expect(screen.getByText(/SOP Kepengasuhan, Shalat Berjamaah, dan Ronda Malam Asrama/i)).toBeInTheDocument();
      expect(screen.getByText(/SOP Presensi Mesin Solution P208/i)).toBeInTheDocument();
      expect(screen.getByText(/SOP Perawatan Berkala Fasilitas, Kelistrikan/i)).toBeInTheDocument();
      expect(screen.getByText(/SOP Kunjungan Orang Tua & Wali Santriwati Kampus Akhwat/i)).toBeInTheDocument();

      // Namun pegawai TIDAK memiliki tombol "Terbitkan SOP Baru"
      expect(screen.queryByText('Terbitkan SOP Baru')).not.toBeInTheDocument();
    });

    it('Admin HR memiliki akses kelola penuh (tombol "Terbitkan SOP Baru" dan Edit/Hapus)', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-admin-1',
          full_name: 'Admin HR Ikhwan',
          email: 'hr.ikhwan@tibyan.sch.id',
          status: 'active',
          institution_id: '11111111-1111-1111-1111-111111111111',
          auth_user_id: 'auth-admin-1',
          preferred_language: 'id',
          preferred_theme: 'light',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        roles: adminHrRoles,
        assignedRoles: adminHrRoles,
        activeRoleCode: 'admin_hr',
      });

      const { container } = render(
        <MemoryRouter>
          <SopKerjaPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('Terbitkan SOP Baru')).toBeInTheDocument();
      // Header SOP bersih tanpa gradiasi .nx-wash-gold dan tanpa kotak icon
      expect(container.querySelector('.nx-wash-gold')).toBeNull();
      const sopHeading = screen.getByRole('heading', { level: 1, name: /Standar Operasional Prosedur/i });
      expect(sopHeading.parentElement?.querySelector('svg')).toBeNull();
    });
  });

  describe('4. Engine Perhitungan Skor KPI', () => {
    it('menghitung skor KPI tertimbang dan predikat dengan benar', () => {
      const sampleIndicators = [
        {
          id: '1',
          title: 'Indikator 1',
          category: 'pengajaran_tahfidz' as const,
          target_value: 100,
          unit: '%',
          weight: 50,
          actual_value: 90,
          score: 0,
        },
        {
          id: '2',
          title: 'Indikator 2',
          category: 'kedisiplinan_presensi' as const,
          target_value: 100,
          unit: '%',
          weight: 50,
          actual_value: 80,
          score: 0,
        },
      ];

      const res = calculateKpiScore(sampleIndicators);
      // (90 * 0.5) + (80 * 0.5) = 45 + 40 = 85
      expect(res.totalScore).toBe(85);
      expect(res.grade).toBe('B');
      expect(res.indicatorsWithScores[0].score).toBe(90);
      expect(res.indicatorsWithScores[1].score).toBe(80);
    });
  });
});
