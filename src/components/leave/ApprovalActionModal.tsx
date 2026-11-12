import { useState } from 'react';
import { ShieldCheck, XCircle, X, AlertCircle, FileText, Calendar, Clock } from 'lucide-react';
import type { LeaveRequest } from '../../types/leave';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { sanitizeUrl } from '../../utils/security';
import { ModalPortal } from '../common/ModalPortal';

interface ApprovalActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  request: LeaveRequest | null;
}

export function ApprovalActionModal({
  isOpen,
  onClose,
  onSuccess,
  request,
}: ApprovalActionModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [mode, setMode] = useState<'view' | 'reject'>('view');
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen || !request) return null;

  const currentStep = request.approval_instance?.steps?.find(
    (s) => s.step_number === request.approval_instance?.current_step
  );

  const handleApprove = async () => {
    if (!profile?.id) return;
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await leaveService.processApprovalStep({
        request_id: request.id,
        action: 'approve',
        actor_profile_id: profile.id,
        notes: approvalNotes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyetujui pengajuan cuti.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!profile?.id) return;
    if (!rejectionReason.trim()) {
      setErrorMsg('Alasan penolakan pengajuan cuti wajib diisi.');
      return;
    }
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await leaveService.processApprovalStep({
        request_id: request.id,
        action: 'reject',
        actor_profile_id: profile.id,
        notes: rejectionReason.trim(),
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menolak pengajuan cuti.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="w-full max-w-lg bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden max-h-[92dvh] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-hairline)] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-medium text-[var(--nx-text)] truncate">
                  {isAr ? 'مراجعة طلب الإجازة' : 'Tinjau Permohonan Cuti'}
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] truncate">
                  Tahap: {currentStep?.step_label || 'Persetujuan'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {errorMsg && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Request Details */}
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-[var(--nx-brand)] uppercase tracking-wider">
                    {request.leave_type?.name || 'Cuti'}
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                    {request.employee?.full_name}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-text-2)] nx-tabular">
                    NIP: {request.employee?.employee_code || '-'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[var(--nx-brand)] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-3 py-1 rounded-full nx-tabular shrink-0">
                  {request.duration_days} Hari
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-[var(--nx-text-2)] pt-2 border-t border-[var(--nx-hairline)]">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                  <span className="nx-tabular">
                    {new Date(request.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                    {new Date(request.end_date).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                  <span className="nx-tabular">Diajukan: {new Date(request.created_at).toLocaleDateString('id-ID')}</span>
                </div>
              </div>

              <div className="text-xs pt-1">
                <span className="font-semibold text-[var(--nx-text)]">Alasan: </span>
                <span className="text-[var(--nx-text-2)]">{request.reason}</span>
              </div>

              {sanitizeUrl(request.attachment_url) && (
                <div className="text-xs pt-1 flex items-center gap-1.5 text-[var(--nx-brand)] font-medium">
                  <FileText className="w-3.5 h-3.5" />
                  <a
                    href={sanitizeUrl(request.attachment_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    Lihat Lampiran Dokumen Bukti
                  </a>
                </div>
              )}
            </div>

            {mode === 'reject' ? (
              <div className="space-y-3">
                <label className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 text-[var(--nx-danger)]" />
                  <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Permohonan'}</span>
                  <span className="text-[var(--nx-danger)]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Jelaskan alasan mengapa permohonan cuti tidak dapat disetujui (misal: jadwal ujian santri, personel piket tidak mencukupi)..."
                  className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                  required
                />
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setMode('view')}
                    className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer"
                  >
                    {isAr ? 'رجوع' : 'Kembali'}
                  </button>
                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={isProcessing || !rejectionReason.trim()}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 transition-all disabled:opacity-45 cursor-pointer"
                  >
                    {isProcessing ? 'Memproses...' : 'Konfirmasi Penolakan'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--nx-text)] block">
                    {isAr ? 'ملاحظات الموافقة (اختياري)' : 'Catatan Persetujuan (Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={approvalNotes}
                    onChange={(e) => setApprovalNotes(e.target.value)}
                    placeholder="Contoh: Disetujui, harap koordinasi tugas badal mengajar dengan ustadz pengganti."
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-text)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-[var(--nx-hairline)]">
                  <button
                    type="button"
                    onClick={() => setMode('reject')}
                    disabled={isProcessing}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{isAr ? 'رفض' : 'Tolak Permohonan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={isProcessing}
                    className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isProcessing ? 'Menyimpan...' : 'Setujui Permohonan'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
