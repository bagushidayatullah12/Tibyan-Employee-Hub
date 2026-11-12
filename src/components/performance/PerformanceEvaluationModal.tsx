// src/components/performance/PerformanceEvaluationModal.tsx
// Modal for Reviewer (Kepala Divisi / Atasan) to evaluate rubric criteria and submit scores

import React, { useState, useEffect } from 'react';
import {
  PerformanceReview,
  PerformanceRubric,
  CriterionScore,
  DecisionRecommendationType,
} from '@/types/performance';
import {
  calculateWeightedScore,
  determineGrade,
  getGradeLabel,
  getSuggestedRecommendations,
} from '@/utils/performanceEngine';
import { Award, Check, X, AlertCircle, Save, Send } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';

interface PerformanceEvaluationModalProps {
  review: PerformanceReview | null;
  rubric: PerformanceRubric | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: {
    scores: Record<string, CriterionScore>;
    notes: string;
    strengths: string;
    improvements: string;
    recommendations: DecisionRecommendationType[];
    submitNow: boolean;
  }) => Promise<void>;
}

const ALL_RECOMMENDATIONS: Array<{ key: DecisionRecommendationType; label: string; desc: string }> = [
  { key: 'bonus_six_month', label: 'Bonus 6 Bulanan', desc: 'Direkomendasikan menerima apresiasi insentif' },
  { key: 'contract_renewal', label: 'Perpanjangan Kontrak', desc: 'Direkomendasikan lanjut masa kontrak kerja' },
  { key: 'promotion', label: 'Promosi Jabatan', desc: 'Potensial naik jenjang struktural / fungsional' },
  { key: 'salary_adjustment', label: 'Penyesuaian Gaji', desc: 'Usulan peninjauan berkala' },
  { key: 'coaching', label: 'Pembinaan & Pendampingan', desc: 'Perlu bimbingan khusus dari Kepala Divisi' },
  { key: 'contract_termination', label: 'Pertimbangan Akhir Kontrak', desc: 'Evaluasi kelanjutan kerjasama' },
];

