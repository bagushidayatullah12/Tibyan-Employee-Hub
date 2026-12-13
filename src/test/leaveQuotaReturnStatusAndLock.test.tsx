import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { EmployeeLeavePage } from '../pages/employee/EmployeeLeavePage';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import { leaveService, mergeLeaveRequests } from '../modules/leave/leaveService';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import { employeeService } from '../modules/employees/employeeService';
import {
  encodeQuotaReturnedReason,
  parseQuotaReturnedMarker,
  normalizeReturnedLeaveFields,
  getEffectiveConsumedLeaveDays,
  isRequestActiveOnDate,
  isHistoricalLeaveRequest,
  formatLocalIsoDate,
} from '../utils/leaveAdminViewUtils';
import type { Employee } from '../types/employee';
import type { LeaveRequest } from '../types/leave';
import type { Profile, RoleAssignment } from '../types/auth';

const rootDir = path.resolve(__dirname, '../..');
const IKHWAN_ID = DEFAULT_INSTITUTIONS[0].id;

const hrProfile: Profile = {
  id: 'prof-hr-return-test',
  auth_user_id: 'auth-hr-return-test',
  employee_id: 'emp-hr-return-test',
  institution_id: IKHWAN_ID,
  full_name: 'Admin HR Uji Pengembalian',
  email: 'adminhr.return@example.test',
  phone: null,
  avatar_url: null,
  status: 'active',
  preferred_language: 'id',
  preferred_theme: 'light',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const hrRoles: RoleAssignment[] = [
  {
    id: 'ra-hr-return',
    profile_id: hrProfile.id,
    role_id: 'r-hr',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    institution_id: IKHWAN_ID,
    scope_type: 'institution',
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

const syntheticEmp: Employee = {
  id: 'emp-ret-001',
  institution_id: IKHWAN_ID,
  employee_code: 'TYB-TEST-901',
  full_name: 'Pegawai Uji Pengembalian',
  email: 'pegawai.return@example.test',
  gender: 'L',
  employment_status: 'permanent',
  joined_date: '2024-01-01',
  active: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  primary_assignment: {
    id: 'asg-ret-001',
    employee_id: 'emp-ret-001',
    institution_id: IKHWAN_ID,
    unit_id: 'unit-it-syn',
    position_id: 'pos-it-syn',
    is_primary: true,
    effective_from: '2024-01-01',
    created_at: '2026-01-01T00:00:00.000Z',
    unit: { id: 'unit-it-syn', name: 'Unit Operator Uji' },
    division: { id: 'div-adm-syn', name: 'Divisi Administrasi Uji' },
  },
};

function buildApprovedLeave(overrides: Partial<LeaveRequest> = {}): LeaveRequest {
  const todayIso = formatLocalIsoDate(new Date());
  return {
    id: 'req-ret-sakit-1',
    employee_id: syntheticEmp.id,
    institution_id: IKHWAN_ID,
    leave_type_id: 'lt-sakit-pendek',
    start_date: todayIso,
    end_date: todayIso,
    duration_days: 1,
    reason: '[Cuti Sakit Jangka Pendek] Demam uji',
    status: 'approved',
    is_retroactive: false,
    created_at: `${todayIso}T01:00:00.000Z`,
    updated_at: `${todayIso}T03:00:00.000Z`,
    employee: {
      id: syntheticEmp.id,
      full_name: syntheticEmp.full_name,
      employee_code: syntheticEmp.employee_code,
      unit_name: 'Unit Operator Uji',
      division_name: 'Divisi Administrasi Uji',
    },
    leave_type: {
      id: 'lt-sakit-pendek',
      code: 'cuti_sakit_jangka_pendek',
      name: 'Cuti Sakit Jangka Pendek',
      default_quota: 14,
      requires_attachment: false,
      min_notice_days: 0,
      allows_retroactive: true,
      max_retroactive_days: 3,
      is_paid: true,
      active: true,
    },
    approval_instance: {
      id: 'inst-ret-1',
      entity_type: 'leave_request',
      entity_id: 'req-ret-sakit-1',
      current_step: 2,
      total_steps: 2,
      status: 'approved',
      steps: [
        {
          id: 'st-ret-1',
          instance_id: 'inst-ret-1',
          step_number: 1,
          step_label: 'Persetujuan Kepala Divisi',
          approver_role: 'kepala_divisi',
          approver_name: 'Kadiv Uji',
          status: 'approved',
          action_date: `${todayIso}T02:00:00.000Z`,
        },
        {
          id: 'st-ret-2',
          instance_id: 'inst-ret-1',
          step_number: 2,
          step_label: 'Verifikasi & Pencatatan Kuota Admin HR',
          approver_role: 'admin_hr',
          approver_name: hrProfile.full_name,
          status: 'approved',
          action_date: `${todayIso}T03:00:00.000Z`,
        },
      ],
    },
    ...overrides,
  };
}

describe('Perbaikan Mendalam Pengembalian Jatah Cuti -> Status "Dikembalikan" & Kunci Tombol Anti-Refund Ganda', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUIStore.setState({ locale: 'id' });
    useAuthStore.setState({
      profile: hrProfile,
      roles: hrRoles,
      assignedRoles: hrRoles,
      activeRoleCode: 'admin_hr',
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'hr',
      shellKind: 'admin',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('1. Riwayat Cuti (/leave): Kembalikan Jatah via Kembalikan Penuh (100%) mengubah status menjadi "Dikembalikan", menonaktifkan tombol, dan menghapus dari Sedang Cuti', async () => {
    const reqSakit = buildApprovedLeave();
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([reqSakit]));
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([syntheticEmp]);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    // Pindah ke tab Riwayat Cuti
    fireEvent.click(await screen.findByTestId('tab-leave-history'));
    const historySection = await screen.findByTestId('leave-history-section');

    // Awalnya status "Disetujui" pada baris tabel dan tombol "Kembalikan Jatah" aktif
    const tbody = historySection.querySelector('tbody')!;
    expect(within(tbody).getByText('Disetujui')).toBeInTheDocument();
    const restoreBtn = within(historySection).getByTestId(`btn-restore-from-history-${reqSakit.id}`);
    expect(restoreBtn).not.toBeDisabled();

    // Klik tombol "Kembalikan Jatah" pada baris riwayat
    fireEvent.click(restoreBtn);

    // Di dalam modal, klik "Kembalikan Penuh (100%)" lalu "Simpan Override Jatah Cuti"
    const fullBtn = await screen.findByTestId('btn-restore-full-quota');
    fireEvent.click(fullBtn);
    expect(screen.getByTestId(`badge-pending-return-${reqSakit.id}`)).toHaveTextContent(
      /Akan Dikembalikan \(\+1 Hr\)/i
    );

    fireEvent.click(screen.getByTestId('btn-submit-override'));

    // Setelah disimpan: status berubah menjadi "Dikembalikan", tombol aktif hilang, dan tombol terkunci (disabled)
    await waitFor(() => {
      expect(
        within(historySection).getByTestId(`leave-history-status-returned-${reqSakit.id}`)
      ).toHaveTextContent('Dikembalikan');
      expect(
        within(historySection).queryByTestId(`btn-restore-from-history-${reqSakit.id}`)
      ).not.toBeInTheDocument();

      const disabledBtn = within(historySection).getByTestId(
        `btn-restore-from-history-disabled-${reqSakit.id}`
      );
      expect(disabledBtn).toBeDisabled();
      expect(disabledBtn).toHaveAttribute('aria-disabled', 'true');
      expect(disabledBtn).toHaveTextContent('Sudah Dikembalikan');
    });

    // Klik tombol yang sudah disabled TIDAK membuka modal lagi
    fireEvent.click(
      within(historySection).getByTestId(`btn-restore-from-history-disabled-${reqSakit.id}`)
    );
    expect(screen.queryByTestId('btn-submit-override')).not.toBeInTheDocument();

    // Ringkasan bulanan mencatat 1 pengajuan dikembalikan (+1 hari)
    expect(within(historySection).getByTestId('history-summary-returned')).toHaveTextContent('1');

    // Filter status "Dikembalikan" menampilkan baris tersebut
    fireEvent.change(within(historySection).getByTestId('history-status-select'), {
      target: { value: 'returned' },
    });
    expect(
      within(historySection).getByTestId(`leave-history-status-returned-${reqSakit.id}`)
    ).toBeInTheDocument();

    // Pengajuan yang sudah dikembalikan tidak lagi dianggap sedang cuti hari ini
    const storedAfter = JSON.parse(localStorage.getItem('tibyan_leave_requests') || '[]') as LeaveRequest[];
    expect(isRequestActiveOnDate(storedAfter[0])).toBe(false);
    expect(isHistoricalLeaveRequest(storedAfter[0])).toBe(true);
  });

  it('2. Penyembuhan retroaktif + bebas hari gratis palsu: pegawai yang sebelumnya punya used_leave_adjustment=-1 tetap bisa memulihkan status pengajuan & cuti baru dihitung akurat', async () => {
    const year = new Date().getFullYear();
    const reqSakit = buildApprovedLeave();
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([reqSakit]));

    // Simulasi kondisi eksisting user (sudah pernah override -1 namun status pengajuan masih approved)
    unitLeaveQuotaService.setEmployeeLeaveOverride({
      employee_id: syntheticEmp.id,
      year,
      annual_leave_quota: 12,
      used_leave_adjustment: -1,
      reason: 'Override lama sebelum perbaikan',
    });

    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([syntheticEmp]);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByTestId('tab-leave-history'));
    const historySection = await screen.findByTestId('leave-history-section');
    fireEvent.click(within(historySection).getByTestId(`btn-restore-from-history-${reqSakit.id}`));

    // Tombol per-pengajuan tidak boleh mati meski usedDays awal = 0 karena adjustment lama = -1
    const perReqBtn = await screen.findByTestId(`btn-restore-approved-req-${reqSakit.id}`);
    expect(perReqBtn).not.toBeDisabled();
    fireEvent.click(perReqBtn);
    fireEvent.click(screen.getByTestId('btn-submit-override'));

    await waitFor(() => {
      const ov = unitLeaveQuotaService.getEmployeeLeaveOverride(syntheticEmp.id, year);
      expect(ov?.used_leave_adjustment).toBe(0);
      expect(ov?.returned_request_ids).toContain(reqSakit.id);
    });

    // Simulasikan pengajuan cuti tahunan baru 2 hari yang disetujui di bulan berikutnya
    const storedNow = JSON.parse(localStorage.getItem('tibyan_leave_requests') || '[]') as LeaveRequest[];
    const newFutureLeave = buildApprovedLeave({
      id: 'req-future-annual-2d',
      leave_type_id: 'lt-1',
      duration_days: 2,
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
    });
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([...storedNow, newFutureLeave]));

    const balances = await leaveService.getLeaveBalances(syntheticEmp.id, year);
    const annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
    // Harus tepat terpakai 2, sisa 10 (tidak boleh 1/11 akibat kredit hantu -1!)
    expect(annualBal?.used).toBe(2);
    expect(annualBal?.remaining).toBe(10);
  });

  it('3. Cuti Khusus (mis. Cuti Menikah 7 Hari) yang dikembalikan dari Riwayat Cuti ikut berstatus Dikembalikan & terkunci tanpa merusak kuota cuti tahunan', async () => {
    const reqMenikah = buildApprovedLeave({
      id: 'req-ret-menikah-7d',
      leave_type_id: 'lt-menikah',
      duration_days: 7,
      reason: 'Menikah uji',
      leave_type: {
        id: 'lt-menikah',
        code: 'cuti_menikah',
        name: 'Cuti Menikah (7 Hari)',
        default_quota: 7,
        requires_attachment: false,
        min_notice_days: 14,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
    });
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([reqMenikah]));
    vi.spyOn(employeeService, 'getEmployees').mockResolvedValue([syntheticEmp]);
    vi.spyOn(leaveService, 'getDelegations').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/leave']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByTestId('tab-leave-history'));
    const historySection = await screen.findByTestId('leave-history-section');
    fireEvent.click(within(historySection).getByTestId(`btn-restore-from-history-${reqMenikah.id}`));

    // Pengajuan Cuti Menikah muncul sebagai Pengajuan Dipilih di modal
    const perReqBtn = await screen.findByTestId(`btn-restore-approved-req-${reqMenikah.id}`);
    fireEvent.click(perReqBtn);
    fireEvent.click(screen.getByTestId('btn-submit-override'));

    await waitFor(() => {
      expect(
        within(historySection).getByTestId(`leave-history-status-returned-${reqMenikah.id}`)
      ).toHaveTextContent('Dikembalikan');
      expect(
        within(historySection).getByTestId(`btn-restore-from-history-disabled-${reqMenikah.id}`)
      ).toBeDisabled();
    });
  });

  it('4. Anti-refund ganda pada service layer, fallback marker pre-Migration 060, dan prioritas mergeLeaveRequests', async () => {
    const req = buildApprovedLeave({ id: 'req-idempotent-1', duration_days: 4 });
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([req]));

    // Pengembalian sebagian (2 dari 4 hari)
    const first = await leaveService.returnApprovedLeaveRequests(
      [{ request_id: req.id, returned_days: 2, mode: 'half', reason: 'Kembali masuk lebih awal' }],
      { id: hrProfile.id, full_name: hrProfile.full_name }
    );
    expect(first.returnedRequests).toHaveLength(1);
    expect(first.returnedRequests[0].status).toBe('returned');
    expect(first.returnedRequests[0].returned_days).toBe(2);
    expect(getEffectiveConsumedLeaveDays(first.returnedRequests[0])).toBe(2);

    // Panggilan kedua pada request yang sama WAJIB dilewati (anti-double-refund)
    const second = await leaveService.returnApprovedLeaveRequests(
      [{ request_id: req.id, returned_days: 4, mode: 'full', reason: 'Percobaan ganda' }],
      { id: hrProfile.id, full_name: hrProfile.full_name }
    );
    expect(second.returnedRequests).toHaveLength(0);
    expect(second.skippedAlreadyReturnedIds).toEqual([req.id]);

    // Round-trip fallback marker pre-Migration 060
    const encoded = encodeQuotaReturnedReason('Batal cuti mendadak', 3, 'full', 'Admin HR Uji');
    const parsed = parseQuotaReturnedMarker(encoded);
    expect(parsed).toEqual({
      returnedDays: 3,
      mode: 'full',
      actorName: 'Admin HR Uji',
      reason: 'Batal cuti mendadak',
    });

    const hydrated = normalizeReturnedLeaveFields({
      ...req,
      status: 'approved',
      cancelled_at: '2026-11-22T02:00:00.000Z',
      cancelled_reason: encoded,
    });
    expect(hydrated.status).toBe('returned');
    expect(hydrated.returned_days).toBe(3);
    expect(hydrated.returned_by_name).toBe('Admin HR Uji');

    // mergeLeaveRequests tidak boleh menurunkan status 'returned' kembali ke 'approved'
    const merged = mergeLeaveRequests([req], [first.returnedRequests[0]]);
    expect(merged[0].status).toBe('returned');
  });

  it('5. Portal Pegawai (/my-leave) menampilkan status "Dikembalikan", tab filter Dikembalikan, dan catatan pengembalian HR', async () => {
    const returnedReq = buildApprovedLeave({
      id: 'req-emp-view-returned',
      status: 'returned',
      returned_days: 1,
      returned_at: '2026-11-22T02:00:00.000Z',
      returned_by_name: 'Admin HR Uji',
      returned_reason: 'Batal cuti atas permintaan pegawai',
    });
    localStorage.setItem('tibyan_leave_requests', JSON.stringify([returnedReq]));
    vi.spyOn(leaveService, 'getLeaveRequests').mockResolvedValue([returnedReq]);

    useAuthStore.setState({
      profile: {
        ...hrProfile,
        id: 'prof-emp-ret',
        employee_id: syntheticEmp.id,
        full_name: syntheticEmp.full_name,
        email: syntheticEmp.email,
      },
      roles: [
        {
          id: 'ra-peg-ret',
          profile_id: 'prof-emp-ret',
          role_id: 'r-peg',
          role_code: 'pegawai',
          role_name: 'Pegawai',
          institution_id: IKHWAN_ID,
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      activeRoleCode: 'pegawai',
      shellKind: 'employee',
      primaryDashboard: 'employee',
    });

    render(
      <MemoryRouter initialEntries={['/my-leave']}>
        <EmployeeLeavePage />
      </MemoryRouter>
    );

    const returnedTab = await screen.findByRole('tab', { name: 'Dikembalikan' });
    fireEvent.click(returnedTab);

    await waitFor(() => {
      expect(screen.getAllByText('Dikembalikan').length).toBeGreaterThanOrEqual(2);
      expect(
        screen.getByText(/Jatah cuti \(\+1 Hari\) telah dikembalikan oleh Admin HR Uji/i)
      ).toBeInTheDocument();
    });
  });

  it('6. Migration 060 mendefinisikan status returned, kolom audit, dan RPC SECURITY DEFINER anti-double-refund', () => {
    const sql060 = fs.readFileSync(
      path.join(rootDir, 'supabase/migrations/060_leave_quota_returned_status.sql'),
      'utf-8'
    );
    expect(sql060).toContain("'returned'");
    expect(sql060).toContain('returned_at TIMESTAMPTZ');
    expect(sql060).toContain('returned_reason TEXT');
    expect(sql060).toContain('returned_days INTEGER');
    expect(sql060).toContain('CREATE OR REPLACE FUNCTION public.return_approved_leave_request_quota');
    expect(sql060).toContain('ALREADY_RETURNED');
    expect(sql060).toContain('FORBIDDEN_SCOPE');
    expect(sql060).toContain('LEAVE_QUOTA_RETURNED');
    expect(sql060).toContain('REVOKE ALL ON FUNCTION public.return_approved_leave_request_quota');
  });
});
