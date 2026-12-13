import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { NativeModal } from '../components/feedback/NativeModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import { userManagementService } from '../services/userManagementService';
import { employeeService } from '../modules/employees/employeeService';
import * as supabaseModule from '../lib/supabase';
import { resetOverlayBackStackForTests } from '../utils/overlayBackStack';
import type { Employee } from '../types/employee';
import type { UserAccount } from '../types/userManagement';

const SYNTHETIC_EMPLOYEES: Employee[] = [
  {
    id: 'emp-syn-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'SYN-001',
    full_name: 'Fulan Pertama Uji',
    email: 'fulan.pertama@example.test',
    gender: 'L',
    employment_status: 'permanent',
    active: true,
    joined_date: '2026-01-01',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'emp-syn-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'SYN-002',
    full_name: 'Fulanah Kedua Uji',
    email: 'fulanah.kedua@example.test',
    gender: 'P',
    employment_status: 'permanent',
    active: true,
    joined_date: '2026-01-02',
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
  },
];

const SYNTHETIC_ACCOUNTS: UserAccount[] = [
  {
    id: 'usr-syn-admin',
    profile_id: 'prof-syn-admin',
    full_name: 'Admin Uji Sintetis',
    email: 'admin.sintetis@example.test',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    status: 'active',
    is_placeholder_email: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('AdminUsersPage - Sinkronkan Akun Cancellation Regression Guard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetOverlayBackStackForTests();
    act(() => {
      useNativeModalStore.getState().closeModal();
    });

    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      profile: {
        id: 'prof-syn-admin',
        auth_user_id: 'auth-syn-admin',
        full_name: 'Admin Uji Sintetis',
        email: 'admin.sintetis@example.test',
        institution_id: '11111111-1111-1111-1111-111111111111',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: [
        {
          id: 'role-syn-super',
          profile_id: 'prof-syn-admin',
          role_id: 'r-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'global',
          scope_id: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      assignedRoles: [
        {
          id: 'role-syn-super',
          profile_id: 'prof-syn-admin',
          role_id: 'r-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'global',
          scope_id: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      isAuthenticated: true,
    });

    vi.spyOn(supabaseModule, 'getActiveSupabaseConfig').mockReturnValue({
      url: 'https://test-project.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.synthetic-live-anon-key',
    });
    vi.spyOn(employeeService, 'syncEmployeesFromRemote').mockResolvedValue({
      success: true,
      remoteCount: 2,
      updatedCount: 2,
    });
    vi.spyOn(userManagementService, 'getEmployees').mockReturnValue(SYNTHETIC_EMPLOYEES);
    vi.spyOn(userManagementService, 'fetchRemoteSupabaseProfiles').mockResolvedValue(
      SYNTHETIC_ACCOUNTS
    );
    vi.spyOn(userManagementService, 'getUserAccounts').mockReturnValue(SYNTHETIC_ACCOUNTS);
    vi.spyOn(userManagementService, 'getUnprovisionedEmployees').mockReturnValue(SYNTHETIC_EMPLOYEES);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetOverlayBackStackForTests();
    act(() => {
      useNativeModalStore.getState().closeModal();
    });
  });

  it('aborts synchronization completely when pressing the top-right X button on "Sinkronisasi Lengkap Master Pegawai"', async () => {
    const bulkCreateSpy = vi
      .spyOn(userManagementService, 'bulkCreateUserAccounts')
      .mockResolvedValue({ createdCount: 2, newAccounts: [] });
    const syncAllSpy = vi
      .spyOn(userManagementService, 'syncAllAccountsToSupabase')
      .mockResolvedValue({ total: 1, synced: 1, failed: 0, errors: [] });

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));

    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Lengkap Master Pegawai')).toBeInTheDocument();
    });

    // Progress modal behind it must be hidden while choice prompt is visible
    expect(screen.queryByText('Menyinkronkan Akun ke Supabase...')).not.toBeInTheDocument();

    // Exact reproducer: user clicks small X button in corner to cancel sync
    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(bulkCreateSpy).not.toHaveBeenCalled();
    expect(syncAllSpy).not.toHaveBeenCalled();
    expect(screen.queryByText('Menyinkronkan Akun ke Supabase...')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sinkronkan Akun/i })).toBeEnabled();
  });

  it('also aborts synchronization via Escape, Backdrop click, Android Back, and "Batal Sinkronisasi" button', async () => {
    const syncAllSpy = vi
      .spyOn(userManagementService, 'syncAllAccountsToSupabase')
      .mockResolvedValue({ total: 1, synced: 1, failed: 0, errors: [] });

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const dismissTriggers: Array<() => void> = [
      () => fireEvent.keyDown(window, { key: 'Escape' }),
      () => fireEvent.click(document.querySelector('[aria-hidden="true"]') as HTMLElement),
      () => window.__tibyanHandleNativeBack?.(),
      () => fireEvent.click(screen.getByRole('button', { name: 'Batal Sinkronisasi' })),
    ];

    for (const trigger of dismissTriggers) {
      fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));
      await waitFor(() => {
        expect(screen.getByText('Sinkronisasi Lengkap Master Pegawai')).toBeInTheDocument();
      });

      await act(async () => {
        trigger();
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    }

    expect(syncAllSpy).not.toHaveBeenCalled();
  });

  it('runs sync ONLY for existing accounts when clicking "Hanya Sinkronkan Akun yang Ada" and creates + syncs on primary CTA', async () => {
    const bulkCreateSpy = vi
      .spyOn(userManagementService, 'bulkCreateUserAccounts')
      .mockResolvedValue({ createdCount: 2, newAccounts: [] });
    const syncAllSpy = vi
      .spyOn(userManagementService, 'syncAllAccountsToSupabase')
      .mockResolvedValue({ total: 1, synced: 1, failed: 0, errors: [] });

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    // 1. Secondary action: sync existing accounts only
    fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));
    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Lengkap Master Pegawai')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hanya Sinkronkan Akun yang Ada' }));

    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Supabase Selesai')).toBeInTheDocument();
    });
    expect(bulkCreateSpy).not.toHaveBeenCalled();
    expect(syncAllSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Mengerti' }));

    // 2. Primary action: bulk create + sync
    fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));
    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Lengkap Master Pegawai')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Ya, Buatkan 2 Akun & Sinkronkan/i }));

    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Supabase Selesai')).toBeInTheDocument();
    });
    expect(bulkCreateSpy).toHaveBeenCalledTimes(1);
    expect(syncAllSpy).toHaveBeenCalledTimes(2);
  });

  it('supports cooperative cancellation via X button while active Supabase sync progress modal is running', async () => {
    vi.spyOn(userManagementService, 'getUnprovisionedEmployees').mockReturnValue([]);

    let resolveStepOne: ((val: { success: boolean; synced?: boolean }) => void) | null = null;
    const syncAccountSpy = vi
      .spyOn(userManagementService, 'syncAccountToSupabase')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveStepOne = resolve as (val: { success: boolean; synced?: boolean }) => void;
          })
      );

    // Seed 2 local accounts without spy override so real syncAllAccountsToSupabase loop runs
    vi.spyOn(userManagementService, 'getUserAccounts').mockReturnValue([
      ...SYNTHETIC_ACCOUNTS,
      {
        id: 'usr-syn-staff',
        profile_id: 'prof-syn-staff',
        full_name: 'Staf Uji Kedua',
        email: 'staf2.sintetis@example.test',
        role_code: 'pegawai',
        role_name: 'Pegawai',
        status: 'active',
        is_placeholder_email: false,
        created_at: '2026-01-02T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
    ]);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));

    await waitFor(() => {
      expect(screen.getByText('Menyinkronkan Akun ke Supabase...')).toBeInTheDocument();
      expect(syncAccountSpy).toHaveBeenCalledTimes(1);
    });

    // User clicks small X on active sync progress modal
    fireEvent.click(screen.getByRole('button', { name: 'Batalkan sinkronisasi' }));

    // Resolve current in-flight account write; loop must abort immediately before 2nd account
    await act(async () => {
      resolveStepOne?.({ success: true });
    });

    await waitFor(() => {
      expect(screen.getByText('Sinkronisasi Dibatalkan')).toBeInTheDocument();
    });

    // Second account must never have been synced after cancellation was requested
    expect(syncAccountSpy).toHaveBeenCalledTimes(1);
  });

  it('does not force Cloud Config modal open when dismissing Mock Anon Key choice modal with X', async () => {
    vi.spyOn(supabaseModule, 'getActiveSupabaseConfig').mockReturnValue({
      url: 'https://test-project.supabase.co',
      anonKey: 'mock-anon-key',
    });

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Akun/i }));

    await waitFor(() => {
      expect(screen.getByText('Supabase Anon Key Belum Diatur')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Pengaturan Koneksi Supabase Cloud')).not.toBeInTheDocument();
  });
});
