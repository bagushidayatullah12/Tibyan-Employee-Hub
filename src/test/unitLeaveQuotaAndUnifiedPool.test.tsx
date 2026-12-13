import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  getUnitLeaveQuotas,
  getQuotaForUnit,
  updateUnitQuota,
  updateDivisionQuota,
  resetToDefaults,
  DEFAULT_UNIT_LEAVE_QUOTAS,
} from '../modules/leave/unitLeaveQuotaService';
import { organizationService } from '../modules/organization/organizationService';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { AdminLeaveApprovalsPage } from '../pages/admin/AdminLeaveApprovalsPage';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { LeaveType, LeaveBalance } from '../types/leave';

const mockLeaveTypes: LeaveType[] = [
  {
    id: 'lt-annual',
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
  {
    id: 'lt-sick',
    code: 'izin_sakit',
    name: 'Izin Sakit',
    default_quota: 14,
    requires_attachment: true,
    min_notice_days: 0,
    allows_retroactive: true,
    max_retroactive_days: 3,
    is_paid: true,
    active: true,
  },
  {
    id: 'lt-urgent',
    code: 'izin_keperluan_mendesak',
    name: 'Izin Keperluan Mendesak',
    default_quota: 3,
    requires_attachment: false,
    min_notice_days: 0,
    allows_retroactive: false,
    max_retroactive_days: 0,
    is_paid: true,
    active: true,
  },
  {
    id: 'lt-maternity',
    code: 'cuti_melahirkan',
    name: 'Cuti Melahirkan',
    default_quota: 90,
    requires_attachment: true,
    min_notice_days: 30,
    allows_retroactive: false,
    max_retroactive_days: 0,
    is_paid: true,
    active: true,
  },
];

const mockBalances: LeaveBalance[] = [
  {
    id: 'bal-annual',
    employee_id: 'emp-1',
    leave_type_id: 'lt-annual',
    year: 2026,
    entitlement: 14,
    used: 3,
    pending: 2,
    remaining: 9,
  },
  {
    id: 'bal-sick',
    employee_id: 'emp-1',
    leave_type_id: 'lt-sick',
    year: 2026,
    entitlement: 14,
    used: 1,
    pending: 0,
    remaining: 9,
  },
  {
    id: 'bal-urgent',
    employee_id: 'emp-1',
    leave_type_id: 'lt-urgent',
    year: 2026,
    entitlement: 14,
    used: 0,
    pending: 0,
    remaining: 9,
  },
];

function seedStandardTestUnits() {
  organizationService.addUnit(
    {
      divisionId: 'div-1',
      name: 'Unit Kepegawaian & HR',
      code: 'TU_HR',
      headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
      employeeCount: 0,
    },
    'ikhwan'
  );
  organizationService.addUnit(
    {
      divisionId: 'div-2',
      name: 'Unit Kurikulum Diniyah & Tahfidz',
      code: 'AKAD_TAHFIDZ',
      headName: 'USMANTO, S.Pd.I',
      employeeCount: 0,
    },
    'ikhwan'
  );
  organizationService.addUnit(
    {
      divisionId: 'div-2',
      name: 'Unit Kurikulum Pelajaran Umum',
      code: 'AKAD_UMUM',
      headName: 'IKA BUDI PURNAMA SARAGIH, S.Pd.',
      employeeCount: 0,
    },
    'ikhwan'
  );
  organizationService.addUnit(
    {
      divisionId: 'div-3',
      name: 'Unit Asrama & Musyrif Harian',
      code: 'PND_ASRAMA',
      headName: 'USTADZ BILAL',
      employeeCount: 0,
    },
    'ikhwan'
  );
  organizationService.addUnit(
    {
      divisionId: 'div-5',
      name: 'Unit Dapur & Konsumsi Santri',
      code: 'SAR_DAPUR',
      headName: 'SAMSUL BAHRI',
      employeeCount: 0,
    },
    'ikhwan'
  );
}

describe('UnitLeaveQuotaService', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');
    organizationService.resetToDefaults('akhwat');
    resetToDefaults();
  });

  it('initializes with 0 unit quotas when no units configured in organization', () => {
    const quotas = getUnitLeaveQuotas();
    expect(quotas.length).toBe(0);
    expect(DEFAULT_UNIT_LEAVE_QUOTAS.length).toBe(0);
  });

  it('dynamically reflects units added in organizationService and provides default 12 days quota', () => {
    seedStandardTestUnits();

    const quotas = getUnitLeaveQuotas();
    expect(quotas.length).toBe(5);

    const asrama = quotas.find((q) => q.unitName.includes('Asrama'));
    const dapur = quotas.find((q) => q.unitName.includes('Dapur'));
    const kurikulum = quotas.find((q) => q.unitName.includes('Kurikulum'));

    expect(asrama?.annualLeaveQuota).toBe(12);
    expect(dapur?.annualLeaveQuota).toBe(12);
    expect(kurikulum?.annualLeaveQuota).toBe(12);
  });

  it('correctly retrieves quota for specific unit and division with fallbacks', () => {
    seedStandardTestUnits();

    // Exact match from configured units
    const asramaQuota = getQuotaForUnit(
      'Unit Asrama & Musyrif Harian',
      'Divisi Pendidikan & Kepengasuhan'
    );
    expect(asramaQuota).toBe(12);

    // Heuristic fallback for unconfigured unit names
    const matchAsramaHeuristic = getQuotaForUnit('musyrif asrama');
    expect(matchAsramaHeuristic).toBe(14);

    const matchDapurHeuristic = getQuotaForUnit('dapur santri');
    expect(matchDapurHeuristic).toBe(15);

    // Fallback default for unknown unit
    const unknownQuota = getQuotaForUnit('Unit Misterius');
    expect(unknownQuota).toBe(12);
  });

  it('updates a specific unit quota and persists in localStorage', () => {
    seedStandardTestUnits();

    const quotas = getUnitLeaveQuotas();
    const target = quotas[0];
    const newQuota = target.annualLeaveQuota + 5;

    updateUnitQuota(target.unitId, newQuota, 'Penyesuaian kuota oleh HR');

    const reloaded = getUnitLeaveQuotas();
    const updatedTarget = reloaded.find((q) => q.unitId === target.unitId);
    expect(updatedTarget?.annualLeaveQuota).toBe(newQuota);
    expect(updatedTarget?.updatedBy).toBe('Penyesuaian kuota oleh HR');
  });

  it('updates all units in a division simultaneously', () => {
    seedStandardTestUnits();

    const divisionId = 'div-2';
    updateDivisionQuota(divisionId, 18, 'Batch update divisi');

    const reloaded = getUnitLeaveQuotas();
    const divisionUnits = reloaded.filter((q) => q.divisionId === divisionId);
    expect(divisionUnits.length).toBe(2);
    divisionUnits.forEach((u) => {
      expect(u.annualLeaveQuota).toBe(18);
      expect(u.updatedBy).toBe('Batch update divisi');
    });
  });

  it('can reset all quotas back to default values', () => {
    seedStandardTestUnits();

    const quotas = getUnitLeaveQuotas();
    updateUnitQuota(quotas[0].unitId, 30);
    expect(getUnitLeaveQuotas()[0].annualLeaveQuota).toBe(30);

    resetToDefaults();
    expect(getUnitLeaveQuotas()[0].annualLeaveQuota).toBe(12);
  });
});

