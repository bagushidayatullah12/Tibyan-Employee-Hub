import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MigrationAndUATPage } from '@/pages/admin/MigrationAndUATPage';
import { migrationService } from '@/services/migrationService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { Profile, RoleAssignment } from '@/types/auth';

const syntheticSuperAdminProfile: Profile = {
  id: 'profile-test-migration-sa',
  auth_user_id: 'auth-test-migration-sa',
  employee_id: 'emp-test-migration-sa',
  institution_id: '11111111-1111-1111-1111-111111111111',
  full_name: 'Tester Super Admin Migrasi',
  email: 'tester.migrasi@example.test',
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const syntheticSuperAdminRoles: RoleAssignment[] = [
  {
    id: 'role-test-sa',
    profile_id: 'profile-test-migration-sa',
    role_id: 'role-sa',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    scope_id: null,
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('MigrationAndUATPage — Responsive Layout, Typography & Button Standardization', () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    migrationService._resetMockStore();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      profile: syntheticSuperAdminProfile,
      roles: syntheticSuperAdminRoles,
      assignedRoles: syntheticSuperAdminRoles,
      activeRoleCode: 'super_admin',
      isAuthenticated: true,
      isLoading: false,
      authTransition: 'idle',
    });
  });

  it('uses valid --nx-* surface tokens without undefined raised/sunken vars and avoids outer shell double padding', () => {
    const srcPath = path.resolve(process.cwd(), 'src/pages/admin/MigrationAndUATPage.tsx');
    const source = fs.readFileSync(srcPath, 'utf-8');

    expect(source).not.toContain('--nx-surface-raised');
    expect(source).not.toContain('--nx-surface-sunken');
    expect(source).not.toContain('<div className="p-4 md:p-8 space-y-6 w-full">');
    expect(source).toContain('<PageHeader');
  });

  it('renders standardized PageHeader, wrapped rounded-[20px] tab tray with h-9 buttons, and mobile-safe validation console', async () => {
    render(
      <MemoryRouter>
        <MigrationAndUATPage />
      </MemoryRouter>
    );

    const h1 = await screen.findByRole('heading', {
      level: 1,
      name: /Migrasi Data Historis/i,
    });
    expect(h1.className).toContain('nx-display-title');

    const tabsTray = screen.getByTestId('migration-tabs');
    expect(tabsTray.className).toContain('rounded-[20px]');
    expect(tabsTray.className).toContain('flex-wrap');
    expect(tabsTray.className).not.toContain('rounded-full');

    const tabButtons = tabsTray.querySelectorAll('button');
    expect(tabButtons).toHaveLength(4);
    tabButtons.forEach((btn) => {
      expect(btn.className).toContain('h-9');
      expect(btn.className).toContain('rounded-full');
    });

    const dryRunBtn = screen.getByTestId('btn-run-dry-run');
    expect(dryRunBtn.className).toContain('h-9');
    expect(dryRunBtn.className).toContain('whitespace-nowrap');
    expect(dryRunBtn.className).toContain('w-full');
    expect(dryRunBtn.className).toContain('sm:w-auto');
    expect(dryRunBtn.className).toContain('bg-[#064e3b]');

    // Run dry-run and verify KPI summary + responsive staging preview render
    fireEvent.click(dryRunBtn);
    await waitFor(() => {
      expect(screen.getByText(/Pratinjau Hasil Staging/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Commit Batch ke Basis Data' }).className).toContain('h-9');
  });

  it('renders clear empty state when archive sources are empty instead of leaving blank box', async () => {
    vi.spyOn(migrationService, 'getSources').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <MigrationAndUATPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('0 Berkas Terdaftar')).toBeInTheDocument();
    expect(screen.getByText('Belum Ada Berkas Arsip Terdaftar')).toBeInTheDocument();
  });

  it('renders Reconciliation, 12 Domain Templates, and UAT tabs cleanly with standardized h-9 controls', async () => {
    render(
      <MemoryRouter>
        <MigrationAndUATPage />
      </MemoryRouter>
    );

    // Tab 2: Reconciliation
    const reconTab = await screen.findByTestId('migration-tab-reconciliation');
    fireEvent.click(reconTab);
    expect(
      await screen.findByRole('heading', { name: /Laporan Selisih & Rekonsiliasi/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Segarkan' }).className).toContain('h-9');

    // Tab 3: Templates (12 Domains)
    const templatesTab = screen.getByTestId('migration-tab-templates');
    fireEvent.click(templatesTab);
    expect(await screen.findByText('12 Domain Baku')).toBeInTheDocument();
    const downloadBtns = screen.getAllByRole('button', { name: 'Unduh Template' });
    expect(downloadBtns).toHaveLength(12);
    downloadBtns.forEach((btn) => {
      expect(btn.className).toContain('h-9');
    });

    // Tab 4: UAT & Sign-Off + Filter Empty State Reset
    const uatTab = screen.getByTestId('migration-tab-uat');
    fireEvent.click(uatTab);
    expect(await screen.findByText('6 Role Disahkan')).toBeInTheDocument();
    const searchInput = screen.getByPlaceholderText('Cari skenario uji...');
    expect(searchInput.className).toContain('h-9');
    expect(searchInput.className).toContain('neuo-search-input');

    fireEvent.change(searchInput, { target: { value: 'kata-kunci-tidak-ada' } });
    expect(await screen.findByText('Skenario Uji Tidak Ditemukan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filter' }));
    expect(screen.queryByText('Skenario Uji Tidak Ditemukan')).toBeNull();
  });

  it('displays error recovery state with retry action when loading fails', async () => {
    vi.spyOn(migrationService, 'getSources').mockRejectedValueOnce(new Error('Koneksi terputus'));

    render(
      <MemoryRouter>
        <MigrationAndUATPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Gagal Memuat Data Impor & Kelayakan')).toBeInTheDocument();
    expect(screen.getByText('Koneksi terputus')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coba Lagi' }).className).toContain('h-9');
  });
});
