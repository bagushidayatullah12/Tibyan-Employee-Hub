import { useState, useRef } from 'react';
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
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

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
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen: Boolean(isOpen && document),
    onClose,
    containerRef: dialogCardRef,
  });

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
      <div
        ref={dialogCardRef}
        tabIndex={-1}
        className="w-full max-w-lg rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] max-h-[92dvh] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3.5 border-b border-[var(--nx-hairline)] shrink-0">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[var(--nx-ink)]">
                {isAr ? 'التحقق من صحة الوثيقة' : 'Verifikasi Dokumen Pegawai'}
              </h2>
              <p className="text-xs text-[var(--nx-ink)] nx-tabular">
                {document.category_code.toUpperCase()} • ID: {document.id.slice(0, 8)}...
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-5">
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Document summary info */}
        <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                {document.category_code}
              </span>
              <h3 className="nx-card-title text-[var(--nx-ink)]">
                {document.title}
              </h3>
            </div>
            <button
              onClick={handleOpenSignedPreview}
              disabled={isOpeningUrl}
              className="h-8 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {isOpeningUrl ? (
                <span className="w-3.5 h-3.5 border-2 border-[var(--nx-ink)] border-t-transparent rounded-full animate-spin" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'عرض الملف' : 'Buka Pratinjau'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-[var(--nx-ink)] pt-2 border-t border-[var(--nx-hairline)]">
            <div className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span className="truncate">{document.file_name}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span>{document.employee?.full_name || 'Pegawai Terkait'}</span>
            </div>
            <div className="flex items-center gap-1.5 nx-tabular">
              <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
              <span>Diunggah: {new Date(document.created_at).toLocaleDateString('id-ID')}</span>
            </div>
            <div className="flex items-center gap-1.5 nx-tabular">
              <span className="text-[11px] font-bold">Ukuran:</span>
              <span>{(document.size_bytes / (1024 * 1024)).toFixed(2)} MB</span>
            </div>
          </div>
        </div>

        {mode === 'reject' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleReject();
            }}
            className="space-y-3"
          >
            <label className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-[var(--nx-ink)]" />
              <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Dokumen'}</span>
              <span className="text-[var(--nx-ink)]">*</span>
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Jelaskan alasan penolakan agar pegawai dapat mengunggah berkas perbaikan (misal: tulisan buram, masa berlaku habis, dokumen tidak lengkap)..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
              required
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="h-9 px-4 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'رجوع' : 'Kembali'}
              </button>
              <button
                type="submit"
                disabled={isProcessing || !rejectionReason.trim()}
                className="h-9 px-4 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center text-xs sm:text-[13px] font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isProcessing ? 'Memproses...' : 'Konfirmasi Penolakan'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-[var(--nx-hairline)]">
            <button
              type="button"
              onClick={() => setMode('reject')}
              disabled={isProcessing}
              className="h-10 px-4 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>{isAr ? 'رفض' : 'Tolak Dokumen'}</span>
            </button>
            <button
              type="button"
              onClick={handleVerify}
              disabled={isProcessing}
              className="h-10 px-4 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isProcessing ? 'Menyimpan...' : 'Verifikasi (Setujui)'}</span>
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
