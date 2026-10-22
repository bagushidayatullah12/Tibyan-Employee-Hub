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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-8">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-lg">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Form Evaluasi Kinerja Pegawai
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {rubric.title}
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

        {/* Content */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto text-xs">
          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Employee Info & Live Score Banner */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">Pegawai Yang Dinilai:</div>
              <div className="font-bold text-sm text-slate-900 dark:text-white mt-0.5">
                {review?.employee?.full_name || 'Pegawai Ponpes'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {review?.employee?.employee_code || 'TY-IKH-001'} &bull; {review?.employee?.position_name || 'Staf'}
              </div>
            </div>

            <div className="flex items-center gap-3 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-slate-400">Total Skor</div>
                <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                  {currentTotal}
                </div>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800" />
              <div>
                <span className={`px-2.5 py-1 rounded-lg font-bold text-xs border ${gradeInfo.badgeClass}`}>
                  Predikat {currentGrade}
                </span>
                <div className="text-[10px] text-slate-500 mt-1 font-medium">{gradeInfo.id}</div>
              </div>
            </div>
          </div>

          {/* Criteria Breakdown */}
          <div className="space-y-4">
            <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
              Penilaian Per Kriteria Rubrik ({currentCriteria.length} Kriteria)
            </h4>

            {currentCriteria.map((criterion, idx) => {
              const item = scores[criterion.key] || { score: 80, comments: '' };
              return (
                <div
                  key={criterion.key}
                  className="p-3.5 bg-white dark:bg-slate-800/30 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{idx + 1}. {criterion.label}</span>
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded">
                          Bobot {criterion.weight}%
                        </span>
                      </div>
                      {criterion.description && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{criterion.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500">Skor (0-100):</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.score}
                        onChange={(e) => handleScoreChange(criterion.key, parseFloat(e.target.value))}
                        className="w-16 px-2 py-1 text-center font-bold font-mono text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Catatan spesifik untuk kriteria ini (opsional)..."
                    value={item.comments || ''}
                    onChange={(e) => handleCommentChange(criterion.key, e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-800 dark:text-slate-200"
                  />
                </div>
              );
            })}
          </div>

          {/* Qualitative Feedback */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Kekuatan / Hal Unggul (Strengths)
              </label>
              <textarea
                rows={2}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Sangat konsisten dalam shalat berjamaah dan ramah..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Area Perbaikan (Areas for Improvement)
              </label>
              <textarea
                rows={2}
                value={improvements}
                onChange={(e) => setImprovements(e.target.value)}
                placeholder="Contoh: Perlu lebih tertib dalam mengunggah laporan mutabaah..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>
          </div>

          {/* Decision Support Recommendations Matrix */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                  Rekomendasi Manajerial (Decision Support)
                </h4>
                <p className="text-[11px] text-slate-400">
                  Sebagai pertimbangan pimpinan. Tidak otomatis mengubah gaji/kontrak tanpa workflow terpisah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoSuggest}
                className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
              >
                Saran Otomatis (Predikat {currentGrade})
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {ALL_RECOMMENDATIONS.map((rec) => {
                const isSelected = recommendations.includes(rec.key);
                return (
                  <button
                    key={rec.key}
                    type="button"
                    onClick={() => toggleRecommendation(rec.key)}
                    className={`p-2.5 text-left rounded-xl border transition ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-semibold text-xs ${isSelected ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-200'}`}>
                        {rec.label}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">{rec.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Overall Notes */}
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Catatan Kesimpulan Evaluasi
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan umum dari Kepala Divisi..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-xl transition"
          >
            Batal
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSubmit(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl transition flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Draft</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSubmit(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl transition flex items-center gap-1.5 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit Penilaian</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