export const PerformanceEvaluationModal: React.FC<PerformanceEvaluationModalProps> = ({
  review,
  rubric,
  isOpen,
  onClose,
  onSave,
}) => {
  const [scores, setScores] = useState<Record<string, CriterionScore>>({});
  const [notes, setNotes] = useState('');
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [recommendations, setRecommendations] = useState<DecisionRecommendationType[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (review) {
      setScores(review.scores_json || {});
      setNotes(review.notes || '');
      setStrengths(review.strengths || '');
      setImprovements(review.improvements || '');
      setRecommendations(review.recommendations_json || []);
    } else if (rubric) {
      // Default initial score
      const initialScores: Record<string, CriterionScore> = {};
      rubric.criteria_json.forEach((c) => {
        initialScores[c.key] = { score: 85, comments: '' };
      });
      setScores(initialScores);
      setNotes('');
      setStrengths('');
      setImprovements('');
      setRecommendations(['contract_renewal']);
    }
  }, [review, rubric, isOpen]);

  if (!isOpen || !rubric) return null;

  const currentCriteria = rubric.criteria_json;
  const currentTotal = calculateWeightedScore(currentCriteria, scores);
  const currentGrade = determineGrade(currentTotal);
  const gradeInfo = getGradeLabel(currentGrade);

  const handleScoreChange = (key: string, val: number) => {
    const clamped = Math.max(0, Math.min(100, isNaN(val) ? 0 : val));
    setScores((prev) => ({
      ...prev,
      [key]: { ...prev[key], score: clamped },
    }));
  };

  const handleCommentChange = (key: string, text: string) => {
    setScores((prev) => ({
      ...prev,
      [key]: { ...prev[key], comments: text },
    }));
  };

  const toggleRecommendation = (key: DecisionRecommendationType) => {
    setRecommendations((prev) =>
      prev.includes(key) ? prev.filter((r) => r !== key) : [...prev, key]
    );
  };

  const handleAutoSuggest = () => {
    const suggested = getSuggestedRecommendations(currentGrade);
    setRecommendations(suggested);
  };

  const handleSubmit = async (submitNow: boolean) => {
    try {
      setLoading(true);
      setError(null);
      await onSave({
        scores,
        notes,
        strengths,
        improvements,
        recommendations,
        submitNow,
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
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
      <div className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] max-w-3xl w-full overflow-hidden animate-scaleIn my-0 sm:my-8 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--nx-hairline)] flex items-center justify-between shrink-0 bg-[var(--nx-surface)]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center rounded-2xl border border-[var(--nx-hairline)] shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[var(--nx-text)]">
                Form Evaluasi Kinerja Pegawai
              </h3>
              <p className="text-xs text-[var(--nx-text-2)]">
                {rubric.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] rounded-full transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto text-xs flex-1">
          {error && (
            <div className="p-3 bg-[var(--nx-danger-bg)] rounded-2xl flex items-center gap-2 text-[var(--nx-danger)] border border-[var(--nx-hairline-strong)]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Employee Info & Live Score Banner */}
          <div className="p-4 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[var(--nx-text-2)]">Pegawai Yang Dinilai:</div>
              <div className="font-bold text-sm text-[var(--nx-text)] mt-0.5">
                {review?.employee?.full_name || 'Pegawai Ponpes'}
              </div>
              <div className="text-[11px] text-[var(--nx-text-2)] font-mono nx-tabular">
                {review?.employee?.employee_code || 'TY-IKH-001'} &bull; {review?.employee?.position_name || 'Staf'}
              </div>
            </div>

            <div className="flex items-center gap-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-4 py-2.5 rounded-2xl">
              <div className="text-end">
                <div className="text-[10px] uppercase font-bold text-[var(--nx-text-2)]">Total Skor</div>
                <div className="text-2xl font-bold text-[var(--nx-text)] font-mono nx-tabular">
                  {currentTotal}
                </div>
              </div>
              <div className="h-8 w-px bg-[var(--nx-hairline)]" />
              <div>
                <span className={`px-2.5 py-1 rounded-full font-bold text-xs border ${gradeInfo.badgeClass}`}>
                  Predikat {currentGrade}
                </span>
                <div className="text-[10px] text-[var(--nx-text-2)] mt-1 font-medium">{gradeInfo.id}</div>
              </div>
            </div>
          </div>

          {/* Criteria Breakdown */}
          <div className="space-y-4">
            <h4 className="font-bold text-[var(--nx-text)] text-xs uppercase tracking-wider">
              Penilaian Per Kriteria Rubrik ({currentCriteria.length} Kriteria)
            </h4>

            {currentCriteria.map((criterion, idx) => {
              const item = scores[criterion.key] || { score: 80, comments: '' };
              return (
                <div
                  key={criterion.key}
                  className="p-4 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] space-y-2.5"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[var(--nx-text)] flex items-center gap-2">
                        <span>{idx + 1}. {criterion.label}</span>
                        <span className="text-[10px] font-mono nx-tabular text-[var(--nx-brand)] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-2 py-0.5 rounded-full font-bold">
                          Bobot {criterion.weight}%
                        </span>
                      </div>
                      {criterion.description && (
                        <p className="text-[11px] text-[var(--nx-text-2)] mt-0.5">{criterion.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[var(--nx-text-2)]">Skor (0-100):</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.score}
                        onChange={(e) => handleScoreChange(criterion.key, parseFloat(e.target.value))}
                        className="w-16 px-2 py-1 text-center font-bold font-mono nx-tabular text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)]"
                      />
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Catatan spesifik untuk kriteria ini (opsional)..."
                    value={item.comments || ''}
                    onChange={(e) => handleCommentChange(criterion.key, e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)]"
                  />
                </div>
              );
            })}
          </div>

          {/* Qualitative Feedback */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-[var(--nx-text)]">
                Kekuatan / Hal Unggul (Strengths)
              </label>
              <textarea
                rows={2}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Sangat konsisten dalam shalat berjamaah dan ramah..."
                className="w-full px-3 py-2 text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-[var(--nx-text)]">
                Area Perbaikan (Areas for Improvement)
              </label>
              <textarea
                rows={2}
                value={improvements}
                onChange={(e) => setImprovements(e.target.value)}
                placeholder="Contoh: Perlu lebih tertib dalam mengunggah laporan mutabaah..."
                className="w-full px-3 py-2 text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)]"
              />
            </div>
          </div>

          {/* Decision Support Recommendations Matrix */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-[var(--nx-text)] text-xs uppercase tracking-wider">
                  Rekomendasi Manajerial (Decision Support)
                </h4>
                <p className="text-[11px] text-[var(--nx-text-2)]">
                  Sebagai pertimbangan pimpinan. Tidak otomatis mengubah gaji/kontrak tanpa workflow terpisah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoSuggest}
                className="text-[11px] text-[var(--nx-brand)] hover:underline font-semibold cursor-pointer"
              >
                Saran Otomatis (Predikat {currentGrade})
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {ALL_RECOMMENDATIONS.map((rec) => {
                const isSelected = recommendations.includes(rec.key);
                return (
                  <button
                    key={rec.key}
                    type="button"
                    onClick={() => toggleRecommendation(rec.key)}
                    className={`p-3 text-start rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--nx-brand-soft)] border-[var(--nx-brand)] text-[var(--nx-brand)] font-bold'
                        : 'bg-[var(--nx-field)] border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:border-[var(--nx-hairline-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-semibold text-xs ${isSelected ? 'text-[var(--nx-brand)]' : 'text-[var(--nx-text)]'}`}>
                        {rec.label}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[var(--nx-brand)]" />}
                    </div>
                    <p className="text-[10px] opacity-80 mt-0.5">{rec.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Overall Notes */}
          <div className="space-y-1.5">
            <label className="font-semibold text-[var(--nx-text)]">
              Catatan Kesimpulan Evaluasi
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan umum dari Kepala Divisi..."
              className="w-full px-3 py-2 text-xs bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] rounded-xl focus:outline-none focus:border-[var(--nx-focus)]"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-[var(--nx-hairline)] bg-[var(--nx-field)] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSubmit(false)}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Draft</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSubmit(true)}
              className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{loading ? 'Mengirim...' : 'Kirim Nilai Final'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
