import { useState } from 'react';
import {
  ShieldCheck,
  XCircle,
  X,
  ExternalLink,
  AlertCircle,
  FileText,
  User,
  Calendar,
} from 'lucide-react';
import type { EmployeeDocument } from '../../types/document';
import { documentService } from '../../modules/documents/documentService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ModalPortal } from '../common/ModalPortal';

interface DocumentVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  document: EmployeeDocument | null;
}

export function DocumentVerificationModal({
  isOpen,
  onClose,
  onSuccess,
  document,
}: DocumentVerificationModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [mode, setMode] = useState<'view' | 'reject'>('view');
  const [rejectionReason, setRejectionReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isOpeningUrl, setIsOpeningUrl] = useState(false);

  if (!isOpen || !document) return null;

  const handleOpenSignedPreview = async () => {
    try {
      setIsOpeningUrl(true);
      const signedUrl = await documentService.createSignedUrl(
        document.file_path,
        120, // 2 minutes preview
        document.id,
        profile?.id
      );
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka pratinjau dokumen.');
    } finally {
      setIsOpeningUrl(false);
    }
  };

  const handleVerify = async () => {
    if (!profile?.id) return;
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await documentService.verifyDocument(document.id, profile.id);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memverifikasi dokumen.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!profile?.id) return;
    if (!rejectionReason.trim()) {
      setErrorMsg('Harap berikan alasan penolakan dokumen agar pegawai dapat memperbaikinya.');
      return;
    }
    try {
      setIsProcessing(true);
      setErrorMsg(null);
      await documentService.rejectDocument(document.id, profile.id, rejectionReason);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menolak dokumen.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/45 overflow-y-auto"
      >
      <div className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] p-6 space-y-5 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-[var(--nx-hairline)]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--nx-text)]">
                {isAr ? 'التحقق من صحة الوثيقة' : 'Verifikasi Dokumen Pegawai'}
              </h2>
              <p className="text-xs text-[var(--nx-text-2)] nx-tabular">
                {document.category_code.toUpperCase()} • ID: {document.id.slice(0, 8)}...
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Document summary info */}
        <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-[var(--nx-brand)] uppercase tracking-wider">
                {document.category_code}
              </span>
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                {document.title}
              </h3>
            </div>
            <button
              onClick={handleOpenSignedPreview}
              disabled={isOpeningUrl}
              className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {isOpeningUrl ? (
                <span className="w-3.5 h-3.5 border-2 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'عرض الملف' : 'Buka Pratinjau'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-[var(--nx-text-2)] pt-2 border-t border-[var(--nx-hairline)]">
            <div className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
              <span className="truncate">{document.file_name}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
              <span>{document.employee?.full_name || 'Pegawai Terkait'}</span>
            </div>
            <div className="flex items-center gap-1.5 nx-tabular">
              <Calendar className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
              <span>Diunggah: {new Date(document.created_at).toLocaleDateString('id-ID')}</span>
            </div>
            <div className="flex items-center gap-1.5 nx-tabular">
              <span className="text-[10px] font-bold">Ukuran:</span>
              <span>{(document.size_bytes / (1024 * 1024)).toFixed(2)} MB</span>
            </div>
          </div>
        </div>

        {mode === 'reject' ? (
          <div className="space-y-3">
            <label className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-[var(--nx-danger)]" />
              <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Dokumen'}</span>
              <span className="text-[var(--nx-danger)]">*</span>
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Jelaskan alasan penolakan agar pegawai dapat mengunggah berkas perbaikan (misal: tulisan buram, masa berlaku habis, dokumen tidak lengkap)..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
              required
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'رجوع' : 'Kembali'}
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={isProcessing || !rejectionReason.trim()}
                className="rounded-full bg-[var(--nx-danger-bg)] hover:opacity-90 border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] px-4 py-1.5 text-xs font-semibold disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {isProcessing ? 'Memproses...' : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-[var(--nx-hairline)]">
            <button
              type="button"
              onClick={() => setMode('reject')}
              disabled={isProcessing}
              className="rounded-full bg-[var(--nx-danger-bg)] hover:opacity-90 border border-[var(--nx-hairline)] text-[var(--nx-danger)] px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 transition-opacity cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>{isAr ? 'رفض' : 'Tolak Dokumen'}</span>
            </button>
            <button
              type="button"
              onClick={handleVerify}
              disabled={isProcessing}
              className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-2 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isProcessing ? 'Menyimpan...' : 'Verifikasi (Setujui)'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
