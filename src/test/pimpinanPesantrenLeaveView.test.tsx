import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import {
  getNavigationForRoles,
  isPimpinanPesantrenRole,
} from '../modules/auth/scopeResolver';
import { leaveService } from '../modules/leave/leaveService';
import { employeeService } from '../modules/employees/employeeService';
import { formatLocalIsoDate } from '../utils/leaveAdminViewUtils';
import type { Profile, RoleAssignment, RoleCode } from '../types/auth';
import type { LeaveRequest } from '../types/leave';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

function offsetIsoDate(baseDate: Date, deltaDays: number): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
  return formatLocalIsoDate(d);
}

function makeRole(roleCode: RoleCode, institutionId: string | null = IKHWAN_ID): RoleAssignment {
  return {
    id: `ra-pim-${roleCode}`,
    profile_id: `prof-pim-${roleCode}`,
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: roleCode,
    institution_id: roleCode === 'super_admin' || roleCode === 'pembina_yayasan' ? null : institutionId,
    scope_type: roleCode === 'super_admin' || roleCode === 'pembina_yayasan' ? 'global' : 'institution',
    scope_id: null,
    created_at: '2026-01-01T00:00:00Z',
  };
}

const syntheticPimpinanProfile: Profile = {
  id: 'prof-test-pimpinan',
  auth_user_id: 'auth-test-pimpinan',
  employee_id: 'emp-test-pimpinan',
  institution_id: IKHWAN_ID,
  full_name: 'Fulan Pimpinan Uji',
  email: 'pimpinan.uji@example.test',
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function buildSyntheticRequests(now = new Date()): LeaveRequest[] {
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 12);
  const twoMonthsAgoDate = new Date(now.getFullYear(), now.getMonth() - 2, 15);

  return [
    {
      id: 'req-pim-pending',
      employee_id: 'emp-pim-1',
      institution_id: IKHWAN_ID,
      leave_type_id: 'lt-1',
      start_date: offsetIsoDate(now, 4),
      end_date: offsetIsoDate(now, 5),
      duration_days: 2,
      reason: 'Antrean cuti menunggu Pimpinan Pesantren',
      status: 'submitted',
      is_retroactive: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      employee: {
        id: 'emp-pim-1',
        full_name: 'Fulan Antrean Uji',
        employee_code: 'SYN-PIM-001',
        unit_name: 'Unit Diniyah Uji',
        division_name: 'Divisi Pendidikan Uji',
      },
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
    },
    {
      id: 'req-pim-onleave',
      employee_id: 'emp-pim-2',
      institution_id: IKHWAN_ID,
      leave_type_id: 'lt-1',
      start_date: offsetIsoDate(now, -1),
      end_date: offsetIsoDate(now, 2),
      duration_days: 4,
      reason: 'Sedang cuti urusan keluarga hari ini',
      status: 'approved',
      is_retroactive: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      employee: {
        id: 'emp-pim-2',
        full_name: 'Fulan Sedang Cuti Uji',
        employee_code: 'SYN-PIM-002',
        unit_name: 'Unit Asrama Uji',
        division_name: 'Divisi Kesantrian Uji',
      },
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
    },
    {
      id: 'req-pim-prev-month',
      employee_id: 'emp-pim-3',
      institution_id: IKHWAN_ID,
      leave_type_id: 'lt-1',
      start_date: formatLocalIsoDate(prevMonthDate),
      end_date: offsetIsoDate(prevMonthDate, 1),
      duration_days: 2,
      reason: 'Riwayat cuti bulan lalu pimpinan',
      status: 'approved',
      is_retroactive: false,
      created_at: prevMonthDate.toISOString(),
      updated_at: prevMonthDate.toISOString(),
      employee: {
        id: 'emp-pim-3',
        full_name: 'Fulan Bulan Lalu Uji',
        employee_code: 'SYN-PIM-003',
        unit_name: 'Unit Kurikulum Uji',
        division_name: 'Divisi Akademik Uji',
      },
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
    },
    {
      id: 'req-pim-two-months-ago',
      employee_id: 'emp-pim-4',
      institution_id: AKHWAT_ID,
      leave_type_id: 'lt-1',
      start_date: formatLocalIsoDate(twoMonthsAgoDate),
      end_date: formatLocalIsoDate(twoMonthsAgoDate),
      duration_days: 1,
      reason: 'Riwayat cuti dua bulan lalu ditolak',
      status: 'rejected',
      is_retroactive: false,
      created_at: twoMonthsAgoDate.toISOString(),
      updated_at: twoMonthsAgoDate.toISOString(),
      employee: {
        id: 'emp-pim-4',
        full_name: 'Fulanah Dua Bulan Lalu Uji',
        employee_code: 'SYN-PIM-004',
        unit_name: 'Unit Tahfidz Uji',
        division_name: 'Divisi Tahfidz Uji',
      },
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
    },
  ];
}

