// src/test/recruitmentJobVacancyManagement.test.tsx
// Unit & Integration Tests for Opening, Editing, Closing, and Deleting Job Vacancies in Recruitment

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminRecruitmentPage } from '@/pages/admin/AdminRecruitmentPage';
import { recruitmentService } from '@/services/recruitmentService';
import { validateJobPostingForm } from '@/utils/recruitmentEngine';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '@/stores/useAuthStore';
import * as nativeModalStore from '@/stores/useNativeModalStore';
import type { Profile, RoleAssignment } from '@/types/auth';

const IKHWAN_ID = DEFAULT_INSTITUTIONS[0].id;

function makeSyntheticProfile(overrides: Partial<Profile> = {}): Profile {
  const now = '2026-11-23T08:00:00.000Z';
  return {
    id: 'aaaa1111-0000-4000-8000-000000000901',
    auth_user_id: 'bbbb2222-0000-4000-8000-000000000901',
    employee_id: 'emp-synthetic-recruiter',
    institution_id: IKHWAN_ID,
    full_name: 'ADMIN UJI REKRUTMEN',
    email: 'uji.rekrutmen@tibyan-sandbox.local',
    phone: '081200009999',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'light',
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function makeRole(roleCode: RoleAssignment['role_code'], roleName: string): RoleAssignment {
  return {
    id: `ra-${roleCode}`,
    profile_id: 'aaaa1111-0000-4000-8000-000000000901',
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: roleName,
    institution_id: IKHWAN_ID,
    scope_type: roleCode === 'super_admin' ? 'global' : 'institution',
    created_at: '2026-11-23T08:00:00.000Z',
  };
}

describe('Fitur Buka & Kelola Lowongan Pekerjaan (Menu Rekrutmen)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    recruitmentService._resetMockStore();
    useAuthStore.setState({
      profile: makeSyntheticProfile(),
      roles: [makeRole('super_admin', 'Super Admin')],
      assignedRoles: [makeRole('super_admin', 'Super Admin')],
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      shellKind: 'admin',
      isAuthenticated: true,
      isDemoSession: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('1. validateJobPostingForm menolak payload kosong/tidak valid dan menerima payload lengkap', () => {
    const invalid = validateJobPostingForm({
      title: 'Ab',
      branch: 'ikhwan',
      employment_type: 'full_time',
      headcount: 0,
      deadline: 'invalid-date',
      description: 'Pendek',
      status: 'published',
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.title).toBeTruthy();
    expect(invalid.errors.headcount).toBeTruthy();
    expect(invalid.errors.deadline).toBeTruthy();
    expect(invalid.errors.description).toBeTruthy();

    const valid = validateJobPostingForm({
      title: 'Guru Bahasa Arab Putra',
      branch: 'ikhwan',
      employment_type: 'contract',
      headcount: 2,
      deadline: '2027-06-30',
      description: 'Mengajar pelajaran Bahasa Arab dan nahwu sharaf di lingkungan pondok pesantren.',
      status: 'published',
    });
    expect(valid.valid).toBe(true);
    expect(Object.keys(valid.errors)).toHaveLength(0);
  });

  it('2. recruitmentService mendukung create, update, toggle status, dan delete lowongan serta sinkron dengan Portal Karir Publik', async () => {
    const created = await recruitmentService.createJobPosting(
      {
        title: 'Pengampu Halaqah Tahsin & Tajwid',
        branch: 'akhwat',
        employment_type: 'full_time',
        headcount: 2,
        deadline: '2027-12-31',
        description: 'Membimbing tahsin bacaan Al-Quran santriwati secara terstruktur setiap hari.',
        requirements: '- Muslimah bersanad tajwid\n- Minimal S1 Pendidikan Islam',
        responsibilities: '- Mengampu halaqah pagi dan sore',
        compensation_range: 'Rp 3.800.000 - Rp 4.800.000',
        status: 'published',
      },
      'aaaa1111-0000-4000-8000-000000000901'
    );

    expect(created.id).toBeTruthy();
    expect(created.title).toBe('Pengampu Halaqah Tahsin & Tajwid');
    expect(created.status).toBe('published');
    expect(created.institution_id).toBe('22222222-2222-2222-2222-222222222222');

    // Immediately visible in both Manageable Jobs & Public Careers Portal
    const publicJobs = await recruitmentService.getPublicJobs({ branch: 'akhwat' });
    expect(publicJobs.some((j) => j.id === created.id)).toBe(true);

    // Update title and close vacancy -> removed from Public Careers Portal, preserved in Manageable Jobs
    const updated = await recruitmentService.updateJobPosting(created.id, {
      title: 'Pengampu Tahsin Senior Akhwat',
      branch: 'akhwat',
      employment_type: 'full_time',
      headcount: 3,
      deadline: '2027-12-31',
      description: 'Membimbing tahsin lanjutan dan talaqqi santriwati secara intensif.',
      status: 'closed',
    });
    expect(updated.title).toBe('Pengampu Tahsin Senior Akhwat');
    expect(updated.headcount).toBe(3);
    expect(updated.status).toBe('closed');

    const publicAfterClose = await recruitmentService.getPublicJobs({ branch: 'akhwat' });
    expect(publicAfterClose.some((j) => j.id === created.id)).toBe(false);

    const manageableAfterClose = await recruitmentService.getManageableJobs({ status: 'closed' });
    expect(manageableAfterClose.some((j) => j.id === created.id)).toBe(true);

    // Reopen status -> visible again on Public Careers Portal
    const reopened = await recruitmentService.updateJobPostingStatus(created.id, 'published');
    expect(reopened.status).toBe('published');
    const publicAfterReopen = await recruitmentService.getPublicJobs({ branch: 'akhwat' });
    expect(publicAfterReopen.some((j) => j.id === created.id)).toBe(true);

    // Delete vacancy permanently
    await recruitmentService.deleteJobPosting(created.id);
    const manageableAfterDelete = await recruitmentService.getManageableJobs();
    expect(manageableAfterDelete.some((j) => j.id === created.id)).toBe(false);
  });

  it('3. AdminRecruitmentPage menampilkan tombol "Buka Lowongan Pekerjaan" dan mendukung alur lengkap buat, edit, tutup, dan hapus lowongan', async () => {
    vi.spyOn(nativeModalStore, 'showNativeConfirm').mockResolvedValue(true);

    render(
      <MemoryRouter>
        <AdminRecruitmentPage />
      </MemoryRouter>
    );

    // Primary CTA button is visible right in the header for Super Admin / Recruiter / Admin HR
    const openBtn = await screen.findByTestId('open-create-job-modal-btn');
    expect(openBtn).toHaveTextContent('Buka Lowongan Pekerjaan');

    // Open modal
    fireEvent.click(openBtn);
    const modalCard = screen.getByTestId('job-posting-form-modal-card');
    expect(modalCard).toBeInTheDocument();
    expect(screen.getByText('Buka Lowongan Pekerjaan Baru')).toBeInTheDocument();

    // Validation check when submitting empty form
    fireEvent.click(screen.getByRole('button', { name: /Publikasikan Lowongan/i }));
    expect(
      await screen.findByText('Judul posisi lowongan wajib diisi minimal 3 karakter.')
    ).toBeInTheDocument();

    // Fill valid job vacancy details
    fireEvent.change(screen.getByLabelText(/Judul Posisi Lowongan/i), {
      target: { value: 'Staf IT & Operator Sistem Pesantren' },
    });
    fireEvent.change(screen.getByLabelText(/Kuota Kebutuhan/i), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText(/Batas Akhir Lamaran/i), {
      target: { value: '2027-08-15' },
    });
    fireEvent.change(screen.getByLabelText(/Kisaran Kompensasi/i), {
      target: { value: 'Rp 4.000.000 - Rp 5.000.000' },
    });
    fireEvent.change(screen.getByLabelText(/Deskripsi Pekerjaan/i), {
      target: {
        value: 'Mengelola jaringan lokal, mesin absensi Solution P208, dan sistem informasi akademik pesantren.',
      },
    });
    fireEvent.change(screen.getByLabelText(/Kualifikasi & Persyaratan/i), {
      target: { value: '- Minimal D3/S1 Teknik Informatika\n- Menguasai jaringan LAN & administrasi sistem' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Publikasikan Lowongan/i }));

    // Modal closes and new vacancy appears immediately in Daftar Lowongan Pekerjaan + success banner
    await waitFor(() => {
      expect(screen.queryByTestId('job-posting-form-modal-card')).not.toBeInTheDocument();
    });

    const vacanciesSection = screen.getByTestId('job-vacancies-section');
    expect(
      within(vacanciesSection).getByText('Staf IT & Operator Sistem Pesantren')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Lowongan "Staf IT & Operator Sistem Pesantren" berhasil dibuka/i)
    ).toBeInTheDocument();

    // Edit the newly created vacancy
    const newCard = within(vacanciesSection)
      .getByText('Staf IT & Operator Sistem Pesantren')
      .closest('[data-testid^="job-vacancy-card-"]') as HTMLElement;
    expect(newCard).not.toBeNull();

    fireEvent.click(within(newCard).getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByText('Edit Lowongan Pekerjaan')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Judul Posisi Lowongan/i), {
      target: { value: 'Staf IT & Infrastruktur Digital' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/i }));

    await waitFor(() => {
      expect(
        within(vacanciesSection).getByText('Staf IT & Infrastruktur Digital')
      ).toBeInTheDocument();
    });

    // Close the vacancy with confirmation
    const updatedCard = within(vacanciesSection)
      .getByText('Staf IT & Infrastruktur Digital')
      .closest('[data-testid^="job-vacancy-card-"]') as HTMLElement;
    fireEvent.click(within(updatedCard).getByRole('button', { name: /Tutup Lowongan/i }));

    await waitFor(() => {
      expect(within(updatedCard).getByText('Ditutup')).toBeInTheDocument();
    });

    // Delete the vacancy with confirmation
    fireEvent.click(
      within(updatedCard).getByRole('button', { name: /Hapus lowongan Staf IT & Infrastruktur Digital/i })
    );

    await waitFor(() => {
      expect(
        within(vacanciesSection).queryByText('Staf IT & Infrastruktur Digital')
      ).not.toBeInTheDocument();
    });
  });

  it('4. Menyembunyikan tombol "Buka Lowongan Pekerjaan" bagi peran read-only (misal Kepala Divisi)', async () => {
    useAuthStore.setState({
      roles: [makeRole('kepala_divisi', 'Kepala Divisi')],
      assignedRoles: [makeRole('kepala_divisi', 'Kepala Divisi')],
    });

    render(
      <MemoryRouter>
        <AdminRecruitmentPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Manajemen Rekrutmen & Seleksi Calon Pegawai')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('open-create-job-modal-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buka Lowongan Pekerjaan/i })).not.toBeInTheDocument();
  });

  it('5. Menampilkan state error eksplisit dan tombol Muat Ulang ketika gagal memuat data', async () => {
    const spy = vi
      .spyOn(recruitmentService, 'getManageableJobs')
      .mockRejectedValueOnce(new Error('Koneksi terputus sementara'));

    render(
      <MemoryRouter>
        <AdminRecruitmentPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Koneksi terputus sementara')).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: /Muat Ulang/i });
    expect(retryBtn).toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByText('Koneksi terputus sementara')).not.toBeInTheDocument();
    });
  });
});
