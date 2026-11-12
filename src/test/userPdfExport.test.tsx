import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { UserPdfExportModal } from '../components/users/UserPdfExportModal';
import type { UserAccount } from '../types/userManagement';
import type { Employee } from '../types/employee';

const mockEmployees: Employee[] = [
  {
    id: 'emp-001',
    institution_id: 'inst-1',
    employee_code: 'TYB-IKH-001',
    full_name: 'Ahmad Fauzi, S.Pd.',
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2020-01-01',
    active: true,
    email: 'ahmad.fauzi@tibyan.sch.id',
    created_at: '2020-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-001',
      employee_id: 'emp-001',
      institution_id: 'inst-1',
      unit_id: 'u-kurikulum',
      position_id: 'pos-1',
      is_primary: true,
      effective_from: '2020-01-01',
      created_at: '2020-01-01T00:00:00Z',
      unit: { id: 'u-kurikulum', name: 'Kurikulum & Guru MTs/MA' },
      division: { id: 'div-pendidikan', name: 'Pendidikan & Pengajaran' },
    },
  },
  {
    id: 'emp-002',
    institution_id: 'inst-1',
    employee_code: 'TYB-IKH-002',
    full_name: 'Muhammad Ikhsan, S.Sos.',
    gender: 'L',
    employment_status: 'permanent',
    joined_date: '2021-01-01',
    active: true,
    email: 'muhammad.ikhsan@tibyan.sch.id',
    created_at: '2021-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-002',
      employee_id: 'emp-002',
      institution_id: 'inst-1',
      unit_id: 'u-persuratan',
      position_id: 'pos-2',
      is_primary: true,
      effective_from: '2021-01-01',
      created_at: '2021-01-01T00:00:00Z',
      unit: { id: 'u-persuratan', name: 'Unit Administrasi & Persuratan' },
      division: { id: 'div-tata-usaha', name: 'Administrasi & Tata Usaha' },
    },
  },
  {
    id: 'emp-003',
    institution_id: 'inst-1',
    employee_code: 'TYB-IKH-003',
    full_name: 'Budi Santoso',
    gender: 'L',
    employment_status: 'contract',
    joined_date: '2022-01-01',
    active: true,
    email: 'budi.santoso@tibyan.sch.id',
    created_at: '2022-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primary_assignment: {
      id: 'asg-003',
      employee_id: 'emp-003',
      institution_id: 'inst-1',
      unit_id: 'u-kurikulum',
      position_id: 'pos-3',
      is_primary: true,
      effective_from: '2022-01-01',
      created_at: '2022-01-01T00:00:00Z',
      unit: { id: 'u-kurikulum', name: 'Kurikulum & Guru MTs/MA' },
      division: { id: 'div-pendidikan', name: 'Pendidikan & Pengajaran' },
    },
  },
];

