import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { INITIAL_EMPLOYEES } from '../modules/employees/initialEmployees';
import { useAuthStore } from '../stores/useAuthStore';

describe('AdminEmployeesPage - Master Data Pegawai & Detailed Views', () => {
  beforeEach(() => {
    localStorage.clear();
    // Ensure Super Admin auth context
    useAuthStore.setState({
      profile: {
        id: 'u-super',
        auth_user_id: 'auth-super',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'Dr. H. Muhammad Ilyas, M.A.',
        email: 'superadmin@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      roles: [
        {
          id: 'r-super-1',
          profile_id: 'u-super',
          role_id: 'role-super',
          role_code: 'super_admin',
          role_name: 'Super Admin',
          institution_id: null,
          scope_type: 'global',
          scope_id: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
        slug: 'ikhwan',
        branch_type: 'ikhwan',
        active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    });
  });

  it('loads all 135 employees from Excel database on initial render without missing any', () => {
    expect(INITIAL_EMPLOYEES.length).toBe(135);

    render(<AdminEmployeesPage />);

    // Header title and subtitle should show total employee count
    expect(screen.getByText('Data Master Pegawai')).toBeInTheDocument();
    expect(
      screen.getByText(/Database terpusat dengan pencarian nama & unit\/posisi terindeks \(135 total pegawai\)/)
    ).toBeInTheDocument();

    // Footer shows total count 135
    expect(screen.getByText('135')).toBeInTheDocument();
  });

  it('filters employees by search term across name, NIK, or NIP', () => {
    render(<AdminEmployeesPage />);

    const searchInput = screen.getByPlaceholderText('Cari nama pegawai, NIK, NIP, atau wilayah...');

    // Search for Farhan Hakim (emp-002)
    fireEvent.change(searchInput, { target: { value: 'FARHAN' } });

    expect(screen.getByText(/FARHAN HAKIM/)).toBeInTheDocument();
    expect(screen.queryByText(/AHMAD ZAKI/)).not.toBeInTheDocument();
  });

  it('opens rich dedicated detail view when clicking an employee row and returns when clicking back', () => {
    render(<AdminEmployeesPage />);

    // Click on emp-001 synthetic fixture row
    const emp001 = screen.getByText('AHMAD ZAKI, S.Pd.I, M.Sos.');
    fireEvent.click(emp001);

    // Detail view elements from Image 2 should appear
    expect(screen.getByText('← Kembali ke Daftar Pegawai')).toBeInTheDocument();
    expect(screen.getByText('YAYASAN PONDOK PESANTREN AT-TIBYAN')).toBeInTheDocument();
    expect(screen.getByText('MADRASAH TSANAWIYAH & MADRASAH ALIYAH — HR HUB')).toBeInTheDocument();
    expect(screen.getByText('PAS FOTO')).toBeInTheDocument();

    // Tabs
    expect(screen.getByRole('tab', { name: /Ringkasan/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /1\. Identitas Pokok/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /3\. Kontak & Domisili/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /4\. Keluarga & Bank/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /5\. Riwayat Pendidikan/i })).toBeInTheDocument();

    // Metrics & Category indicators
    expect(screen.getByText('STATUS PEGAWAI')).toBeInTheDocument();
    expect(screen.getByText('JABATAN & UNIT')).toBeInTheDocument();
    expect(screen.getByText('KUALITAS DATA')).toBeInTheDocument();
    expect(screen.getByText('KELENGKAPAN PROFIL')).toBeInTheDocument();
    expect(screen.getByText('INDIKATOR KELENGKAPAN PER KATEGORI')).toBeInTheDocument();
    expect(screen.getAllByText('1. Identitas Pokok').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('3. Kontak & Domisili').length).toBeGreaterThanOrEqual(1);

    // Click Kembali ke Daftar Pegawai
    const backBtn = screen.getByText('← Kembali ke Daftar Pegawai');
    fireEvent.click(backBtn);

    // Should return to Table View
    expect(screen.getByText('Data Master Pegawai')).toBeInTheDocument();
    expect(screen.getByText('Import Excel')).toBeInTheDocument();
    expect(screen.getByText('Perbaiki Duplikat')).toBeInTheDocument();
    expect(screen.getByText('Tambah Pegawai')).toBeInTheDocument();
  });

  it('allows switching tabs in detail view', () => {
    render(<AdminEmployeesPage />);

    const emp002 = screen.getByText('FARHAN HAKIM, S.Pd., M.Pd.');
    fireEvent.click(emp002);

    // Switch to Identitas tab
    const identitasTab = screen.getByRole('tab', { name: /1\. Identitas Pokok/i });
    fireEvent.click(identitasTab);
    expect(screen.getByText(/1\. Identitas Pokok Pegawai/i)).toBeInTheDocument();

    // Switch to Kepegawaian tab
    const kepegawaianTab = screen.getByRole('tab', { name: /2\. Kepegawaian & SK/i });
    fireEvent.click(kepegawaianTab);
    expect(screen.getByText(/2\. Kepegawaian & SK Pengangkatan/i)).toBeInTheDocument();

    // Switch to Kontak & Domisili tab
    const alamatTab = screen.getByRole('tab', { name: /3\. Kontak & Domisili/i });
    fireEvent.click(alamatTab);
    expect(screen.getByRole('button', { name: /Edit Kontak & Domisili/i })).toBeInTheDocument();
  });

  it('allows toggling status between Aktif and Nonaktif in detail view', () => {
    render(<AdminEmployeesPage />);

    // Open detail of FARHAN HAKIM (initially Aktif)
    const emp002 = screen.getByText('FARHAN HAKIM, S.Pd., M.Pd.');
    fireEvent.click(emp002);

    const ubahStatusBtn = screen.getByText('Ubah Status');
    fireEvent.click(ubahStatusBtn);

    // Status changes to Nonaktif
    expect(screen.getByText('Status: Nonaktif')).toBeInTheDocument();
  });

  it('renders top and bottom synchronized sliders and high-contrast table headers', () => {
    render(<AdminEmployeesPage />);

    // Verify both top and bottom sliders exist
    expect(screen.getByText(/Side-Scroll Atas:/i)).toBeInTheDocument();
    expect(screen.getByText(/Side-Scroll Bawah:/i)).toBeInTheDocument();

    // Verify all 8 table headers exist and are visible
    expect(screen.getByRole('columnheader', { name: 'NO' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'NAMA PEGAWAI' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'JABATAN & UNIT' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'GENDER' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'NIP / NIK' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'KELENGKAPAN' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'STATUS' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'AKSI' })).toBeInTheDocument();

    // Verify slider controls (range inputs, scroll buttons)
    const topSlider = screen.getByLabelText('Slider posisi kolom tabel top');
    const bottomSlider = screen.getByLabelText('Slider posisi kolom tabel bottom');
    expect(topSlider).toBeInTheDocument();
    expect(bottomSlider).toBeInTheDocument();

    const jumpToEndButtons = screen.getAllByRole('button', { name: 'Geser ke Ujung Kanan' });
    expect(jumpToEndButtons.length).toBe(2);

    // Change slider position
    fireEvent.change(topSlider, { target: { value: '80' } });
    expect(topSlider).toHaveValue('80');

    // Verify Action "Detail" buttons exist in table rows
    const detailButtons = screen.getAllByRole('button', { name: 'Detail' });
    expect(detailButtons.length).toBeGreaterThan(0);
  });

  it('displays full employee name with academic titles in outer table and supports searching by title', () => {
    // Simulate employee stored with base name in full_name and title in title_suffix
    const modifiedEmployees = INITIAL_EMPLOYEES.map((e) =>
      e.id === 'emp-001'
        ? { ...e, full_name: 'AHMAD ZAKI', title_prefix: null, title_suffix: 'S.Pd.I, M.Sos.' }
        : e
    );
    localStorage.setItem('tibyan_master_employees_v1', JSON.stringify(modifiedEmployees));

    render(<AdminEmployeesPage />);

    // Outer table MUST render the complete name with titles, not just the base name
    expect(screen.getByText('AHMAD ZAKI, S.Pd.I, M.Sos.')).toBeInTheDocument();

    // Searching by academic degree "M.Sos." finds the employee in outer table
    const searchInput = screen.getByPlaceholderText('Cari nama pegawai, NIK, NIP, atau wilayah...');
    fireEvent.change(searchInput, { target: { value: 'M.Sos.' } });

    expect(screen.getByText('AHMAD ZAKI, S.Pd.I, M.Sos.')).toBeInTheDocument();
  });
});

