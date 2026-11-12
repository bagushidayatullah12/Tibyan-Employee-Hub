import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { recruitmentService } from '../services/recruitmentService';
import { AdminRecruitmentPage } from '../pages/admin/AdminRecruitmentPage';
import { useAuthStore } from '../stores/useAuthStore';
import type { RoleAssignment, Profile } from '../types/auth';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';

function createMockProfile(partial: Partial<Profile>): Profile {
  return {
    id: partial.id || 'usr-mock',
    auth_user_id: partial.auth_user_id || 'auth-mock',
    employee_id: partial.employee_id || 'emp-mock',
    institution_id: partial.institution_id || IKHWAN_ID,
    full_name: partial.full_name || 'Admin HR',
    email: partial.email || 'hr@tibyan.sch.id',
    phone: '08123456789',
    avatar_url: null,
    status: 'active',
    preferred_language: 'id',
    preferred_theme: 'system',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'ra-hr-1',
    profile_id: 'usr-hr-1',
    role_id: 'role-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Pembersihan Seluruh Dummy Data Rekrutmen Portal Admin HR', () => {
  beforeEach(() => {
    recruitmentService._resetMockStore();
    useAuthStore.setState({
      profile: createMockProfile({
        id: 'usr-hr-1',
        full_name: 'AMINAL FAHRI HARAHAP, S.H.',
        employee_id: 'emp-hr-1',
      }),
      roles: adminHrRoles,
      shellKind: 'admin',
      isAuthenticated: true,
    });
  });

  it('1. Memastikan recruitmentService menginisialisasi daftar pelamar kosong (0 dummy)', async () => {
    const applications = await recruitmentService.getApplications();
    expect(applications).toEqual([]);
    expect(applications.length).toBe(0);

    const jobs = await recruitmentService.getPublicJobs();
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    for (const job of jobs) {
      expect(job.applicant_count).toBe(0);
    }
  });

  it('2. Memastikan AdminRecruitmentPage tidak lagi menampilkan pelamar dummy apapun', async () => {
    render(
      <MemoryRouter>
        <AdminRecruitmentPage />
      </MemoryRouter>
    );

    // Header & counters
    await waitFor(() => {
      expect(screen.getByText('Manajemen Rekrutmen & Seleksi Calon Pegawai')).toBeInTheDocument();
      expect(screen.getByText('Belum Ada Pelamar')).toBeInTheDocument();
    });

    // Seluruh nama dummy pelamar sebelumnya harus bersih (TIDAK DITEMUKAN)
    expect(screen.queryByText('Muhammad Ilham Firdaus, S.Pd.')).not.toBeInTheDocument();
    expect(screen.queryByText('Ustadz Fathurrahman Al-Hafizh, Lc.')).not.toBeInTheDocument();
    expect(screen.queryByText('Zaid bin Khalid')).not.toBeInTheDocument();
    expect(screen.queryByText('Taufiq Hidayat, Lc.')).not.toBeInTheDocument();
    expect(screen.queryByText('Hamdan Syakir, S.Sos.')).not.toBeInTheDocument();
    expect(screen.queryByText('APP-202610-0001')).not.toBeInTheDocument();
    expect(screen.queryByText('APP-202610-0005')).not.toBeInTheDocument();
  });

  it('3. Memastikan semua kartu metrik tahapan rekrutmen bernilai 0 saat kosong', async () => {
    render(
      <MemoryRouter>
        <AdminRecruitmentPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Total Pelamar')).toBeInTheDocument();
      expect(screen.getByText('1. Administrasi')).toBeInTheDocument();
      expect(screen.getByText('2. Shortlist')).toBeInTheDocument();
      expect(screen.getByText('3. Wawancara')).toBeInTheDocument();
      expect(screen.getByText('4. Praktik')).toBeInTheDocument();
      expect(screen.getByText('5. Diterima (Hired)')).toBeInTheDocument();
      expect(screen.getByText('Dikonversi ke Pegawai')).toBeInTheDocument();
    });

    // Angka 0 harus muncul untuk semua stage
    const zeroElements = screen.getAllByText('0');
    expect(zeroElements.length).toBeGreaterThanOrEqual(7);
  });

  it('4. Memastikan fungsi clearAllApplications() dapat mereset data pelamar kapan saja', async () => {
    // Seed temporary fixture
    recruitmentService._seedTestApplications();
    const seeded = await recruitmentService.getApplications();
    expect(seeded.length).toBe(5);

    // Call clearAllApplications()
    recruitmentService.clearAllApplications();
    const cleared = await recruitmentService.getApplications();
    expect(cleared).toEqual([]);
    expect(cleared.length).toBe(0);

    const jobs = await recruitmentService.getPublicJobs();
    for (const job of jobs) {
      expect(job.applicant_count).toBe(0);
    }
  });
});