const mockAccounts: UserAccount[] = [
  {
    id: 'usr-1',
    profile_id: 'prof-1',
    employee_id: 'emp-001',
    employee_code: 'TYB-IKH-001',
    full_name: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad.fauzi@tibyan.sch.id',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    role_codes: ['pegawai'],
    status: 'active',
    is_placeholder_email: false,
    initial_password: 'PassFauzi#2026!',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'usr-2',
    profile_id: 'prof-2',
    employee_id: 'emp-002',
    employee_code: 'TYB-IKH-002',
    full_name: 'Muhammad Ikhsan, S.Sos.',
    email: 'muhammad.ikhsan@tibyan.sch.id',
    role_code: 'admin_hr',
    role_name: 'Admin HR',
    role_codes: ['admin_hr', 'admin_payroll'],
    status: 'active',
    is_placeholder_email: false,
    initial_password: 'PassIkhsan#2026!',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'usr-3',
    profile_id: 'prof-3',
    employee_id: 'emp-003',
    employee_code: 'TYB-IKH-003',
    full_name: 'Budi Santoso',
    email: 'budi.santoso@tibyan.sch.id',
    role_code: 'pegawai',
    role_name: 'Pegawai',
    role_codes: ['pegawai'],
    status: 'suspended',
    is_placeholder_email: false,
    initial_password: 'PassBudi#2026!',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('UserPdfExportModal Component', () => {
  const originalPrint = window.print;
  const mockPrint = vi.fn();

  beforeEach(() => {
    window.print = mockPrint;
  });

  afterEach(() => {
    window.print = originalPrint;
    vi.clearAllMocks();
  });

  it('renders official Kop Yayasan and all accounts by default (scope = all)', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
        institutionName="Cabang Ikhwan At-Tibyan"
        currentUserFullName="Admin Super At-Tibyan"
      />
    );

    // Official Kop Yayasan Header
    expect(screen.getByText('YAYASAN PONDOK PESANTREN AT-TIBYAN')).toBeInTheDocument();
    expect(screen.getByText('MADRASAH TSANAWIYAH & MADRASAH ALIYAH AT-TIBYAN')).toBeInTheDocument();
    expect(screen.getByText('DAFTAR AKUN PENGGUNA SISTEM (USER ACCOUNTS)')).toBeInTheDocument();

    // Default scope subtitle
    expect(screen.getByText('Lingkup Dokumen: Seluruh Pengguna Sistem')).toBeInTheDocument();

    // Check all 3 user accounts are rendered in table
    expect(screen.getByText('Ahmad Fauzi, S.Pd.')).toBeInTheDocument();
    expect(screen.getByText('Muhammad Ikhsan, S.Sos.')).toBeInTheDocument();
    expect(screen.getByText('Budi Santoso')).toBeInTheDocument();

    // Check multi-role formatting
    expect(screen.getByText('Admin HR, Admin Payroll')).toBeInTheDocument();

    // Check count
    expect(screen.getByText('3 Akun')).toBeInTheDocument();
  });

  it('filters user accounts by Per Divisi', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
        institutionName="Cabang Ikhwan At-Tibyan"
      />
    );

    // Click "Per Divisi" button
    const divisionBtn = screen.getByTestId('scope-division');
    fireEvent.click(divisionBtn);

    // Open division select dropdown and choose "Administrasi & Tata Usaha"
    const selectDivisionTrigger = screen.getByTestId('select-division');
    fireEvent.click(selectDivisionTrigger);
    const divOption = screen.getByRole('option', { name: /Administrasi & Tata Usaha/i });
    fireEvent.click(divOption);

    // Subtitle reflects division scope
    expect(screen.getByText('Lingkup Dokumen: Per Divisi — Administrasi & Tata Usaha')).toBeInTheDocument();

    // Only Muhammad Ikhsan should be displayed
    expect(screen.getByText('Muhammad Ikhsan, S.Sos.')).toBeInTheDocument();
    expect(screen.queryByText('Ahmad Fauzi, S.Pd.')).not.toBeInTheDocument();
    expect(screen.queryByText('Budi Santoso')).not.toBeInTheDocument();
    expect(screen.getByText('1 Akun')).toBeInTheDocument();
  });

  it('filters user accounts by Per Unit', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
        institutionName="Cabang Ikhwan At-Tibyan"
      />
    );

    // Click "Per Unit" button
    const unitBtn = screen.getByTestId('scope-unit');
    fireEvent.click(unitBtn);

    // Open unit select dropdown and choose "Kurikulum & Guru MTs/MA"
    const selectUnitTrigger = screen.getByTestId('select-unit');
    fireEvent.click(selectUnitTrigger);
    const unitOption = screen.getByRole('option', { name: /Kurikulum & Guru MTs\/MA/i });
    fireEvent.click(unitOption);

    // Subtitle reflects unit scope
    expect(screen.getByText(/Lingkup Dokumen: Per Unit Kerja — Kurikulum & Guru MTs\/MA/)).toBeInTheDocument();

    // Ahmad Fauzi and Budi Santoso belong to Kurikulum & Guru MTs/MA
    expect(screen.getByText('Ahmad Fauzi, S.Pd.')).toBeInTheDocument();
    expect(screen.getByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.queryByText('Muhammad Ikhsan, S.Sos.')).not.toBeInTheDocument();
    expect(screen.getByText('2 Akun')).toBeInTheDocument();
  });

  it('toggles password visibility between masked dots and plain text', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
      />
    );

    // Default: masked with dots
    expect(screen.getAllByText('••••••••').length).toBe(3);
    expect(screen.queryByText('PassFauzi#2026!')).not.toBeInTheDocument();

    // Toggle password checkbox
    const toggleCheckbox = screen.getByTestId('toggle-show-password');
    fireEvent.click(toggleCheckbox);

    // Now plain passwords should be visible
    expect(screen.getByText('PassFauzi#2026!')).toBeInTheDocument();
    expect(screen.getByText('PassIkhsan#2026!')).toBeInTheDocument();
    expect(screen.getByText('PassBudi#2026!')).toBeInTheDocument();
  });

  it('filters accounts by status (Aktif vs Ditangguhkan)', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
      />
    );

    // Open status select and choose "Hanya Aktif"
    const statusTrigger = screen.getByTestId('select-status');
    fireEvent.click(statusTrigger);
    const activeOption = screen.getByRole('option', { name: /Hanya Aktif/i });
    fireEvent.click(activeOption);

    // Ahmad Fauzi and Muhammad Ikhsan are active; Budi Santoso is suspended
    expect(screen.getByText('Ahmad Fauzi, S.Pd.')).toBeInTheDocument();
    expect(screen.getByText('Muhammad Ikhsan, S.Sos.')).toBeInTheDocument();
    expect(screen.queryByText('Budi Santoso')).not.toBeInTheDocument();
    expect(screen.getByText('2 Akun')).toBeInTheDocument();
  });

  it('invokes window.print() when Cetak / Simpan PDF button is clicked', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
      />
    );

    const printBtn = screen.getByTestId('btn-print-pdf-dialog');
    fireEvent.click(printBtn);

    expect(mockPrint).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when close button is clicked', () => {
    const handleClose = vi.fn();
    render(
      <UserPdfExportModal
        isOpen={true}
        onClose={handleClose}
        accounts={mockAccounts}
        employees={mockEmployees}
      />
    );

    const closeBtn = screen.getByTestId('btn-close-pdf-modal');
    fireEvent.click(closeBtn);

    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});

