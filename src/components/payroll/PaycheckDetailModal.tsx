import { useState, useRef } from 'react';
import {
  X,
  Printer,
  Download,
  AlertTriangle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type { Paycheck, PaycheckItemRow } from '../../types/payroll';
import { payrollService } from '../../modules/payroll/payrollService';
import { createPaycheckPdf } from '../../utils/pdfGenerator';
import { triggerBrowserDownload } from '../../modules/reports/reportExporter';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ModalPortal } from '../common/ModalPortal';
import { QrMatrixSvg } from '../common/QrMatrixSvg';
import { Button } from '../ui';
import { StatusBadge } from '../common/StatusBadge';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface PaycheckDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  paycheck: Paycheck | null;
  canManage?: boolean;
}

export function PaycheckDetailModal({
  isOpen,
  onClose,
  onSuccess,
  paycheck,
  canManage = false,
}: PaycheckDetailModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [mode, setMode] = useState<'view' | 'cancel' | 'reissue'>('view');
  const [cancelReason, setCancelReason] = useState('');
  const [reissueReason, setReissueReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reissue items state
  const [reissueItems, setReissueItems] = useState<PaycheckItemRow[]>([]);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: Boolean(isOpen && paycheck),
    onClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen || !paycheck) return null;

  const earnings = paycheck.items?.filter((i) => i.direction === 'earning') || [];
  const deductions = paycheck.items?.filter((i) => i.direction === 'deduction') || [];

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    const periodLabel = paycheck.period?.hijri_month_name
      ? `${paycheck.period.hijri_month_name} ${paycheck.period.hijri_year} H`
      : paycheck.period?.period_code || 'Periode Terdaftar';

    const statusLabel =
      paycheck.status === 'locked'
        ? 'TERKUNCI (FINAL)'
        : paycheck.status === 'published'
          ? 'RESMI DITERBITKAN'
          : paycheck.status === 'cancelled'
            ? 'DIBATALKAN'
            : paycheck.status === 'reissued'
              ? 'REISSUED'
              : 'DRAF';

    const bytes = createPaycheckPdf({
      institutionName: paycheck.institution?.name || 'Ponpes At Tibyan',
      paycheckNo: paycheck.paycheck_no,
      periodLabel,
      employeeName: paycheck.employee?.full_name || 'Pegawai Yayasan',
      employeeCode: paycheck.employee?.employee_code || '-',
      positionName: '-',
      unitName: paycheck.institution?.name || '-',
      statusLabel,
      earnings: earnings.map((i) => ({ label: i.label, amount: i.amount })),
      deductions: deductions.map((i) => ({ label: i.label, amount: i.amount })),
      gross: paycheck.gross,
      totalDeductions: paycheck.deductions,
      net: paycheck.net,
      publishedAtLabel: paycheck.published_at
        ? new Date(paycheck.published_at).toLocaleDateString('id-ID')
        : new Date(paycheck.created_at).toLocaleDateString('id-ID'),
      qrUrl,
      verificationHash: paycheck.verification_hash || 'VER-AUTHENTIC',
    });

    const safeFile = paycheck.paycheck_no.replace(/[^A-Za-z0-9_-]/g, '_');
    triggerBrowserDownload(bytes, `Slip-Gaji-${safeFile}.pdf`, 'application/pdf');
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      setErrorMsg('Alasan pembatalan slip gaji wajib diisi.');
      return;
    }

    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await payrollService.cancelPaycheck(paycheck.id, cancelReason, profile?.id);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membatalkan slip gaji.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartReissue = () => {
    // Populate current items as base
    const currentRows: PaycheckItemRow[] = (paycheck.items || []).map((item) => ({
      code: item.code,
      label: item.label,
      amount: item.amount,
      category: item.category,
    }));
    setReissueItems(currentRows);
    setMode('reissue');
  };

  const handleReissueSubmit = async () => {
    if (!reissueReason.trim()) {
      setErrorMsg('Alasan penerbitan ulang (reissue) wajib diisi.');
      return;
    }

    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await payrollService.reissuePaycheck(paycheck.id, {
        newItems: reissueItems,
        reason: reissueReason,
        reissuedBy: profile?.id,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menerbitkan ulang slip gaji.');
    } finally {
      setIsProcessing(false);
    }
  };

  const qrUrl = payrollService.generatePaycheckQrUrl(
    paycheck.paycheck_no,
    paycheck.verification_hash
  );

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="paycheck-modal-title"
        className="printable-modal fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn print:p-0 print:bg-white print:static"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="w-full max-w-2xl max-h-[94dvh] flex flex-col rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden print:border-none print:shadow-none print:w-full print:max-w-none print:max-h-none print:rounded-none print:bg-white print:text-black focus:outline-none"
        >
          <div
            className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden print:hidden shrink-0"
            aria-hidden="true"
          />

          {/* Modal Toolbar (Hidden during print) */}
          <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-[var(--nx-hairline)] print:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <span id="paycheck-modal-title" className="text-sm font-semibold text-[var(--nx-ink)] truncate">
                {isAr ? 'تفاصيل قسيمة الراتب' : 'Detail Slip Gaji Resmi'}
              </span>
              <span className="text-[11px] font-medium text-[var(--nx-ink)] nx-tabular shrink-0">
                • {paycheck.paycheck_no}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleDownloadPdf}
                title="Unduh Slip Gaji PDF Resmi"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Unduh PDF</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handlePrint}
                title="Cetak Format A4 / PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cetak / PDF A4</span>
              </Button>

              {canManage && paycheck.status === 'published' && mode === 'view' && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleStartReissue}
                    className="text-[var(--nx-ink)]"
                    title="Koreksi dan terbitkan ulang slip"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reissue</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setMode('cancel')}
                    className="text-[var(--nx-ink)] hover:bg-[var(--nx-field)]"
                    title="Batalkan slip gaji ini"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Batalkan</span>
                  </Button>
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Scrollable Content / Printable Slip Sheet */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-xs print:p-8 print:text-black">
            {errorMsg && (
              <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-start gap-2 print:hidden">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                <div className="flex-1 font-medium">{errorMsg}</div>
              </div>
            )}

            {/* Cancellation Form View */}
            {mode === 'cancel' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCancel();
                }}
                className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] space-y-3 print:hidden"
              >
                <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Batalkan Slip Gaji</span>
                </div>
                <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                  Tindakan ini akan membatalkan slip gaji nomor{' '}
                  <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{paycheck.paycheck_no}</span>. Setiap pembatalan
                  wajib menyertakan alasan yang sah dan akan dicatat pada audit log.
                </p>
                <div>
                  <label className="block font-semibold mb-1.5 text-[var(--nx-ink)]">
                    Alasan Pembatalan (Wajib):
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Contoh: Kesalahan perhitungan jam mengajar, dibatalkan untuk penyesuaian..."
                    className="w-full p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-2 focus:outline-[var(--nx-focus)]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setMode('view')}
                    disabled={isProcessing}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    size="sm"
                    disabled={isProcessing || !cancelReason.trim()}
                  >
                    {isProcessing ? 'Memproses...' : 'Konfirmasi Batalkan Slip'}
                  </Button>
                </div>
              </form>
            )}

            {/* Reissue Form View */}
            {mode === 'reissue' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleReissueSubmit();
                }}
                className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3 print:hidden"
              >
                <div className="flex items-center gap-2 text-[var(--nx-ink)] font-semibold text-sm">
                  <RefreshCw className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Terbitkan Ulang (Reissue) Slip Gaji</span>
                </div>
                <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                  Slip lama akan otomatis dibatalkan, dan slip baru dengan nomor unik baru akan diterbitkan
                  merujuk ke slip awal ini.
                </p>
                <div>
                  <label className="block font-semibold mb-1.5 text-[var(--nx-ink)]">
                    Alasan Reissue (Wajib Audit):
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={reissueReason}
                    onChange={(e) => setReissueReason(e.target.value)}
                    placeholder="Contoh: Penyesuaian honor jam lembur tahfidz berdasarkan memo kepala unit..."
                    className="w-full p-3 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-2 focus:outline-[var(--nx-focus)]"
                  />
                </div>

                {/* Adjust items */}
                <div className="space-y-1.5 pt-1">
                  <span className="font-semibold text-[11px] text-[var(--nx-ink)]">
                    Penyesuaian Komponen:
                  </span>
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {reissueItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)]"
                      >
                        <span className="font-medium text-[var(--nx-ink)]">{item.label}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[var(--nx-ink)]">Rp</span>
                          <input
                            type="number"
                            min={0}
                            value={item.amount}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              const updated = [...reissueItems];
                              updated[idx].amount = val;
                              setReissueItems(updated);
                            }}
                            className="w-28 px-2.5 py-1.5 text-end rounded-lg bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs font-medium text-[var(--nx-ink)] nx-tabular"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setMode('view')}
                    disabled={isProcessing}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isProcessing || !reissueReason.trim()}
                  >
                    {isProcessing ? 'Memproses...' : 'Terbitkan Slip Baru (Reissue)'}
                  </Button>
                </div>
              </form>
            )}

            {/* OFFICIAL A4 SLIP LAYOUT */}
            <div className="rounded-[24px] border border-[var(--nx-hairline)] bg-[var(--nx-surface)] text-[var(--nx-ink)] p-5 sm:p-6 space-y-4 print:border-none print:shadow-none print:p-0 print:bg-white print:text-black">
              {/* Kop Yayasan & Cabang */}
              <div className="flex items-start justify-between border-b-2 border-[var(--nx-ink)] pb-3 print:border-black">
                <div className="flex items-start gap-3">
                  <img
                    src="/tibyan-logo-transparent.svg"
                    alt="Logo Yayasan Ponpes At Tibyan"
                    className="w-10 h-10 object-contain shrink-0 mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <div className="text-[10px] font-bold text-[var(--nx-ink)] uppercase tracking-wider print:text-black">
                      YAYASAN PONDOK PESANTREN AT TIBYAN
                    </div>
                    <h1 className="text-base font-bold text-[var(--nx-ink)] print:text-black">
                      SLIP GAJI PEGAWAI
                    </h1>
                    <p className="text-[11px] text-[var(--nx-ink)] print:text-black">
                      Cabang:{' '}
                      <span className="font-semibold text-[var(--nx-ink)] print:text-black">
                        {paycheck.institution?.name || 'Cabang At Tibyan'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="text-end space-y-1">
                  <div className="text-[10px] text-[var(--nx-ink)] uppercase print:text-black">Nomor Dokumen</div>
                  <div className="font-semibold text-xs text-[var(--nx-ink)] nx-tabular print:text-black">
                    {paycheck.paycheck_no}
                  </div>
                  <div className="pt-0.5">
                    {paycheck.status === 'locked' && (
                      <StatusBadge variant="neutral" label="TERKUNCI (FINAL)" size="sm" />
                    )}
                    {paycheck.status === 'published' && (
                      <StatusBadge variant="success" label="RESMI DITERBITKAN" size="sm" />
                    )}
                    {paycheck.status === 'cancelled' && (
                      <StatusBadge variant="danger" label="DIBATALKAN" size="sm" />
                    )}
                    {paycheck.status === 'reissued' && (
                      <StatusBadge variant="warning" label="REISSUED" size="sm" />
                    )}
                  </div>
                </div>
              </div>

              {/* Reissue / Cancellation Notice */}
              {paycheck.reissue_of_id && (
                <div className="p-3 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-2xl text-[11px] text-[var(--nx-ink)] flex items-center gap-2 print:border-gray-300 print:text-black">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Dokumen ini merupakan penerbitan ulang (reissue) dari slip gaji referensi sebelumnya.
                  </span>
                </div>
              )}

              {paycheck.status === 'cancelled' && paycheck.cancel_reason && (
                <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl text-[11px] text-[var(--nx-ink)] flex items-center gap-2 print:text-black">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Alasan pembatalan:{' '}
                    <strong className="font-semibold">{paycheck.cancel_reason}</strong>
                  </span>
                </div>
              )}

              {/* Employee & Period Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 p-4 bg-[var(--nx-field)] rounded-2xl text-[11px] text-[var(--nx-ink)] print:bg-gray-50 print:border print:border-gray-200 print:text-black">
                <div className="space-y-1.5">
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">Nama Pegawai</span>
                    <span className="font-semibold text-[var(--nx-ink)] print:text-black">
                      : {paycheck.employee?.full_name}
                    </span>
                  </div>
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">NIP / Kode</span>
                    <span className="nx-tabular">: {paycheck.employee?.employee_code}</span>
                  </div>
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">NIK KTP</span>
                    <span className="nx-tabular">: {paycheck.employee?.nik || '-'}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">Periode Hijriah</span>
                    <span className="font-semibold text-[var(--nx-ink)] print:text-black">
                      : {paycheck.period?.hijri_month_name} {paycheck.period?.hijri_year} H
                    </span>
                  </div>
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">Periode Masehi</span>
                    <span className="nx-tabular">
                      : {paycheck.period?.gregorian_start} s.d. {paycheck.period?.gregorian_end}
                    </span>
                  </div>
                  <div className="flex">
                    <span className="w-24 text-[var(--nx-ink)] shrink-0 print:text-black">Rekening Bank</span>
                    <span>
                      : {paycheck.employee?.bank_name || 'Bank BSI'}{' '}
                      {paycheck.employee?.bank_account_no
                        ? `(${paycheck.employee.bank_account_no})`
                        : '-'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Two Column Itemized Table (Earnings vs Deductions) */}
              <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4">
                {/* Earnings Column */}
                <div className="rounded-2xl p-4 space-y-2.5 border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] print:border-gray-300 print:text-black">
                  <div className="font-semibold text-[11px] text-[var(--nx-ink)] uppercase border-b border-[var(--nx-hairline)] pb-1.5 print:text-black">
                    A. Penerimaan (Earnings)
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    {earnings.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between py-1 border-b border-dashed border-[var(--nx-hairline)]"
                      >
                        <span>{item.label}</span>
                        <span className="font-medium nx-tabular">
                          Rp {item.amount.toLocaleString('id-ID')}
                        </span>
                      </div>
                    ))}
                    {earnings.length === 0 && (
                      <div className="text-[var(--nx-ink)] py-1 print:text-black">Tidak ada item penerimaan</div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[var(--nx-hairline)] flex justify-between font-semibold text-xs">
                    <span>Total Bruto</span>
                    <span className="text-[var(--nx-ink)] nx-tabular print:text-black">
                      Rp {paycheck.gross.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                {/* Deductions Column */}
                <div className="rounded-2xl p-4 space-y-2.5 border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)] print:border-gray-300 print:text-black">
                  <div className="font-semibold text-[11px] text-[var(--nx-ink)] uppercase border-b border-[var(--nx-hairline)] pb-1.5 print:text-black">
                    B. Potongan (Deductions)
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    {deductions.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between py-1 border-b border-dashed border-[var(--nx-hairline)] text-[var(--nx-ink)] print:text-black"
                      >
                        <span>{item.label}</span>
                        <span className="font-medium nx-tabular">
                          - Rp {item.amount.toLocaleString('id-ID')}
                        </span>
                      </div>
                    ))}
                    {deductions.length === 0 && (
                      <div className="text-[var(--nx-ink)] py-1 print:text-black">Tidak ada potongan</div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[var(--nx-hairline)] flex justify-between font-semibold text-xs">
                    <span>Total Potongan</span>
                    <span className="text-[var(--nx-ink)] nx-tabular print:text-black">
                      Rp {paycheck.deductions.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Total Take Home Pay Banner */}
              <div className="p-4 rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-field)] flex items-center justify-between gap-4 print:bg-gray-50 print:border-gray-300">
                <div>
                  <span className="text-[10px] uppercase font-semibold text-[var(--nx-ink)] tracking-wider print:text-black">
                    GAJI BERSIH DITERIMA (TAKE HOME PAY)
                  </span>
                  <div className="text-2xl font-medium text-[var(--nx-ink)] nx-tabular mt-0.5 print:text-black">
                    Rp {paycheck.net.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="text-end text-[10px] text-[var(--nx-ink)] nx-tabular print:text-black">
                  <div>
                    Tanggal Terbit: {new Date(paycheck.published_at).toLocaleDateString('id-ID')}
                  </div>
                  <div>Status Saldo: Terverifikasi Sistem</div>
                </div>
              </div>

              {/* QR Verification & Legal Disclaimer */}
              <div className="pt-3 border-t border-[var(--nx-hairline)] flex items-center justify-between gap-4">
                <div className="space-y-1 text-[10px] text-[var(--nx-ink)] max-w-md print:text-black">
                  <p className="font-semibold text-[var(--nx-ink)] print:text-black">
                    Verifikasi Keaslian Dokumen:
                  </p>
                  <p>
                    Pindai QR code atau kunjungi{' '}
                    <span className="text-[var(--nx-ink)] underline break-all nx-tabular print:text-black">
                      {qrUrl}
                    </span>{' '}
                    untuk memverifikasi keaslian dokumen ini.
                  </p>
                  <p className="italic">
                    * Dokumen slip gaji ini diterbitkan secara elektronik oleh Tibyan Employee Hub dan sah tanpa tanda tangan basah.
                  </p>
                </div>

                <div className="flex flex-col items-center p-2.5 bg-[var(--nx-field)] rounded-2xl shrink-0 print:border print:border-gray-300 print:bg-white">
                  <QrMatrixSvg
                    value={qrUrl}
                    size={64}
                    ariaLabel={`QR Verifikasi Slip Gaji ${paycheck.paycheck_no}`}
                  />
                  <span className="text-[8px] text-[var(--nx-ink)] mt-1 nx-tabular print:text-black">
                    {paycheck.verification_hash || 'VER-AUTHENTIC'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
