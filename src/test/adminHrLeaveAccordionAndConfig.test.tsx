import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { useNativeModalStore } from '../stores/useNativeModalStore';
import {
  getNavigationForRoles,
  isAdminHrLeaveAccordionRole,
} from '../modules/auth/scopeResolver';
import { leaveService } from '../modules/leave/leaveService';
import { employeeService } from '../modules/employees/employeeService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import {
  formatLocalIsoDate,
  isRequestActiveOnDate,
  computeOnLeaveDayProgress,
  isRequestInMonthlyPeriod,
} from '../utils/leaveAdminViewUtils';
import type { Profile, RoleAssignment, RoleCode } from '../types/auth';
import type { Employee } from '../types/employee';
import type { LeaveRequest } from '../types/leave';

const IKHWAN_ID = '11111111-1111-1111-1111-111111111111';
const AKHWAT_ID = '22222222-2222-2222-2222-222222222222';

function offsetIsoDate(baseDate: Date, deltaDays: number): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
  return formatLocalIsoDate(d);
}

function makeRole(roleCode: RoleCode, institutionId: string | null = IKHWAN_ID): RoleAssignment {
  return {
    id: `ra-${roleCode}`,
    profile_id: `prof-${roleCode}`,
    role_id: `role-${roleCode}`,
    role_code: roleCode,
    role_name: roleCode,
    institution_id: roleCode === 'super_admin' || roleCode === 'pembina_yayasan' ? null : institutionId,
    scope_type: roleCode === 'super_admin' || roleCode === 'pembina_yayasan' ? 'global' : 'institution',
    scope_id: null,
    created_at: '2026-01-01T00:00:00Z',
  };
}

const syntheticHrProfile: Profile = {
  id: 'prof-test-admin-hr',
  auth_user_id: 'auth-test-admin-hr',
  employee_id: 'emp-test-hr',
  institution_id: IKHWAN_ID,
  full_name: 'Fulan Admin HR Uji',
  email: 'admin.hr.uji@example.test',
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const syntheticEmployees: Employee[] = [
  {
    id: 'emp-syn-1',
    institution_id: IKHWAN_ID,
    employee_code: 'SYN-IKH-001',
    full_name: 'Fulan Pertama Uji',
    gender: 'L',
    email: 'fulan.pertama@example.test',
    employment_status: 'permanent',
    joined_date: '2022-01-01',
    active: true,
    created_at: '2022-01-01T00:00:00Z',
    updated_at: '2022-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-syn-1',
      employee_id: 'emp-syn-1',
      institution_id: IKHWAN_ID,
      unit_id: 'u-syn-1',
      position_id: 'p-syn-1',
      is_primary: true,
      effective_from: '2022-01-01',
      created_at: '2022-01-01T00:00:00Z',
      unit: { id: 'u-syn-1', name: 'Unit Pengajaran Uji' },
      division: { id: 'd-syn-1', name: 'Divisi Akademik Uji' },
    },
  },
  {
    id: 'emp-syn-2',
    institution_id: AKHWAT_ID,
    employee_code: 'SYN-AKH-002',
    full_name: 'Fulanah Kedua Uji',
    gender: 'P',
    email: 'fulanah.kedua@example.test',
    employment_status: 'permanent',
    joined_date: '2023-01-01',
    active: true,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-syn-2',
      employee_id: 'emp-syn-2',
      institution_id: AKHWAT_ID,
      unit_id: 'u-syn-2',
      position_id: 'p-syn-2',
      is_primary: true,
      effective_from: '2023-01-01',
      created_at: '2023-01-01T00:00:00Z',
      unit: { id: 'u-syn-2', name: 'Unit Tata Usaha Uji' },
      division: { id: 'd-syn-2', name: 'Divisi Administrasi Uji' },
    },
  },
];

