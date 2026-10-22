import { useState } from 'react';
import { ShieldCheck, XCircle, X, AlertCircle, FileText, Calendar, Clock } from 'lucide-react';
import type { LeaveRequest } from '../../types/leave';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-appText dark:text-appText-dark">
                {isAr ? 'مراجعة طلب الإجازة' : 'Tinjau Permohonan Cuti'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                Tahap: {currentStep?.step_label || 'Persetujuan'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Request Details */}
        <div className="p-4 rounded-xl bg-gray-50/70 dark:bg-surface-darkElevated/40 border border-gray-100 dark:border-surface-darkElevated space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[10px] font-bold text-primary uppercase">
                {request.leave_type?.name || 'Cuti'}
              </span>
              <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                {request.employee?.full_name}
              </h3>
              <p className="text-[10px] text-appText-muted">
                NIP: {request.employee?.employee_code || '-'}
              </p>
            </div>
            <span className="text-sm font-black text-primary px-3 py-1 rounded-xl bg-primary/10">
              {request.duration_days} Hari
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-appText-muted dark:text-appText-darkMuted pt-2 border-t border-gray-200/40 dark:border-surface-darkElevated">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>
                {new Date(request.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                {new Date(request.end_date).toLocaleDateString('id-ID')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>Diajukan: {new Date(request.created_at).toLocaleDateString('id-ID')}</span>
            </div>
          </div>

          <div className="text-xs pt-1">
            <span className="font-semibold text-appText dark:text-appText-dark">Alasan: </span>
            <span className="text-appText-muted dark:text-appText-darkMuted">{request.reason}</span>
          </div>

          {request.attachment_url && (
            <div className="text-xs pt-1 flex items-center gap-1.5 text-primary font-medium">
              <FileText className="w-3.5 h-3.5" />
              <a
                href={request.attachment_url}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Lihat Lampiran Dokumen Bukti
              </a>
            </div>
          )}
        </div>

        {mode === 'reject' ? (
          <div className="space-y-3">
            <label className="text-xs font-semibold text-appText dark:text-appText-dark flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-feedback-danger" />
              <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Permohonan'}</span>
              <span className="text-feedback-danger">*</span>
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Jelaskan alasan mengapa permohonan cuti tidak dapat disetujui (misal: jadwal ujian santri, personel piket tidak mencukupi)..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-feedback-danger/30 text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-feedback-danger"
              required
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
              >
                {isAr ? 'رجوع' : 'Kembali'}
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={isProcessing || !rejectionReason.trim()}
                className="px-4 py-1.5 rounded-xl bg-feedback-danger text-white text-xs font-semibold hover:bg-feedback-danger/90 transition-colors disabled:opacity-50"
              >
                {isProcessing ? 'Memproses...' : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-appText dark:text-appText-dark">
                {isAr ? 'ملاحظات الموافقة (اختياري)' : 'Catatan Persetujuan (Opsional)'}
              </label>
              <input
                type="text"
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                placeholder="Contoh: Disetujui, harap koordinasi tugas badal mengajar dengan ustadz pengganti."
                className="w-full px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-surface-darkElevated">
              <button
                type="button"
                onClick={() => setMode('reject')}
                disabled={isProcessing}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-feedback-danger/30 text-feedback-danger hover:bg-feedback-danger/10 transition-colors flex items-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                <span>{isAr ? 'رفض' : 'Tolak Permohonan'}</span>
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-feedback-success text-white hover:bg-feedback-success/90 transition-colors flex items-center gap-1.5 shadow-md shadow-feedback-success/20"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isProcessing ? 'Menyimpan...' : 'Setujui Permohonan'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
