import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { leaveService, harmonizeLeaveTypes, FALLBACK_LEAVE_TYPES } from '../modules/leave/leaveService';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';
import type { LeaveType, LeaveBalance } from '../types/leave';
import type { Profile, Institution } from '../types/auth';

describe('Sick Leave Options & Attachment Upload (PDF & JPG)', () => {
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
      id: 'lt-sakit-pendek',
      code: 'cuti_sakit_jangka_pendek',
      name: 'Cuti Sakit Jangka Pendek',
      description: 'Izin sakit 1-2 hari tanpa kewajiban lampiran surat dokter',
      default_quota: 14,
      requires_attachment: false,
      min_notice_days: 0,
      allows_retroactive: true,
      max_retroactive_days: 3,
      is_paid: true,
      active: true,
    },
    {
      id: 'lt-sakit-panjang',
      code: 'cuti_sakit_berkepanjangan',
      name: 'Cuti Sakit Berkepanjangan',
      description: 'Izin sakit berkepanjangan/rawat inap wajib surat keterangan dokter (PDF / JPG)',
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
      employee_id: 'emp-001',
      leave_type_id: 'lt-1',
      year: 2026,
      entitlement: 12,
      used: 0,
      pending: 0,
      remaining: 12,
    },
    {
      id: 'bal-2',
      employee_id: 'emp-001',
      leave_type_id: 'lt-sakit-pendek',
      year: 2026,
      entitlement: 14,
      used: 0,
      pending: 0,
      remaining: 14,
    },
    {
      id: 'bal-3',
      employee_id: 'emp-001',
      leave_type_id: 'lt-sakit-panjang',
      year: 2026,
      entitlement: 14,
      used: 0,
      pending: 0,
      remaining: 14,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({
      profile: {
        id: 'user-001',
        employee_id: 'emp-001',
        full_name: 'Ustadz Ahmad Fauzi',
        email: 'ahmad.fauzi@attibyan.sch.id',
        role: 'pegawai',
      } as unknown as Profile,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as unknown as Institution,
    });
    useUIStore.setState({ locale: 'id' });
  });

  describe('1. Leave Types Harmonization & Separation', () => {
    it('provides both Cuti Sakit Jangka Pendek and Cuti Sakit Berkepanjangan in fallback types', () => {
      const short = FALLBACK_LEAVE_TYPES.find((t) => t.code === 'cuti_sakit_jangka_pendek');
      const long = FALLBACK_LEAVE_TYPES.find((t) => t.code === 'cuti_sakit_berkepanjangan');

      expect(short).toBeDefined();
      expect(short?.name).toBe('Cuti Sakit Jangka Pendek');
      expect(short?.requires_attachment).toBe(false);

      expect(long).toBeDefined();
      expect(long?.name).toBe('Cuti Sakit Berkepanjangan');
      expect(long?.requires_attachment).toBe(true);
    });

    it('harmonizeLeaveTypes converts legacy single izin_sakit into short and long options', () => {
      const legacyTypes: LeaveType[] = [
        {
          id: '50000000-0000-0000-0000-000000000002',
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

      const harmonized = harmonizeLeaveTypes(legacyTypes);
      const short = harmonized.find((t) => t.code === 'cuti_sakit_jangka_pendek');
      const long = harmonized.find((t) => t.code === 'cuti_sakit_berkepanjangan');

      expect(short).toBeDefined();
      expect(short?.requires_attachment).toBe(false);
      expect(short?.name).toBe('Cuti Sakit Jangka Pendek');

      expect(long).toBeDefined();
      expect(long?.requires_attachment).toBe(true);
      expect(long?.name).toBe('Cuti Sakit Berkepanjangan');
    });
  });

  describe('2. File Attachment Validation & Upload Service', () => {
    it('accepts and uploads valid PDF file up to 5MB', async () => {
      const pdfFile = new File(['%PDF-1.4 mock content'], 'surat_dokter.pdf', {
        type: 'application/pdf',
      });

      const res = await leaveService.uploadLeaveAttachment(pdfFile, 'emp-001');
      expect(res.url).toBeDefined();
      expect(res.name).toBe('surat_dokter.pdf');
    });

    it('accepts and uploads valid JPG file up to 5MB', async () => {
      const jpgFile = new File(['\xFF\xD8\xFF mock jpeg content'], 'surat_sakit.jpg', {
        type: 'image/jpeg',
      });

      const res = await leaveService.uploadLeaveAttachment(jpgFile, 'emp-001');
      expect(res.url).toBeDefined();
      expect(res.name).toBe('surat_sakit.jpg');
    });

    it('rejects unsupported file formats (e.g. .png, .txt, .docx)', async () => {
      const pngFile = new File(['mock png'], 'foto.png', { type: 'image/png' });

      await expect(
        leaveService.uploadLeaveAttachment(pngFile, 'emp-001')
      ).rejects.toThrow(/Format file tidak didukung/i);
    });

    it('rejects files exceeding the 5MB size limit', async () => {
      const largeContent = new Uint8Array(6 * 1024 * 1024); // 6MB
      const largeFile = new File([largeContent], 'besar.pdf', { type: 'application/pdf' });

      await expect(
        leaveService.uploadLeaveAttachment(largeFile, 'emp-001')
      ).rejects.toThrow(/Ukuran file melebihi batas 5 MB/i);
    });
  });

  describe('3. Leave Request Workflow for Short vs Long Sick Leave', () => {
    it('allows submitting Cuti Sakit Jangka Pendek without any attachment', async () => {
      const today = new Date().toISOString().split('T')[0];
      const req = await leaveService.createLeaveRequest({
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-sakit-pendek',
        start_date: today,
        end_date: today,
        reason: 'Demam ringan dan istirahat di rumah',
      });

      expect(req).toBeDefined();
      expect(req.status).toBe('submitted');
      expect(req.attachment_url).toBeNull();
    });

    it('rejects Cuti Sakit Berkepanjangan if attachment is missing', async () => {
      const today = new Date().toISOString().split('T')[0];
      await expect(
        leaveService.createLeaveRequest({
          employee_id: 'emp-001',
          institution_id: '11111111-1111-1111-1111-111111111111',
          leave_type_id: 'lt-sakit-panjang',
          start_date: today,
          end_date: today,
          reason: 'Rawat inap di rumah sakit',
        })
      ).rejects.toThrow(/mewajibkan lampiran bukti dokumen/i);
    });

    it('successfully submits Cuti Sakit Berkepanjangan when attachment is provided', async () => {
      const today = new Date().toISOString().split('T')[0];
      const req = await leaveService.createLeaveRequest({
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-sakit-panjang',
        start_date: today,
        end_date: today,
        reason: 'Rawat inap di rumah sakit dengan surat dokter',
        attachment_url: 'https://storage.attibyan.sch.id/surat_dokter.pdf',
      });

      expect(req).toBeDefined();
      expect(req.status).toBe('submitted');
      expect(req.attachment_url).toBe('https://storage.attibyan.sch.id/surat_dokter.pdf');
    });
  });

  describe('4. LeaveRequestModal UI & Upload Interaction', () => {
    it('displays Cuti Sakit Jangka Pendek and Cuti Sakit Berkepanjangan in the type dropdown', () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      const select = document.querySelector('select') as HTMLSelectElement;
      const options = Array.from(select.options).map((o) => o.text);

      expect(options.some((text) => text.includes('Cuti Sakit Jangka Pendek'))).toBe(true);
      expect(options.some((text) => text.includes('Cuti Sakit Berkepanjangan (Wajib Lampiran)'))).toBe(true);
    });

    it('shows optional badge for Cuti Sakit Jangka Pendek and allows submit without file', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Select Cuti Sakit Jangka Pendek
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-pendek' } });

      // Check optional badge
      expect(screen.getByText(/Tidak Wajib Lampiran/i)).toBeDefined();
      expect(screen.getByText(/Unggah File Lampiran \(PDF \/ JPG\)/i)).toBeDefined();

      // Fill reason
      const textarea = screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i);
      fireEvent.change(textarea, { target: { value: 'Sakit flu dan istirahat' } });

      // Click submit
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      // Success screen should be visible
      expect(await screen.findByText(/Pengajuan Berhasil Terkirim!/i)).toBeDefined();
    });

    it('enforces attachment for Cuti Sakit Berkepanjangan and shows error if omitted', async () => {
      const handleSuccess = vi.fn();
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={handleSuccess}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Select Cuti Sakit Berkepanjangan
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-panjang' } });

      // Check mandatory badge
      expect(screen.getByText(/Wajib Lampiran \(PDF \/ JPG\)/i)).toBeDefined();

      // Fill reason but NO file
      const textarea = screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i);
      fireEvent.change(textarea, { target: { value: 'Rawat inap demam berdarah' } });

      // Click submit
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      // Verify error message is shown
      expect(
        await screen.findByText(/mewajibkan lampiran bukti dokumen berformat PDF atau JPG/i)
      ).toBeDefined();
      expect(handleSuccess).not.toHaveBeenCalled();
    });

    it('attaches a valid PDF file and allows submission for Cuti Sakit Berkepanjangan', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Select Cuti Sakit Berkepanjangan
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-panjang' } });

      // Upload valid PDF
      const fileInput = document.querySelector('#leave-file-upload-input') as HTMLInputElement;
      expect(fileInput).toBeDefined();
      const validPdf = new File(['mock pdf content'], 'surat_opname_rs.pdf', {
        type: 'application/pdf',
      });
      fireEvent.change(fileInput, { target: { files: [validPdf] } });

      // Verify file card is rendered
      expect(await screen.findByText('surat_opname_rs.pdf')).toBeDefined();
      expect(screen.getByText('PDF')).toBeDefined();

      // Fill reason
      const textarea = screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i);
      fireEvent.change(textarea, { target: { value: 'Opname di RS Mitra Keluarga' } });

      // Click submit
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      expect(await screen.findByText(/Pengajuan Berhasil Terkirim!/i)).toBeDefined();
    });

    it('attaches a valid JPG file and allows submission for Cuti Sakit Berkepanjangan', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Select Cuti Sakit Berkepanjangan
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-panjang' } });

      // Upload valid JPG
      const fileInput = document.querySelector('#leave-file-upload-input') as HTMLInputElement;
      expect(fileInput).toBeDefined();
      const validJpg = new File(['mock jpg content'], 'foto_surat_dokter.jpg', {
        type: 'image/jpeg',
      });
      fireEvent.change(fileInput, { target: { files: [validJpg] } });

      // Verify file card is rendered
      expect(await screen.findByText('foto_surat_dokter.jpg')).toBeDefined();
      expect(screen.getByText('JPG')).toBeDefined();

      // Fill reason
      const textarea = screen.getByPlaceholderText(/Jelaskan alasan permohonan cuti Anda/i);
      fireEvent.change(textarea, { target: { value: 'Sakit tipes istirahat 5 hari' } });

      // Click submit
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      expect(await screen.findByText(/Pengajuan Berhasil Terkirim!/i)).toBeDefined();
    });

    it('rejects invalid file extension (e.g. .png) and shows format error in modal', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Switch to short sick leave so attachment section is open
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-pendek' } });

      const fileInput = document.querySelector('#leave-file-upload-input') as HTMLInputElement;
      expect(fileInput).toBeDefined();
      const invalidPng = new File(['mock png'], 'bukti.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [invalidPng] } });

      expect(
        await screen.findByText(/Format file tidak didukung.*PDF atau JPG/i)
      ).toBeDefined();
    });

    it('rejects files > 5MB and shows size error in modal', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Switch to short sick leave so attachment section is open
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-pendek' } });

      const fileInput = document.querySelector('#leave-file-upload-input') as HTMLInputElement;
      expect(fileInput).toBeDefined();
      const bigBuffer = new Uint8Array(6 * 1024 * 1024);
      const bigFile = new File([bigBuffer], 'dokumen_raksasa.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [bigFile] } });

      expect(
        await screen.findByText(/Ukuran file melebihi batas 5 MB/i)
      ).toBeDefined();
    });

    it('allows removing an attached file with the delete button', async () => {
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={mockLeaveTypes}
          balances={mockBalances}
        />
      );

      // Switch to short sick leave
      const select = document.querySelector('select') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'lt-sakit-pendek' } });

      const fileInput = document.querySelector('#leave-file-upload-input') as HTMLInputElement;
      expect(fileInput).toBeDefined();
      const validPdf = new File(['mock content'], 'surat_awal.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [validPdf] } });

      expect(await screen.findByText('surat_awal.pdf')).toBeDefined();

      // Click delete button
      const removeBtn = screen.getByRole('button', { name: /Hapus file/i });
      fireEvent.click(removeBtn);

      // File card should be removed, returning to upload drop zone
      expect(screen.queryByText('surat_awal.pdf')).toBeNull();
      expect(screen.getByText(/Unggah File Lampiran \(PDF \/ JPG\)/i)).toBeDefined();
    });
  });
});
