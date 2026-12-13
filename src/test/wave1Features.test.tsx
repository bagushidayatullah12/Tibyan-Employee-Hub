import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { encodeQrMatrix, generateQrSvgString } from '@/utils/qrSvg';
import {
  createOfficialLetterPdf,
  createPaycheckPdf,
  createTabularReportPdf,
} from '@/utils/pdfGenerator';
import { QrMatrixSvg } from '@/components/common/QrMatrixSvg';
import {
  buildLetterQrUrl,
  maskHolderName,
  verificationService,
} from '@/services/verificationService';
import { VerifyDocumentPage } from '@/pages/public/VerifyDocumentPage';
import { offlineMutationQueue } from '@/utils/offlineMutationQueue';
import { NetworkStatusBanner } from '@/components/ux/NetworkStatusBanner';
import { reportService } from '@/modules/reports/reportService';
import { exportToPdf, triggerBrowserDownload } from '@/modules/reports/reportExporter';
import { ApkUpdateBanner } from '@/components/feedback/ApkUpdateBanner';
import { SensitiveDataGate } from '@/components/common/SensitiveDataGate';
import { useUIStore } from '@/stores/useUIStore';

function decodePdfAscii(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}

describe('Gelombang 1: QR Encoder, PDF Generator, Verifikasi Publik, Outbox Offline, Laporan & APK Features', () => {
  beforeEach(async () => {
    localStorage.clear();
    await offlineMutationQueue.clearAllForTest();
    delete (window as { TibyanNativeAndroid?: unknown }).TibyanNativeAndroid;
    useUIStore.setState({ biometricLockEnabled: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as { TibyanNativeAndroid?: unknown }).TibyanNativeAndroid;
  });

  describe('1. QR Matrix ISO/IEC 18004 & QrMatrixSvg', () => {
    it('menghasilkan matriks QR dengan 3 pola finder 7x7 pada sudut kanan/kiri dan dimensi valid', () => {
      const payload = 'https://tibyan-employee-hub.vercel.app/verify/paycheck/PCK-TEST-001?v=VER-ABC123';
      const qr = encodeQrMatrix(payload);

      expect(qr.version).toBeGreaterThanOrEqual(2);
      expect(qr.size).toBe(qr.version * 4 + 17);
      expect(qr.modules.length).toBe(qr.size);

      // Finder pattern corners (dark modules at [0,0], [0,6], [6,0], [6,6] and inner 3x3 center [3,3])
      expect(qr.modules[0][0]).toBe(true);
      expect(qr.modules[0][6]).toBe(true);
      expect(qr.modules[6][0]).toBe(true);
      expect(qr.modules[3][3]).toBe(true);

      // Top-right & bottom-left finder centers
      expect(qr.modules[3][qr.size - 4]).toBe(true);
      expect(qr.modules[qr.size - 4][3]).toBe(true);

      const svgStr = generateQrSvgString(payload, 96);
      expect(svgStr).toContain('<svg');
      expect(svgStr).toContain('<path d="M');
    });

    it('merender QrMatrixSvg dengan atribut aksesibilitas dan vector path', () => {
      const { container } = render(
        <QrMatrixSvg value="https://tibyan.sch.id/verify/letter/SK-001" size={80} ariaLabel="QR Surat" />
      );
      const svg = screen.getByRole('img', { name: 'QR Surat' });
      expect(svg).toBeInTheDocument();
      expect(container.querySelector('path')?.getAttribute('d')).toBeTruthy();
    });
  });

  describe('2. Generator PDF Biner Multi-Halaman & Download Native Bridge', () => {
    it('menghasilkan berkas PDF 1.4 valid dan memecah banyak baris menjadi beberapa halaman A4', () => {
      const headers = ['No', 'Kode', 'Nama Pegawai', 'Unit', 'Status'];
      const rows = Array.from({ length: 85 }, (_, i) => [
        i + 1,
        `TYB-${String(i + 1).padStart(4, '0')}`,
        `Pegawai Simulasi ${i + 1}`,
        'Unit Tahfidz',
        'AKTIF',
      ]);

      const pdfBytes = createTabularReportPdf({
        title: 'Laporan Uji Multi Halaman',
        subtitle: 'Cabang Ikhwan',
        headers,
        rows,
      });

      const pdfText = decodePdfAscii(pdfBytes);
      expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
      expect(pdfText.trim().endsWith('%%EOF')).toBe(true);
      expect(pdfText).toContain('Laporan Uji Multi Halaman');

      const pageMatches = pdfText.match(/\/Type \/Page\b/g) || [];
      expect(pageMatches.length).toBeGreaterThanOrEqual(2);
    });

    it('menghasilkan PDF slip gaji & surat keterangan resmi dengan payload verifikasi QR', () => {
      const paycheckBytes = createPaycheckPdf({
        institutionName: 'Ponpes At Tibyan Ikhwan',
        paycheckNo: 'PCK-IKH-144710-001',
        periodLabel: 'Syawwal 1447 H',
        employeeName: 'Fulan Ahmad (Simulasi)',
        employeeCode: 'TYB-IKH-9001',
        positionName: 'Musyrif Tahfidz',
        unitName: 'Pondok Tahfidz',
        statusLabel: 'RESMI DITERBITKAN',
        earnings: [{ label: 'Gaji Pokok', amount: 3500000 }],
        deductions: [{ label: 'Potongan Infaq', amount: 100000 }],
        gross: 3500000,
        totalDeductions: 100000,
        net: 3400000,
        publishedAtLabel: '10/05/2026',
        qrUrl: 'https://tibyan.sch.id/verify/paycheck/PCK-IKH-144710-001?v=VER-123',
        verificationHash: 'VER-123',
      });

      const letterBytes = createOfficialLetterPdf({
        letterNo: 'SK-IKH-AKT-2026-9901',
        letterTitle: 'Surat Keterangan Aktif Bekerja',
        institutionName: 'Ponpes At Tibyan Ikhwan',
        employeeName: 'Fulan Ahmad (Simulasi)',
        employeeCode: 'TYB-IKH-9001',
        positionName: 'Musyrif Tahfidz',
        unitName: 'Pondok Tahfidz',
        joinedDate: 'Tahun 2024',
        employmentStatus: 'Pegawai Tetap Yayasan',
        recipientName: 'Bank Syariah Indonesia',
        purpose: 'Administrasi pembukaan rekening syariah',
        issuedDateLabel: '10 Mei 2026',
        approverName: 'Pimpinan HR Yayasan (Kepala SDM)',
        verificationHash: 'VER-LTR-ABCDEF',
        qrUrl: 'https://tibyan.sch.id/verify/letter/SK-IKH-AKT-2026-9901?v=VER-LTR-ABCDEF',
      });

      expect(decodePdfAscii(paycheckBytes)).toContain('PCK-IKH-144710-001');
      expect(decodePdfAscii(letterBytes)).toContain('SK-IKH-AKT-2026-9901');
    });

    it('mengalihkan pengunduhan PDF laporan ke bridge Android saat berjalan di APK native', () => {
      const saveSpy = vi.fn((_b64: string, _name: string, _mime: string) => true);
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
        saveAndOpenDocument: saveSpy,
      };

      const bytes = exportToPdf('Laporan Uji', ['No', 'Nama'], [[1, 'Pegawai Uji']]);
      triggerBrowserDownload(bytes, 'Laporan_Uji.pdf', 'application/pdf');

      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(saveSpy.mock.calls[0][1]).toBe('Laporan_Uji.pdf');
      expect(saveSpy.mock.calls[0][2]).toBe('application/pdf');
    });
  });

  describe('3. Surat Keterangan Resmi & Verifikasi QR Publik (Tanpa Kebocoran PII/Gaji)', () => {
    it('menyamarkan inisial pemegang dokumen dengan benar', () => {
      expect(maskHolderName('Fulan Ahmad Santoso')).toBe('F*** A*** S***');
      expect(maskHolderName('')).toBe('P***');
    });

    it('mendukung penerbitan, verifikasi valid, hash mismatch, hingga pencabutan surat resmi', async () => {
      const issued = await verificationService.issueOfficialLetterDirect(
        {
          employee_id: 'emp-sim-101',
          institution_id: '11111111-1111-1111-1111-111111111111',
          employee_name: 'Fulan Ahmad Simulasi',
          employee_code: 'TYB-SIM-101',
          letter_type: 'sk_aktif',
          purpose: 'Administrasi kedinasan',
          period_label: '2026',
          signer_name: 'Admin HR Simulasi',
          signer_title: 'Kepala HR',
        },
        'prof-admin-1'
      );

      expect(issued.status).toBe('issued');
      expect(buildLetterQrUrl(issued.letter_no, issued.verification_hash)).toContain('/verify/letter/');

      const validCheck = await verificationService.verifyDocument(
        'letter',
        issued.letter_no,
        issued.verification_hash
      );
      expect(validCheck.found).toBe(true);
      expect(validCheck.status).toBe('valid');
      expect(validCheck.holder_initials).toBe('F*** A*** S***');
      expect(validCheck.holder_initials).not.toContain('Fulan');

      const mismatchCheck = await verificationService.verifyDocument(
        'letter',
        issued.letter_no,
        'VER-SALAH'
      );
      expect(mismatchCheck.found).toBe(false);
      expect(mismatchCheck.status).toBe('hash_mismatch');

      await verificationService.revokeOfficialLetter(issued.id, 'Uji pencabutan surat');
      const revokedCheck = await verificationService.verifyDocument('letter', issued.letter_no);
      expect(revokedCheck.status).toBe('revoked');
    });

    it('halaman VerifyDocumentPage memverifikasi slip gaji lokal tanpa membocorkan nominal gaji atau nama lengkap', async () => {
      localStorage.setItem(
        'tibyan_local_paychecks_v1',
        JSON.stringify([
          {
            id: 'pc-sim-1',
            employee_id: 'emp-sim-1',
            institution_id: '11111111-1111-1111-1111-111111111111',
            period_id: 'per-sim-1',
            paycheck_no: 'PCK-SIM-2026-01',
            employee_name: 'Zaid Abdurrahman',
            gross: 7500000,
            deductions: 500000,
            net: 7000000,
            status: 'published',
            verification_hash: 'VER-PAY-9988',
            created_at: '2026-05-01T00:00:00.000Z',
          },
        ])
      );

      render(
        <MemoryRouter initialEntries={['/verify/paycheck/PCK-SIM-2026-01?v=VER-PAY-9988']}>
          <Routes>
            <Route path="/verify/paycheck/:docNo" element={<VerifyDocumentPage />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('verification-result-card')).toBeInTheDocument();
      });

      const resultText = screen.getByTestId('verification-result-card').textContent || '';
      expect(resultText).toContain('DOKUMEN SAH & AKTIF');
      expect(resultText).toContain('Z*** A***');
      expect(resultText).not.toContain('Zaid Abdurrahman');
      expect(resultText).not.toContain('7.000.000');
      expect(resultText).not.toContain('7000000');
    });
  });

  describe('4. Antrean Mutasi Offline (Outbox Queue) & NetworkStatusBanner', () => {
    it('melakukan deduplikasi idempoten, replay saat flush, pencatatan gagal, dan tampilan di NetworkStatusBanner', async () => {
      const first = await offlineMutationQueue.enqueue({
        kind: 'leave.create',
        idempotencyKey: 'leave:temp-101',
        summary: 'Pengajuan Cuti Tahunan (3 hari)',
        payload: { localId: 'temp-101' },
        maxAttempts: 2,
      });

      const duplicate = await offlineMutationQueue.enqueue({
        kind: 'leave.create',
        idempotencyKey: 'leave:temp-101',
        summary: 'Duplikat yang harus diabaikan',
        payload: { localId: 'temp-101' },
      });

      expect(duplicate.id).toBe(first.id);
      expect((await offlineMutationQueue.list()).length).toBe(1);

      const failExecutor = vi.fn().mockRejectedValue(new Error('Koneksi terputus'));
      offlineMutationQueue.registerExecutor('leave.create', failExecutor);

      const res1 = await offlineMutationQueue.flushAll({ force: true });
      expect(res1.failed).toBe(1);
      const afterFail = await offlineMutationQueue.list();
      expect(afterFail[0].attempts).toBe(1);
      expect(afterFail[0].lastError).toBe('Koneksi terputus');

      // Now register succeeding executor and verify NetworkStatusBanner trigger flushes cleanly
      const successExecutor = vi.fn().mockResolvedValue(undefined);
      offlineMutationQueue.registerExecutor('leave.create', successExecutor);

      render(<NetworkStatusBanner />);
      expect(screen.getByTestId('network-status-banner')).toHaveTextContent(
        '1 pengajuan tersimpan dalam antrean sinkronisasi'
      );

      fireEvent.click(screen.getByRole('button', { name: /Antrean \(1\)/i }));
      expect(screen.getByText('Pengajuan Cuti Tahunan (3 hari)')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Sinkronkan Sekarang/i }));
      await waitFor(async () => {
        expect((await offlineMutationQueue.list()).length).toBe(0);
      });
    });
  });

  describe('5. Ekspansi Laporan (Presensi, Kinerja, Rekrutmen)', () => {
    it('menghasilkan laporan presensi, penilaian kinerja, dan rekrutmen dengan masking kontak default', async () => {
      const att = await reportService.generateAttendanceReport({
        startDate: '2026-10-22',
      });
      expect(att.headers).toContain('Status Kehadiran');
      expect(Array.isArray(att.rows)).toBe(true);

      const perf = await reportService.generatePerformanceReport({});
      expect(perf.headers).toContain('Predikat');
      expect(Array.isArray(perf.rows)).toBe(true);

      const rec = await reportService.generateRecruitmentReport({
        maskSensitiveData: true,
      });
      expect(rec.headers).toContain('Tahap Seleksi');
      if (rec.rows.length > 0) {
        expect(String(rec.rows[0][3])).toContain('****');
      }
    });
  });

  describe('6. Deteksi Pembaruan APK In-App & Kunci Biometrik Android', () => {
    it('ApkUpdateBanner tidak muncul di browser biasa dan muncul saat versi APK native tertinggal', async () => {
      const { rerender } = render(<ApkUpdateBanner />);
      expect(screen.queryByTestId('apk-update-banner')).not.toBeInTheDocument();

      const openExternalSpy = vi.fn(() => true);
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        getInstalledApkVersionCode: () => 8,
        getInstalledApkVersionName: () => '1.7',
        openExternalApkDownload: openExternalSpy,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          versionCode: 9,
          versionName: '1.8',
          apkDownloadUrl: '/tibyan-employee-hub.apk',
          releaseNotes: 'Pembaruan resmi versi 1.8',
        }),
      } as Response);

      rerender(<ApkUpdateBanner key="native" />);

      await waitFor(() => {
        expect(screen.getByTestId('apk-update-banner')).toBeInTheDocument();
      });

      expect(screen.getByTestId('apk-update-banner')).toHaveTextContent('v1.8');
      fireEvent.click(screen.getByRole('button', { name: /Unduh Pembaruan/i }));
      expect(openExternalSpy).toHaveBeenCalledTimes(1);
    });

    it('SensitiveDataGate meneruskan konten saat tidak aktif, dan mengunci hingga biometrik terverifikasi saat aktif di APK', async () => {
      const firstView = render(
        <SensitiveDataGate>
          <div data-testid="paycheck-secret">Rp 5.000.000</div>
        </SensitiveDataGate>
      );
      expect(screen.getByTestId('paycheck-secret')).toBeInTheDocument();
      firstView.unmount();

      useUIStore.setState({ biometricLockEnabled: true });
      window.TibyanNativeAndroid = {
        isNativeApk: () => true,
        canAuthenticateBiometric: () => true,
        authenticateBiometric: () => true,
        showHeadsUp: vi.fn(),
        syncUserContext: vi.fn(),
        markNotificationSeen: vi.fn(),
        openNotificationSettings: vi.fn(),
      };

      render(
        <SensitiveDataGate>
          <div data-testid="paycheck-protected">Rp 9.000.000</div>
        </SensitiveDataGate>
      );

      expect(screen.getByTestId('sensitive-data-gate')).toBeInTheDocument();
      expect(screen.queryByTestId('paycheck-protected')).not.toBeInTheDocument();

      window.dispatchEvent(
        new CustomEvent('tibyan:biometric-result', {
          detail: { authenticated: true, reason: 'authenticated' },
        })
      );

      await waitFor(() => {
        expect(screen.getByTestId('paycheck-protected')).toBeInTheDocument();
      });
    });
  });
});
