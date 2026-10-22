// src/components/performance/PerformanceObjectionModal.tsx
// Modal for Employee to submit objection / sanggahan on a RELEASED performance review

import React, { useState } from 'react';
import { PerformanceReview } from '@/types/performance';
import { MessageSquareWarning, Check, X, AlertCircle } from 'lucide-react';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 rounded-lg">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Ajukan Sanggahan / Keberatan Evaluasi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hak pegawai untuk mengajukan tinjauan ulang hasil penilaian kerja
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Current Review Summary */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Siklus Penilaian:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {review.cycle?.name || 'Evaluasi Kinerja'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Hasil Penilaian:</span>
              <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                Skor {review.total_score} &bull; Predikat {review.grade}
              </span>
            </div>
          </div>

          {/* Mandatory Reason */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Alasan Sanggahan <span className="text-rose-500">*</span></span>
              <span className="text-[10px] text-slate-400 font-normal">Wajib diisi</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Jelaskan secara santun dan jelas kriteria atau poin penilaian yang dirasa belum sesuai..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none text-slate-900 dark:text-white"
              required
            />
          </div>

          {/* Evidence & Counter Arguments */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Argumen Pendukung & Bukti Kinerja (Opsional)
            </label>
            <textarea
              rows={2}
              value={counterArguments}
              onChange={(e) => setCounterArguments(e.target.value)}
              placeholder="Contoh: Dokumen mutabaah telah diserahkan pada tanggal 12 September ke koordinator..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none text-slate-900 dark:text-white"
            />
          </div>

          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300">
            Sanggahan Anda akan masuk ke antrean verifikasi Kepala Divisi dan Admin HR untuk dimusyawarahkan.
          </div>

          {/* Actions */}
          <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 active:bg-amber-800 rounded-xl flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
            >
              {loading ? (
                <span>Mengirim...</span>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Kirim Sanggahan Resmi</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
