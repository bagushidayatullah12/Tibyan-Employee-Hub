import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { within } from '@testing-library/dom';
import { MemoryRouter } from 'react-router-dom';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import { leaveService } from '../modules/leave/leaveService';
import type { RoleAssignment } from '../types/auth';

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'role-hr-1',
    profile_id: 'prof-hr-1',
    role_id: 'r-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Menu Cuti - Side-Scroll Component & Dark Green Accent Table Header', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      useNativeModalStore.getState().closeModal();
      useUIStore.setState({ locale: 'id' });
    });

    useAuthStore.setState({
      profile: {
        id: 'prof-hr-1',
        employee_id: 'emp-hr-01',
        full_name: 'Fattah Alisyahputra, S.Pd.',
        email: 'fattah@tibyan.sch.id',
        status: 'active',
        institution_id: '11111111-1111-1111-1111-111111111111',
        auth_user_id: 'auth-hr-1',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: adminHrRoles,
      assignedRoles: adminHrRoles,
      activeRoleCode: 'admin_hr',
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });
  });

  describe('1. Tabel Override Jatah Cuti Pegawai (Tab employee_overrides)', () => {
    it('menampilkan komponen Side-Scroll Atas dengan kontrol lengkap pada tabel override', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      // Beralih ke tab Override Pegawai
      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      fireEvent.click(overrideTab);

      // Pastikan side-scroll bar atas muncul
      const topSliderBar = await screen.findByTestId('leave-override-table-slider-bar-top');
      expect(topSliderBar).toBeInTheDocument();
      const topScope = within(topSliderBar);
      expect(topScope.getByText(/Side-Scroll Atas:/i)).toBeInTheDocument();
      expect(topScope.getByText(/Sisi Kiri \(Awal: No & Nama\)/i)).toBeInTheDocument();

      // Kontrol slider: range input, jump to start, jump to end
      const rangeInput = topScope.getByLabelText('Slider posisi kolom tabel top');
      expect(rangeInput).toBeInTheDocument();
      expect(rangeInput).toHaveValue('0');

      const jumpToStartBtn = topScope.getByRole('button', { name: 'Geser ke Awal' });
      expect(jumpToStartBtn).toBeInTheDocument();

      const jumpToEndBtn = topScope.getByRole('button', { name: 'Geser ke Ujung Kanan' });
      expect(jumpToEndBtn).toBeInTheDocument();
    });

    it('merespons pergeseran slider dan tombol aksi ujung kanan / kiri', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      fireEvent.click(overrideTab);

      const topSliderBar = await screen.findByTestId('leave-override-table-slider-bar-top');
      const topScope = within(topSliderBar);
      const rangeInput = topScope.getByLabelText('Slider posisi kolom tabel top');
      fireEvent.change(rangeInput, { target: { value: '60' } });

      expect(rangeInput).toHaveValue('60');
      expect(topScope.getByText(/Tergeser 60%/i)).toBeInTheDocument();

      // Geser ke 100% (Ujung Kanan)
      fireEvent.change(rangeInput, { target: { value: '100' } });
      expect(topScope.getByText(/Ujung Kanan \(Status & Aksi Terlihat\)/i)).toBeInTheDocument();

      // Klik Geser ke Awal
      const jumpToStartBtn = topScope.getByRole('button', { name: 'Geser ke Awal' });
      fireEvent.click(jumpToStartBtn);
    });

    it('menerapkan aksen warna hijau gelap (emerald) dan teks putih kontras tinggi pada header table override', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      fireEvent.click(overrideTab);

      // Cari header kolom di tabel override
      const colPegawai = await screen.findByRole('columnheader', { name: /Pegawai/i });
      const colCabang = screen.getByRole('columnheader', { name: /Cabang & Unit/i });
      const colJatah = screen.getByRole('columnheader', { name: /Jatah Tahunan/i });
      const colDiambil = screen.getByRole('columnheader', { name: /Cuti Sudah Diambil/i });
      const colSisa = screen.getByRole('columnheader', { name: /Sisa Cuti Tersedia/i });
      const colCatatan = screen.getByRole('columnheader', { name: /Catatan \/ Alasan/i });
      const colAksi = screen.getByRole('columnheader', { name: /Aksi/i });

      // Verifikasi class aksen warna hijau gelap (#064e3b) dan teks putih
      expect(colPegawai.className).toContain('bg-[#064e3b]');
      expect(colPegawai.className).toContain('text-white');
      expect(colCabang.className).toContain('bg-[#064e3b]');
      expect(colJatah.className).toContain('bg-[#064e3b]');
      expect(colDiambil.className).toContain('bg-[#064e3b]');
      expect(colSisa.className).toContain('bg-[#064e3b]');
      expect(colCatatan.className).toContain('bg-[#064e3b]');
      expect(colAksi.className).toContain('bg-[#064e3b]');
    });
  });

  describe('2. Tabel Permohonan Cuti (Tab queue & all)', () => {
    it('menampilkan side-scroll dan aksen warna header pada tabel permohonan jika data tersedia', async () => {
      vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue([
        {
          id: 'req-1',
          employee_id: 'emp-target-1',
          institution_id: '11111111-1111-1111-1111-111111111111',
          leave_type_id: 'lt-1',
          start_date: '2026-11-10',
          end_date: '2026-11-12',
          duration_days: 3,
          reason: 'Keperluan keluarga di luar kota',
          status: 'submitted',
          is_retroactive: false,
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
          employee: {
            id: 'emp-target-1',
            employee_code: 'TYB-IKH-001',
            full_name: 'Ustadz Ahmad Al-Farisi',
          },
          leave_type: {
            id: 'lt-1',
            code: 'cuti_tahunan',
            name: 'Cuti Tahunan',
            default_quota: 12,
            requires_attachment: false,
            min_notice_days: 3,
            allows_retroactive: false,
            max_retroactive_days: 0,
            is_paid: true,
            active: true,
          },
        },
      ] as any);

      render(
        <MemoryRouter>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      // Verifikasi side-scroll pada antrean permohonan
      const topRequestsSlider = await screen.findByTestId('leave-requests-table-slider-bar-top');
      expect(topRequestsSlider).toBeInTheDocument();

      // Verifikasi header aksen hijau gelap pada tabel permohonan
      const colPegawai = screen.getByRole('columnheader', { name: /Pegawai/i });
      const colJenis = screen.getByRole('columnheader', { name: /Jenis & Alasan/i });
      const colDurasi = screen.getByRole('columnheader', { name: /Durasi & Tanggal/i });

      expect(colPegawai.className).toContain('bg-[#064e3b]');
      expect(colPegawai.className).toContain('text-white');
      expect(colJenis.className).toContain('bg-[#064e3b]');
      expect(colDurasi.className).toContain('bg-[#064e3b]');
    });
  });

  describe('3. Dukungan Lokalisasi Bahasa Arab', () => {
    it('menampilkan teks side-scroll dalam Bahasa Arab saat mode bahasa Arabic aktif', async () => {
      act(() => {
        useUIStore.setState({ locale: 'ar' });
      });

      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      fireEvent.click(overrideTab);

      const topSliderBar = await screen.findByTestId('leave-override-table-slider-bar-top');
      const topScope = within(topSliderBar);
      expect(topScope.getByText(/شريط التمرير الجانبي \(أعلى\):/i)).toBeInTheDocument();
      expect(topScope.getByText(/الجانب الأيمن \(الاسم\)/i)).toBeInTheDocument();
      expect(topScope.getByText(/الطرف الأيسر/i)).toBeInTheDocument();
    });
  });
});
