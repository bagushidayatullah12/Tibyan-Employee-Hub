import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { unitLeaveQuotaService } from '../modules/leave/unitLeaveQuotaService';
import { leaveService } from '../modules/leave/leaveService';
import { employeeMetricService } from '../modules/dashboard/services/employeeMetricService';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { EmployeeLeavePage } from '../pages/employee/EmployeeLeavePage';
import { EmployeeLeaveOverrideModal } from '../components/leave/EmployeeLeaveOverrideModal';
import { useAuthStore } from '../stores/useAuthStore';
import type { RoleAssignment } from '../types/auth';
import type { Employee } from '../types/employee';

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

const mockStaffList: Employee[] = [
  {
    id: 'emp-target-1',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-001',
    full_name: 'Ustadz Ahmad Al-Farisi',
    gender: 'L',
    email: 'ahmad.farisi@tibyan.sch.id',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    created_at: '2020-01-01T00:00:00Z',
    updated_at: '2020-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-1',
      employee_id: 'emp-target-1',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'unit-1',
      position_id: 'pos-1',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2020-01-01T00:00:00Z',
      unit: { id: 'unit-1', name: 'Unit Asrama & Kepesantrenan' },
      division: { id: 'div-1', name: 'Kesantrian & Asrama' },
    },
  },
  {
    id: 'emp-target-2',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_code: 'TYB-IKH-002',
    full_name: 'Ustadz Budi Pratama',
    gender: 'L',
    email: 'budi.pratama@tibyan.sch.id',
    employment_status: 'permanent',
    joined_date: '2021-01-01',
    active: true,
    created_at: '2021-01-01T00:00:00Z',
    updated_at: '2021-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-2',
      employee_id: 'emp-target-2',
      institution_id: '11111111-1111-1111-1111-111111111111',
      unit_id: 'unit-2',
      position_id: 'pos-2',
      is_primary: true,
      effective_from: '2021-01-01',
      created_at: '2021-01-01T00:00:00Z',
      unit: { id: 'unit-2', name: 'Unit Tahfidz & Quran' },
      division: { id: 'div-2', name: 'Tahfidz Al-Qur`an' },
    },
  },
];

