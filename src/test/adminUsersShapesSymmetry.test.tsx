import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { userManagementService } from '@/services/userManagementService';
import type { Profile, RoleAssignment } from '@/types/auth';

const syntheticSuperAdminProfile: Profile = {
  id: 'profile-test-users-shape',
  auth_user_id: 'auth-test-users-shape',
  employee_id: 'emp-test-users-shape',
  institution_id: '11111111-1111-1111-1111-111111111111',
  full_name: 'Tester Manajemen Pengguna',
  email: 'tester.users@example.test',
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const syntheticSuperAdminRoles: RoleAssignment[] = [
  {
    id: 'role-test-users-shape',
    profile_id: 'profile-test-users-shape',
    role_id: 'role-sa',
    role_code: 'super_admin',
    role_name: 'Super Admin',
    institution_id: null,
    scope_type: 'global',
    scope_id: null,
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('AdminUsersPage — Background Shapes, Symmetry, and Proportional Controls', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    userManagementService.saveUserAccounts([
      {
        id: 'usr-shape-1',
        profile_id: 'prof-shape-1',
        employee_code: 'TYB-001',
        full_name: 'Ustadz Ahmad Tester',
        email: 'ahmad.tester@example.test',
        role_code: 'pegawai',
        role_name: 'Pegawai',
        branch_name: 'Ponpes At Tibyan Ikhwan',
        status: 'active',
        is_placeholder_email: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);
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

  it('does NOT paint an opaque bg-[var(--nx-canvas)] box over AdminShell seamless gold wash', () => {
    const srcPath = path.resolve(process.cwd(), 'src/pages/admin/AdminUsersPage.tsx');
    const source = fs.readFileSync(srcPath, 'utf-8');

    expect(source).not.toContain('bg-[var(--nx-canvas)] min-h-screen');
    expect(source).not.toContain('border-2 border-[var(--nx-ink)]');

    const { container } = render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    const rootEl = container.firstElementChild as HTMLElement;
    expect(rootEl).toBeTruthy();
    expect(rootEl.className).not.toContain('bg-[var(--nx-canvas)]');
    expect(rootEl.className).toContain('min-w-0');
  });

  it('uses symmetrical h-9 pill shapes across header actions, bootstrap controls, search/filters, and rounded-[20px] card surfaces', () => {
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    const badgeText = screen.getByText('User Accounts');
    expect(badgeText.className).toContain('rounded-full');
    expect(badgeText.className).toContain('bg-[var(--nx-surface)]');

    const headerButtonLabels = [
      'Cadangan Akun',
      'Sinkronkan Akun',
      'Unduh PDF Pengguna',
      'Ekspor CSV',
      'Konfigurasi Email',
      'Reset ke 145 Akun Resmi',
      'Buat Akun Massal',
      'Buat Akun Perorangan',
    ];

    for (const label of headerButtonLabels) {
      const btn = screen.getByRole('button', { name: new RegExp(label, 'i') });
      expect(btn.className).toContain('h-9');
      expect(btn.className).toContain('rounded-full');
      expect(btn.className).toContain('whitespace-nowrap');
    }

    const searchInput = screen.getByPlaceholderText(/Cari nama pegawai/i);
    expect(searchInput.className).toContain('h-9');
    expect(searchInput.className).toContain('rounded-full');
    expect(searchInput.className).toContain('neuo-search-input');

    const roleBtn = screen.getByTestId('user-table-role-btn-usr-shape-1');
    const mobileRoleBtn = screen.getByTestId('user-card-role-btn-usr-shape-1');
    expect(roleBtn.className).toContain('w-8');
    expect(roleBtn.className).toContain('h-8');
    expect(mobileRoleBtn.className).toContain('w-8');
    expect(mobileRoleBtn.className).toContain('h-8');
  });
});
