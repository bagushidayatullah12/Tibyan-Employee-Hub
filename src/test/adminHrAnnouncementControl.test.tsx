import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { announcementService } from '../services/announcementService';
import { AnnouncementsPage } from '../pages/announcements/AnnouncementsPage';
import { NativeModal } from '../components/feedback/NativeModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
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

const regularEmployeeRoles: RoleAssignment[] = [
  {
    id: 'role-emp-1',
    profile_id: 'prof-emp-1',
    role_id: 'r-pegawai',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    scope_type: 'unit',
    institution_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('Admin HR - Kontrol Penuh Pengumuman (Revisi & Hapus)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    announcementService._resetMockStore();

    useAuthStore.setState({
      profile: {
        id: 'prof-hr-1',
        employee_id: 'emp-hr-01',
        full_name: 'Fattah Alisyahputra, S.E.',
        email: 'fattah@tibyan.sch.id',
        role: 'admin_hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
      } as any,
      roles: adminHrRoles,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as any,
      shellKind: 'admin',
    });

    useUIStore.setState({ locale: 'id' });
  });

  describe('1. announcementService - updateAnnouncement & deleteAnnouncement API', () => {
    it('allows Admin HR to revise any announcement, including those published by other authors (Yayasan / Pimpinan)', async () => {
      // a0000000-0000-0000-0000-000000000001 is authored by 'profile-super-admin' (Sekretariat Yayasan At Tibyan)
      const targetId = 'a0000000-0000-0000-0000-000000000001';
      const original = await announcementService.getAnnouncementById(targetId);
      expect(original).not.toBeNull();
      expect(original?.author_name).toBe('Sekretariat Yayasan At Tibyan');

      const updated = await announcementService.updateAnnouncement(
        targetId,
        {
          title: 'Maklumat Revisi Semester Genap 1448 H (Direvisi Admin HR)',
          body: 'Isi pengumuman telah direvisi resmi oleh Bagian Kepegawaian (Admin HR).',
          priority: 'normal',
        },
        'prof-hr-1',
        'Fattah Alisyahputra, S.E.'
      );

      expect(updated.title).toBe('Maklumat Revisi Semester Genap 1448 H (Direvisi Admin HR)');
      expect(updated.body).toBe('Isi pengumuman telah direvisi resmi oleh Bagian Kepegawaian (Admin HR).');
      expect(updated.priority).toBe('normal');

      // Verify persisted in store
      const refreshed = await announcementService.getAnnouncementById(targetId);
      expect(refreshed?.title).toBe('Maklumat Revisi Semester Genap 1448 H (Direvisi Admin HR)');
    });

    it('throws error when trying to revise a non-existent announcement', async () => {
      await expect(
        announcementService.updateAnnouncement('non-existent-id', { title: 'Baru' })
      ).rejects.toThrow('Pengumuman yang ingin direvisi tidak ditemukan.');
    });

    it('allows Admin HR to delete any announcement, removing it and its read receipts', async () => {
      const targetId = 'a0000000-0000-0000-0000-000000000002'; // Pimpinan Pesantren announcement
      // Confirm read receipt first
      await announcementService.confirmMandatoryRead(targetId, 'prof-emp-99', 'Ustadz Ahmad');
      const receiptsBefore = await announcementService.getReadReceipts(targetId);
      expect(receiptsBefore.length).toBeGreaterThan(0);

      const deleteResult = await announcementService.deleteAnnouncement(targetId);
      expect(deleteResult).toBe(true);

      // Verify deleted from store
      const lookup = await announcementService.getAnnouncementById(targetId);
      expect(lookup).toBeNull();

      // Verify receipts cleaned up
      const receiptsAfter = await announcementService.getReadReceipts(targetId);
      expect(receiptsAfter.length).toBe(0);
    });

    it('throws error when trying to delete a non-existent announcement', async () => {
      await expect(
        announcementService.deleteAnnouncement('non-existent-id')
      ).rejects.toThrow('Pengumuman yang ingin dihapus tidak ditemukan.');
    });
  });

  describe('2. AnnouncementsPage UI - Full Control for Admin HR', () => {
    it('renders "Revisi" and "Hapus" buttons for Admin HR on all announcements, even if authored by Yayasan/Pimpinan', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      // Wait for announcements to load
      await waitFor(() => {
        expect(
          screen.getByText(/Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan/i)
        ).toBeInTheDocument();
      });

      // Find Revisi and Hapus buttons for first announcement (authored by Sekretariat Yayasan)
      const editBtn1 = screen.getByTestId('edit-announcement-btn-a0000000-0000-0000-0000-000000000001');
      const deleteBtn1 = screen.getByTestId('delete-announcement-btn-a0000000-0000-0000-0000-000000000001');
      expect(editBtn1).toBeInTheDocument();
      expect(deleteBtn1).toBeInTheDocument();

      // Find Revisi and Hapus buttons for second announcement (authored by Pimpinan Pesantren)
      const editBtn2 = screen.getByTestId('edit-announcement-btn-a0000000-0000-0000-0000-000000000002');
      const deleteBtn2 = screen.getByTestId('delete-announcement-btn-a0000000-0000-0000-0000-000000000002');
      expect(editBtn2).toBeInTheDocument();
      expect(deleteBtn2).toBeInTheDocument();
    });

    it('opens modal with prefilled data when "Revisi" is clicked and updates the announcement upon submission', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByText(/Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan/i)
        ).toBeInTheDocument();
      });

      // Click Revisi button
      const editBtn = screen.getByTestId('edit-announcement-btn-a0000000-0000-0000-0000-000000000001');
      fireEvent.click(editBtn);

      // Verify modal opened with pre-filled title and content
      expect(screen.getByText(/Revisi Pengumuman & Maklumat/i)).toBeInTheDocument();
      const titleInput = screen.getByDisplayValue(
        'Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan'
      );
      expect(titleInput).toBeInTheDocument();

      // Modify the title
      fireEvent.change(titleInput, {
        target: { value: 'Maklumat Revisi Resmi Oleh Admin HR' },
      });

      // Submit the form
      const submitBtn = screen.getByRole('button', { name: /Simpan Revisi Pengumuman/i });
      fireEvent.click(submitBtn);

      // Verify UI updated
      await waitFor(() => {
        expect(screen.getByText('Maklumat Revisi Resmi Oleh Admin HR')).toBeInTheDocument();
      });
    });

    it('removes the announcement from UI when "Hapus" is clicked and confirmed', async () => {
      render(
        <MemoryRouter>
          <NativeModal />
          <AnnouncementsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByText(/Jadwal Mutabaah Tahfidz & Tasmi` Akbar Santri Ikhwan/i)
        ).toBeInTheDocument();
      });

      // Click Hapus button
      const deleteBtn = screen.getByTestId('delete-announcement-btn-a0000000-0000-0000-0000-000000000002');
      fireEvent.click(deleteBtn);

      // Verify confirm dialog was opened and click confirm
      const confirmButton = await screen.findByRole('button', { name: /Ya, Hapus Pengumuman/i });
      expect(confirmButton).toBeInTheDocument();
      fireEvent.click(confirmButton);

      // Verify announcement is removed from list
      await waitFor(() => {
        expect(
          screen.queryByText(/Jadwal Mutabaah Tahfidz & Tasmi` Akbar Santri Ikhwan/i)
        ).not.toBeInTheDocument();
      });
    });

    it('does NOT render "Revisi" or "Hapus" buttons for regular non-HR pegawai', async () => {
      // Switch user to regular pegawai
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-101',
          full_name: 'Ustadz Ahmad Fauzi',
          email: 'ahmad@tibyan.sch.id',
          role: 'pegawai',
          institution_id: '11111111-1111-1111-1111-111111111111',
        } as any,
        roles: regularEmployeeRoles,
        shellKind: 'employee',
      });

      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByText(/Maklumat Awal Semester Genap 1448 H Yayasan Ponpes At Tibyan/i)
        ).toBeInTheDocument();
      });

      // Verify no edit or delete buttons
      expect(screen.queryByTestId('edit-announcement-btn-a0000000-0000-0000-0000-000000000001')).not.toBeInTheDocument();
      expect(screen.queryByTestId('delete-announcement-btn-a0000000-0000-0000-0000-000000000001')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Buat Pengumuman Baru/i })).not.toBeInTheDocument();
    });
  });
});
