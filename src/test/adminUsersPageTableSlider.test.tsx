import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import { userManagementService } from '../services/userManagementService';
import { cloudSyncService } from '../services/cloudSyncService';
import { employeeService } from '../modules/employees/employeeService';

describe('AdminUsersPage - Table Side-Scroll / Swipe Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      useNativeModalStore.getState().closeModal();
      useUIStore.setState({ locale: 'id' });
    });

    useAuthStore.setState({
      profile: {
        id: 'prof-superadmin',
        auth_user_id: 'auth-superadmin',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        email: 'superadmin@tibyan.sch.id',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      isAuthenticated: true,
    });
  });

  it('renders top and bottom side-scroll slider bars and controls on users table', () => {
    render(<AdminUsersPage />);

    const accounts = userManagementService.getUserAccounts();
    expect(accounts.length).toBeGreaterThan(0);

    // Verify side-scroll title and initial pill
    expect(screen.getByText(/Side-Scroll Atas:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Sisi Kiri \(Nama & Email\)/i).length).toBeGreaterThanOrEqual(1);

    // Verify slider controls
    const topSlider = screen.getByLabelText('Slider posisi kolom tabel top');
    expect(topSlider).toBeInTheDocument();
    expect(topSlider).toHaveValue('0');

    // Verify Jump buttons
    const jumpToStartButtons = screen.getAllByRole('button', { name: 'Geser ke Awal' });
    expect(jumpToStartButtons.length).toBeGreaterThanOrEqual(1);

    const jumpToEndButtons = screen.getAllByRole('button', { name: 'Geser ke Ujung Kanan' });
    expect(jumpToEndButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('handles slider drag and jump to end / start', async () => {
    render(<AdminUsersPage />);

    const topSlider = screen.getByLabelText('Slider posisi kolom tabel top');
    const jumpToEndButtons = screen.getAllByRole('button', { name: 'Geser ke Ujung Kanan' });
    const jumpToStartButtons = screen.getAllByRole('button', { name: 'Geser ke Awal' });

    // Drag slider to 75%
    fireEvent.change(topSlider, { target: { value: '75' } });
    expect(topSlider).toHaveValue('75');
    expect(screen.getAllByText(/Tergeser 75%/i).length).toBeGreaterThanOrEqual(1);

    // Click Jump to End
    await act(async () => {
      fireEvent.click(jumpToEndButtons[0]);
    });

    // Click Jump to Start
    await act(async () => {
      fireEvent.click(jumpToStartButtons[0]);
    });
  });

  it('supports Arabic localization for the side-scroll slider', () => {
    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });

    render(<AdminUsersPage />);

    expect(screen.getByText(/شريط التمرير الجانبي \(أعلى\):/i)).toBeInTheDocument();
    expect(screen.getAllByText(/الجانب الأيمن \(الاسم والبريد\)/i).length).toBeGreaterThanOrEqual(1);
    const jumpButtons = screen.getAllByRole('button', { name: 'Geser ke Ujung Kanan' });
    expect(jumpButtons[0]).toHaveTextContent('الطرف الأيسر');
  });

  it('displays hardcoded read-only email template without dropdown choices in Email Configuration Modal', async () => {
    render(<AdminUsersPage />);

    // Main bootstrap panel should be locked without edit button
    expect(screen.queryByRole('button', { name: /Ubah Password/i })).toBeNull();
    expect(screen.getByText(/Terkunci/i)).toBeInTheDocument();

    // Click config modal button
    const configBtn = screen.getByTitle('Konfigurasi Format Email');
    await act(async () => {
      fireEvent.click(configBtn);
    });

    // Modal should be open showing hardcoded template fields
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Konfigurasi Email Placeholder')).toBeInTheDocument();
    expect(within(dialog).getByText('Format Awalan Nama Pengguna (Username)')).toBeInTheDocument();
    expect(within(dialog).getByText('@attibyan.sch.id')).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/Nama Lengkap \+ Kode \/ Nomor ID Mesin/i);
    expect(dialog).toHaveTextContent('Attibyan2026');

    // No editable inputs, combobox/select controls, or save configuration button
    expect(dialog.querySelector('select')).toBeNull();
    expect(dialog.querySelector('input')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /Simpan Konfigurasi/i })).toBeNull();
  });

  it('displays hardcoded template in Bulk User Creation modal even with legacy localStorage cache', async () => {
    localStorage.setItem(
      'tibyan_email_config',
      JSON.stringify({
        domain: 'tibyan.sch.id',
        usernamePattern: 'employee_code',
        defaultPasswordPattern: 'code_year',
        fixedPassword: 'LegacyPassword!',
        autoDetectRoleFromPosition: false,
      })
    );

    vi.spyOn(cloudSyncService, 'pullAllCloudConfigs').mockResolvedValueOnce(undefined);
    vi.spyOn(userManagementService, 'syncPendingLocalAccountsToSupabase').mockResolvedValueOnce({
      uploaded: 0,
      remainingPending: 0,
    });
    vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockResolvedValueOnce({
      success: true,
      remoteCount: 0,
      updatedCount: 0,
    });
    vi.spyOn(userManagementService, 'fetchRemoteSupabaseProfiles').mockResolvedValueOnce(
      userManagementService.getUserAccounts()
    );

    render(<AdminUsersPage />);

    const bulkBtn = screen.getByRole('button', { name: /Buat Akun Massal/i });
    await act(async () => {
      fireEvent.click(bulkBtn);
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Buat Akun Pengguna Massal')).toBeInTheDocument();
    expect(within(dialog).getByText('@attibyan.sch.id')).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/Nama Lengkap \+ Kode \/ ID Mesin/i);
    expect(within(dialog).getByText('Attibyan2026')).toBeInTheDocument();
  });
});
