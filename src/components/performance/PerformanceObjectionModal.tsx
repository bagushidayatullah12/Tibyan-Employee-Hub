// src/components/performance/PerformanceObjectionModal.tsx
// Modal for Employee to submit objection / sanggahan on a RELEASED performance review

import React, { useState } from 'react';
import { PerformanceReview } from '@/types/performance';
import { MessageSquareWarning, Check, X, AlertCircle } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';
import { Button } from '../ui';

interface PerformanceObjectionModalProps {
  review: PerformanceReview | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmitObjection: (params: {
    reviewId: string;
    employeeId: string;
    reason: string;
    counterArguments?: string;
  }) => Promise<void>;
}

export const PerformanceObjectionModal: React.FC<PerformanceObjectionModalProps> = ({
  review,
  isOpen,
  onClose,
  onSubmitObjection,
}) => {
  const [reason, setReason] = useState('');
  const [counterArguments, setCounterArguments] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !review) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || reason.trim().length < 5) {
      setError('Alasan keberatan wajib diisi minimal 5 karakter.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      await onSubmitObjection({
        reviewId: review.id,
        employeeId: review.employee_id,
        reason: reason.trim(),
        counterArguments: counterArguments.trim() || undefined,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div className="w-full max-w-lg rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] overflow-hidden flex flex-col max-h-[92dvh]">
          {/* Mobile drag handle */}
          <div
            className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0"
            aria-hidden="true"
          />

          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--nx-warning-bg)] flex items-center justify-center text-[var(--nx-warning)] shrink-0">
                <MessageSquareWarning className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-base text-[var(--nx-text)]">
                  Ajukan Sanggahan / Keberatan Evaluasi
                </h3>
                <p className="text-xs text-[var(--nx-text-2)]">
                  Hak pegawai untuk mengajukan tinjauan ulang hasil penilaian kerja
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-9 h-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
            {error && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-danger-bg)] border border-[var(--nx-danger)]/30 flex items-center gap-2 text-[var(--nx-danger)]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Current Review Summary */}
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-text-2)]">Siklus Penilaian:</span>
                <span className="font-semibold text-[var(--nx-text)] text-end">
                  {review.cycle?.name || 'Evaluasi Kinerja'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--nx-text-2)]">Hasil Penilaian:</span>
                <span className="font-semibold nx-tabular text-[var(--nx-brand)]">
                  Skor {review.total_score} &bull; Predikat {review.grade}
                </span>
              </div>
            </div>

            {/* Mandatory Reason */}
            <div className="space-y-1.5">
              <label className="font-medium text-xs text-[var(--nx-text)] flex items-center justify-between">
                <span>
                  Alasan Sanggahan <span className="text-[var(--nx-danger)]">*</span>
                </span>
                <span className="text-[11px] text-[var(--nx-text-3)] font-normal">Wajib diisi</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Jelaskan secara santun dan jelas kriteria atau poin penilaian yang dirasa belum sesuai..."
                className="w-full px-4 py-3 text-sm rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
                required
              />
            </div>

            {/* Evidence & Counter Arguments */}
            <div className="space-y-1.5">
              <label className="font-medium text-xs text-[var(--nx-text)] block">
                Argumen Pendukung & Bukti Kinerja (Opsional)
              </label>
              <textarea
                rows={2}
                value={counterArguments}
                onChange={(e) => setCounterArguments(e.target.value)}
                placeholder="Contoh: Dokumen mutabaah telah diserahkan pada tanggal 12 September ke koordinator..."
                className="w-full px-4 py-3 text-sm rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)]"
              />
            </div>

            <div className="p-3.5 rounded-[16px] bg-[var(--nx-warning-bg)] border border-[var(--nx-gold)]/40 text-xs text-[var(--nx-text)] leading-relaxed">
              Sanggahan Anda akan masuk ke antrean verifikasi Kepala Divisi dan Admin HR untuk dimusyawarahkan.
            </div>

            {/* Actions */}
            <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-[var(--nx-hairline)]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                disabled={loading}
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={loading}
              >
                {loading ? (
                  <span>Mengirim...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Kirim Sanggahan Resmi</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