describe('Unified Leave Pool Integration in LeaveRequestModal', () => {
  it('displays informational notice when submitting sick leave or urgent leave that deducts from annual leave', () => {
    const { container } = render(
      <LeaveRequestModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
        unitName="Unit Asrama & Musyrif Harian"
        annualLeaveEntitlement={14}
        annualLeaveAvailable={9}
      />
    );

    // Select Izin Sakit via hidden select element
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select).toBeDefined();
    fireEvent.change(select, { target: { value: 'lt-sick' } });

    // Expect guidance notice to appear
    expect(
      screen.getByText(/Pengajuan Izin Sakit memotong kuota Cuti Tahunan Anda/i)
    ).toBeDefined();
    expect(screen.getByText(/Sisa Kuota: 9 Hari/i)).toBeDefined();
  });

  it('prevents submission when requesting days exceeding available annual leave pool for urgent leave', async () => {
    const handleSuccess = vi.fn();
    const { container } = render(
      <LeaveRequestModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={handleSuccess}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
        unitName="Unit Kurikulum Diniyah & Tahfidz"
        annualLeaveEntitlement={13}
        annualLeaveAvailable={2}
      />
    );

    // Select Izin Keperluan Mendesak via select element
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select).toBeDefined();
    fireEvent.change(select, { target: { value: 'lt-urgent' } });

    // Fill dates: 3 days requested (2026-11-02 to 2026-11-04) but available is only 2
    const startDateInput = screen.getByLabelText(/Mulai Tanggal/i);
    const endDateInput = screen.getByLabelText(/Sampai Tanggal/i);
    fireEvent.change(startDateInput, { target: { value: '2026-11-02' } });
    fireEvent.change(endDateInput, { target: { value: '2026-11-04' } });

    const reasonInput = screen.getByPlaceholderText(/Jelaskan alasan.*secara jelas/i);
    fireEvent.change(reasonInput, {
      target: { value: 'Keperluan mendesak keluarga di luar kota' },
    });

    // The submit button is disabled when requested duration exceeds available annual leave pool
    const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
    expect(submitBtn).toBeDisabled();
    expect(handleSuccess).not.toHaveBeenCalled();
  });
});

