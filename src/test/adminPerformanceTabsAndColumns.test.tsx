// src/test/adminPerformanceTabsAndColumns.test.tsx
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminPerformancePage } from '@/pages/admin/AdminPerformancePage';
import { performanceService } from '@/services/performanceService';

describe('AdminPerformancePage - Tabs, Columns, and Semua Cabang Button Polish', () => {
  beforeEach(() => {
    performanceService._resetMockStore();
  });

  it('renders "Semua Cabang" button with whitespace-nowrap and handles branch filtering', async () => {
    render(
      <MemoryRouter>
        <AdminPerformancePage />
      </MemoryRouter>
    );

    // Verify "Semua Cabang" button is rendered and has whitespace-nowrap
    const semuaCabangBtn = await screen.findByRole('button', { name: /Semua Cabang/i });
    expect(semuaCabangBtn).toBeInTheDocument();
    expect(semuaCabangBtn.className).toContain('whitespace-nowrap');

    // Verify Ikhwan and Akhwat buttons
    const ikhwanBtn = screen.getByRole('button', { name: /Ikhwan/i });
    const akhwatBtn = screen.getByRole('button', { name: /Akhwat/i });
    expect(ikhwanBtn).toBeInTheDocument();
    expect(akhwatBtn).toBeInTheDocument();

    // Click Ikhwan and verify selection
    fireEvent.click(ikhwanBtn);
    expect(ikhwanBtn.className).toContain('bg-emerald-600');

    // Click Semua Cabang again
    fireEvent.click(semuaCabangBtn);
    expect(semuaCabangBtn.className).toContain('font-semibold');
  });

  it('renders all 4 tabs cleanly on dedicated row and switches active tab properly', async () => {
    render(
      <MemoryRouter>
        <AdminPerformancePage />
      </MemoryRouter>
    );

    // Wait for data load and tab elements
    const evaluasiTab = await screen.findByRole('button', { name: /Daftar Evaluasi/i });
    const decisionSupportTab = screen.getByRole('button', { name: /Decision Support/i });
    const sanggahanTab = screen.getByRole('button', { name: /Sanggahan/i });
    const rubrikTab = screen.getByRole('button', { name: /Katalog Rubrik/i });

    expect(evaluasiTab).toBeInTheDocument();
    expect(decisionSupportTab).toBeInTheDocument();
    expect(sanggahanTab).toBeInTheDocument();
    expect(rubrikTab).toBeInTheDocument();

    // Verify initial active tab is Daftar Evaluasi
    expect(evaluasiTab.className).toContain('bg-[#064e3b]');

    // Switch to Decision Support tab
    fireEvent.click(decisionSupportTab);
    expect(decisionSupportTab.className).toContain('bg-[#064e3b]');
    expect(screen.getByText(/Executive Decision Support & Managerial Analytics/i)).toBeInTheDocument();

    // Switch to Sanggahan tab
    fireEvent.click(sanggahanTab);
    expect(sanggahanTab.className).toContain('bg-[#064e3b]');
    expect(screen.getByText(/Tidak ada sanggahan yang masuk/i)).toBeInTheDocument();

    // Switch to Rubrik tab
    fireEvent.click(rubrikTab);
    expect(rubrikTab.className).toContain('bg-[#064e3b]');
    expect(screen.getByText(/Katalog Rubrik Standar Evaluasi Pegawai Yayasan/i)).toBeInTheDocument();
  });

  it('renders dedicated search and status filter toolbar in Reviews tab without squashing tabs', async () => {
    render(
      <MemoryRouter>
        <AdminPerformancePage />
      </MemoryRouter>
    );

    // Ensure status filter and search input are present in Reviews tab
    await screen.findByText(/Daftar Penilaian Pegawai/i);
    const searchInput = screen.getByPlaceholderText(/Cari nama atau NIP/i);
    expect(searchInput).toBeInTheDocument();

    // Type in search query to filter
    fireEvent.change(searchInput, { target: { value: 'Ahmad Fauzi' } });
    await waitFor(() => {
      expect(screen.getByText(/Ustadz Ahmad Fauzi, Lc./i)).toBeInTheDocument();
    });

    // Verify non-matching items are filtered out
    expect(screen.queryByText(/Ustadz Ridwan Hakim/i)).not.toBeInTheDocument();
  });

  it('formats managerial recommendations and review statuses in clean Indonesian badges', async () => {
    render(
      <MemoryRouter>
        <AdminPerformancePage />
      </MemoryRouter>
    );

    // Verify formatted recommendation badges
    await screen.findByText(/Bonus 6-Bulan/i);
    expect(screen.getAllByText(/Lanjut Kontrak/i).length).toBeGreaterThan(0);

    // Verify formatted review status badge
    expect(screen.getAllByText(/Dirilis/i).length).toBeGreaterThan(0);
  });
});
