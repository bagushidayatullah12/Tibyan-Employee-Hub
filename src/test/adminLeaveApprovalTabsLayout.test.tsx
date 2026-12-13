import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { leaveService } from '../modules/leave/leaveService';
import { employeeService } from '../modules/employees/employeeService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import type { Profile, RoleAssignment } from '../types/auth';

const syntheticProfile: Profile = {
  id: 'profile-test-hr',
  auth_user_id: 'auth-test-hr',
  employee_id: 'emp-test-hr',
  institution_id: '11111111-1111-1111-1111-111111111111',
  full_name: 'Tester Admin HR',
  email: 'tester.hr@example.test',
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const syntheticAdminHrRoles: RoleAssignment[] = [
  {
    id: 'role-assign-hr',
    profile_id: 'profile-test-hr',
    role_id: 'role-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: '11111111-1111-1111-1111-111111111111',
    scope_type: 'institution',
    scope_id: '11111111-1111-1111-1111-111111111111',
    created_at: '2026-01-01T00:00:00Z',
  },
];

describe('AdminLeaveApprovalsPage Tab Bar Layout & Precision Guard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      profile: syntheticProfile,
      roles: syntheticAdminHrRoles,
      assignedRoles: syntheticAdminHrRoles,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Cabang Uji',
        slug: 'cabang-uji',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });

    vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue([]);
    vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue([]);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);
    vi.spyOn(unitLeaveQuotaService, 'getUnitLeaveQuotas').mockReturnValue([]);
    vi.spyOn(unitLeaveQuotaService, 'getEmployeeLeaveOverrides').mockReturnValue([]);
  });

  it('merender container tab pill tunggal tanpa flex-wrap dengan tinggi h-9 seragam pada Persetujuan Cuti & Konfigurasi Cuti Admin HR, serta mempertahankan 5 tab pada Super Admin', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    const hrApprovalTabsContainer = await screen.findByTestId('leave-approval-tabs');
    expect(hrApprovalTabsContainer.className).toContain('rounded-full');
    expect(hrApprovalTabsContainer.className).not.toContain('flex-wrap');

    const hrApprovalTabButtons = [
      screen.getByRole('button', { name: /Antrean Persetujuan/i }),
      screen.getByRole('button', { name: /Pegawai Sedang Cuti/i }),
      screen.getByRole('button', { name: /Riwayat Cuti/i }),
    ];

    for (const btn of hrApprovalTabButtons) {
      expect(btn.className).toContain('h-9');
      expect(btn.className).toContain('rounded-full');
      expect(btn.className).toContain('shrink-0');
      expect(btn.className).toContain('whitespace-nowrap');
    }

    expect(screen.queryByRole('button', { name: /Rekapitulasi Cabang/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delegasi Wewenang/i })).not.toBeInTheDocument();
    expect(hrApprovalTabButtons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(hrApprovalTabButtons[0].className).toContain('bg-[#064e3b]');

    fireEvent.click(hrApprovalTabButtons[2]);
    await waitFor(() => {
      expect(hrApprovalTabButtons[2]).toHaveAttribute('aria-pressed', 'true');
      expect(hrApprovalTabButtons[2].className).toContain('bg-[#064e3b]');
      expect(hrApprovalTabButtons[0]).toHaveAttribute('aria-pressed', 'false');
    });

    unmount();

    // Super Admin tetap mempertahankan kelima tab tanpa perubahan
    const superAdminRoles: RoleAssignment[] = [
      {
        id: 'role-assign-sa',
        profile_id: 'profile-test-sa',
        role_id: 'role-sa',
        role_code: 'super_admin',
        role_name: 'Super Admin',
        institution_id: null,
        scope_type: 'global',
        scope_id: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    act(() => {
      useAuthStore.setState({
        roles: superAdminRoles,
        assignedRoles: superAdminRoles,
        activeRoleCode: 'super_admin',
      });
    });

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    const superAdminTabButtons = [
      screen.getByRole('button', { name: /Antrean Persetujuan/i }),
      screen.getByRole('button', { name: /Rekapitulasi Cabang/i }),
      screen.getByRole('button', { name: /Delegasi Wewenang/i }),
      screen.getByRole('button', { name: /Konfigurasi Kuota Unit & Divisi/i }),
      screen.getByRole('button', { name: /Override Jatah Cuti Pegawai/i }),
    ];

    for (const btn of superAdminTabButtons) {
      expect(btn.className).toContain('h-9');
      expect(btn.className).toContain('rounded-full');
      expect(btn.className).toContain('shrink-0');
      expect(btn.className).toContain('whitespace-nowrap');
    }

    fireEvent.click(superAdminTabButtons[4]);
    await waitFor(() => {
      expect(superAdminTabButtons[4]).toHaveAttribute('aria-pressed', 'true');
      expect(superAdminTabButtons[4].className).toContain('bg-[#064e3b]');
    });
  });

  it('menampilkan tombol stepper geser horizontal saat konten tab overflow baik di LTR maupun Arabic RTL', async () => {
    render(
      <MemoryRouter>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    const tabsContainer = await screen.findByTestId('leave-approval-tabs');
    const scrollTrack = tabsContainer.querySelector('.overflow-x-auto') as HTMLDivElement | null;
    expect(scrollTrack).not.toBeNull();
    if (!scrollTrack) return;

    Object.defineProperty(scrollTrack, 'scrollWidth', { configurable: true, value: 960 });
    Object.defineProperty(scrollTrack, 'clientWidth', { configurable: true, value: 320 });
    Object.defineProperty(scrollTrack, 'scrollLeft', { configurable: true, writable: true, value: 0 });

    fireEvent(window, new Event('resize'));

    const nextBtnLtr = await within(tabsContainer).findByRole('button', {
      name: /Geser daftar tab ke akhir/i,
    });
    expect(nextBtnLtr.className).toContain('w-9 h-9');

    scrollTrack.scrollLeft = 200;
    fireEvent.scroll(scrollTrack);

    const prevBtnLtr = await within(tabsContainer).findByRole('button', {
      name: /Geser daftar tab ke awal/i,
    });
    expect(prevBtnLtr.className).toContain('w-9 h-9');

    act(() => {
      useUIStore.setState({ locale: 'ar' });
    });
    await waitFor(() => {
      expect(
        within(tabsContainer).getByRole('button', { name: /التبويبات التالية/i })
      ).toBeInTheDocument();
      expect(
        within(tabsContainer).getByRole('button', { name: /التبويبات السابقة/i })
      ).toBeInTheDocument();
    });
  });

  it('guard sumber: leave-approval-tabs tidak lagi menggabungkan flex-wrap dengan rounded-full', () => {
    const sourcePath = path.resolve(
      process.cwd(),
      'src/pages/admin/AdminLeaveApprovalsPage.tsx'
    );
    const source = fs.readFileSync(sourcePath, 'utf8');
    const match = source.match(/data-testid="leave-approval-tabs"[\s\S]{0,300}className="([^"]+)"/);
    expect(match).not.toBeNull();
    const containerClass = match?.[1] ?? '';
    expect(containerClass).toContain('rounded-full');
    expect(containerClass).not.toContain('flex-wrap');
  });
});
