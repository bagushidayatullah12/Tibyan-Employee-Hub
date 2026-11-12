import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { announcementService } from '../services/announcementService';
import { AnnouncementsPage } from '../pages/announcements/AnnouncementsPage';
import { NativeModal } from '../components/feedback/NativeModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import * as nativeModalStore from '../stores/useNativeModalStore';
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

describe('Admin HR - Monitoring Siapa yang Sudah Membaca & Belum Membaca Pengumuman', () => {
  let alertSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    announcementService._resetMockStore();

    alertSpy = vi.spyOn(nativeModalStore, 'showNativeAlert' as any);

    useAuthStore.setState({
      profile: {
        id: 'prof-hr-1',
        employee_id: 'emp-hr-01',
        full_name: 'Fattah Alisyahputra, S.Pd.',
        email: 'fattah@tibyan.sch.id',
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

  describe('1. Service Layer - getAudienceReadStatus Calculation', () => {
    it('returns audience status with correct total_targeted, read_count, and unread_count synchronized with announcement card', async () => {
      const announcements = await announcementService.getAnnouncements();
      const ann = announcements[0];
      expect(ann).toBeDefined();

      const audience = await announcementService.getAudienceReadStatus(ann.id);
      expect(audience).toBeDefined();
      expect(audience.total_targeted).toBeGreaterThan(0);
      expect(audience.read_count).toBe(ann.read_count); // SINKRON 100%!
      expect(audience.read_count).toBe(38);
      expect(audience.unread_count).toBe(audience.total_targeted - 38);
      expect(audience.read_percentage).toBe(Math.round((38 / audience.total_targeted) * 100));

      // Verify read members count matches read_count exactly
      const readMembers = audience.members.filter((m) => m.has_read);
      expect(readMembers.length).toBe(38);
    });

    it('updates read status and moves member to "has_read: true" when confirmed read, keeping counts synchronized', async () => {
      const announcements = await announcementService.getAnnouncements();
      const ann = announcements[0];
      const initialReadCount = ann.read_count ?? 38;

      // New employee marks as read
      await announcementService.confirmMandatoryRead(
        ann.id,
        'user-emp-new-reader',
        'emp-new-999',
        'Pegawai Baru Terbaca'
      );

      const audience = await announcementService.getAudienceReadStatus(ann.id);
      expect(audience.read_count).toBe(initialReadCount + 1);
      expect(audience.unread_count).toBe(audience.total_targeted - audience.read_count);
      expect(audience.read_percentage).toBeGreaterThan(0);

      // Verify newly confirmed reader is marked as read with timestamp
      const newReader = audience.members.find((m) => m.full_name.includes('Pegawai Baru Terbaca'));
      expect(newReader).toBeDefined();
      expect(newReader?.has_read).toBe(true);
      expect(newReader?.read_at).toBeTruthy();
    });
  });

  describe('2. UI Layer - Monitoring Modal in AnnouncementsPage', () => {
    it('verifies data on outside card and inside modal are 1:1 synchronized for 38 readers', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      // Outside card button contains "38 Pegawai Membaca"
      const outsideBtn = await screen.findByRole('button', { name: /38 Pegawai Membaca/i });
      expect(outsideBtn).toBeInTheDocument();

      // Click to open modal
      fireEvent.click(outsideBtn);

      await waitFor(() => {
        expect(screen.getByText(/Monitoring Kepatuhan Baca Pegawai/i)).toBeInTheDocument();
      });

      // Inside modal displays "38" in Sudah Membaca tile
      const sudahMembacaNumbers = screen.getAllByText('38');
      expect(sudahMembacaNumbers.length).toBeGreaterThan(0);

      // Tab "Sudah Membaca (38)"
      expect(screen.getByRole('button', { name: /Sudah Membaca \(38\)/i })).toBeInTheDocument();

      // Outside button accessibility remains in sync
      expect(outsideBtn).toHaveAccessibleName(/38 Pegawai Membaca/i);
    });

    it('synchronizes 0 readers outside and inside modal for a newly created announcement', async () => {
      // Create new announcement
      await announcementService.createAnnouncement({
        title: 'Pengumuman Baru Segar 2026',
        body: 'Isi pengumuman baru yang belum dibaca siapapun.',
        priority: 'normal',
        target_scope: 'yayasan',
        is_mandatory_read: false,
      });

      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      const newAnnBtn = await screen.findByRole('button', { name: /0 Pegawai Membaca/i });
      expect(newAnnBtn).toBeInTheDocument();

      fireEvent.click(newAnnBtn);

      await waitFor(() => {
        expect(screen.getByText(/Monitoring Kepatuhan Baca Pegawai/i)).toBeInTheDocument();
      });

      expect(screen.getByRole('button', { name: /Sudah Membaca \(0\)/i })).toBeInTheDocument();
      expect(newAnnBtn).toHaveAccessibleName(/0 Pegawai Membaca/i);
    });

    it('allows Admin HR to open Monitoring modal and view KPI tiles and progress bar', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      // Find the "Pegawai Membaca" button on the first announcement card
      const monitorBtns = await screen.findAllByRole('button', { name: /Pegawai Membaca/i });
      expect(monitorBtns.length).toBeGreaterThan(0);

      // Click to open Monitoring modal
      fireEvent.click(monitorBtns[0]);

      // Verify modal headers and KPI statistics appear
      await waitFor(() => {
        expect(screen.getByText(/Monitoring Kepatuhan Baca Pegawai/i)).toBeInTheDocument();
        expect(screen.getByText(/Total Target/i)).toBeInTheDocument();
        expect(screen.getAllByText(/Sudah Membaca/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/Belum Membaca/i).length).toBeGreaterThan(0);
        expect(screen.getByText(/Progress Pembacaan:/i)).toBeInTheDocument();
      });
    });

    it('allows Admin HR to filter members between "Semua", "Sudah Membaca", and "Belum Membaca" tabs', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      const monitorBtns = await screen.findAllByRole('button', { name: /Pegawai Membaca/i });
      fireEvent.click(monitorBtns[0]);

      // Wait for modal to load audience
      await waitFor(() => {
        expect(screen.getByText(/Monitoring Kepatuhan Baca Pegawai/i)).toBeInTheDocument();
      });

      // Click "Sudah Membaca" tab
      const sudahMembacaTab = screen.getByRole('button', { name: /Sudah Membaca \(38\)/i });
      fireEvent.click(sudahMembacaTab);

      // Verify readers appear in "Sudah Membaca" list
      await waitFor(() => {
        const readBadges = screen.getAllByText(/Sudah Membaca/i);
        expect(readBadges.length).toBeGreaterThan(0);
      });

      // Click "Belum Membaca" tab
      const belumMembacaTab = screen.getByRole('button', { name: /^Belum Membaca \(/i });
      fireEvent.click(belumMembacaTab);

      // Verify members list shows "Menunggu konfirmasi"
      await waitFor(() => {
        const waitingBadges = screen.getAllByText(/Menunggu konfirmasi/i);
        expect(waitingBadges.length).toBeGreaterThan(0);
      });
    });

    it('filters audience list by name or NIP using search input inside modal', async () => {
      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      const monitorBtns = await screen.findAllByRole('button', { name: /Pegawai Membaca/i });
      fireEvent.click(monitorBtns[0]);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/Cari nama pegawai, NIP, atau unit kerja/i)).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/Cari nama pegawai, NIP, atau unit kerja/i);
      fireEvent.change(searchInput, { target: { value: 'SUHENDRI' } });

      await waitFor(() => {
        expect(screen.getByText(/SUHENDRI/i)).toBeInTheDocument();
      });
    });

    it('allows Admin HR to copy list of unread employees with one click', async () => {
      // Mock navigator.clipboard
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      render(
        <MemoryRouter>
          <AnnouncementsPage />
          <NativeModal />
        </MemoryRouter>
      );

      const monitorBtns = await screen.findAllByRole('button', { name: /Pegawai Membaca/i });
      fireEvent.click(monitorBtns[0]);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Salin Nama Belum Membaca/i })).toBeInTheDocument();
      });

      const copyBtn = screen.getByRole('button', { name: /Salin Nama Belum Membaca/i });
      fireEvent.click(copyBtn);

      expect(writeTextMock).toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/pegawai yang belum membaca berhasil disalin/i),
        expect.objectContaining({ type: 'success' })
      );
    });

    it('strictly hides the Monitoring button from regular Pegawai', async () => {
      useAuthStore.setState({
        profile: {
          id: 'prof-emp-1',
          employee_id: 'emp-001',
          full_name: 'Regular Employee',
          email: 'employee@tibyan.sch.id',
          role: 'pegawai',
          institution_id: '11111111-1111-1111-1111-111111111111',
        } as any,
        roles: regularEmployeeRoles,
        assignedRoles: regularEmployeeRoles,
        activeRoleCode: 'pegawai',
        shellKind: 'employee',
      });

      render(
        <MemoryRouter>
          <AnnouncementsPage />
        </MemoryRouter>
      );

      // Pegawai should see announcements, but NOT the Monitoring button
      await waitFor(() => {
        expect(screen.getByText(/Maklumat Awal Semester Genap/i)).toBeInTheDocument();
      });

      expect(screen.queryByRole('button', { name: /Pegawai Membaca/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId(/view-audience-btn-/i)).not.toBeInTheDocument();
    });
  });
});
