// src/pages/employee/EmployeePerformancePage.tsx
// Self-service Performance Review View for Employees (Strictly Released Reviews Only)

import React, { useState, useEffect } from 'react';
import { PerformanceReview, PerformanceObjection } from '@/types/performance';
import { performanceService } from '@/services/performanceService';
import { useAuthStore } from '@/stores/useAuthStore';
import { getGradeLabel } from '@/utils/performanceEngine';
import { PerformanceObjectionModal } from '@/components/performance/PerformanceObjectionModal';
import { Button } from '@/components/ui';
import { EmptyState } from '@/components/feedback/EmptyState';
import { CardSkeleton } from '@/components/feedback/LoadingSkeleton';
import { SidebarOrnamentLayer } from '@/components/layout/SidebarOrnamentLayer';
import {
  Award,
  Clock,
  CheckCircle2,
  MessageSquareWarning,
  TrendingUp,
  FileCheck,
} from 'lucide-react';
import { RiMedalLine } from '@remixicon/react';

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
    <div className="space-y-6 w-full pb-20 animate-fadeIn">
      {/* Top Warm Gold Wash Header */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6">
        <div className="flex items-start gap-3">
          <Award className="w-5 h-5 sm:w-6 sm:h-6 text-[var(--nx-ink)] shrink-0 mt-1" />
          <div className="space-y-1 min-w-0">
            <span className="nx-eyebrow block text-[var(--nx-ink)] opacity-75">Evaluasi Kinerja</span>
            <h1 className="nx-display-title text-[var(--nx-ink)]">
              Hasil Penilaian Kinerja Saya
            </h1>
            <p className="nx-page-subtitle">
              Transparansi hasil evaluasi kinerja berkala yang telah dirilis oleh pimpinan
            </p>
          </div>
        </div>
      </div>

      {/* Action Toast */}
      {actionMessage && (
        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-center gap-3 text-sm text-[var(--nx-ink)] animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
          <span className="font-medium">{actionMessage}</span>
        </div>
      )}

      {loading ? (
        <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
          <span className="sr-only">Memuat data evaluasi...</span>
        </div>
      ) : !latestReview ? (
        <EmptyState
          icon={<Clock className="w-10 h-10 stroke-[1.5] text-[var(--nx-ink)]" />}
          title="Evaluasi Sedang Dalam Proses Tinjauan"
          description="Hasil penilaian kinerja Anda untuk periode berjalan sedang dalam tahap penyusunan oleh Kepala Divisi dan verifikasi pimpinan. Hasil resmi akan tampil di sini segera setelah dirilis (Released)."
        />
      ) : (
        /* Released Scorecard View */
        <div className="space-y-6">
          {/* Main Grade Banner */}
          <div
            data-has-noise-layer="true"
            className="nx-hero rounded-[24px] p-5 sm:p-6 relative overflow-hidden"
          >
            <SidebarOrnamentLayer glowClassName="hidden" />
            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-1">
                <span className="inline-flex items-center text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
                  {latestReview.cycle?.name || 'Evaluasi Kinerja'}
                </span>
                <h2 className="text-lg sm:text-xl [font-weight:var(--nx-display-weight,700)] tracking-tight text-white pt-1">
                  Hasil Evaluasi Resmi Kinerja
                </h2>
                <p className="text-xs text-white/80">
                  Dinilai oleh: {latestReview.reviewer?.full_name || 'Kepala Divisi'} &bull; Dirilis:{' '}
                  {new Date(latestReview.released_at!).toLocaleDateString('id-ID')}
                </p>
              </div>

              <div className="flex items-center gap-5 bg-white/15 px-6 py-4 rounded-[20px] border border-white/20 self-start md:self-center shrink-0">
                <div className="text-center">
                  <div className="text-[11px] uppercase tracking-wider font-medium text-white/75">
                    Total Skor
                  </div>
                  <div className="text-4xl font-medium nx-tabular text-white mt-0.5">
                    {latestReview.total_score}
                  </div>
                </div>
                <div className="h-10 w-px bg-white/20" />
                <div className="text-center">
                  <div className="text-[11px] uppercase tracking-wider font-medium text-white/75">
                    Predikat
                  </div>
                  <div className="text-2xl font-medium nx-tabular mt-0.5 text-[var(--nx-gold)]">
                    {latestReview.grade}
                  </div>
                  <div className="text-[11px] text-white/75">
                    {gradeInfo?.id.split(' ')[0]}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Objection Status Banner (if exists) */}
          {currentObjection && (
            <div className="p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-xs text-[var(--nx-ink)] flex items-center gap-2.5">
              <MessageSquareWarning className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              <span>
                Sanggahan Anda berstatus:{' '}
                <strong className="uppercase font-semibold">{currentObjection.status}</strong>
                {currentObjection.resolution_notes && ` — Catatan: ${currentObjection.resolution_notes}`}
              </span>
            </div>
          )}

          {/* Criteria Breakdown */}
          <div className="p-5 sm:p-6 rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-4">
            <h3 className="font-semibold text-[var(--nx-ink)] text-base flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[var(--nx-ink)]" />
              Rincian Skor Per Kriteria Rubrik
            </h3>

            <div className="divide-y divide-[var(--nx-hairline)]">
              {Object.entries(latestReview.scores_json).map(([key, item], idx) => (
                <div key={key} className="py-3.5 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <span className="font-semibold text-[var(--nx-ink)] uppercase">
                      {idx + 1}. {key.replace(/_/g, ' ')}
                    </span>
                    {item.comments && (
                      <p className="text-[var(--nx-ink)] text-xs mt-1 italic">
                        "{item.comments}"
                      </p>
                    )}
                  </div>
                  <span className="font-semibold nx-tabular text-[var(--nx-ink)] shrink-0">
                    {item.score} / 100
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Qualitative Feedback Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2">
              <span className="text-xs font-semibold text-[var(--nx-ink)] uppercase flex items-center gap-1.5">
                <RiMedalLine className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                Kekuatan Utama (Strengths)
              </span>
              <p className="text-sm text-[var(--nx-ink)] leading-relaxed">
                {latestReview.strengths || 'Menunjukkan dedikasi tinggi dalam tugas harian.'}
              </p>
            </div>

            <div className="p-5 rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-2">
              <span className="text-xs font-semibold text-[var(--nx-ink)] uppercase flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                Area Pengembangan (Improvements)
              </span>
              <p className="text-sm text-[var(--nx-ink)] leading-relaxed">
                {latestReview.improvements || 'Tingkatkan ketepatan waktu pengumpulan administrasi.'}
              </p>
            </div>
          </div>

          {/* Action to Submit Objection */}
          {!currentObjection && (
            <div className="p-4 rounded-[20px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-[var(--nx-ink)] font-medium">
                Merasa ada poin evaluasi yang belum sesuai dengan bukti kinerja Anda?
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setObjectionModalOpen(true)}
                className="shrink-0 text-[var(--nx-ink)]"
              >
                <MessageSquareWarning className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>Ajukan Sanggahan Resmi</span>
              </Button>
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