describe('AdminLeaveApprovalsPage Quota Configuration Tab', () => {
  beforeEach(() => {
    localStorage.clear();
    organizationService.resetToDefaults('ikhwan');
    organizationService.resetToDefaults('akhwat');
    resetToDefaults();
    useUIStore.setState({ locale: 'id' });
    useAuthStore.setState({
      profile: {
        id: 'usr-admin-1',
        auth_user_id: 'usr-admin-1',
        email: 'hr.admin@attibyan.id',
        full_name: 'HR Admin At-Tibyan',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        institution_id: '11111111-1111-1111-1111-111111111111',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'r-hr-1',
          profile_id: 'usr-admin-1',
          role_id: 'role-admin_hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          scope_id: null,
          created_at: new Date().toISOString(),
        },
      ],
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ponpes-at-tibyan-ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      isAuthenticated: true,
    });
  });

  it('renders clean empty state when no units have been added to organization structure', () => {
    render(
      <MemoryRouter initialEntries={['/leave/config']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    // Click on "Konfigurasi Kuota Unit & Divisi" tab
    const configTab = screen.getByRole('button', { name: /Konfigurasi Kuota Unit & Divisi/i });
    fireEvent.click(configTab);

    // Empty state card is rendered
    expect(screen.getByTestId('empty-unit-quota-card')).toBeDefined();
    expect(
      screen.getByText(/Belum Ada Unit dalam Struktur Organisasi/i)
    ).toBeDefined();
    expect(
      screen.getByRole('link', { name: /Ke Menu Struktur Organisasi/i })
    ).toBeDefined();
  });

  it('shows configured units and allows adjusting and saving unit quotas once units are added by Admin HR', async () => {
    // Admin HR adds units into organization
    seedStandardTestUnits();

    render(
      <MemoryRouter initialEntries={['/leave/config']}>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    // Click on "Konfigurasi Kuota Unit & Divisi" tab
    const configTab = screen.getByRole('button', { name: /Konfigurasi Kuota Unit & Divisi/i });
    fireEvent.click(configTab);

    // Header should be visible
    expect(screen.getByText(/Konfigurasi Hak Kuota Cuti Tahunan Unit & Divisi/i)).toBeDefined();
    expect(
      screen.getByText(/Cuti Sakit dan Cuti Mendesak seluruhnya memotong kuota Cuti Tahunan/i)
    ).toBeDefined();

    // Find Asrama card/row
    expect(screen.getByText(/Unit Asrama & Musyrif Harian/i)).toBeDefined();

    // Filter by search
    const searchInput = screen.getByPlaceholderText(/Cari divisi/i);
    fireEvent.change(searchInput, { target: { value: 'Dapur' } });

    expect(screen.getByText(/Unit Dapur & Konsumsi Santri/i)).toBeDefined();
    expect(screen.queryByText(/Unit Asrama & Musyrif Harian/i)).toBeNull();

    // Increase quota of Dapur using increment button (+) which automatically persists update
    const incButtons = screen.getAllByRole('button', { name: '+' });
    fireEvent.click(incButtons[0]);

    // Success banner or status should appear
    await waitFor(() => {
      expect(screen.getByText(/Tersimpan/i)).toBeDefined();
      expect(
        screen.getByText(/Alhamdulillah! Kuota cuti tahunan unit berhasil diperbarui/i)
      ).toBeDefined();
    });

    // Check service state
    const dapurQuota = getQuotaForUnit('Unit Dapur & Konsumsi Santri');
    expect(dapurQuota).toBe(13); // default 12 + 1
  });

  it('allows Super Admin to view and configure unit & division leave quotas', async () => {
    seedStandardTestUnits();

    useAuthStore.setState({
      profile: {
        id: 'usr-super-1',
        auth_user_id: 'usr-super-1',
        email: 'superadmin@attibyan.id',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'light',
        institution_id: '11111111-1111-1111-1111-111111111111',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'r-super-1',
          profile_id: 'usr-super-1',
          role_id: 'role-super_admin',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          scope_id: null,
          created_at: new Date().toISOString(),
        },
      ],
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <AdminLeaveApprovalsPage />
      </MemoryRouter>
    );

    const configTab = screen.getByRole('button', { name: /Konfigurasi Kuota Unit & Divisi/i });
    fireEvent.click(configTab);

    expect(screen.getByText(/Konfigurasi Hak Kuota Cuti Tahunan Unit & Divisi/i)).toBeDefined();
    expect(screen.getByText(/Unit Asrama & Musyrif Harian/i)).toBeDefined();
  });
});