function setRoleSession(roleCode: RoleCode) {
  const roleList = [makeRole(roleCode)];
  useAuthStore.setState({
    profile: { ...syntheticPimpinanProfile, id: `prof-${roleCode}` },
    roles: roleList,
    assignedRoles: roleList,
    activeRoleCode: roleCode,
    shellKind: roleCode === 'pegawai' ? 'employee' : 'admin',
    isAuthenticated: true,
    activeInstitution: {
      id: IKHWAN_ID,
      name: 'Ponpes At Tibyan Ikhwan',
      slug: 'ponpes-at-tibyan-ikhwan',
      branch_type: 'ikhwan',
      active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  });
}

describe('Pimpinan Pesantren — Persetujuan Cuti (Pegawai Sedang Cuti & Riwayat Cuti dengan Month Picker)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useNativeModalStore.getState().closeModal();
    useUIStore.setState({ locale: 'id', theme: 'light', isSidebarOpen: true, activeViewMode: 'admin' });
    setRoleSession('pimpinan_pesantren');
  });

  afterEach(() => {
    cleanup();
  });

  it('mempertahankan sidebar datar "Persetujuan Cuti" (bukan Accordion) pada akun Pimpinan Pesantren', () => {
    const roles = [makeRole('pimpinan_pesantren')];
    expect(isPimpinanPesantrenRole(roles, 'pimpinan_pesantren')).toBe(true);

    const nav = getNavigationForRoles(roles, {
      institutionId: IKHWAN_ID,
      activeRoleCode: 'pimpinan_pesantren',
    });
    const leaveItem = nav.flatMap((s) => s.items).find((i) => i.id === 'leave');
    expect(leaveItem?.labelId).toBe('Persetujuan Cuti');
    expect(leaveItem?.children).toBeUndefined();

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminSidebar />
      </MemoryRouter>
    );

    const sidebar = screen.getByTestId('admin-sidebar');
    expect(within(sidebar).getByText('Persetujuan Cuti')).toBeInTheDocument();
    expect(screen.queryByTestId('nav-accordion-leave')).not.toBeInTheDocument();
  });

  it('menghapus Rekapitulasi Cabang & Delegasi Wewenang untuk Pimpinan Pesantren dan menggantinya dengan Pegawai Sedang Cuti & Riwayat Cuti (Month Picker)', async () => {
    const now = new Date();
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 12);
    const twoMonthsAgoDate = new Date(now.getFullYear(), now.getMonth() - 2, 15);
    const prevMonthIso = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;
    const twoMonthsAgoIso = `${twoMonthsAgoDate.getFullYear()}-${String(twoMonthsAgoDate.getMonth() + 1).padStart(2, '0')}`;

    const syntheticReqs = buildSyntheticRequests(now);
    vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue(syntheticReqs);
    vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue(syntheticReqs);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    // Header bersih tanpa menyebut pendelegasian wewenang & tanpa mobile switcher Konfigurasi Admin HR
    expect(screen.getByRole('heading', { name: 'Persetujuan Cuti' })).toBeInTheDocument();
    expect(screen.queryByText(/pendelegasian wewenang/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-hr-leave-mobile-switcher')).not.toBeInTheDocument();

    // Tab Rekapitulasi Cabang, Delegasi Wewenang, Konfigurasi Kuota, dan Override TIDAK tampil
    expect(screen.queryByRole('button', { name: /Rekapitulasi Cabang/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delegasi Wewenang/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delegasi Baru/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-quota-config')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-employee-overrides')).not.toBeInTheDocument();

    // Tepat 3 tab: Antrean Persetujuan, Pegawai Sedang Cuti, Riwayat Cuti
    const queueTab = screen.getByTestId('tab-leave-queue');
    const onLeaveTab = screen.getByTestId('tab-employees-on-leave');
    const historyTab = screen.getByTestId('tab-leave-history');

    expect(queueTab).toHaveTextContent('Antrean Persetujuan');
    expect(onLeaveTab).toHaveTextContent('Pegawai Sedang Cuti');
    expect(onLeaveTab).toHaveTextContent('1');
    expect(historyTab).toHaveTextContent('Riwayat Cuti');
    expect(historyTab).toHaveTextContent('1');

    // 1. Antrean Persetujuan menampilkan pengajuan pending
    expect(screen.getByText('Antrean cuti menunggu Pimpinan Pesantren')).toBeInTheDocument();

    // 2. Pegawai Sedang Cuti menampilkan hanya pegawai yang cuti hari ini
    fireEvent.click(onLeaveTab);
    const onLeaveSection = await screen.findByTestId('employees-on-leave-section');
    expect(within(onLeaveSection).getByText('Fulan Sedang Cuti Uji')).toBeInTheDocument();
    expect(within(onLeaveSection).getByText(/Hari ke-2 dari 4/i)).toBeInTheDocument();
    expect(within(onLeaveSection).queryByText('Fulan Antrean Uji')).not.toBeInTheDocument();

    // 3. Riwayat Cuti dengan Month Picker (<input type="month">)
    fireEvent.click(historyTab);
    const historySection = await screen.findByTestId('leave-history-section');
    const monthPicker = within(historySection).getByTestId('history-month-picker') as HTMLInputElement;
    expect(monthPicker.type).toBe('month');

    // Bulan ini hanya menampilkan cuti disetujui bulan ini & TIDAK menampilkan tombol Kembalikan Jatah (khusus Admin HR)
    expect(within(historySection).getByText('Sedang cuti urusan keluarga hari ini')).toBeInTheDocument();
    expect(within(historySection).queryByText('Riwayat cuti bulan lalu pimpinan')).not.toBeInTheDocument();
    expect(within(historySection).queryByRole('button', { name: /Kembalikan Jatah/i })).not.toBeInTheDocument();

    // Pilih bulan lalu menggunakan Month Picker -> menampilkan riwayat bulan lalu
    fireEvent.change(monthPicker, { target: { value: prevMonthIso } });
    await waitFor(() => {
      expect(within(historySection).getByText('Riwayat cuti bulan lalu pimpinan')).toBeInTheDocument();
      expect(within(historySection).queryByText('Sedang cuti urusan keluarga hari ini')).not.toBeInTheDocument();
    });

    // Pilih 2 bulan lalu menggunakan Month Picker -> menampilkan riwayat ditolak dua bulan lalu
    fireEvent.change(monthPicker, { target: { value: twoMonthsAgoIso } });
    await waitFor(() => {
      expect(within(historySection).getByText('Riwayat cuti dua bulan lalu ditolak')).toBeInTheDocument();
      expect(within(historySection).queryByText('Riwayat cuti bulan lalu pimpinan')).not.toBeInTheDocument();
    });

    // Kosongkan Month Picker -> menampilkan Semua Bulan pada tahun tersebut
    fireEvent.change(monthPicker, { target: { value: '' } });
    await waitFor(() => {
      expect(within(historySection).getByText('Sedang cuti urusan keluarga hari ini')).toBeInTheDocument();
    });
  });

  it('TIDAK mempengaruhi role lain (Super Admin, Kepala Divisi, Kepala Unit, Pembina tetap mempertahankan Rekapitulasi Cabang & Delegasi Wewenang)', () => {
    vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue([]);
    vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue([]);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);

    const unaffectedRoles: RoleCode[] = [
      'super_admin',
      'kepala_divisi',
      'kepala_unit',
      'pembina_yayasan',
    ];

    for (const roleCode of unaffectedRoles) {
      setRoleSession(roleCode);
      expect(isPimpinanPesantrenRole([makeRole(roleCode)], roleCode)).toBe(false);

      render(
        <MemoryRouter initialEntries={['/leave']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      expect(
        screen.getByRole('button', { name: /Rekapitulasi Cabang/i }),
        `${roleCode} tetap mempertahankan Rekapitulasi Cabang`
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Delegasi Wewenang/i }),
        `${roleCode} tetap mempertahankan Delegasi Wewenang`
      ).toBeInTheDocument();
      expect(screen.queryByTestId('tab-employees-on-leave')).not.toBeInTheDocument();
      expect(screen.queryByTestId('tab-leave-history')).not.toBeInTheDocument();
      cleanup();
    }
  });
});
