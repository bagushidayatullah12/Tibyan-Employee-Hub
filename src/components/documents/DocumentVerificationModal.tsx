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
                {isAr ? 'التحقق من صحة الوثيقة' : 'Verifikasi Dokumen Pegawai'}
              </h2>
              <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                {document.category_code.toUpperCase()} • ID: {document.id.slice(0, 8)}...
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

        {/* Document summary info */}
        <div className="p-4 rounded-xl bg-gray-50/70 dark:bg-surface-darkElevated/40 border border-gray-100 dark:border-surface-darkElevated space-y-3">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
                {document.category_code}
              </span>
              <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                {document.title}
              </h3>
            </div>
            <button
              onClick={handleOpenSignedPreview}
              disabled={isOpeningUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 transition-colors text-xs font-semibold"
            >
              {isOpeningUrl ? (
                <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'عرض الملف' : 'Buka Pratinjau'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-appText-muted dark:text-appText-darkMuted pt-2 border-t border-gray-200/40 dark:border-surface-darkElevated">
            <div className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-primary" />
              <span className="truncate">{document.file_name}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-primary" />
              <span>{document.employee?.full_name || 'Pegawai Terkait'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>Diunggah: {new Date(document.created_at).toLocaleDateString('id-ID')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold">Ukuran:</span>
              <span>{(document.size_bytes / (1024 * 1024)).toFixed(2)} MB</span>
            </div>
          </div>
        </div>

        {mode === 'reject' ? (
          <div className="space-y-3">
            <label className="text-xs font-semibold text-appText dark:text-appText-dark flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-feedback-danger" />
              <span>{isAr ? 'سبب الرفض' : 'Alasan Penolakan Dokumen'}</span>
              <span className="text-feedback-danger">*</span>
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Jelaskan alasan penolakan agar pegawai dapat mengunggah berkas perbaikan (misal: tulisan buram, masa berlaku habis, dokumen tidak lengkap)..."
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
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-surface-darkElevated">
            <button
              type="button"
              onClick={() => setMode('reject')}
              disabled={isProcessing}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-feedback-danger/30 text-feedback-danger hover:bg-feedback-danger/10 transition-colors flex items-center gap-1.5"
            >
              <XCircle className="w-4 h-4" />
              <span>{isAr ? 'رفض' : 'Tolak Dokumen'}</span>
            </button>
            <button
              type="button"
              onClick={handleVerify}
              disabled={isProcessing}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-feedback-success text-white hover:bg-feedback-success/90 transition-colors flex items-center gap-1.5 shadow-md shadow-feedback-success/20"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isProcessing ? 'Menyimpan...' : 'Verifikasi (Setujui)'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
