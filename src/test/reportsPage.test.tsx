import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReportsPage } from '../pages/reports/ReportsPage';
import { useAuthStore, DEFAULT_INSTITUTIONS } from '../stores/useAuthStore';

describe('ReportsPage Component & Report Generation Lifecycle', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    // Setup session exactly as in the user's screenshot: AMINAL FAHRI HARAHAP, Admin HR
    useAuthStore.setState({
      profile: {
        id: 'emp-037',
        auth_user_id: 'auth-aminal',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
        email: 'aminal.fahri@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      roles: [
        {
          id: 'ra-hr-1',
          profile_id: 'emp-037',
          role_id: 'r-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: new Date().toISOString(),
        },
      ],
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      institutions: DEFAULT_INSTITUTIONS,
      isAuthenticated: true,
    });
  });

  it('renders ReportsPage without error banner and displays loaded employee records', async () => {
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    );

    // Verify report title and headers load successfully without showing failure alert
    await waitFor(() => {
      expect(screen.queryByText(/Gagal menghasilkan laporan/i)).not.toBeInTheDocument();
      expect(screen.getAllByText('Laporan Data Pegawai').length).toBeGreaterThanOrEqual(1);
    });

    // Ensure records are displayed and not 0 records
    await waitFor(() => {
      expect(screen.queryByText('0 Record')).not.toBeInTheDocument();
      expect(screen.getByText(/Record/)).toBeInTheDocument();
    });

    // Verify table has headers
    expect(screen.getByText('NIP / Kode')).toBeInTheDocument();
    expect(screen.getByText('Nama Lengkap')).toBeInTheDocument();
    expect(screen.getByText('Cabang')).toBeInTheDocument();
    expect(screen.getByText('Divisi')).toBeInTheDocument();
  });

  it('switches tabs and loads different report types smoothly', async () => {
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Laporan Data Pegawai').length).toBeGreaterThanOrEqual(1);
    });

    // Click "Kontrak Kerja" tab
    const contractTab = screen.getByRole('tab', { name: /Kontrak Kerja/i });
    expect(contractTab).toHaveAttribute('aria-selected', 'false');
    expect(contractTab).toHaveClass('text-[var(--nx-ink)]');

    fireEvent.click(contractTab);

    await waitFor(() => {
      expect(screen.queryByText(/Gagal menghasilkan laporan/i)).not.toBeInTheDocument();
      expect(screen.getAllByText('Laporan Kontrak Kerja Pegawai').length).toBeGreaterThanOrEqual(1);
    });

    // Verify active tab has high-contrast white text on deep emerald brand background
    expect(contractTab).toHaveClass('bg-[#064e3b]');
    expect(contractTab).toHaveClass('text-white');

    // Click "Rekap Izin & Cuti" tab
    const leaveTab = screen.getByRole('tab', { name: /Rekap Izin & Cuti/i });
    fireEvent.click(leaveTab);

    await waitFor(() => {
      expect(screen.queryByText(/Gagal menghasilkan laporan/i)).not.toBeInTheDocument();
      expect(screen.getAllByText('Laporan Rekapitulasi Izin & Cuti').length).toBeGreaterThanOrEqual(1);
    });

    // Verify newly active tab has high-contrast white text on deep emerald brand background
    expect(leaveTab).toHaveClass('bg-[#064e3b]');
    expect(leaveTab).toHaveClass('text-white');
  });
});
