// src/pages/employee/EmployeePerformancePage.tsx
// Self-service Performance Review View for Employees (Strictly Released Reviews Only)

import React, { useState, useEffect } from 'react';
import { PerformanceReview, PerformanceObjection } from '@/types/performance';
import { performanceService } from '@/services/performanceService';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradeLabel } from '@/utils/performanceEngine';
import { PerformanceObjectionModal } from '@/components/performance/PerformanceObjectionModal';
import {
  Award,
  Clock,
  CheckCircle2,
  MessageSquareWarning,
  Sparkles,
  TrendingUp,
  FileCheck,
} from 'lucide-react';

export const EmployeePerformancePage: React.FC = () => {
  const { profile } = useAuthStore();
  const [reviews, setReviews] = useState<PerformanceReview[]>([]);
  const [objections, setObjections] = useState<PerformanceObjection[]>([]);
  const [loading, setLoading] = useState(true);
  const [objectionModalOpen, setObjectionModalOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const employeeId = profile?.employee_id || 'emp-uuid-ikhwan-a';

  const loadData = async () => {
    try {
      setLoading(true);
      // Strictly request with userRole: 'pegawai' to enforce release security
      const [releasedList, objList] = await Promise.all([
        performanceService.getReviews({
          userRole: 'pegawai',
          userEmployeeId: employeeId,
        }),
        performanceService.getObjections(employeeId),
      ]);
      setReviews(releasedList);
      setObjections(objList);
    } catch (err) {
      console.error('Failed to load employee performance review:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [employeeId]);

  const handleSubmitObjection = async (params: {
    reviewId: string;
    employeeId: string;
    reason: string;
    counterArguments?: string;
  }) => {
    await performanceService.submitObjection(params);
    setActionMessage('Sanggahan Anda berhasil diajukan dan akan ditinjau oleh Kepala Divisi.');
    void loadData();
    setTimeout(() => setActionMessage(null), 4000);
  };

  const latestReview = reviews.length > 0 ? reviews[0] : null;
  const gradeInfo = latestReview ? getGradeLabel(latestReview.grade) : null;
  const currentObjection = latestReview
    ? objections.find((o) => o.review_id === latestReview.id)
    : null;

  return (
    <div className="space-y-6 max-w-4xl mx-auto p-4 md:p-6 pb-20">
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="p-2.5 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 rounded-2xl shadow-sm">
          <Award className="w-6 h-6" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Hasil Penilaian Kinerja Saya
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Transparansi hasil evaluasi kinerja berkala yang telah dirilis oleh pimpinan
          </p>
        </div>
      </div>

      {/* Action Toast */}
      {actionMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="font-medium">{actionMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-slate-400">
          <Clock className="w-8 h-8 animate-spin mx-auto mb-2 text-indigo-500" />
          <p className="text-xs">Memuat data evaluasi...</p>
        </div>
      ) : !latestReview ? (
        /* Respectful Waiting Notice (Review not released yet) */
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <Clock className="w-12 h-12 mx-auto text-amber-500/80 mb-2" />
          <h3 className="font-bold text-slate-900 dark:text-white text-base">
            Evaluasi Sedang Dalam Proses Tinjauan
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Hasil penilaian kinerja Anda untuk periode berjalan sedang dalam tahap penyusunan oleh Kepala Divisi dan verifikasi pimpinan. Hasil resmi akan tampil di sini segera setelah dirilis (Released).
          </p>
        </div>
      ) : (
        /* Released Scorecard View */
        <div className="space-y-6">
          {/* Main Grade Banner */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-indigo-900 via-indigo-950 to-slate-900 text-white shadow-xl relative overflow-hidden">
            <div className="absolute right-0 top-0 bottom-0 opacity-10 flex items-center pr-10">
              <Sparkles className="w-48 h-48" />
            </div>

            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full bg-white/20 text-indigo-200">
                  {latestReview.cycle?.name || 'Evaluasi Kinerja'}
                </span>
                <h2 className="text-2xl font-bold mt-2">
                  Hasil Evaluasi Resmi Kinerja
                </h2>
                <p className="text-xs text-indigo-200 mt-1">
                  Dinilai oleh: {latestReview.reviewer?.full_name || 'Kepala Divisi'} &bull; Dirilis: {new Date(latestReview.released_at!).toLocaleDateString('id-ID')}
                </p>
              </div>

              <div className="flex items-center gap-4 bg-white/10 backdrop-blur-md px-6 py-4 rounded-2xl border border-white/20">
                <div className="text-center">
                  <div className="text-[10px] uppercase font-bold text-indigo-200">Total Skor</div>
                  <div className="text-4xl font-black font-mono mt-0.5">{latestReview.total_score}</div>
                </div>
                <div className="h-10 w-px bg-white/20" />
                <div className="text-center">
                  <div className="text-[10px] uppercase font-bold text-indigo-200">Predikat</div>
                  <div className="text-2xl font-black mt-0.5 text-amber-300">
                    {latestReview.grade}
                  </div>
                  <div className="text-[10px] text-indigo-200">{gradeInfo?.id.split(' ')[0]}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Objection Status Banner (if exists) */}
          {currentObjection && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquareWarning className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Sanggahan Anda berstatus: <strong className="uppercase">{currentObjection.status}</strong>
                  {currentObjection.resolution_notes && ` — Catatan: ${currentObjection.resolution_notes}`}
                </span>
              </div>
            </div>
          )}

          {/* Criteria Breakdown */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-emerald-500" />
              Rincian Skor Per Kriteria Rubrik
            </h3>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {Object.entries(latestReview.scores_json).map(([key, item], idx) => (
                <div key={key} className="py-3 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 uppercase">
                      {idx + 1}. {key.replace(/_/g, ' ')}
                    </span>
                    {item.comments && (
                      <p className="text-slate-500 text-[11px] mt-0.5 italic">"{item.comments}"</p>
                    )}
                  </div>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
                    {item.score} / 100
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Qualitative Feedback Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
              <span className="text-[11px] font-bold text-emerald-600 uppercase flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Kekuatan Utama (Strengths)
              </span>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {latestReview.strengths || 'Menunjukkan dedikasi tinggi dalam tugas harian.'}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
              <span className="text-[11px] font-bold text-amber-600 uppercase flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                Area Pengembangan (Improvements)
              </span>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {latestReview.improvements || 'Tingkatkan ketepatan waktu pengumpulan administrasi.'}
              </p>
            </div>
          </div>

          {/* Action to Submit Objection */}
          {!currentObjection && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Merasa ada poin evaluasi yang belum sesuai dengan bukti kinerja Anda?
              </span>
              <button
                onClick={() => setObjectionModalOpen(true)}
                className="px-3.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 rounded-xl transition flex items-center gap-1.5 shadow-sm"
              >
                <MessageSquareWarning className="w-3.5 h-3.5" />
                <span>Ajukan Sanggahan Resmi</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Objection Modal */}
      <PerformanceObjectionModal
        review={latestReview}
        isOpen={objectionModalOpen}
        onClose={() => setObjectionModalOpen(false)}
        onSubmitObjection={handleSubmitObjection}
      />
    </div>
  );
};
