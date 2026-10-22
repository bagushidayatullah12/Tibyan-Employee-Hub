// src/pages/admin/AdminPerformancePage.tsx
// Performance Review Hub, Rubrics, Release Workflow, Objections, and Decision Support

import React, { useState, useEffect } from 'react';
import {
  DecisionSupportSummary,
  PerformanceCycle,
  PerformanceObjection,
  PerformanceReview,
  PerformanceRubric,
  CriterionScore,
  DecisionRecommendationType,
} from '@/types/performance';
import { performanceService } from '@/services/performanceService';
import { PerformanceEvaluationModal } from '@/components/performance/PerformanceEvaluationModal';
import { getGradeLabel } from '@/utils/performanceEngine';
import {
  Award,
  CheckCircle2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  UserCheck,
  Check,
  FileText,
  Briefcase,
} from 'lucide-react';

export const AdminPerformancePage: React.FC = () => {
  const [cycles, setCycles] = useState<PerformanceCycle[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [rubrics, setRubrics] = useState<PerformanceRubric[]>([]);
  const [reviews, setReviews] = useState<PerformanceReview[]>([]);
  const [objections, setObjections] = useState<PerformanceObjection[]>([]);
  const [decisionSupport, setDecisionSupport] = useState<DecisionSupportSummary | null>(null);

  const [activeTab, setActiveTab] = useState<'reviews' | 'decision_support' | 'objections' | 'rubrics'>('reviews');
  const [selectedBranch, setSelectedBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  // Evaluation Modal
  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [selectedReview, setSelectedReview] = useState<PerformanceReview | null>(null);
  const [selectedRubric, setSelectedRubric] = useState<PerformanceRubric | null>(null);

  // Toast
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [cycleList, rubricList, objList] = await Promise.all([
        performanceService.getCycles(),
        performanceService.getRubrics(),
        performanceService.getObjections(),
      ]);

      setCycles(cycleList);
      setRubrics(rubricList);
      setObjections(objList);

      const activeCycle = selectedCycleId || (cycleList.length > 0 ? cycleList[0].id : '');
      if (!selectedCycleId && activeCycle) {
        setSelectedCycleId(activeCycle);
      }

      if (activeCycle) {
        const [reviewList, summary] = await Promise.all([
          performanceService.getReviews({ cycleId: activeCycle }),
          performanceService.getDecisionSupportReport(activeCycle),
        ]);
        setReviews(reviewList);
        setDecisionSupport(summary);
      }
    } catch (err) {
      console.error('Failed to load performance data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [selectedCycleId]);

  // Handle Save from Evaluation Modal
  const handleSaveEvaluation = async (payload: {
    scores: Record<string, CriterionScore>;
    notes: string;
    strengths: string;
    improvements: string;
    recommendations: DecisionRecommendationType[];
    submitNow: boolean;
  }) => {
    if (!selectedReview || !selectedRubric) return;

    const saved = await performanceService.saveReviewDraft({
      cycleId: selectedCycleId,
      employeeId: selectedReview.employee_id,
      institutionId: selectedReview.institution_id,
      reviewerId: selectedReview.reviewer_id,
      rubricId: selectedRubric.id,
      scores: payload.scores,
      notes: payload.notes,
      strengths: payload.strengths,
      improvements: payload.improvements,
      recommendations: payload.recommendations,
      employeeInfo: selectedReview.employee,
    });

    if (payload.submitNow) {
      await performanceService.submitReview(saved.id, selectedReview.reviewer_id);
      setActionMessage('Penilaian berhasil disubmit ke Kepala Cabang / HR!');
    } else {
      setActionMessage('Draft evaluasi kinerja berhasil disimpan.');
    }

    void loadData();
    setTimeout(() => setActionMessage(null), 4000);
  };

  // Handle Approve Review
  const handleApproveReview = async (reviewId: string) => {
    await performanceService.approveReview(reviewId, 'profile-approver-pimpinan');
    setActionMessage('Hasil penilaian kinerja berhasil disetujui (Approved)!');
    void loadData();
    setTimeout(() => setActionMessage(null), 3000);
  };

  // Handle Release Review to Employee
  const handleReleaseReview = async (reviewId: string) => {
    await performanceService.releaseReview(reviewId, 'profile-admin-hr');
    setActionMessage('Hasil evaluasi kinerja berhasil DIRILIS (Released) ke pegawai!');
    void loadData();
    setTimeout(() => setActionMessage(null), 4000);
  };

  // Handle Resolve Objection
  const handleResolveObjection = async (objectionId: string, status: 'accepted' | 'rejected') => {
    const notes = window.prompt(
      `Masukkan catatan hasil musyawarah untuk sanggahan ini (${status.toUpperCase()}):`,
      status === 'accepted' ? 'Nilai kriteria disesuaikan setelah verifikasi berkas pendukung' : 'Sanggahan belum dapat diterima'
    );
    if (!notes) return;

    await performanceService.resolveObjection(objectionId, {
      status,
      resolution_notes: notes,
      resolver_id: 'profile-admin-hr',
    });

    setActionMessage(`Sanggahan berhasil diselesaikan (${status.toUpperCase()}).`);
    void loadData();
    setTimeout(() => setActionMessage(null), 3000);
  };

  // Filter Reviews
  const filteredReviews = reviews.filter((r) => {
    if (selectedBranch !== 'all' && r.employee?.branch !== selectedBranch) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = r.employee?.full_name.toLowerCase().includes(q);
      const matchCode = r.employee?.employee_code.toLowerCase().includes(q);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 rounded-xl">
              <Award className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Penilaian Kinerja Pegawai
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Evaluasi rubrik per divisi/jabatan, siklus triwulanan/bulanan, rilis nilai, sanggahan, dan decision support
              </p>
            </div>
          </div>
        </div>

        {/* Global Cycle & Branch Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedCycleId}
            onChange={(e) => setSelectedCycleId(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white shadow-sm outline-none"
          >
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.cycle_type.toUpperCase()})
              </option>
            ))}
          </select>

          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-medium">
            <button
              onClick={() => setSelectedBranch('all')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'all'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Semua Cabang
            </button>
            <button
              onClick={() => setSelectedBranch('ikhwan')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'ikhwan'
                  ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Ikhwan
            </button>
            <button
              onClick={() => setSelectedBranch('akhwat')}
              className={`px-3 py-1.5 rounded-lg transition ${
                selectedBranch === 'akhwat'
                  ? 'bg-purple-600 text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Akhwat
            </button>
          </div>

          <button
            onClick={() => void loadData()}
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            title="Muat Ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200 animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span className="font-medium">{actionMessage}</span>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pegawai Dievaluasi</span>
            <UserCheck className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-slate-900 dark:text-white">
            {reviews.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Siklus berjalan aktif</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Rata-Rata Skor</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-emerald-600 dark:text-emerald-400">
            {decisionSupport?.averageScore || 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Skala penilaian 0 - 100</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Usulan Bonus 6-Bulan</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-amber-600 dark:text-amber-400">
            {decisionSupport?.bonusEligibleCount || 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Predikat A & B (Istimewa/Baik)</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Sanggahan Masuk</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-rose-600 dark:text-rose-400">
            {objections.filter((o) => o.status === 'submitted').length}
          </div>
          <div className="text-[11px] text-rose-500 mt-1">Perlu musyawarah pimpinan</div>
        </div>
      </div>

      {/* Main Tabs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Tab Headers */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex gap-6 overflow-x-auto">
            <button
              onClick={() => setActiveTab('reviews')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'reviews'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Daftar Evaluasi Bawahan ({filteredReviews.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('decision_support')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'decision_support'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
              <span>Laporan Decision Support Pimpinan</span>
            </button>

            <button
              onClick={() => setActiveTab('objections')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'objections'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Sanggahan Pegawai ({objections.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('rubrics')}
              className={`pb-4 text-xs md:text-sm font-semibold border-b-2 transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'rubrics'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Katalog Rubrik ({rubrics.length})</span>
            </button>
          </div>

          {/* Sub Filters for Reviews */}
          {activeTab === 'reviews' && (
            <div className="pb-3 flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="draft">Draft</option>
                <option value="submitted">Submitted (In Review)</option>
                <option value="approved">Approved</option>
                <option value="released">Released</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari pegawai..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 outline-none w-36"
                />
              </div>
            </div>
          )}
        </div>

        {/* TAB 1: REVIEWS TABLE */}
        {activeTab === 'reviews' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-6">Pegawai</th>
                  <th className="py-3 px-4">Cabang & Divisi</th>
                  <th className="py-3 px-4">Reviewer</th>
                  <th className="py-3 px-4">Skor & Predikat</th>
                  <th className="py-3 px-4">Rekomendasi Manajerial</th>
                  <th className="py-3 px-4">Status Rilis</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredReviews.map((r) => {
                  const gradeLabel = getGradeLabel(r.grade);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                        <div className="font-semibold">{r.employee?.full_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {r.employee?.employee_code} &bull; {r.employee?.position_name}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium mr-1.5 ${
                            r.employee?.branch === 'ikhwan'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                          }`}
                        >
                          {r.employee?.branch?.toUpperCase()}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">{r.employee?.division_name}</span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                        {r.reviewer?.full_name}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                            {r.total_score}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${gradeLabel.badgeClass}`}>
                            {r.grade} ({gradeLabel.id.split(' ')[0]})
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {r.recommendations_json.map((rec) => (
                            <span
                              key={rec}
                              className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-medium"
                            >
                              {rec.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                            r.status === 'released'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                              : r.status === 'approved'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300'
                              : r.status === 'submitted'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {r.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Review Button */}
                          <button
                            onClick={() => {
                              setSelectedReview(r);
                              const matchRubric = rubrics.find((rb) => rb.id === r.rubric_id) || rubrics[0];
                              setSelectedRubric(matchRubric);
                              setEvalModalOpen(true);
                            }}
                            className="px-2.5 py-1 text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-lg border border-indigo-200 dark:border-indigo-800 transition"
                          >
                            Beri Nilai / Edit
                          </button>

                          {/* Approve Button */}
                          {r.status === 'submitted' && (
                            <button
                              onClick={() => void handleApproveReview(r.id)}
                              className="px-2.5 py-1 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 rounded-lg border border-blue-200 dark:border-blue-800 transition flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                          )}

                          {/* Release Button */}
                          {r.status === 'approved' && (
                            <button
                              onClick={() => void handleReleaseReview(r.id)}
                              className="px-2.5 py-1 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 rounded-lg border border-emerald-200 dark:border-emerald-800 transition flex items-center gap-1"
                            >
                              <Send className="w-3 h-3" />
                              <span>Rilis ke Pegawai</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: EXECUTIVE DECISION SUPPORT REPORT */}
        {activeTab === 'decision_support' && decisionSupport && (
          <div className="p-6 space-y-6">
            <div className="p-4 bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 space-y-1">
              <h3 className="font-bold text-indigo-950 dark:text-indigo-200 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                Executive Decision Support & Managerial Analytics
              </h3>
              <p className="text-xs text-indigo-800 dark:text-indigo-300">
                Laporan ini menghubungkan hasil evaluasi kinerja dengan rekomendasi manajerial: bonus 6-bulanan, perpanjangan kontrak kerja, promosi, dan program pembinaan santri/pegawai.
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium pt-1">
                Aturan Kepatuhan: Rekomendasi di bawah merupakan data pendukung keputusan (decision support) dan tidak otomatis mengubah gaji atau status kontrak tanpa alur persetujuan tersendiri.
              </p>
            </div>

            {/* Decision Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Rekomendasi Bonus 6-Bulan</span>
                  <Award className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {decisionSupport.bonusEligibleCount} Pegawai
                </div>
                <p className="text-[11px] text-slate-400">
                  Pegawai berprestasi dengan predikat A (Istimewa) atau B (Baik).
                </p>
              </div>

              <div className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Usulan Lanjut Kontrak</span>
                  <Briefcase className="w-4 h-4 text-blue-500" />
                </div>
                <div className="text-3xl font-black text-blue-600 dark:text-blue-400">
                  {decisionSupport.renewalRecommendedCount} Pegawai
                </div>
                <p className="text-[11px] text-slate-400">
                  Memenuhi standar kinerja minimal Predikat C untuk perpanjangan masa kontrak.
                </p>
              </div>

              <div className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Perlu Pembinaan (Coaching)</span>
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                </div>
                <div className="text-3xl font-black text-amber-600 dark:text-amber-400">
                  {decisionSupport.coachingRequiredCount} Pegawai
                </div>
                <p className="text-[11px] text-slate-400">
                  Pegawai dengan predikat D atau E yang memerlukan pendampingan khusus Kepala Divisi.
                </p>
              </div>
            </div>

            {/* Grade Distribution Breakdown */}
            <div className="p-5 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                Distribusi Predikat Kinerja Yayasan (Skor 0 - 100)
              </h4>
              <div className="grid grid-cols-5 gap-2 text-center text-xs">
                {(['A', 'B', 'C', 'D', 'E'] as const).map((g) => {
                  const count = decisionSupport.gradeDistribution[g] || 0;
                  const label = getGradeLabel(g);
                  return (
                    <div key={g} className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="text-xs font-bold text-slate-400">Predikat {g}</div>
                      <div className="text-2xl font-black text-slate-900 dark:text-white my-1">
                        {count}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{label.id.split(' ')[0]}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: OBJECTIONS TABLE */}
        {activeTab === 'objections' && (
          <div className="overflow-x-auto">
            {objections.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-400 mb-2" />
                <p className="text-sm font-medium">Tidak ada sanggahan yang masuk.</p>
                <p className="text-xs mt-1">Seluruh hasil evaluasi yang dirilis diterima baik oleh pegawai.</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-6">Pegawai</th>
                    <th className="py-3 px-4">Alasan Sanggahan</th>
                    <th className="py-3 px-4">Bukti / Argumen</th>
                    <th className="py-3 px-4">Tanggal Pengajuan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Aksi HR & Reviewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {objections.map((obj) => (
                    <tr key={obj.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-white">
                        <div className="font-semibold">{obj.employee?.full_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{obj.employee?.employee_code}</div>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200 max-w-xs">
                        {obj.reason}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 max-w-xs">
                        {obj.counter_arguments || '-'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {new Date(obj.created_at).toLocaleDateString('id-ID')}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                            obj.status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-800'
                              : obj.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {obj.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {obj.status === 'submitted' && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => void handleResolveObjection(obj.id, 'accepted')}
                              className="px-2.5 py-1 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition"
                            >
                              Terima Sanggahan
                            </button>
                            <button
                              onClick={() => void handleResolveObjection(obj.id, 'rejected')}
                              className="px-2.5 py-1 text-xs text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 transition"
                            >
                              Tolak
                            </button>
                          </div>
                        )}
                        {obj.status !== 'submitted' && (
                          <span className="text-[11px] text-slate-400 italic">
                            Tuntas: {obj.resolution_notes || '-'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 4: RUBRICS CATALOG */}
        {activeTab === 'rubrics' && (
          <div className="p-6 space-y-4">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              Katalog Rubrik Standar Evaluasi Pegawai Yayasan
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rubrics.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">{r.title}</h4>
                  <p className="text-xs text-slate-500">{r.description}</p>
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                    {r.criteria_json.map((c, i) => (
                      <div key={c.key} className="flex justify-between text-xs">
                        <span className="text-slate-700 dark:text-slate-300">{i + 1}. {c.label}</span>
                        <span className="font-mono font-semibold text-emerald-600">{c.weight}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Evaluation Modal */}
      <PerformanceEvaluationModal
        review={selectedReview}
        rubric={selectedRubric}
        isOpen={evalModalOpen}
        onClose={() => {
          setEvalModalOpen(false);
          setSelectedReview(null);
          setSelectedRubric(null);
        }}
        onSave={handleSaveEvaluation}
      />
    </div>
  );
};