describe('Fitur Override Kuota dan Jatah Cuti Pegawai untuk Admin HR', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    useAuthStore.setState({
      profile: {
        id: 'prof-hr-1',
        employee_id: 'emp-hr-01',
        full_name: 'Fattah Alisyahputra, S.Pd.',
        email: 'fattah@tibyan.sch.id',
        status: 'active',
        institution_id: '11111111-1111-1111-1111-111111111111',
        auth_user_id: 'auth-hr-1',
        preferred_language: 'id',
        preferred_theme: 'light',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: adminHrRoles,
      assignedRoles: adminHrRoles,
      activeRoleCode: 'admin_hr',
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });
  });

  describe('1. unitLeaveQuotaService - Engine Override Kuota Pegawai', () => {
    it('mengembalikan array kosong ketika belum ada override tersimpan', () => {
      const overrides = unitLeaveQuotaService.getEmployeeLeaveOverrides();
      expect(overrides).toEqual([]);
    });

    it('berhasil menyimpan override jatah cuti pegawai dengan alasan wajib', () => {
      const currentYear = new Date().getFullYear();
      const override = unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-target-1',
        employee_name: 'Ustadz Ahmad Al-Farisi',
        year: currentYear,
        annual_leave_quota: 16,
        reason: 'Penghargaan dedikasi dan kompensasi piket ramadhan',
        updated_by: 'Fattah Alisyahputra, S.Pd.',
      });

      expect(override.annual_leave_quota).toBe(16);
      expect(override.reason).toBe('Penghargaan dedikasi dan kompensasi piket ramadhan');
      expect(override.updated_by).toBe('Fattah Alisyahputra, S.Pd.');

      // Cek apakah tersimpan di local storage
      const stored = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear);
      expect(stored).not.toBeNull();
      expect(stored?.annual_leave_quota).toBe(16);
    });

    it('menolak simpan override jika alasan kosong atau kuota tidak valid (< 1 atau > 90)', () => {
      expect(() => {
        unitLeaveQuotaService.setEmployeeLeaveOverride({
          employee_id: 'emp-target-1',
          annual_leave_quota: 14,
          reason: '   ', // Alasan kosong
        });
      }).toThrow(/Alasan override cuti wajib diisi/i);

      expect(() => {
        unitLeaveQuotaService.setEmployeeLeaveOverride({
          employee_id: 'emp-target-1',
          annual_leave_quota: 0, // Di bawah batas minimum
          reason: 'Valid reason',
        });
      }).toThrow(/antara 1 hingga 90 hari/i);

      expect(() => {
        unitLeaveQuotaService.setEmployeeLeaveOverride({
          employee_id: 'emp-target-1',
          annual_leave_quota: 100, // Di atas batas maksimum
          reason: 'Valid reason',
        });
      }).toThrow(/antara 1 hingga 90 hari/i);
    });

    it('getQuotaForEmployee mendahulukan kuota override perorangan daripada standar unit', () => {
      const currentYear = new Date().getFullYear();
      // Standar unit Asrama tanpa override adalah 14 hari
      const defaultQuota = unitLeaveQuotaService.getQuotaForEmployee(
        'emp-target-1',
        'Unit Asrama & Musyrif Harian',
        'Divisi Pendidikan & Kepengasuhan',
        currentYear
      );
      expect(defaultQuota).toBe(14);

      // Set override menjadi 18 hari
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-target-1',
        year: currentYear,
        annual_leave_quota: 18,
        reason: 'Dispensasi pengasuhan asrama',
      });

      const effectiveQuota = unitLeaveQuotaService.getQuotaForEmployee(
        'emp-target-1',
        'Unit Asrama & Musyrif Harian',
        'Divisi Pendidikan & Kepengasuhan',
        currentYear
      );
      expect(effectiveQuota).toBe(18);
    });

    it('removeEmployeeLeaveOverride berhasil menghapus override dan kembali ke kuota standar unit', () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-target-1',
        year: currentYear,
        annual_leave_quota: 20,
        reason: 'Penyesuaian sementara',
      });

      expect(unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear)).not.toBeNull();

      const removed = unitLeaveQuotaService.removeEmployeeLeaveOverride('emp-target-1', currentYear);
      expect(removed).toBe(true);
      expect(unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear)).toBeNull();

      const quotaAfterReset = unitLeaveQuotaService.getQuotaForEmployee(
        'emp-target-1',
        'Unit Asrama & Musyrif Harian',
        'Divisi Pendidikan & Kepengasuhan',
        currentYear
      );
      expect(quotaAfterReset).toBe(14);
    });
  });

  describe('2. leaveService - Sinkronisasi Saldo Cuti dengan Override Pegawai', () => {
    it('getLeaveBalances memperhitungkan jatah hasil override pada Cuti Tahunan', async () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-target-1',
        year: currentYear,
        annual_leave_quota: 15,
        reason: 'Penambahan jatah cuti dinas luar kota',
      });

      const balances = await leaveService.getLeaveBalances('emp-target-1', currentYear);
      const annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');

      expect(annualBal).toBeDefined();
      expect(annualBal?.entitlement).toBe(15);
    });

    it('deleteEmployeeLeaveOverride melalui service menghapus override dan me-reset entitlement', async () => {
      const currentYear = new Date().getFullYear();
      await leaveService.overrideEmployeeLeave({
        employee_id: 'emp-target-2',
        annual_leave_quota: 17,
        reason: 'Penghargaan qari nasional',
        year: currentYear,
      });

      let balances = await leaveService.getLeaveBalances('emp-target-2', currentYear);
      let annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
      expect(annualBal?.entitlement).toBe(17);

      await leaveService.deleteEmployeeLeaveOverride('emp-target-2', currentYear);

      balances = await leaveService.getLeaveBalances('emp-target-2', currentYear);
      annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
      expect(annualBal?.entitlement).toBe(12); // Kembali ke standar
    });
  });

  describe('3. Admin HR Portal - Tab Override Jatah Cuti Pegawai', () => {
    it('Admin HR dapat melihat Tab "Override Jatah Cuti Pegawai" di menu Konfigurasi Cuti Pegawai', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      expect(overrideTab).toBeInTheDocument();
      expect(overrideTab.textContent).toMatch(/Override Jatah Cuti Pegawai/i);
    });

    it('Role non-Admin HR (pegawai biasa) tidak melihat Tab "Override Jatah Cuti Pegawai"', () => {
      useAuthStore.setState({
        roles: regularEmployeeRoles,
        assignedRoles: regularEmployeeRoles,
        activeRoleCode: 'pegawai',
      });

      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      expect(screen.queryByTestId('tab-employee-overrides')).not.toBeInTheDocument();
    });

    it('Admin HR dapat berpindah ke Tab Override dan melihat ringkasan KPI dan tabel pegawai', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      const overrideTab = await screen.findByTestId('tab-employee-overrides');
      fireEvent.click(overrideTab);

      // Pastikan section override terbuka
      expect(await screen.findByTestId('employee-overrides-section')).toBeInTheDocument();
      expect(screen.getByText(/Kebijakan Override Jatah Cuti Perorangan Pegawai/i)).toBeInTheDocument();
      expect(screen.getByText(/Standar Kuota Yayasan/i)).toBeInTheDocument();
      expect(screen.getByTestId('btn-add-override')).toBeInTheDocument();
    });
  });

  describe('4. EmployeeLeaveOverrideModal - Validasi & Pengoperasian Modal', () => {
    it('membuka modal dan menampilkan nama pegawai terpilih serta quick preset buttons', () => {
      const handleSuccess = vi.fn();
      const handleClose = vi.fn();

      render(
        <EmployeeLeaveOverrideModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
          employee={mockStaffList[0]}
          employees={mockStaffList}
        />
      );

      expect(screen.getByText(/Override Jatah Cuti Pegawai/i)).toBeInTheDocument();
      expect(screen.getByText('Ustadz Ahmad Al-Farisi')).toBeInTheDocument();
      expect(screen.getByText('TYB-IKH-001')).toBeInTheDocument();

      // Quick preset buttons harus tersedia
      expect(screen.getByRole('button', { name: '+1 Hari' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '+2 Hari' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '16 Hari' })).toBeInTheDocument();
    });

    it('menampilkan ringkasan kalkulasi saldo efektif tanpa efek stabilo dan tanpa ikon', () => {
      render(
        <EmployeeLeaveOverrideModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          employee={mockStaffList[0]}
          employees={mockStaffList}
        />
      );

      const titleEl = screen.getByText('Kalkulasi Saldo Efektif:');
      expect(titleEl).toBeInTheDocument();

      // Memastikan tidak ada icon di dalam atau sebelah label judul
      expect(titleEl.parentElement?.querySelector('svg')).toBeNull();

      // Memastikan container memakai neutral surface dan tidak memiliki efek stabilo (bg-emerald-500)
      const summaryContainer = titleEl.closest('.p-3\\.5');
      expect(summaryContainer).toBeInTheDocument();
      expect(summaryContainer?.className).toContain('bg-surface-2');
      expect(summaryContainer?.className).not.toContain('bg-emerald-500/5');

      // Memastikan Sisa Tersedia memakai clean surface tanpa efek stabilo (bg-black/5 atau bg-emerald-500/10)
      const sisaLabel = screen.getByText('Sisa Tersedia:');
      const sisaContainer = sisaLabel.closest('div');
      expect(sisaContainer?.className).toContain('bg-[var(--nx-surface)]');
      expect(sisaContainer?.className).not.toContain('bg-black/5');
      expect(sisaContainer?.className).not.toContain('bg-emerald-500/10');
    });

    it('dapat memilih preset cepat, mengisi alasan, dan menyimpan override', async () => {
      const handleSuccess = vi.fn();
      const handleClose = vi.fn();

      render(
        <EmployeeLeaveOverrideModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
          employee={mockStaffList[0]}
          employees={mockStaffList}
        />
      );

      // Klik preset 16 Hari
      const presetBtn = screen.getByRole('button', { name: '16 Hari' });
      fireEvent.click(presetBtn);

      // Isi alasan override
      const reasonInput = screen.getByPlaceholderText(/Tuliskan alasan penyesuaian kuota/i);
      fireEvent.change(reasonInput, {
        target: { value: 'Penghargaan atas dedikasi pengasuhan asrama' },
      });

      // Simpan
      const submitBtn = screen.getByTestId('btn-submit-override');
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(handleSuccess).toHaveBeenCalled();
        expect(handleClose).toHaveBeenCalled();
      });

      // Verifikasi di storage
      const currentYear = new Date().getFullYear();
      const saved = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear);
      expect(saved?.annual_leave_quota).toBe(16);
      expect(saved?.reason).toBe('Penghargaan atas dedikasi pengasuhan asrama');
    });
  });

  describe('5. EmployeeLeavePage - Refleksi Jatah Cuti Hasil Override', () => {
    it('menampilkan badge dan kuota override Admin HR di portal pegawai', async () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-hr-01',
        year: currentYear,
        annual_leave_quota: 16,
        reason: 'Bonus pengabdian',
      });

      render(
        <MemoryRouter>
          <EmployeeLeavePage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Hak Kuota: 16 Hari \/ Tahun/i)).toBeInTheDocument();
        expect(screen.getByText(/Override Khusus Admin HR: 16 Hari/i)).toBeInTheDocument();
      });
    });

    it('mengurangi sisa kuota cuti tersedia secara otomatis ketika Admin HR mencatat cuti terpakai manual', async () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-hr-01',
        year: currentYear,
        annual_leave_quota: 12,
        used_leave_adjustment: 4,
        reason: 'Migrasi cuti manual awal tahun berjalan',
      });

      render(
        <MemoryRouter>
          <EmployeeLeavePage />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Kuota 12 - 4 diambil = 8 Hari tersedia
        expect(screen.getByText('8')).toBeInTheDocument();
        expect(screen.getByText(/Cuti Awal Terambil \(HR\): 4 Hari/i)).toBeInTheDocument();
      });
    });
  });

  describe('6. employeeMetricService & Quota Shortcut Banner', () => {
    it('employeeMetricService mencerminkan sisa cuti terpotong used_leave_adjustment', async () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-metric-test',
        year: currentYear,
        annual_leave_quota: 14,
        used_leave_adjustment: 5,
        reason: 'Saldo awal tercatat HR',
      });

      const res = await employeeMetricService.getMetrics('emp-metric-test', true);
      expect(res.data.remainingLeaveBalance).toBe(9); // 14 - 5 = 9
    });

    it('Admin HR dapat melihat shortcut banner di tab Konfigurasi Kuota yang mengarahkan ke tab Override', async () => {
      render(
        <MemoryRouter initialEntries={['/leave/config']}>
          <AdminLeaveApprovalsPage />
        </MemoryRouter>
      );

      // Buka tab quota_config
      const quotaTab = screen.getByRole('button', { name: /Konfigurasi Kuota Unit & Divisi/i });
      fireEvent.click(quotaTab);

      // Shortcut banner harus ada
      const banner = await screen.findByTestId('quota-override-shortcut-banner');
      expect(banner).toBeInTheDocument();
      expect(screen.getByTestId('btn-goto-employee-overrides')).toBeInTheDocument();
      expect(screen.getByTestId('btn-open-override-from-quota')).toBeInTheDocument();

      // Label Solusi Mid-Year harus bebas efek stabilo
      const midYearBadge = screen.getByText('Solusi Mid-Year');
      expect(midYearBadge).toBeInTheDocument();
      expect(midYearBadge.className).not.toContain('bg-emerald-500/10');
      const midYearContainerClass = midYearBadge.parentElement?.className ?? midYearBadge.className;
      expect(midYearContainerClass).toContain('text-[var(--nx-ink)]');

      // Klik Lihat Tab Override Pegawai
      fireEvent.click(screen.getByTestId('btn-goto-employee-overrides'));
      expect(await screen.findByTestId('employee-overrides-section')).toBeInTheDocument();
    });
  });

  describe('7. Fitur Pengembalian Jatah Cuti (Kembali Penuh & Kembali 1/2 Jatah Cuti)', () => {
    it('calculateLeaveQuotaRestoration menghitung pengembalian penuh (100%), 1/2 jatah terpakai/defisit (50%), dan +1/2 kuota standar secara akurat', () => {
      // 1. Pegawai sudah menggunakan 6 hari dari jatah 12 hari (sisa 6) -> kembalikan penuh
      const fullFromUsed = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
        currentQuota: 12,
        standardUnitQuota: 12,
        currentEffectiveUsedDays: 6,
        approvedSystemDays: 4,
        mode: 'full',
      });
      expect(fullFromUsed.nextQuota).toBe(12);
      expect(fullFromUsed.nextEffectiveUsedDays).toBe(0);
      expect(fullFromUsed.nextUsedLeaveAdjustment).toBe(-4);
      expect(fullFromUsed.restoredDays).toBe(6);

      // 2. Pegawai sudah menggunakan 6 hari dari jatah 12 hari -> kembalikan 1/2 jatah cuti (50% = +3 hari, terpakai jadi 3)
      const halfFromUsed = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
        currentQuota: 12,
        standardUnitQuota: 12,
        currentEffectiveUsedDays: 6,
        approvedSystemDays: 4,
        mode: 'half_used',
      });
      expect(halfFromUsed.nextQuota).toBe(12);
      expect(halfFromUsed.nextEffectiveUsedDays).toBe(3);
      expect(halfFromUsed.nextUsedLeaveAdjustment).toBe(-1);
      expect(halfFromUsed.restoredDays).toBe(3);

      // 3. Kuota pegawai sebelumnya dikurangi menjadi 6 hari (standar 12) -> kembalikan 1/2 defisit (+3 jadi 9 hari) & penuh (jadi 12 hari)
      const halfFromReducedQuota = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
        currentQuota: 6,
        standardUnitQuota: 12,
        currentEffectiveUsedDays: 0,
        approvedSystemDays: 0,
        mode: 'half_used',
      });
      expect(halfFromReducedQuota.nextQuota).toBe(9);
      expect(halfFromReducedQuota.restoredDays).toBe(3);

      const fullFromReducedQuota = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
        currentQuota: 6,
        standardUnitQuota: 12,
        currentEffectiveUsedDays: 0,
        approvedSystemDays: 0,
        mode: 'full',
      });
      expect(fullFromReducedQuota.nextQuota).toBe(12);

      // 4. Penambahan 1/2 kuota standar unit (12 -> 18 hari saat terpakai 0)
      const halfStdAdd = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
        currentQuota: 12,
        standardUnitQuota: 12,
        currentEffectiveUsedDays: 0,
        approvedSystemDays: 0,
        mode: 'half_quota',
      });
      expect(halfStdAdd.nextQuota).toBe(18);
      expect(halfStdAdd.nextEffectiveUsedDays).toBe(0);
    });

    it('setEmployeeLeaveOverride mendukung reset 0 hari dan kredit pengembalian negatif untuk memulihkan cuti sistem', async () => {
      const currentYear = new Date().getFullYear();

      // Seed 5 hari cuti disetujui di sistem
      localStorage.setItem(
        'tibyan_leaves_v1',
        JSON.stringify([
          {
            id: 'req-sys-restore-1',
            employee_id: 'emp-target-1',
            institution_id: '11111111-1111-1111-1111-111111111111',
            leave_type_id: 'lt-1',
            start_date: `${currentYear}-05-10`,
            end_date: `${currentYear}-05-14`,
            duration_days: 5,
            reason: 'Cuti dinas terbatalkan setelah disetujui',
            status: 'approved',
            is_retroactive: false,
            created_at: `${currentYear}-05-01T00:00:00Z`,
            updated_at: `${currentYear}-05-05T00:00:00Z`,
            leave_type: { id: 'lt-1', code: 'cuti_tahunan', name: 'Cuti Tahunan' },
          },
        ])
      );

      // Catat override awal dengan tambahan 2 hari terpakai manual (total 7 hari)
      await leaveService.overrideEmployeeLeave({
        employee_id: 'emp-target-1',
        unit_name: 'Unit Asrama & Musyrif Harian',
        division_name: 'Kesantrian & Asrama',
        annual_leave_quota: 14,
        used_leave_adjustment: 2,
        year: currentYear,
        reason: 'Penyesuaian awal',
      });

      // Kembalikan 100% penuh (-5 untuk mengkreditkan 5 hari approved sistem)
      await leaveService.overrideEmployeeLeave({
        employee_id: 'emp-target-1',
        unit_name: 'Unit Asrama & Musyrif Harian',
        division_name: 'Kesantrian & Asrama',
        annual_leave_quota: 14,
        used_leave_adjustment: -5,
        year: currentYear,
        reason: 'Pengembalian penuh karena penugasan dibatalkan',
      });

      const balances = await leaveService.getLeaveBalances('emp-target-1', currentYear);
      const annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
      expect(annualBal?.entitlement).toBe(14);
      expect(annualBal?.used).toBe(0);
      expect(annualBal?.remaining).toBe(14);
    });

    it('modal Override Jatah Cuti Pegawai dapat mengembalikan 1/2 jatah cuti maupun kembali penuh dan menyimpannya dengan benar', async () => {
      const currentYear = new Date().getFullYear();
      const handleSuccess = vi.fn();
      const handleClose = vi.fn();

      // Kondisi awal: Unit Asrama (standar 14 hari), jatah sedang dikurangi jadi 10 hari dan 6 hari terpakai
      const existing = unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-target-1',
        employee_name: 'Ustadz Ahmad Al-Farisi',
        unit_name: 'Unit Asrama & Kepesantrenan',
        division_name: 'Kesantrian & Asrama',
        year: currentYear,
        annual_leave_quota: 10,
        used_leave_adjustment: 6,
        reason: 'Saldo cuti berjalan sebelumnya',
      });

      const { rerender } = render(
        <EmployeeLeaveOverrideModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
          employee={mockStaffList[0]}
          employees={mockStaffList}
          existingOverride={existing}
        />
      );

      // 1. Klik "Kembalikan 1/2 Jatah Cuti (50%)": 6 terpakai -> 3 terpakai, kuota minimal standar 14
      const halfBtn = screen.getByTestId('btn-restore-half-quota');
      fireEvent.click(halfBtn);
      expect(screen.getByTestId('restore-feedback-note').textContent).toMatch(/1\/2 jatah cuti/i);

      const usedInput = screen.getByLabelText('Hari Cuti Terpakai') as HTMLInputElement;
      expect(Number(usedInput.value)).toBe(3);

      fireEvent.click(screen.getByTestId('btn-submit-override'));
      await waitFor(() => {
        expect(handleSuccess).toHaveBeenCalledTimes(1);
      });

      const savedAfterHalf = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear);
      expect(savedAfterHalf?.annual_leave_quota).toBe(14);
      expect(savedAfterHalf?.used_leave_adjustment).toBe(3);

      // 2. Buka ulang modal dan klik "Kembalikan Penuh (100%)": 3 terpakai -> 0 terpakai
      rerender(
        <EmployeeLeaveOverrideModal
          isOpen={true}
          onClose={handleClose}
          onSuccess={handleSuccess}
          employee={mockStaffList[0]}
          employees={mockStaffList}
          existingOverride={savedAfterHalf}
        />
      );

      const fullBtn = screen.getByTestId('btn-restore-full-quota');
      fireEvent.click(fullBtn);
      expect(screen.getByTestId('restore-feedback-note').textContent).toMatch(/Pengembalian penuh/i);

      const usedInputAfterFull = screen.getByLabelText('Hari Cuti Terpakai') as HTMLInputElement;
      expect(Number(usedInputAfterFull.value)).toBe(0);

      fireEvent.click(screen.getByTestId('btn-submit-override'));
      await waitFor(() => {
        expect(handleSuccess).toHaveBeenCalledTimes(2);
      });

      const savedAfterFull = unitLeaveQuotaService.getEmployeeLeaveOverride('emp-target-1', currentYear);
      expect(savedAfterFull?.annual_leave_quota).toBe(14);
      expect(savedAfterFull?.used_leave_adjustment).toBe(0);
    });

    it('EmployeeLeavePage menampilkan sisa tersedia tanpa penghitungan ganda ketika HR mencatat atau mengembalikan cuti', async () => {
      const currentYear = new Date().getFullYear();
      unitLeaveQuotaService.setEmployeeLeaveOverride({
        employee_id: 'emp-hr-01',
        year: currentYear,
        annual_leave_quota: 12,
        used_leave_adjustment: -2,
        reason: 'Pengembalian 2 hari jatah cuti pegawai',
      });

      render(
        <MemoryRouter>
          <EmployeeLeavePage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Pengembalian Cuti \(HR\): \+2 Hari/i)).toBeInTheDocument();
        expect(screen.getAllByText('12').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText(/Hak Kuota: 12 Hari \/ Tahun/i)).toBeInTheDocument();
      });
    });
  });
});
