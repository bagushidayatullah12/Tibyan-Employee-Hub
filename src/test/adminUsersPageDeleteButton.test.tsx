import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { NativeModal } from '../components/feedback/NativeModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import { userManagementService } from '../services/userManagementService';
import * as supabaseModule from '../lib/supabase';
import { supabase } from '../lib/supabase';
import type { UserAccount } from '../types/userManagement';

describe('AdminUsersPage - Tombol Hapus Pengguna Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      useNativeModalStore.getState().closeModal();
    });

    // Mock active user profile as Super Admin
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

  it('renders a delete button (Hapus Akun) on every user item/card', () => {
    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const accounts = userManagementService.getUserAccounts();
    expect(accounts.length).toBeGreaterThan(0);

    // Verify all delete buttons are present with title or label Hapus Akun
    const deleteButtons = screen.getAllByTitle('Hapus Akun');
    // Both desktop table rows and mobile card views render the button
    expect(deleteButtons.length).toBeGreaterThanOrEqual(accounts.length);
  });

  it('prompts confirmation when clicking delete and removes account upon confirmation', async () => {
    // Seed an extra disposable test user
    const initialAccounts: UserAccount[] = [
      {
        id: 'usr-disposable-1',
        profile_id: 'prof-disposable-1',
        full_name: 'Zulham Efendi, S.Pd.',
        email: 'zulham.efendi@tibyan.sch.id',
        role_code: 'pegawai',
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    userManagementService.saveUserAccounts(initialAccounts);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    // Verify user is visible
    expect(screen.getAllByText('Zulham Efendi, S.Pd.').length).toBeGreaterThan(0);

    // Find delete button specifically for Zulham
    const deleteButtons = screen.getAllByLabelText('Hapus akun Zulham Efendi, S.Pd.');
    expect(deleteButtons.length).toBeGreaterThan(0);

    // Click delete
    await act(async () => {
      fireEvent.click(deleteButtons[0]);
    });

    // Confirmation modal should appear
    expect(screen.getByText('Konfirmasi Hapus Akun')).toBeInTheDocument();
    expect(
      screen.getByText(/Apakah Anda yakin ingin menghapus akun pengguna "Zulham Efendi, S\.Pd\."/i)
    ).toBeInTheDocument();

    // Confirm deletion
    const confirmBtn = screen.getByRole('button', { name: 'Ya, Hapus Akun' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    // Wait for success modal and account removed
    await waitFor(() => {
      expect(screen.getByText('Akun Berhasil Dihapus')).toBeInTheDocument();
    });

    // Verify account removed from store
    const stored = userManagementService.getUserAccounts();
    expect(stored.some((a) => a.id === 'usr-disposable-1')).toBe(false);
  });

  it('retains the user account if deletion is cancelled', async () => {
    const initialAccounts: UserAccount[] = [
      {
        id: 'usr-disposable-2',
        profile_id: 'prof-disposable-2',
        full_name: 'Safira Aulia, S.Ag.',
        email: 'safira.aulia@tibyan.sch.id',
        role_code: 'pegawai',
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    userManagementService.saveUserAccounts(initialAccounts);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const deleteButtons = screen.getAllByLabelText('Hapus akun Safira Aulia, S.Ag.');
    await act(async () => {
      fireEvent.click(deleteButtons[0]);
    });

    expect(screen.getByText('Konfirmasi Hapus Akun')).toBeInTheDocument();

    // Cancel deletion
    const cancelBtn = screen.getByRole('button', { name: 'Batal' });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });

    // Account still exists
    const stored = userManagementService.getUserAccounts();
    expect(stored.some((a) => a.id === 'usr-disposable-2')).toBe(true);
    expect(screen.getAllByText('Safira Aulia, S.Ag.').length).toBeGreaterThan(0);
  });

  it('prevents self-deletion of active logged-in user profile', async () => {
    const initialAccounts: UserAccount[] = [
      {
        id: 'usr-self',
        profile_id: 'prof-superadmin',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        email: 'superadmin@tibyan.sch.id',
        role_code: 'super_admin',
        role_name: 'Super Admin',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    userManagementService.saveUserAccounts(initialAccounts);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const deleteButtons = screen.getAllByLabelText('Hapus akun Dr. H. Muhammad Ilyas, M.A.');
    await act(async () => {
      fireEvent.click(deleteButtons[0]);
    });

    // Alert should reject action
    expect(screen.getByText('Aksi Ditolak')).toBeInTheDocument();
    expect(
      screen.getByText('Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan!')
    ).toBeInTheDocument();

    // Account remains
    const stored = userManagementService.getUserAccounts();
    expect(stored.some((a) => a.id === 'usr-self')).toBe(true);
  });

  it('permanently deletes account without auto-resurrection on subsequent getUserAccounts or ensureCompleteCanonicalAccounts', async () => {
    // Target user to delete
    const accountToDelete: UserAccount = {
      id: 'usr-acc-salman-test',
      profile_id: 'prof-salman-test',
      employee_id: 'emp-salman-test',
      full_name: 'Ustadz Dr. Salman Al Farisi, M.Pd.I',
      email: 'salman.alfarisi@tibyan.sch.id',
      role_code: 'pegawai',
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    userManagementService.saveUserAccounts([accountToDelete]);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const deleteBtn = screen.getAllByLabelText('Hapus akun Ustadz Dr. Salman Al Farisi, M.Pd.I')[0];
    await act(async () => {
      fireEvent.click(deleteBtn);
    });

    const confirmBtn = screen.getByRole('button', { name: 'Ya, Hapus Akun' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Akun Berhasil Dihapus')).toBeInTheDocument();
    });

    // 1. Verify removed from getUserAccounts()
    const accountsAfter = userManagementService.getUserAccounts();
    expect(accountsAfter.some((a) => a.email === 'salman.alfarisi@tibyan.sch.id')).toBe(false);

    // 2. Verify NOT resurrected by ensureCompleteCanonicalAccounts()
    const canonicalAfter = userManagementService.ensureCompleteCanonicalAccounts();
    expect(canonicalAfter.some((a) => a.email === 'salman.alfarisi@tibyan.sch.id')).toBe(false);

    // 3. Verify NOT resurrected by fetchRemoteSupabaseProfiles()
    const remoteAfter = await userManagementService.fetchRemoteSupabaseProfiles();
    expect(remoteAfter.some((a) => a.email === 'salman.alfarisi@tibyan.sch.id')).toBe(false);
  });

  it('deletes all sibling duplicate accounts for the same employee identity and calls Supabase RPC', async () => {
    const cfgSpy = vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: { success: true, deleted_profiles_count: 2 },
      error: null,
    } as never);

    const siblingAccounts: UserAccount[] = [
      {
        id: 'usr-suhendri-1',
        profile_id: 'prof-suhendri-real-1',
        employee_id: 'emp-suhendri-real',
        full_name: 'SUHENDRI, S.Pd.I, M.Sos.',
        email: 'suhendri.001@attibyan.sch.id',
        role_code: 'super_admin',
        role_codes: ['super_admin', 'pegawai'],
        role_name: 'Super Admin, Pegawai',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'usr-suhendri-2',
        profile_id: 'prof-suhendri-real-2',
        employee_id: 'emp-suhendri-real',
        full_name: 'SUHENDRI, S.Pd.I, M.Sos.',
        email: 'suhendri@tibyan.sch.id',
        role_code: 'pegawai',
        role_codes: ['pegawai'],
        role_name: 'Pegawai / Guru',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    userManagementService.saveUserAccounts(siblingAccounts);

    render(
      <>
        <NativeModal />
        <AdminUsersPage />
      </>
    );

    const deleteBtns = screen.getAllByLabelText('Hapus akun SUHENDRI, S.Pd.I, M.Sos.');
    await act(async () => {
      fireEvent.click(deleteBtns[0]);
    });

    const confirmBtn = screen.getByRole('button', { name: 'Ya, Hapus Akun' });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Akun Berhasil Dihapus')).toBeInTheDocument();
    });

    // Both sibling accounts should be removed
    const stored = userManagementService.getUserAccounts();
    expect(stored.some((a) => a.email === 'suhendri.001@attibyan.sch.id')).toBe(false);
    expect(stored.some((a) => a.email === 'suhendri@tibyan.sch.id')).toBe(false);
    expect(stored.some((a) => a.employee_id === 'emp-suhendri-real')).toBe(false);

    // Supabase RPC should have been invoked
    expect(rpcSpy).toHaveBeenCalledWith(
      'delete_user_account_admin',
      expect.objectContaining({
        p_email: expect.any(String),
      })
    );

    rpcSpy.mockRestore();
    cfgSpy.mockRestore();
  });

  it('clears tombstone and allows re-creation when Admin creates an account for the employee', async () => {
    const account: UserAccount = {
      id: 'usr-recreate-1',
      profile_id: 'prof-recreate-1',
      employee_id: 'emp-099',
      full_name: 'Budi Santoso',
      email: 'budi.santoso@tibyan.sch.id',
      role_code: 'pegawai',
      role_name: 'Pegawai / Guru',
      status: 'active',
      is_placeholder_email: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    userManagementService.saveUserAccounts([account]);
    await userManagementService.deleteUserAccount(account.id);

    // Verify tombstone is recorded
    expect(
      userManagementService.isAccountDeletedTombstone({
        email: 'budi.santoso@tibyan.sch.id',
        employee_id: 'emp-099',
      })
    ).toBe(true);

    // Now admin re-creates account
    const reCreated = await userManagementService.createUserAccount({
      employee_id: 'emp-099',
      full_name: 'Budi Santoso',
      email: 'budi.santoso@tibyan.sch.id',
      role_code: 'pegawai',
      status: 'active',
    });

    expect(reCreated).toBeDefined();
    // Tombstone should now be cleared
    expect(
      userManagementService.isAccountDeletedTombstone({
        email: 'budi.santoso@tibyan.sch.id',
        employee_id: 'emp-099',
      })
    ).toBe(false);

    // Account should be in getUserAccounts()
    const stored = userManagementService.getUserAccounts();
    expect(stored.some((a) => a.email === 'budi.santoso@tibyan.sch.id')).toBe(true);
  });
});