describe('AdminUsersPage PDF Export Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders "Unduh PDF Pengguna" button on AdminUsersPage and opens the modal', async () => {
    const { useAuthStore } = await import('../stores/useAuthStore');
    const { AdminUsersPage } = await import('../pages/admin/AdminUsersPage');
    const { MemoryRouter } = await import('react-router-dom');

    useAuthStore.setState({
      profile: {
        id: 'usr-admin-1',
        auth_user_id: 'auth-admin',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Admin HR At-Tibyan',
        email: 'adminhr@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-admin-1',
          profile_id: 'usr-admin-1',
          role_id: 'r-admin',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );

    // Verify "Unduh PDF Pengguna" button is in the page header actions
    const downloadPdfBtn = screen.getByTestId('btn-download-pdf-users');
    expect(downloadPdfBtn).toBeInTheDocument();
    expect(downloadPdfBtn).toHaveTextContent('Unduh PDF Pengguna');

    // Click button to open modal
    fireEvent.click(downloadPdfBtn);

    // Verify modal is opened with title and Kop Yayasan
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-printable-sheet')).toBeInTheDocument();
    expect(screen.getByText('DAFTAR AKUN PENGGUNA SISTEM (USER ACCOUNTS)')).toBeInTheDocument();

    // Close modal
    const closeBtn = screen.getByTestId('btn-close-pdf-modal');
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('pdf-printable-sheet')).not.toBeInTheDocument();
  });
});