function buildSyntheticRequests(now = new Date()): LeaveRequest[] {
  const year = now.getFullYear();
  const prevMonthDate = new Date(year, now.getMonth() - 1, 10);
  const prevMonthStart = formatLocalIsoDate(prevMonthDate);
  const prevMonthEnd = offsetIsoDate(prevMonthDate, 1);

  return [
    // 1. Pending leave request -> Antrean Persetujuan
    {
      id: 'req-syn-pending',
      employee_id: 'emp-syn-1',
      institution_id: IKHWAN_ID,
      leave_type_id: 'lt-1',
      start_date: offsetIsoDate(now, 5),
      end_date: offsetIsoDate(now, 6),
      duration_days: 2,
      reason: 'Pengajuan cuti menunggu persetujuan',
      status: 'submitted',
      is_retroactive: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      employee: {
        id: 'emp-syn-1',
        full_name: 'Fulan Pertama Uji',
        employee_code: 'SYN-IKH-001',
        unit_name: 'Unit Pengajaran Uji',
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
      approval_instance: {
        id: 'ai-pending',
        entity_type: 'leave_request',
        entity_id: 'req-syn-pending',
        current_step: 2,
        total_steps: 2,
        status: 'pending',
        steps: [
          {
            id: 'st-p-1',
            instance_id: 'ai-pending',
            step_number: 1,
            step_label: 'Persetujuan Kepala Unit',
            approver_role: 'kepala_unit',
            status: 'approved',
          },
          {
            id: 'st-p-2',
            instance_id: 'ai-pending',
            step_number: 2,
            step_label: 'Persetujuan Final Admin HR',
            approver_role: 'admin_hr',
            status: 'pending',
          },
        ],
      },
    },
    // 2. Approved & currently on leave TODAY -> Pegawai Sedang Cuti + Riwayat bulan ini
    {
      id: 'req-syn-onleave-today',
      employee_id: 'emp-syn-1',
      institution_id: IKHWAN_ID,
      leave_type_id: 'lt-1',
      start_date: offsetIsoDate(now, -1),
      end_date: offsetIsoDate(now, 1),
      duration_days: 3,
      reason: 'Urusan keluarga disetujui final Admin HR',
      status: 'approved',
      is_retroactive: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      employee: {
        id: 'emp-syn-1',
        full_name: 'Fulan Pertama Uji',
        employee_code: 'SYN-IKH-001',
        unit_name: 'Unit Pengajaran Uji',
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
      approval_instance: {
        id: 'ai-approved-today',
        entity_type: 'leave_request',
        entity_id: 'req-syn-onleave-today',
        current_step: 2,
        total_steps: 2,
        status: 'approved',
        steps: [
          {
            id: 'st-a-1',
            instance_id: 'ai-approved-today',
            step_number: 1,
            step_label: 'Persetujuan Kepala Unit',
            approver_role: 'kepala_unit',
            approver_name: 'Kaunit Uji',
            status: 'approved',
          },
          {
            id: 'st-a-2',
            instance_id: 'ai-approved-today',
            step_number: 2,
            step_label: 'Persetujuan Final Admin HR',
            approver_role: 'admin_hr',
            approver_name: 'Fulan Admin HR Uji',
            status: 'approved',
            action_date: now.toISOString(),
          },
        ],
      },
    },
    // 3. Historical approved request from PREVIOUS month -> Riwayat bulan sebelumnya
    {
      id: 'req-syn-prev-month',
      employee_id: 'emp-syn-2',
      institution_id: AKHWAT_ID,
      leave_type_id: 'lt-1',
      start_date: prevMonthStart,
      end_date: prevMonthEnd,
      duration_days: 2,
      reason: 'Riwayat cuti bulan lalu',
      status: 'approved',
      is_retroactive: false,
      created_at: prevMonthDate.toISOString(),
      updated_at: prevMonthDate.toISOString(),
      employee: {
        id: 'emp-syn-2',
        full_name: 'Fulanah Kedua Uji',
        employee_code: 'SYN-AKH-002',
        unit_name: 'Unit Tata Usaha Uji',
        division_name: 'Divisi Administrasi Uji',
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
    // 4. Rejected request in current month -> Riwayat Cuti (status Ditolak)
    {
      id: 'req-syn-rejected',
      employee_id: 'emp-syn-2',
      institution_id: AKHWAT_ID,
      leave_type_id: 'lt-1',
      start_date: offsetIsoDate(now, 0),
      end_date: offsetIsoDate(now, 0),
      duration_days: 1,
      reason: 'Jadwal kegiatan padat',
      status: 'rejected',
      is_retroactive: false,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      employee: {
        id: 'emp-syn-2',
        full_name: 'Fulanah Kedua Uji',
        employee_code: 'SYN-AKH-002',
        unit_name: 'Unit Tata Usaha Uji',
        division_name: 'Divisi Administrasi Uji',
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
    profile: { ...syntheticHrProfile, id: `prof-${roleCode}` },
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

describe('Admin HR Accordion Cuti, Persetujuan Cuti, Riwayat Bulanan & Konfigurasi Cuti Pegawai', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useNativeModalStore.getState().closeModal();
    useUIStore.setState({ locale: 'id', theme: 'light', isSidebarOpen: true, activeViewMode: 'admin' });
    setRoleSession('admin_hr');
  });

  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Utility Functions (leaveAdminViewUtils)', () => {
    it('mendeteksi pegawai sedang cuti pada tanggal target, progres hari, dan irisan riwayat bulanan lintas bulan', () => {
      const crossMonthReq = {
        id: 'req-cross',
        employee_id: 'emp-1',
        institution_id: IKHWAN_ID,
        leave_type_id: 'lt-1',
        start_date: '2026-10-30',
        end_date: '2026-11-02',
        duration_days: 4,
        reason: 'Cuti lintas bulan',
        status: 'approved' as const,
        is_retroactive: false,
        created_at: '2026-10-20T00:00:00Z',
        updated_at: '2026-10-21T00:00:00Z',
      };

      expect(isRequestActiveOnDate(crossMonthReq, '2026-10-31')).toBe(true);
      expect(isRequestActiveOnDate(crossMonthReq, '2026-11-02')).toBe(true);
      expect(isRequestActiveOnDate(crossMonthReq, '2026-11-03')).toBe(false);

      const progress = computeOnLeaveDayProgress(crossMonthReq, '2026-11-01');
      expect(progress.dayNumber).toBe(3);
      expect(progress.totalDays).toBe(4);
      expect(progress.remainingDays).toBe(1);
      expect(progress.isLastDay).toBe(false);
      expect(progress.returnDateIso).toBe('2026-11-03');

      // Irisan bulan Oktober DAN November 2026, bukan Desember
      expect(isRequestInMonthlyPeriod(crossMonthReq, 2026, 10)).toBe(true);
      expect(isRequestInMonthlyPeriod(crossMonthReq, 2026, 11)).toBe(true);
      expect(isRequestInMonthlyPeriod(crossMonthReq, 2026, 12)).toBe(false);
      expect(isRequestInMonthlyPeriod(crossMonthReq, 2026, 'all')).toBe(true);
    });
  });

  describe('2. Isolasi Role — Accordion Cuti HANYA untuk Admin HR', () => {
    it('menampilkan menu Accordion "Cuti" berisi "Persetujuan Cuti" dan "Konfigurasi Cuti Pegawai" pada AdminSidebar khusus Admin HR', () => {
      const hrRoles = [makeRole('admin_hr')];
      expect(isAdminHrLeaveAccordionRole(hrRoles, 'admin_hr')).toBe(true);

      const nav = getNavigationForRoles(hrRoles, { institutionId: IKHWAN_ID, activeRoleCode: 'admin_hr' });
      const leaveItem = nav.flatMap((s) => s.items).find((i) => i.id === 'leave');
      expect(leaveItem?.labelId).toBe('Cuti');
      expect(leaveItem?.children?.map((c) => ({ label: c.labelId, path: c.path }))).toEqual([
        { label: 'Persetujuan Cuti', path: '/leave' },
        { label: 'Konfigurasi Cuti Pegawai', path: '/leave/config' },
      ]);

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminSidebar />
        </MemoryRouter>
      );

      const accordionBtn = screen.getByTestId('nav-accordion-leave');
      expect(accordionBtn).toHaveTextContent('Cuti');
      expect(accordionBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('nav-accordion-panel-leave')).not.toBeInTheDocument();

      // Klik Accordion "Cuti" -> membuka 2 sub-menu
      fireEvent.click(accordionBtn);
      expect(accordionBtn).toHaveAttribute('aria-expanded', 'true');
      const panel = screen.getByTestId('nav-accordion-panel-leave');
      expect(within(panel).getByTestId('nav-subitem-leave-approvals')).toHaveAttribute('href', '/leave');
      expect(within(panel).getByTestId('nav-subitem-leave-approvals')).toHaveTextContent('Persetujuan Cuti');
      expect(within(panel).getByTestId('nav-subitem-leave-config')).toHaveAttribute('href', '/leave/config');
      expect(within(panel).getByTestId('nav-subitem-leave-config')).toHaveTextContent('Konfigurasi Cuti Pegawai');
    });

    it('menampilkan Accordion "Cuti" pada mobile Menu Lainnya (/menu) khusus Admin HR', () => {
      render(
        <MemoryRouter initialEntries={['/menu']}>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      const mobileAccordion = screen.getByTestId('menu-accordion-leave');
      expect(mobileAccordion).toHaveTextContent('Cuti');
      expect(screen.getByTestId('menu-subitem-leave-approvals')).toHaveAttribute('href', '/leave');
      expect(screen.getByTestId('menu-subitem-leave-config')).toHaveAttribute('href', '/leave/config');
    });

    it('TIDAK mengubah menu maupun tab cuti pada role selain Admin HR (Super Admin, Pimpinan, Kadiv, Kaunit, Pembina)', () => {
      const otherRoles: RoleCode[] = [
        'super_admin',
        'pimpinan_pesantren',
        'kepala_divisi',
        'kepala_unit',
        'pembina_yayasan',
      ];

      for (const roleCode of otherRoles) {
        setRoleSession(roleCode);
        const roleList = [makeRole(roleCode)];
        expect(isAdminHrLeaveAccordionRole(roleList, roleCode)).toBe(false);

        const nav = getNavigationForRoles(roleList, { institutionId: IKHWAN_ID, activeRoleCode: roleCode });
        const leaveItem = nav.flatMap((s) => s.items).find((i) => i.id === 'leave');
        expect(leaveItem?.children, `${roleCode} tidak boleh memiliki accordion cuti`).toBeUndefined();

        render(
          <MemoryRouter initialEntries={['/leave']}>
            <AdminSidebar />
          </MemoryRouter>
        );
        expect(screen.queryByTestId('nav-accordion-leave')).not.toBeInTheDocument();
        cleanup();
      }

      // Verifikasi halaman AdminLeaveApprovalsPage pada Super Admin masih mempertahankan Delegasi Wewenang & Rekapitulasi Cabang
      setRoleSession('super_admin');
      vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue([]);
      vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue([]);
      vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
      vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([]);

      render(
        <MemoryRouter initialEntries={['/leave']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );
      expect(screen.getByRole('button', { name: /Rekapitulasi Cabang/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Delegasi Wewenang/i })).toBeInTheDocument();
      expect(screen.queryByTestId('tab-employees-on-leave')).not.toBeInTheDocument();
      expect(screen.queryByTestId('tab-leave-history')).not.toBeInTheDocument();
    });
  });

  describe('3. Admin HR — Persetujuan Cuti (/leave): Antrean, Pegawai Sedang Cuti & Riwayat Bulanan (Tanpa Delegasi & Rekapitulasi Cabang)', () => {
    it('menampilkan tepat 3 tab (Antrean Persetujuan, Pegawai Sedang Cuti, Riwayat Cuti), menghapus Delegasi Wewenang & Rekapitulasi Cabang, dan menyaring riwayat per bulan', async () => {
      const now = new Date();
      const syntheticReqs = buildSyntheticRequests(now);

      vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue(syntheticReqs);
      vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue(syntheticReqs);
      vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
      vi.spyOn(employeeService, 'getEmployees').mockResolvedValue(syntheticEmployees);

      render(
        <MemoryRouter initialEntries={['/leave']}>
          <Routes>
            <Route path="/leave" element={<AdminLeaveApprovalsPage />} />
            <Route path="/leave/config" element={<AdminLeaveApprovalsPage />} />
          </Routes>
        </MemoryRouter>
      );

      // Header Persetujuan Cuti tanpa pendelegasian wewenang
      expect(screen.getByRole('heading', { name: 'Persetujuan Cuti' })).toBeInTheDocument();
      expect(screen.queryByText(/pendelegasian wewenang/i)).not.toBeInTheDocument();

      // Pastikan Delegasi Wewenang & Rekapitulasi Cabang sudah DIHAPUS untuk Admin HR
      expect(screen.queryByRole('button', { name: /Delegasi Wewenang/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Rekapitulasi Cabang/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId('tab-quota-config')).not.toBeInTheDocument();
      expect(screen.queryByTestId('tab-employee-overrides')).not.toBeInTheDocument();

      // Tepat 3 tab pada Persetujuan Cuti
      const queueTab = screen.getByTestId('tab-leave-queue');
      const onLeaveTab = screen.getByTestId('tab-employees-on-leave');
      const historyTab = screen.getByTestId('tab-leave-history');

      expect(queueTab).toHaveTextContent('Antrean Persetujuan');
      expect(onLeaveTab).toHaveTextContent('Pegawai Sedang Cuti');
      expect(onLeaveTab).toHaveTextContent('1');
      expect(historyTab).toHaveTextContent('Riwayat Cuti');
      expect(historyTab).toHaveTextContent('2');

      // 1. Tab Antrean Persetujuan hanya menampilkan pengajuan pending
      expect(screen.getByText('Pengajuan cuti menunggu persetujuan')).toBeInTheDocument();
      expect(screen.queryByText('Riwayat cuti bulan lalu')).not.toBeInTheDocument();

      // 2. Tab Pegawai Sedang Cuti hanya menampilkan pegawai yang cutinya aktif hari ini
      fireEvent.click(onLeaveTab);
      const onLeaveSection = await screen.findByTestId('employees-on-leave-section');
      expect(within(onLeaveSection).getByText('Fulan Pertama Uji')).toBeInTheDocument();
      expect(within(onLeaveSection).getByText(/Hari ke-2 dari 3/i)).toBeInTheDocument();
      expect(within(onLeaveSection).queryByText('Fulanah Kedua Uji')).not.toBeInTheDocument();

      // 3. Tab Riwayat Cuti dengan filter bulanan
      fireEvent.click(historyTab);
      const historySection = await screen.findByTestId('leave-history-section');
      expect(within(historySection).getByTestId('leave-history-monthly-toolbar')).toBeInTheDocument();
      // Bulan ini memiliki 2 riwayat (1 approved today + 1 rejected today), bulan lalu tidak tampil
      expect(within(historySection).getByText('Urusan keluarga disetujui final Admin HR')).toBeInTheDocument();
      expect(within(historySection).getByText('Jadwal kegiatan padat')).toBeInTheDocument();
      expect(within(historySection).queryByText('Riwayat cuti bulan lalu')).not.toBeInTheDocument();

      // Klik "Bulan Sebelumnya" -> menampilkan riwayat bulan lalu!
      fireEvent.click(within(historySection).getByTestId('btn-history-prev-month'));
      await waitFor(() => {
        expect(within(historySection).getByText('Riwayat cuti bulan lalu')).toBeInTheDocument();
        expect(within(historySection).queryByText('Jadwal kegiatan padat')).not.toBeInTheDocument();
      });

      // Klik "Bulan Ini" -> kembali ke bulan saat ini
      fireEvent.click(within(historySection).getByTestId('btn-history-current-month'));
      await waitFor(() => {
        expect(within(historySection).getByText('Urusan keluarga disetujui final Admin HR')).toBeInTheDocument();
      });
    });
  });

  describe('4. Admin HR — Konfigurasi Cuti Pegawai (/leave/config): Kuota Unit & Override Tambah/Kembalikan Cuti Disetujui Final', () => {
    it('menampilkan tepat 2 tab dan mendukung penambahan jatah sekaligus pengembalian jatah cuti yang sudah disetujui final oleh Admin HR', async () => {
      const now = new Date();
      const currentYear = now.getFullYear();
      const syntheticReqs = buildSyntheticRequests(now);

      localStorage.setItem('tibyan_leave_requests', JSON.stringify(syntheticReqs));
      vi.spyOn(leaveService, 'getCachedLeaveRequests').mockReturnValue(syntheticReqs);
      vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue(syntheticReqs);
      vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);
      vi.spyOn(employeeService, 'getEmployees').mockResolvedValue(syntheticEmployees);

      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      // Header Konfigurasi Cuti Pegawai & tepat 2 tab
      expect(screen.getByRole('heading', { name: 'Konfigurasi Cuti Pegawai' })).toBeInTheDocument();
      expect(screen.getByTestId('tab-quota-config')).toHaveTextContent('Konfigurasi Kuota Unit & Divisi');
      const overrideTab = screen.getByTestId('tab-employee-overrides');
      expect(overrideTab).toHaveTextContent('Override Jatah Cuti Pegawai');
      expect(screen.queryByTestId('tab-leave-queue')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Delegasi Wewenang/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Rekapitulasi Cabang/i })).not.toBeInTheDocument();

      // Pindah ke tab Override Jatah Cuti Pegawai
      fireEvent.click(overrideTab);
      await screen.findByTestId('employee-overrides-section');

      // Buka modal override untuk Fulan Pertama Uji (yang memiliki 3 hari cuti disetujui final oleh Admin HR)
      const overrideEmpBtn = await screen.findByTestId('btn-override-emp-syn-1');
      fireEvent.click(overrideEmpBtn);

      // Daftar cuti disetujui final oleh Admin HR muncul di dalam modal
      const approvedList = await screen.findByTestId('approved-leaves-restore-list');
      expect(within(approvedList).getByText(/Urusan keluarga disetujui final Admin HR/i)).toBeInTheDocument();

      // 1. Klik "Kembalikan +3 Hr" pada pengajuan cuti yang sudah disetujui final Admin HR
      fireEvent.click(screen.getByTestId('btn-restore-approved-req-req-syn-onleave-today'));
      expect(screen.getByTestId('restore-feedback-note')).toHaveTextContent(/Pengembalian \+3 hari/i);

      // 2. Sekaligus tambah jatah cuti pegawai (+2 Hari dari standar 12 -> 14 Hari)
      fireEvent.click(screen.getByRole('button', { name: '+2 Hari' }));

      // Simpan override
      fireEvent.click(screen.getByTestId('btn-submit-override'));

      await waitFor(() => {
        const saved = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-syn-1', currentYear);
        expect(saved).not.toBeNull();
        expect(saved?.annual_leave_quota).toBe(14);
        // Karena pengajuan cuti disetujui final telah ditransisikan menjadi 'returned' (Dikembalikan),
        // used_leave_adjustment bernilai 0 agar pengajuan cuti masa depan tidak mendapat hari gratis palsu.
        expect(saved?.used_leave_adjustment).toBe(0);
        expect(saved?.returned_request_ids).toContain('req-syn-onleave-today');
        expect(saved?.reason).toMatch(/disetujui pada alur akhir oleh Admin HR/i);
      });

      // Verifikasi status pengajuan di penyimpanan lokal telah berubah menjadi 'returned'
      const storedAfter = JSON.parse(localStorage.getItem('tibyan_leave_requests') || '[]') as LeaveRequest[];
      const returnedReq = storedAfter.find((r) => r.id === 'req-syn-onleave-today');
      expect(returnedReq?.status).toBe('returned');
      expect(returnedReq?.returned_days).toBe(3);

      // Verifikasi saldo akhir via leaveService.getLeaveBalances:
      // entitlement 14, used 0 (3 hari dikembalikan), pending 2 (req-syn-pending), remaining 12
      const balances = await leaveService.getLeaveBalances('emp-syn-1', currentYear);
      const annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
      expect(annualBal?.entitlement).toBe(14);
      expect(annualBal?.used).toBe(0);
      expect(annualBal?.pending).toBe(2);
      expect(annualBal?.remaining).toBe(12);
    });
  });
});
