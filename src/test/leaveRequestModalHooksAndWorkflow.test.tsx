import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { EmployeeLeavePage } from '../pages/employee/EmployeeLeavePage';
import { RouteErrorFallback } from '../components/feedback/RouteErrorFallback';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { LeaveType, LeaveBalance } from '../types/leave';
import { MemoryRouter } from 'react-router-dom';

const mockLeaveTypes: LeaveType[] = [
  {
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
  {
    id: 'lt-2',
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
];

const mockBalances: LeaveBalance[] = [
  {
    id: 'bal-1',
    employee_id: 'emp-ikh-001',
    leave_type_id: 'lt-1',
    year: 2026,
    entitlement: 12,
    used: 3,
    pending: 2,
    remaining: 7,
  },
  {
    id: 'bal-2',
    employee_id: 'emp-ikh-001',
    leave_type_id: 'lt-2',
    year: 2026,
    entitlement: 14,
    used: 1,
    pending: 0,
    remaining: 13,
  },
];

describe('LeaveRequestModal Rules of Hooks & Portal Pegawai Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      profile: {
        id: 'user-001',
        employee_id: 'emp-ikh-001',
        full_name: 'Ustadz Abdullah Halim',
        email: 'abdullah@tibyan.id',
        role: 'pegawai',
      } as any,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as any,
    });
    useUIStore.setState({ locale: 'id' });
  });

  it('renders without throwing "Rendered more hooks than during the previous render" across false -> true transitions', () => {
    // Render initially closed (isOpen: false)
    const { rerender } = render(
      <LeaveRequestModal
        isOpen={false}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
      />
    );

    // Modal should return null initially
    expect(screen.queryByText(/Ajukan Permohonan Izin \/ Cuti/i)).toBeNull();

    // Now open modal (isOpen: true) - this previously caused React hook count mismatch crash!
    rerender(
      <LeaveRequestModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
      />
    );

    // Modal should now render smoothly and display all components without hook mismatch
    expect(screen.getByText(/Ajukan Permohonan Izin \/ Cuti/i)).toBeDefined();
    expect(screen.getByText(/Total Durasi Permohonan:/i)).toBeDefined();
    expect(screen.getByText(/Prakiraan Alur Persetujuan:/i)).toBeDefined();
  });

  it('renders modal as Nusuk bottom sheet / desktop dialog without backdrop blur or neumorphism', () => {
    render(
      <LeaveRequestModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
      />
    );

    const dialog = screen.getByRole('dialog');
    // Solid dim backdrop without backdrop-blur
    expect(dialog.className).toContain('bg-black/45');
    expect(dialog.className).not.toContain('backdrop-blur');

    // Bottom sheet container: rounded-t-[32px] on mobile, rounded-[28px] on desktop, hairline border
    const card = dialog.firstElementChild as HTMLElement;
    expect(card).toBeDefined();
    expect(card.className).toContain('rounded-t-[32px]');
    expect(card.className).toContain('md:rounded-[28px]');
    expect(card.className).toContain('border');
    expect(card.className).not.toContain('neuo-modal');
  });

  it('calculates duration, displays remaining quota, and warns if attachment is required', async () => {
    const { container } = render(
      <LeaveRequestModal
        isOpen={true}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
      />
    );

    // Verify Sisa Kuota is displayed for default selected type (Cuti Tahunan: 12 - 3 - 2 = 7)
    expect(screen.getByText(/Sisa Kuota: 7 Hari/i)).toBeDefined();

    // Switch to Izin Sakit which requires attachment via native hidden select element
    const hiddenSelect = container.querySelector('select') as HTMLSelectElement;
    expect(hiddenSelect).toBeDefined();
    fireEvent.change(hiddenSelect, { target: { value: 'lt-2' } });

    // Attachment field should now be visible and marked required
    expect(screen.getByText(/Bukti Dokumen \/ Surat Dokter/i)).toBeDefined();
  });

  it('handles onClose cleanly without unhandled state mutations', () => {
    const handleClose = vi.fn();
    render(
      <LeaveRequestModal
        isOpen={true}
        onClose={handleClose}
        onSuccess={vi.fn()}
        leaveTypes={mockLeaveTypes}
        balances={mockBalances}
      />
    );

    const cancelBtn = screen.getByRole('button', { name: /Batal/i });
    fireEvent.click(cancelBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('opens LeaveRequestModal seamlessly from EmployeeLeavePage when clicking "+ Ajukan Cuti / Izin"', async () => {
    render(
      <MemoryRouter>
        <EmployeeLeavePage />
      </MemoryRouter>
    );

    // Initial page shows header
    expect(screen.getByText(/Pengajuan Izin & Cuti Pegawai/i)).toBeDefined();

    // Click "+ Ajukan Cuti / Izin"
    const openBtn = screen.getByRole('button', { name: /Ajukan Cuti \/ Izin/i });
    fireEvent.click(openBtn);

    // Modal should now be visible and intact
    await waitFor(() => {
      expect(screen.getByText(/Ajukan Permohonan Izin \/ Cuti/i)).toBeDefined();
      expect(screen.getByText(/Alur persetujuan bertingkat sesuai hierarki organisasi/i)).toBeDefined();
    });
  });

  it('renders RouteErrorFallback properly with reload and navigation action buttons', () => {
    render(
      <MemoryRouter>
        <RouteErrorFallback />
      </MemoryRouter>
    );

    expect(screen.getByText(/Kendala Antarmuka Aplikasi/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Muat Ulang Halaman/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Ke Beranda/i })).toBeDefined();
  });
});
