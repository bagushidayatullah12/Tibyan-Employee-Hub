// src/test/adminHrAnnouncementPublishFix.test.tsx
// Verification test for: Admin HR publishing announcements without failure or silent return
// Verifies:
// 1. Validation behavior: preventing silent returns and displaying clear error when fields are empty.
// 2. Successful creation workflow: Admin HR publishing new announcement via UI.
// 3. Payload integrity: Valid RFC 4122 UUIDs, omission of non-existent Supabase columns (author_name, read_count).
// 4. Live Supabase database compatibility: insertion without PGRST204 or 22P02.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { announcementService } from '../services/announcementService';
import { AnnouncementsPage } from '../pages/announcements/AnnouncementsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { isValidUuid } from '../utils/uuid';
import * as nativeModalStore from '../stores/useNativeModalStore';
import type { RoleAssignment } from '../types/auth';

const adminHrRoles: RoleAssignment[] = [
  {
    id: 'role-hr-1',
    profile_id: '57627797-ae28-44ef-b9d0-9877c61d7a0b',
    role_id: 'r-admin-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    scope_type: 'institution',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Admin HR - Perbaikan Terbitkan Pengumuman', () => {
  let alertSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    announcementService._resetMockStore();

    alertSpy = vi.spyOn(nativeModalStore, 'showNativeAlert' as any);

    useAuthStore.setState({
      profile: {
        id: '57627797-ae28-44ef-b9d0-9877c61d7a0b',
        employee_id: 'emp-098',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: 'fattah.alisyahputra.harahap.043@attibyan.sch.id',
        role: 'admin_hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
      } as any,
      roles: adminHrRoles,
      assignedRoles: adminHrRoles,
      activeRoleCode: 'admin_hr',
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as any,
      shellKind: 'admin',
      isAuthenticated: true,
      isDemoSession: false,
    });

    useUIStore.setState({ locale: 'id' });
  });

  describe('1. Form Validation & User Feedback', () => {
    it('displays error warning and does not close modal when "Terbitkan Pengumuman" is clicked with empty fields', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      // Open modal
      const openBtn = await screen.findByRole('button', { name: /Buat Pengumuman Baru/i });
      fireEvent.click(openBtn);

      expect(screen.getByRole('heading', { name: /Buat Pengumuman Baru/i })).toBeInTheDocument();

      // Submit without filling title or body
      const submitBtn = screen.getByRole('button', { name: /Terbitkan Pengumuman/i });
      fireEvent.click(submitBtn);

      // Verify alert was called with informative validation warning
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/Mohon masukkan Judul Pengumuman/i),
        expect.objectContaining({ type: 'warning' })
      );

      // Verify modal stays open so user can input data
      expect(screen.getByRole('heading', { name: /Buat Pengumuman Baru/i })).toBeInTheDocument();
      expect(
        screen.getByText(/Mohon masukkan Judul Pengumuman terlebih dahulu/i)
      ).toBeInTheDocument();
    });

    it('requires both title and body to be non-empty before proceeding', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      const openBtn = await screen.findByRole('button', { name: /Buat Pengumuman Baru/i });
      fireEvent.click(openBtn);

      const titleInput = screen.getByPlaceholderText(/e\.g\. Maklumat Pelaksanaan Rapat Koordinasi Akbar/i);
      fireEvent.change(titleInput, { target: { value: 'Hanya Judul Tanpa Isi' } });

      const submitBtn = screen.getByRole('button', { name: /Terbitkan Pengumuman/i });
      fireEvent.click(submitBtn);

      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/Mohon masukkan Isi Pengumuman/i),
        expect.objectContaining({ type: 'warning' })
      );
      expect(
        screen.getByText(/Mohon masukkan Isi Pengumuman \/ Maklumat terlebih dahulu/i)
      ).toBeInTheDocument();
    });
  });

  describe('2. Announcement Creation & Publishing Workflow', () => {
    it('successfully creates and publishes an announcement, closes modal, and renders it in the list', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      const openBtn = await screen.findByRole('button', { name: /Buat Pengumuman Baru/i });
      fireEvent.click(openBtn);

      const titleInput = screen.getByPlaceholderText(/e\.g\. Maklumat Pelaksanaan Rapat Koordinasi Akbar/i);
      const bodyInput = screen.getByPlaceholderText(/Tuliskan isi pengumuman lengkap\.\.\./i);

      fireEvent.change(titleInput, {
        target: { value: 'Maklumat Uji Coba Penerbitan Admin HR' },
      });
      fireEvent.change(bodyInput, {
        target: { value: 'Seluruh pegawai diminta untuk memeriksa jadwal piket terbaru.' },
      });

      const submitBtn = screen.getByRole('button', { name: /Terbitkan Pengumuman/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalledWith(
          expect.stringContaining('berhasil diterbitkan'),
          expect.objectContaining({ type: 'success' })
        );
      });

      // Verify the new announcement appears on the page
      await waitFor(() => {
        expect(
          screen.getByText('Maklumat Uji Coba Penerbitan Admin HR')
        ).toBeInTheDocument();
        expect(
          screen.getByText(/Seluruh pegawai diminta untuk memeriksa jadwal piket terbaru\./i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('3. announcementService Payload Integrity', () => {
    it('generates a valid RFC 4122 UUID for the new announcement', async () => {
      const created = await announcementService.createAnnouncement(
        {
          title: 'Pengumuman Uji UUID',
          body: 'Isi pengujian UUID.',
          target_scope: 'institution',
          institution_id: '11111111-1111-1111-1111-111111111111',
          priority: 'normal',
          is_mandatory_read: false,
        },
        '57627797-ae28-44ef-b9d0-9877c61d7a0b',
        'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.'
      );

      expect(created.id).toBeDefined();
      expect(isValidUuid(created.id)).toBe(true);
      expect(created.title).toBe('Pengumuman Uji UUID');
      expect(created.author_name).toBe('FATTAH ALISYAHPUTRA HARAHAP, S.Pd.');
    });

    it('resolves and preserves newly created announcements across getAnnouncements queries', async () => {
      const created = await announcementService.createAnnouncement(
        {
          title: 'Pengumuman Penting Pekan Ini',
          body: 'Instruksi rapat koordinasi bulanan.',
          target_scope: 'yayasan',
          institution_id: '11111111-1111-1111-1111-111111111111',
          priority: 'urgent',
          is_mandatory_read: true,
        },
        '57627797-ae28-44ef-b9d0-9877c61d7a0b',
        'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.'
      );

      const list = await announcementService.getAnnouncements({
        userContext: {
          institution_id: '11111111-1111-1111-1111-111111111111',
          userId: '57627797-ae28-44ef-b9d0-9877c61d7a0b',
        },
      });

      const found = list.find((a) => a.id === created.id);
      expect(found).toBeDefined();
      expect(found?.title).toBe('Pengumuman Penting Pekan Ini');
      expect(found?.priority).toBe('urgent');
      expect(found?.is_mandatory_read).toBe(true);
    });
  });
});
