import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LeaveRequestModal } from '../components/leave/LeaveRequestModal';
import { leaveService, harmonizeLeaveTypes, FALLBACK_LEAVE_TYPES } from '../modules/leave/leaveService';
import { resolveApprovalChain } from '../utils/leaveWorkflowEngine';
import { useAuthStore } from '../stores/useAuthStore';
import type { LeaveType, LeaveBalance } from '../types/leave';
import type { Profile, Institution } from '../types/auth';

describe('Special Leave Types & Exclusions from Annual Leave Quota', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({
      profile: {
        id: 'user-001',
        employee_id: 'emp-001',
        full_name: 'Fattah Alisyahputra Harahap, S.Pd.',
        email: 'fattah.harahap@attibyan.sch.id',
        role: 'pegawai',
      } as unknown as Profile,
      activeInstitution: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Ponpes At Tibyan Ikhwan',
      } as unknown as Institution,
    });
  });

  describe('1. Master Leave Types and Quotas Specification', () => {
    it('contains all 9 requested special leave types in FALLBACK_LEAVE_TYPES with exact quotas', () => {
      const types = FALLBACK_LEAVE_TYPES;

      // 1. Cuti Menikah (7 hari)
      const menikah = types.find((t) => t.code === 'cuti_menikah');
      expect(menikah).toBeDefined();
      expect(menikah?.default_quota).toBe(7);
      expect(menikah?.requires_attachment).toBe(false);

      // 2. Cuti Menikahkan Anak (2 hari)
      const nikahAnak = types.find((t) => t.code === 'cuti_menikahkan_anak');
      expect(nikahAnak).toBeDefined();
      expect(nikahAnak?.default_quota).toBe(2);
      expect(nikahAnak?.requires_attachment).toBe(false);

      // 3. Cuti Haji (45 hari)
      const haji = types.find((t) => t.code === 'cuti_haji');
      expect(haji).toBeDefined();
      expect(haji?.default_quota).toBe(45);
      expect(haji?.requires_attachment).toBe(true);

      // 4. Cuti Umrah (18 hari)
      const umrah = types.find((t) => t.code === 'cuti_umrah');
      expect(umrah).toBeDefined();
      expect(umrah?.default_quota).toBe(18);
      expect(umrah?.requires_attachment).toBe(true);

      // 5. Cuti Sakit Berkepanjangan (3 bulan / 90 hari)
      const sakitPanjang = types.find((t) => t.code === 'cuti_sakit_berkepanjangan');
      expect(sakitPanjang).toBeDefined();
      expect(sakitPanjang?.default_quota).toBe(90);
      expect(sakitPanjang?.requires_attachment).toBe(true);

      // 6. Cuti Melahirkan (1 bulan / 30 hari)
      const melahirkan = types.find((t) => t.code === 'cuti_melahirkan');
      expect(melahirkan).toBeDefined();
      expect(melahirkan?.default_quota).toBe(30);
      expect(melahirkan?.requires_attachment).toBe(true);

      // 7. Cuti Istri Melahirkan (2 hari)
      const istriLahir = types.find((t) => t.code === 'cuti_istri_melahirkan');
      expect(istriLahir).toBeDefined();
      expect(istriLahir?.default_quota).toBe(2);
      expect(istriLahir?.requires_attachment).toBe(false);

      // 8. Cuti Saudara Kandung Meninggal (3 hari)
      const saudaraWafat = types.find((t) => t.code === 'cuti_saudara_meninggal');
      expect(saudaraWafat).toBeDefined();
      expect(saudaraWafat?.default_quota).toBe(3);
      expect(saudaraWafat?.requires_attachment).toBe(false);

      // 9. Cuti Khitanan Anak (2 hari)
      const khitan = types.find((t) => t.code === 'cuti_khitanan_anak');
      expect(khitan).toBeDefined();
      expect(khitan?.default_quota).toBe(2);
      expect(khitan?.requires_attachment).toBe(false);
    });

    it('harmonizeLeaveTypes injects missing special types and ensures updated quotas', () => {
      // Legacy Supabase row having only annual leave and legacy umrah/haji
      const legacyTypes: LeaveType[] = [
        {
          id: 'lt-legacy-1',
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
          id: 'lt-legacy-2',
          code: 'cuti_melahirkan',
          name: 'Cuti Melahirkan',
          default_quota: 90, // old 90-day quota
          requires_attachment: true,
          min_notice_days: 14,
          allows_retroactive: false,
          max_retroactive_days: 0,
          is_paid: true,
          active: true,
        },
        {
          id: 'lt-legacy-3',
          code: 'cuti_ibadah_umrah_haji',
          name: 'Cuti Ibadah Umrah / Haji',
          default_quota: 40,
          requires_attachment: true,
          min_notice_days: 30,
          allows_retroactive: false,
          max_retroactive_days: 0,
          is_paid: true,
          active: true,
        },
      ];

      const harmonized = harmonizeLeaveTypes(legacyTypes);

      // Check melahirkan quota is updated to 30 days (1 month)
      const melahirkan = harmonized.find((t) => t.code === 'cuti_melahirkan');
      expect(melahirkan?.default_quota).toBe(30);

      // Check umrah (18d) and haji (45d) are generated
      const umrah = harmonized.find((t) => t.code === 'cuti_umrah');
      expect(umrah?.default_quota).toBe(18);
      const haji = harmonized.find((t) => t.code === 'cuti_haji');
      expect(haji?.default_quota).toBe(45);

      // Check menikah (7d) is injected
      const menikah = harmonized.find((t) => t.code === 'cuti_menikah');
      expect(menikah?.default_quota).toBe(7);

      // Check sakit berkepanjangan (90d) is injected
      const sakitPanjang = harmonized.find((t) => t.code === 'cuti_sakit_berkepanjangan');
      expect(sakitPanjang?.default_quota).toBe(90);
    });
  });

  describe('2. Exclusion from Annual Leave Quota', () => {
    const allTypes = FALLBACK_LEAVE_TYPES;
    const balances: LeaveBalance[] = [
      {
        id: 'bal-1',
        employee_id: 'emp-001',
        leave_type_id: 'lt-1',
        year: 2026,
        entitlement: 12,
        used: 10,
        pending: 2,
        remaining: 0, // 0 days remaining in annual leave pool
      },
    ];

    it('allows applying for Cuti Menikah (7 Hari) even if annual leave quota is 0', () => {
      const menikahType = allTypes.find((t) => t.code === 'cuti_menikah')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[menikahType]}
          balances={balances}
          annualLeaveAvailable={0} // Annual leave is completely exhausted
          annualLeaveEntitlement={12}
        />
      );

      // Sisa kuota should show 7 Hari, NOT 0 Hari
      expect(screen.getByText(/Sisa Kuota: 7 Hari/i)).toBeInTheDocument();
      // Should show the outside annual leave banner
      expect(screen.getByText(/di luar jatah cuti tahunan/i)).toBeInTheDocument();
    });

    it('allows applying for Cuti Sakit Berkepanjangan (3 Bulan) with 90 days quota outside annual leave', () => {
      const sakitPanjangType = allTypes.find((t) => t.code === 'cuti_sakit_berkepanjangan')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[sakitPanjangType]}
          balances={balances}
          annualLeaveAvailable={0}
          annualLeaveEntitlement={12}
        />
      );

      // Sisa kuota should show 90 Hari (3 Bulan)
      expect(screen.getByText(/Sisa Kuota: 90 Hari \(3 Bulan\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Wajib Lampiran \(PDF \/ JPG\)/i)).toBeInTheDocument();
    });

    it('allows applying for Cuti Haji (45 Hari) with 45 days quota outside annual leave', () => {
      const hajiType = allTypes.find((t) => t.code === 'cuti_haji')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[hajiType]}
          balances={balances}
          annualLeaveAvailable={0}
          annualLeaveEntitlement={12}
        />
      );

      expect(screen.getByText(/Sisa Kuota: 45 Hari/i)).toBeInTheDocument();
      expect(screen.getByText(/Wajib Lampiran \(PDF \/ JPG\)/i)).toBeInTheDocument();
    });

    it('allows applying for Cuti Umrah (18 Hari) with 18 days quota outside annual leave', () => {
      const umrahType = allTypes.find((t) => t.code === 'cuti_umrah')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[umrahType]}
          balances={balances}
          annualLeaveAvailable={0}
          annualLeaveEntitlement={12}
        />
      );

      expect(screen.getByText(/Sisa Kuota: 18 Hari/i)).toBeInTheDocument();
      expect(screen.getByText(/Wajib Lampiran \(PDF \/ JPG\)/i)).toBeInTheDocument();
    });

    it('allows applying for Cuti Melahirkan (1 Bulan) with 30 days quota outside annual leave', () => {
      const melahirkanType = allTypes.find((t) => t.code === 'cuti_melahirkan')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[melahirkanType]}
          balances={balances}
          annualLeaveAvailable={0}
          annualLeaveEntitlement={12}
        />
      );

      expect(screen.getByText(/Sisa Kuota: 30 Hari \(1 Bulan\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Wajib Lampiran \(PDF \/ JPG\)/i)).toBeInTheDocument();
    });
  });

  describe('3. Attachment Upload & Submission Workflows', () => {
    it('submits Cuti Menikah without attachment successfully', async () => {
      const futureStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const futureEnd = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
      const toYmd = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const startYmd = toYmd(futureStart);
      const endYmd = toYmd(futureEnd);

      const createSpy = vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
        id: 'req-001',
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-menikah',
        start_date: startYmd,
        end_date: endYmd,
        duration_days: 7,
        reason: 'Pernikahan pribadi di Riau',
        status: 'submitted',
        is_retroactive: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      const menikahType = FALLBACK_LEAVE_TYPES.find((t) => t.code === 'cuti_menikah')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[menikahType]}
          balances={[]}
        />
      );

      // Set dates for 7 days in the future
      const startDateInput = screen.getByLabelText(/Mulai Tanggal/i);
      const endDateInput = screen.getByLabelText(/Sampai Tanggal/i);
      fireEvent.change(startDateInput, { target: { value: startYmd } });
      fireEvent.change(endDateInput, { target: { value: endYmd } });

      // Reason
      const reasonInput = screen.getByLabelText(/Alasan \/ Keterangan/i);
      fireEvent.change(reasonInput, { target: { value: 'Pernikahan pribadi di Riau' } });

      // Submit without uploading file
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      await vi.waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            employee_id: 'emp-001',
            leave_type_id: 'lt-menikah',
            start_date: startYmd,
            end_date: endYmd,
            reason: 'Pernikahan pribadi di Riau',
          }),
          'user-001'
        );
      });
    });

    it('blocks Cuti Haji submission if required attachment is missing', async () => {
      const hajiType = FALLBACK_LEAVE_TYPES.find((t) => t.code === 'cuti_haji')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[hajiType]}
          balances={[]}
        />
      );

      // Set reason
      const reasonInput = screen.getByLabelText(/Alasan \/ Keterangan/i);
      fireEvent.change(reasonInput, { target: { value: 'Menunaikan ibadah haji ke Baitullah' } });

      // Click submit without uploading attachment
      const submitBtn = screen.getByRole('button', { name: /Kirim Permohonan/i });
      fireEvent.click(submitBtn);

      // Error message should appear requiring attachment
      expect(screen.getByText(/mewajibkan lampiran bukti dokumen/i)).toBeInTheDocument();
    });

    it('allows uploading PDF for Cuti Haji and successfully submits', async () => {
      vi.spyOn(leaveService, 'uploadLeaveAttachment').mockResolvedValue({
        url: 'https://storage.attibyan.sch.id/leaves/surat_porsi_haji.pdf',
        path: 'leaves/surat_porsi_haji.pdf',
        name: 'surat_porsi_haji.pdf',
      });

      const createSpy = vi.spyOn(leaveService, 'createLeaveRequest').mockResolvedValue({
        id: 'req-haji',
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        leave_type_id: 'lt-haji',
        start_date: '2026-12-01',
        end_date: '2027-01-14',
        duration_days: 45,
        reason: 'Ibadah Haji 1447H',
        status: 'submitted',
        is_retroactive: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      const hajiType = FALLBACK_LEAVE_TYPES.find((t) => t.code === 'cuti_haji')!;
      render(
        <LeaveRequestModal
          isOpen={true}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          leaveTypes={[hajiType]}
          balances={[]}
        />
      );

      // Set dates (45 days in future)
      fireEvent.change(screen.getByLabelText(/Mulai Tanggal/i), { target: { value: '2026-12-01' } });
      fireEvent.change(screen.getByLabelText(/Sampai Tanggal/i), { target: { value: '2027-01-14' } });
      fireEvent.change(screen.getByLabelText(/Alasan \/ Keterangan/i), { target: { value: 'Ibadah Haji 1447H' } });

      // Attach PDF
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const pdfFile = new File(['dummy-pdf'], 'surat_haji.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [pdfFile] } });

      // Verify file attached card is shown
      expect(screen.getByText('surat_haji.pdf')).toBeInTheDocument();

      // Submit
      fireEvent.click(screen.getByRole('button', { name: /Kirim Permohonan/i }));

      await vi.waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            leave_type_id: 'lt-haji',
            start_date: '2026-12-01',
            end_date: '2027-01-14',
            attachment_url: 'https://storage.attibyan.sch.id/leaves/surat_porsi_haji.pdf',
          }),
          'user-001'
        );
      });
    });
  });

  describe('4. Hierarchical Approval Flow for Special Leaves', () => {
    it('routes staff special leaves (Haji, Umrah, Sakit Panjang, Melahirkan) through full 4-tier hierarchy ending with Admin HR', () => {
      const expectedRoles = [
        'kepala_unit',
        'kepala_divisi',
        'pimpinan_pesantren',
        'admin_hr',
      ];

      // Haji
      const hajiChain = resolveApprovalChain({
        durationDays: 45,
        leaveTypeCode: 'cuti_haji',
        requiresAttachment: true,
      });
      expect(hajiChain.map((step) => step.approver_role)).toEqual(expectedRoles);

      // Umrah
      const umrahChain = resolveApprovalChain({
        durationDays: 18,
        leaveTypeCode: 'cuti_umrah',
        requiresAttachment: true,
      });
      expect(umrahChain.map((step) => step.approver_role)).toEqual(expectedRoles);

      // Sakit Berkepanjangan
      const sakitChain = resolveApprovalChain({
        durationDays: 60,
        leaveTypeCode: 'cuti_sakit_berkepanjangan',
        requiresAttachment: true,
      });
      expect(sakitChain.map((step) => step.approver_role)).toEqual(expectedRoles);

      // Melahirkan
      const melahirkanChain = resolveApprovalChain({
        durationDays: 30,
        leaveTypeCode: 'cuti_melahirkan',
        requiresAttachment: true,
      });
      expect(melahirkanChain.map((step) => step.approver_role)).toEqual(expectedRoles);
    });
  });
});
