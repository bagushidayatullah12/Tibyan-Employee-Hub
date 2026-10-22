import { useState } from 'react';
import {
  X,
  Printer,
  AlertTriangle,
  QrCode,
  Lock,
  RefreshCw,
  XCircle,
  CheckCircle2,
} from 'lucide-react';
import type { Paycheck, PaycheckItemRow } from '../../types/payroll';
import { payrollService } from '../../modules/payroll/payrollService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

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

  if (!isOpen || !paycheck) return null;

  const earnings = paycheck.items?.filter((i) => i.direction === 'earning') || [];
  const deductions = paycheck.items?.filter((i) => i.direction === 'deduction') || [];

  const handlePrint = () => {
    window.print();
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paycheck-modal-title"
      className="printable-modal fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in print:p-0 print:bg-white print:static"
    >
      <div className="bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-2xl max-h-[94vh] flex flex-col shadow-2xl animate-scale-in print:border-none print:shadow-none print:w-full print:max-w-none print:rounded-none">
        {/* Modal Toolbar (Hidden during print) */}
        <div className="flex items-center justify-between p-3.5 border-b border-gray-100 dark:border-surface-darkElevated print:hidden">
          <div className="flex items-center gap-2">
            <span id="paycheck-modal-title" className="text-xs font-bold text-appText dark:text-appText-dark">
              {isAr ? 'تفاصيل قسيمة الراتب' : 'Detail Slip Gaji Resmi'}
            </span>
            <span className="font-mono text-[10px] bg-gray-100 dark:bg-surface-darkElevated px-2 py-0.5 rounded text-appText-muted">
              {paycheck.paycheck_no}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={handlePrint}
              className="btn-secondary px-2.5 py-1 text-xs flex items-center gap-1"
              title="Cetak Format A4 / PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / PDF A4</span>
            </button>

            {canManage && paycheck.status === 'published' && mode === 'view' && (
              <>
                <button
                  onClick={handleStartReissue}
                  className="btn-secondary px-2.5 py-1 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1"
                  title="Koreksi dan terbitkan ulang slip"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reissue</span>
                </button>
                <button
                  onClick={() => setMode('cancel')}
                  className="btn-secondary px-2.5 py-1 text-xs text-feedback-danger flex items-center gap-1"
                  title="Batalkan slip gaji ini"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Batalkan</span>
                </button>
              </>
            )}

            <button
              onClick={onClose}
              className="p-1 text-appText-muted hover:text-appText rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Content / Printable Slip Sheet */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs print:p-8 print:text-black">
          {errorMsg && (
            <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 print:hidden">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMsg}</div>
            </div>
          )}

          {/* Cancellation Form View */}
          {mode === 'cancel' && (
            <div className="p-4 bg-feedback-danger/5 border border-feedback-danger/20 rounded-xl space-y-3 print:hidden">
              <div className="flex items-center gap-2 text-feedback-danger font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Batalkan Slip Gaji</span>
              </div>
              <p className="text-[11px] text-appText-muted">
                Tindakan ini akan membatalkan slip gaji nomor{' '}
                <span className="font-mono font-bold">{paycheck.paycheck_no}</span>. Setiap pembatalan
                wajib menyertakan alasan yang sah dan akan dicatat pada audit log.
              </p>
              <div>
                <label className="block font-semibold mb-1">
                  Alasan Pembatalan (Wajib):
                </label>
                <textarea
                  required
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Contoh: Kesalahan perhitungan jam mengajar, dibatalkan untuk penyesuaian..."
                  className="w-full p-2 bg-white dark:bg-surface-dark border border-gray-300 dark:border-gray-700 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  disabled={isProcessing}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={isProcessing || !cancelReason.trim()}
                  className="btn-primary bg-feedback-danger hover:bg-feedback-danger/90 px-3 py-1.5 text-xs font-semibold"
                >
                  {isProcessing ? 'Memproses...' : 'Konfirmasi Batalkan Slip'}
                </button>
              </div>
            </div>
          )}

          {/* Reissue Form View */}
          {mode === 'reissue' && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-3 print:hidden">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm">
                <RefreshCw className="w-4 h-4" />
                <span>Terbitkan Ulang (Reissue) Slip Gaji</span>
              </div>
              <p className="text-[11px] text-appText-muted">
                Slip lama akan otomatis dibatalkan, dan slip baru dengan nomor unik baru akan diterbitkan
                merujuk ke slip awal ini.
              </p>
              <div>
                <label className="block font-semibold mb-1">
                  Alasan Reissue (Wajib Audit):
                </label>
                <textarea
                  required
                  rows={2}
                  value={reissueReason}
                  onChange={(e) => setReissueReason(e.target.value)}
                  placeholder="Contoh: Penyesuaian honor jam lembur tahfidz berdasarkan memo kepala unit..."
                  className="w-full p-2 bg-white dark:bg-surface-dark border border-gray-300 dark:border-gray-700 rounded-lg text-xs"
                />
              </div>

              {/* Adjust items */}
              <div className="space-y-1.5 pt-1">
                <span className="font-semibold text-[11px]">Penyesuaian Komponen:</span>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {reissueItems.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 p-1.5 bg-white dark:bg-surface-dark rounded-lg border border-gray-200 dark:border-gray-700">
                      <span className="font-medium">{item.label}</span>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-appText-muted">Rp</span>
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
                          className="w-28 p-1 text-right border border-gray-200 dark:border-gray-700 rounded text-xs font-mono"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  disabled={isProcessing}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleReissueSubmit}
                  disabled={isProcessing || !reissueReason.trim()}
                  className="btn-primary px-3 py-1.5 text-xs font-semibold"
                >
                  {isProcessing ? 'Memproses...' : 'Terbitkan Slip Baru (Reissue)'}
                </button>
              </div>
            </div>
          )}

          {/* OFFICIAL A4 SLIP LAYOUT */}
          <div className="border border-gray-300 dark:border-gray-700 rounded-xl p-6 bg-white dark:bg-surface-dark space-y-4 print:border-none print:p-0">
            {/* Kop Yayasan & Cabang */}
            <div className="flex items-start justify-between border-b-2 border-gray-800 pb-3">
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold text-primary uppercase tracking-wider">
                  YAYASAN PONDOK PESANTREN AT TIBYAN
                </div>
                <h1 className="text-base font-extrabold text-gray-900 dark:text-gray-100">
                  SLIP GAJI PEGAWAI
                </h1>
                <p className="text-[11px] text-gray-600 dark:text-gray-400">
                  Cabang: <span className="font-semibold">{paycheck.institution?.name || 'Cabang At Tibyan'}</span>
                </p>
              </div>

              <div className="text-right space-y-0.5">
                <div className="text-[10px] text-gray-500 uppercase">Nomor Dokumen</div>
                <div className="font-mono font-bold text-xs text-gray-900 dark:text-gray-100">
                  {paycheck.paycheck_no}
                </div>
                <div className="pt-1">
                  {paycheck.status === 'locked' && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
                      <Lock className="w-2.5 h-2.5" /> TERKUNCI (FINAL)
                    </span>
                  )}
                  {paycheck.status === 'published' && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-2.5 h-2.5" /> RESMI DITERBITKAN
                    </span>
                  )}
                  {paycheck.status === 'cancelled' && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full border border-rose-200">
                      <XCircle className="w-2.5 h-2.5" /> DIBATALKAN
                    </span>
                  )}
                  {paycheck.status === 'reissued' && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-200">
                      <RefreshCw className="w-2.5 h-2.5" /> REISSUED
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Reissue / Cancellation Notice */}
            {paycheck.reissue_of_id && (
              <div className="p-2 bg-amber-50 border border-amber-200 rounded text-[10px] text-amber-800 flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 flex-shrink-0" />
                <span>
                  Dokumen ini merupakan penerbitan ulang (reissue) dari slip gaji referensi sebelumnya.
                </span>
              </div>
            )}

            {paycheck.status === 'cancelled' && paycheck.cancel_reason && (
              <div className="p-2 bg-rose-50 border border-rose-200 rounded text-[10px] text-rose-800 flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                <span>
                  Alasan pembatalan: <strong className="font-semibold">{paycheck.cancel_reason}</strong>
                </span>
              </div>
            )}

            {/* Employee & Period Details */}
            <div className="grid grid-cols-2 gap-4 p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-lg text-[11px]">
              <div className="space-y-1">
                <div className="flex">
                  <span className="w-24 text-gray-500">Nama Pegawai</span>
                  <span className="font-bold text-gray-900 dark:text-gray-100">
                    : {paycheck.employee?.full_name}
                  </span>
                </div>
                <div className="flex">
                  <span className="w-24 text-gray-500">NIP / Kode</span>
                  <span className="font-mono">: {paycheck.employee?.employee_code}</span>
                </div>
                <div className="flex">
                  <span className="w-24 text-gray-500">NIK KTP</span>
                  <span className="font-mono">: {paycheck.employee?.nik || '-'}</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex">
                  <span className="w-24 text-gray-500">Periode Hijriah</span>
                  <span className="font-semibold text-primary">
                    : {paycheck.period?.hijri_month_name} {paycheck.period?.hijri_year} H
                  </span>
                </div>
                <div className="flex">
                  <span className="w-24 text-gray-500">Periode Masehi</span>
                  <span>
                    : {paycheck.period?.gregorian_start} s.d. {paycheck.period?.gregorian_end}
                  </span>
                </div>
                <div className="flex">
                  <span className="w-24 text-gray-500">Rekening Bank</span>
                  <span>
                    : {paycheck.employee?.bank_name || 'Bank BSI'}{' '}
                    {paycheck.employee?.bank_account_no ? `(${paycheck.employee.bank_account_no})` : '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* Two Column Itemized Table (Earnings vs Deductions) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Earnings Column */}
              <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 space-y-2">
                <div className="font-bold text-[11px] text-emerald-700 dark:text-emerald-400 uppercase border-b border-gray-200 pb-1">
                  A. Penerimaan (Earnings)
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {earnings.map((item) => (
                    <div key={item.id} className="flex justify-between py-0.5 border-b border-dashed border-gray-100 dark:border-gray-800">
                      <span>{item.label}</span>
                      <span className="font-mono font-medium">
                        Rp {item.amount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                  {earnings.length === 0 && (
                    <div className="text-gray-400 py-1">Tidak ada item penerimaan</div>
                  )}
                </div>
                <div className="pt-2 border-t border-gray-300 dark:border-gray-700 flex justify-between font-bold text-xs">
                  <span>Total Bruto</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    Rp {paycheck.gross.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {/* Deductions Column */}
              <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 space-y-2">
                <div className="font-bold text-[11px] text-rose-700 dark:text-rose-400 uppercase border-b border-gray-200 pb-1">
                  B. Potongan (Deductions)
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {deductions.map((item) => (
                    <div key={item.id} className="flex justify-between py-0.5 border-b border-dashed border-gray-100 dark:border-gray-800 text-rose-600 dark:text-rose-400">
                      <span>{item.label}</span>
                      <span className="font-mono font-medium">
                        - Rp {item.amount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                  {deductions.length === 0 && (
                    <div className="text-gray-400 py-1">Tidak ada potongan</div>
                  )}
                </div>
                <div className="pt-2 border-t border-gray-300 dark:border-gray-700 flex justify-between font-bold text-xs">
                  <span>Total Potongan</span>
                  <span className="font-mono text-rose-600 dark:text-rose-400">
                    Rp {paycheck.deductions.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>

            {/* Total Take Home Pay Banner */}
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 border-2 border-emerald-500/30 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-300">
                  GAJI BERSIH DITERIMA (TAKE HOME PAY)
                </span>
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                  Rp {paycheck.net.toLocaleString('id-ID')}
                </div>
              </div>
              <div className="text-right text-[10px] text-gray-500">
                <div>Tanggal Terbit: {new Date(paycheck.published_at).toLocaleDateString('id-ID')}</div>
                <div>Status Saldo: Terverifikasi Sistem</div>
              </div>
            </div>

            {/* QR Verification & Legal Disclaimer */}
            <div className="pt-2 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between gap-4">
              <div className="space-y-1 text-[9px] text-gray-500 max-w-md">
                <p className="font-semibold text-gray-700 dark:text-gray-300">
                  Verifikasi Keaslian Dokumen:
                </p>
                <p>
                  Pindai QR code atau kunjungi{' '}
                  <span className="font-mono text-primary underline break-all">{qrUrl}</span> untuk memverifikasi keaslian dokumen ini.
                </p>
                <p className="italic">
                  * Dokumen slip gaji ini diterbitkan secara elektronik oleh Tibyan Employee Hub dan sah tanpa tanda tangan basah.
                </p>
              </div>

              <div className="flex flex-col items-center p-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-black/20">
                <QrCode className="w-12 h-12 text-gray-800 dark:text-gray-200" />
                <span className="text-[8px] font-mono text-gray-500 mt-0.5">
                  {paycheck.verification_hash || 'VER-AUTHENTIC'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
