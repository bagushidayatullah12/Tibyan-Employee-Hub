import fs from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { leaveService } from '../modules/leave/leaveService';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { LeaveType, LeaveBalance } from '../types/leave';

const syntheticLeaveTypes: LeaveType[] = [
  {
    id: 'lt-tahunan',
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
    id: 'lt-haji',
    code: 'cuti_haji',
    name: 'Cuti Haji (45 Hari)',
    default_quota: 45,
    requires_attachment: true,
    min_notice_days: 30,
    allows_retroactive: false,
    max_retroactive_days: 0,
    is_paid: true,
    active: true,
  },
];

const syntheticBalances: LeaveBalance[] = [
  {
    id: 'bal-t',
    employee_id: 'emp-sim-001',
    leave_type_id: 'lt-tahunan',
    year: 2026,
    entitlement: 12,
    used: 2,
    pending: 0,
    remaining: 10,
  },
  {
    id: 'bal-h',
    employee_id: 'emp-sim-001',
    leave_type_id: 'lt-haji',
    year: 2026,
    entitlement: 45,
    used: 0,
    pending: 0,
    remaining: 45,
  },
];

function getTodayIsoOffset(daysOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function StatefulLeaveHost({
  unitName = 'Unit Pendidikan',
  annualLeaveAvailable = 10,
}: {
  unitName?: string;
  annualLeaveAvailable?: number;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Buka Ulang Form
      </button>
      <LeaveRequestModal
        isOpen={open}
        onClose={() => setOpen(false)}
        onSuccess={vi.fn()}
        leaveTypes={syntheticLeaveTypes}
        balances={syntheticBalances}
        unitName={unitName}
        annualLeaveEntitlement={12}
        annualLeaveAvailable={annualLeaveAvailable}
        employeeId="emp-sim-001"
      />
    </div>
  );
}

describe('LeaveRequestModal Two-Modal Post-Submit Approval Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({
      profile: {
        id: 'usr-sim-001',
        employee_id: 'emp-sim-001',
        full_name: 'Pengguna Simulasi Sistem',
        email: 'simulasi@example.test',
        role: 'pegawai',
      } as any,
      roles: [{ role_code: 'pegawai' } as any],
      assignedRoles: [{ role_code: 'pegawai' } as any],
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Cabang Simulasi',
      } as any,
    });
    useUIStore.setState({ locale: 'id' });
  });

  it('omits Prakiraan Alur Persetujuan inside Modal 1, closes Modal 1 on submit, and presents interactive flow in separate Modal 2', async () => {
    const createSpy = vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
      id: 'req-sim-1',
      employee_id: 'emp-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-tahunan',
      start_date: getTodayIsoOffset(5),
      end_date: getTodayIsoOffset(7),
      duration_days: 3,
      reason: 'Acara keluarga resmi',
      status: 'submitted',
      is_retroactive: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const { container } = render(<StatefulLeaveHost />);

    // Modal 1 opens cleanly with ZERO Prakiraan Alur Persetujuan in footer
    expect(screen.getByRole('heading', { name: /Ajukan Permohonan Izin \/ Cuti/i })).toBeInTheDocument();
    expect(screen.queryByTestId('leave-approval-preview')).toBeNull();
    expect(screen.queryByTestId('leave-submitted-flow-modal')).toBeNull();

    // Fill 3 days + reason and submit
    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: getTodayIsoOffset(5) } });
    fireEvent.change(dateInputs[1], { target: { value: getTodayIsoOffset(7) } });
    fireEvent.change(screen.getByLabelText(/Alasan \/ Keterangan/i), {
      target: { value: 'Acara keluarga resmi' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });

    // Modal 1 is closed immediately; Modal 2 opens cleanly with interactive Prakiraan Alur Persetujuan
    const modal2 = await screen.findByTestId('leave-submitted-flow-modal');
    expect(modal2).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Ajukan Permohonan Izin \/ Cuti/i })).toBeNull();
    expect(modal2.textContent).toContain('Pengajuan Berhasil Terkirim!');
    expect(modal2.textContent).toContain('Cuti Tahunan');
    expect(modal2.textContent).toContain('3 Hari');

    expect(screen.getByText(/4 Tahap Wajib Berurutan • Staff \/ Pegawai/i)).toBeInTheDocument();
    expect(screen.getByTestId('leave-flow-quota-chip').textContent).toContain('-3 Hr Tahunan');

    // Interactive stage inspection works cleanly inside Modal 2
    fireEvent.click(screen.getByTestId('approval-node-step-1'));
    await waitFor(() => {
      expect(screen.getByTestId('leave-approval-step-detail').textContent).toContain('Unit Pendidikan');
    });

    fireEvent.click(screen.getByTestId('approval-node-step-4'));
    await waitFor(() => {
      expect(screen.getByTestId('leave-quota-impact-ledger').textContent).toContain('Saldo: 10 → 7 Hari');
    });

    const tablist = screen.getByRole('tablist', { name: /Tahapan Alur Persetujuan/i });
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(screen.getByTestId('leave-approval-step-detail').textContent).toContain(
        'Tahap 3 dari 4: Persetujuan Pimpinan Pesantren'
      );
    });

    // Close Modal 2 via Selesai button -> disappears cleanly, and reopening Modal 1 works
    fireEvent.click(screen.getByTestId('close-leave-submitted-modal-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('leave-submitted-flow-modal')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Buka Ulang Form' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Ajukan Permohonan Izin \/ Cuti/i })).toBeInTheDocument();
      expect(screen.queryByTestId('leave-approval-preview')).toBeNull();
    });
  });

  it('shows non-annual quota summary and attachment verified badge in Modal 2 after submitting Cuti Haji', async () => {
    vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
      id: 'req-haji-sim',
      employee_id: 'emp-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-haji',
      start_date: getTodayIsoOffset(30),
      end_date: getTodayIsoOffset(74),
      duration_days: 45,
      reason: 'Ibadah Haji',
      status: 'submitted',
      is_retroactive: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const { container } = render(<StatefulLeaveHost />);

    fireEvent.change(container.querySelector('select') as HTMLSelectElement, {
      target: { value: 'lt-haji' },
    });
    const urlInput = container.querySelector('input[placeholder*="tautan dokumen"]') as HTMLInputElement;
    fireEvent.change(urlInput, { target: { value: 'https://example.test/surat-haji.pdf' } });
    fireEvent.change(screen.getByLabelText(/Alasan \/ Keterangan/i), {
      target: { value: 'Ibadah Haji' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

    await screen.findByTestId('leave-submitted-flow-modal');
    expect(screen.getByTestId('leave-flow-quota-chip').textContent).toContain('0 Potong Tahunan');
    expect(screen.getByTestId('leave-approval-preview').textContent).toContain(
      'tanpa memotong kuota tahunan'
    );

    fireEvent.click(screen.getByTestId('approval-node-step-4'));
    await waitFor(() => {
      expect(screen.getByTestId('leave-approval-step-detail').textContent).toContain('terlampir');
    });
  });

  it('presents auto-bypass summary in Modal 2 for Kepala Divisi + Kepala Unit multi-role submissions', async () => {
    vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
      id: 'req-kadiv-sim',
      employee_id: 'emp-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-tahunan',
      start_date: getTodayIsoOffset(3),
      end_date: getTodayIsoOffset(3),
      duration_days: 1,
      reason: 'Keperluan mendesak pimpinan',
      status: 'submitted',
      is_retroactive: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    useAuthStore.setState({
      roles: [
        { role_code: 'pegawai' } as any,
        { role_code: 'kepala_unit' } as any,
        { role_code: 'kepala_divisi' } as any,
      ],
      assignedRoles: [
        { role_code: 'pegawai' } as any,
        { role_code: 'kepala_unit' } as any,
        { role_code: 'kepala_divisi' } as any,
      ],
    });

    render(<StatefulLeaveHost />);

    fireEvent.change(screen.getByLabelText(/Alasan \/ Keterangan/i), {
      target: { value: 'Keperluan mendesak pimpinan' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

    await screen.findByTestId('leave-submitted-flow-modal');
    const bypassNote = screen.getByTestId('leave-auto-bypass-note');
    expect(bypassNote.textContent).toContain('Kepala Unit & Kepala Divisi');
  });

  it('supports Arabic RTL localized Modal 2 and passes static Design System hygiene', async () => {
    useUIStore.setState({ locale: 'ar' });
    vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
      id: 'req-ar-sim',
      employee_id: 'emp-sim-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-tahunan',
      start_date: getTodayIsoOffset(3),
      end_date: getTodayIsoOffset(3),
      duration_days: 1,
      reason: 'سبب إجازة تجريبي',
      status: 'submitted',
      is_retroactive: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    render(<StatefulLeaveHost />);

    expect(screen.queryByTestId('leave-approval-preview')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i), {
      target: { value: 'سبب إجازة تجريبي' },
    });
    fireEvent.click(screen.getByRole('button', { name: /تأكيد التقديم/i }));

    await screen.findByTestId('leave-submitted-flow-modal');
    expect(screen.getByText('تم إرسال طلبك بنجاح!')).toBeInTheDocument();
    expect(screen.getByText('مسار الموافقة المتوقع:')).toBeInTheDocument();

    const rootDir = path.resolve(__dirname, '../../');
    for (const rel of [
      'src/components/leave/LeaveSubmittedFlowModal.tsx',
      'src/components/leave/LeaveApprovalFlowPreview.tsx',
    ]) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf-8');
      expect(content).not.toMatch(/\b(pl|pr|ml|mr|left|right|text-left|text-right)-/);
      expect(content).not.toMatch(/backdrop-blur|shadow-2xl|shadow-xl|shadow-md|font-black|animate-pulse|animate-bounce|animate-ping/);
      expect(content).not.toMatch(/min-card|min-dialog|min-input|min-button|neuo-/);
      expect(content).not.toMatch(/nusuk/i);
    }
  });
});
