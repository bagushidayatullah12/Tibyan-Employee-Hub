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
import { NativeSelect } from '@/components/ui/NativeSelect';
import { showNativePrompt } from '@/stores/useNativeModalStore';
import { useUIStore } from '@/stores/useUIStore';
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

const getRecommendationLabel = (rec: DecisionRecommendationType | string): string => {
  switch (rec) {
    case 'bonus_six_month':
      return 'Bonus 6-Bulan';
    case 'contract_renewal':
      return 'Lanjut Kontrak';
    case 'promotion':
      return 'Promosi Jabatan';
    case 'salary_adjustment':
      return 'Penyesuaian Gaji';
    case 'coaching':
      return 'Pembinaan';
    case 'contract_termination':
      return 'Evaluasi Kontrak';
    default:
      return rec.replace(/_/g, ' ');
  }
};

const getReviewStatusBadge = (status: string) => {
  switch (status) {
    case 'released':
      return {
        label: 'Dirilis',
        dotColor: 'bg-emerald-600',
        className: 'bg-black/[0.03] dark:bg-white/[0.04] text-text-primary border-border-subtle',
      };
    case 'approved':
      return {
        label: 'Disetujui',
        dotColor: 'bg-sky-600',
        className: 'bg-black/[0.03] dark:bg-white/[0.04] text-text-primary border-border-subtle',
      };
    case 'submitted':
      return {
        label: 'Diajukan',
        dotColor: 'bg-amber-500',
        className: 'bg-black/[0.03] dark:bg-white/[0.04] text-text-primary border-border-subtle',
      };
    default:
      return {
        label: 'Draft',
        dotColor: 'bg-slate-400',
        className: 'bg-black/[0.03] dark:bg-white/[0.04] text-text-muted border-border-subtle',
      };
  }
};

export const AdminPerformancePage: React.FC = () => {
  const { locale } = useUIStore();
  const isAr = locale === 'ar';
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
      setActionMessage('Penilaian berhasil disubmit ke Pimpinan Pesantren / HR!');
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
    const notes = await showNativePrompt(
      `Masukkan catatan hasil musyawarah untuk sanggahan ini (${status.toUpperCase()}):`,
      {
        title: 'Hasil Musyawarah Sanggahan',
        promptDefaultValue:
          status === 'accepted'
            ? 'Nilai kriteria disesuaikan setelah verifikasi berkas pendukung'
            : 'Sanggahan belum dapat diterima',
        confirmText: status === 'accepted' ? 'Terima Sanggahan' : 'Tolak Sanggahan',
        type: status === 'accepted' ? 'info' : 'warning',
      }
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
    <div className="space-y-6 w-full p-4 md:p-6 pb-20">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] rounded-2xl border border-[var(--nx-hairline)] shrink-0">
              <Award className="w-5 h-5 sm:w-6 sm:h-6" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--nx-text)] truncate">
                Penilaian Kinerja Pegawai
              </h1>
              <p className="text-xs text-[var(--nx-text-2)] mt-0.5 line-clamp-1 sm:line-clamp-none">
                Evaluasi rubrik per divisi/jabatan, siklus triwulanan/bulanan, rilis nilai, sanggahan, dan decision support
              </p>
            </div>
          </div>
        </div>

        {/* Global Cycle & Branch Filter */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
          <div className="w-full sm:w-auto min-w-[220px] max-w-full sm:max-w-xs md:max-w-sm">
            <NativeSelect
              value={selectedCycleId}
              onChange={(e) => setSelectedCycleId(e.target.value)}
              size="sm"
              className="w-full"
              triggerClassName="font-semibold truncate text-xs"
              aria-label="Pilih Siklus Kinerja"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.cycle_type.toUpperCase()})
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center shrink-0 whitespace-nowrap bg-[var(--nx-field)] p-1 rounded-full border border-[var(--nx-hairline)]">
              <button
                type="button"
                onClick={() => setSelectedBranch('all')}
                className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  selectedBranch === 'all'
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white font-semibold'
                    : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] font-medium'
                }`}
              >
                Semua Cabang
              </button>
              <button
                type="button"
                onClick={() => setSelectedBranch('ikhwan')}
                className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  selectedBranch === 'ikhwan'
                    ? 'bg-emerald-600 dark:bg-emerald-600 text-white font-semibold'
                    : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] font-medium'
                }`}
              >
                Ikhwan
              </button>
              <button
                type="button"
                onClick={() => setSelectedBranch('akhwat')}
                className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  selectedBranch === 'akhwat'
                    ? 'bg-emerald-600 dark:bg-emerald-600 text-white font-semibold'
                    : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] font-medium'
                }`}
              >
                Akhwat
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              className="p-2 text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] rounded-full border border-[var(--nx-hairline)] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
              title="Muat Ulang Data Kinerja"
              aria-label="Muat Ulang Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[var(--nx-brand)]' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div className="p-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl flex items-center gap-3 text-sm text-[var(--nx-text)] animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-[var(--nx-success)] shrink-0" />
          <span className="font-medium">{actionMessage}</span>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)] font-bold">
            <span>Pegawai Dievaluasi</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-brand-soft)] flex items-center justify-center text-[var(--nx-brand)] shrink-0 border border-[var(--nx-hairline)]">
              <UserCheck className="w-4 h-4 text-[var(--nx-brand)]" />
            </div>
          </div>
          <div className="text-2xl font-bold mt-1.5 text-[var(--nx-text)] nx-tabular">
            {reviews.length}
          </div>
          <div className="text-[11px] text-[var(--nx-text-2)] mt-1">Siklus berjalan aktif</div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)] font-bold">
            <span>Rata-Rata Skor</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-brand-soft)] flex items-center justify-center text-[var(--nx-brand)] shrink-0 border border-[var(--nx-hairline)]">
              <TrendingUp className="w-4 h-4 text-[var(--nx-brand)]" />
            </div>
          </div>
          <div className="text-2xl font-bold mt-1.5 text-[var(--nx-brand)] nx-tabular">
            {decisionSupport?.averageScore || 0}
          </div>
          <div className="text-[11px] text-[var(--nx-text-2)] mt-1">Skala penilaian 0 - 100</div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)] font-bold">
            <span>Usulan Bonus 6-Bulan</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-warning-bg)] flex items-center justify-center text-[var(--nx-warning)] shrink-0 border border-[var(--nx-hairline)]">
              <Award className="w-4 h-4 text-[var(--nx-warning)]" />
            </div>
          </div>
          <div className="text-2xl font-bold mt-1.5 text-[var(--nx-warning)] nx-tabular">
            {decisionSupport?.bonusEligibleCount || 0}
          </div>
          <div className="text-[11px] text-[var(--nx-text-2)] mt-1">Predikat A & B (Istimewa/Baik)</div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)] font-bold">
            <span>Sanggahan Masuk</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--nx-danger-bg)] flex items-center justify-center text-[var(--nx-danger)] shrink-0 border border-[var(--nx-hairline)]">
              <AlertTriangle className="w-4 h-4 text-[var(--nx-danger)]" />
            </div>
          </div>
          <div className="text-2xl font-bold mt-1.5 text-[var(--nx-danger)] nx-tabular">
            {objections.filter((o) => o.status === 'submitted').length}
          </div>
          <div className="text-[11px] text-[var(--nx-danger)] mt-1">Perlu musyawarah pimpinan</div>
        </div>
      </div>

      {/* Main Tabs Container */}
      <div className="bg-[var(--nx-surface)] rounded-2xl sm:rounded-3xl border border-[var(--nx-hairline)] overflow-hidden">
        {/* Tab Headers - Dedicated Full-Width Row */}
        <div className="border-b border-[var(--nx-hairline)] px-4 sm:px-6 py-3 bg-[var(--nx-field)]">
          <div className="flex items-center gap-1.5 p-1 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto no-scrollbar w-fit max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('reviews')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                activeTab === 'reviews'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)]'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>Daftar Evaluasi</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold nx-tabular ${
                  activeTab === 'reviews'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-3)]'
                }`}
              >
                {filteredReviews.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('decision_support')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                activeTab === 'decision_support'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)]'
              }`}
            >
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span>Decision Support</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('objections')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                activeTab === 'objections'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)]'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Sanggahan</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold nx-tabular ${
                  activeTab === 'objections'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-3)]'
                }`}
              >
                {objections.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('rubrics')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                activeTab === 'rubrics'
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)]'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Katalog Rubrik</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold nx-tabular ${
                  activeTab === 'rubrics'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--nx-field)] text-[var(--nx-text-3)]'
                }`}
              >
                {rubrics.length}
              </span>
            </button>
          </div>
        </div>

        {/* Sub Filters Toolbar for Reviews Tab */}
        {activeTab === 'reviews' && (
          <div className="px-4 sm:px-6 py-3 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--nx-text)]">
                Daftar Penilaian Pegawai
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)] nx-tabular">
                Menampilkan {filteredReviews.length} dari {reviews.length} pegawai
              </span>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto">
              <NativeSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                size="sm"
                className="w-full sm:w-44"
                triggerClassName="text-xs font-semibold"
                aria-label="Filter Status Evaluasi"
              >
                <option value="all">Semua Status</option>
                <option value="draft">Draft</option>
                <option value="submitted">Submitted (In Review)</option>
                <option value="approved">Approved</option>
                <option value="released">Released</option>
              </NativeSelect>

              <div className="relative w-full sm:w-60">
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari nama atau NIP..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full ps-8 pe-3 py-2 text-xs neuo-search-input rounded-full"
                  aria-label="Cari nama atau NIP pegawai"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: REVIEWS TABLE */}
        {activeTab === 'reviews' && (
          <div className="overflow-x-auto no-scrollbar">
            {filteredReviews.length === 0 ? (
              <div className="p-12 text-center text-[var(--nx-text-2)] space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-text-2)] mx-auto">
                  <UserCheck className="w-6 h-6 stroke-1 text-[var(--nx-brand)]" />
                </div>
                <p className="text-sm font-bold text-[var(--nx-text)]">
                  Tidak ada data evaluasi yang ditemukan
                </p>
                <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto">
                  Coba sesuaikan filter cabang, status evaluasi, atau kata kunci pencarian.
                </p>
              </div>
            ) : (
              <table className="w-full text-start text-xs min-w-[850px]">
                <thead>
                  <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-text-2)] uppercase tracking-wider text-[11px] whitespace-nowrap">
                    <th className="py-3 px-4 sm:px-6 font-bold min-w-[200px]">{isAr ? 'الموظف' : 'Pegawai'}</th>
                    <th className="py-3 px-4 font-bold min-w-[140px]">{isAr ? 'الفرع والقسم' : 'Cabang & Divisi'}</th>
                    <th className="py-3 px-4 font-bold min-w-[130px]">{isAr ? 'المقيم' : 'Reviewer'}</th>
                    <th className="py-3 px-4 font-bold min-w-[130px]">{isAr ? 'الدرجة والتقدير' : 'Skor & Predikat'}</th>
                    <th className="py-3 px-4 font-bold min-w-[160px]">{isAr ? 'التوصيات الإدارية' : 'Rekomendasi Manajerial'}</th>
                    <th className="py-3 px-4 font-bold min-w-[100px]">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="py-3 px-4 sm:px-6 text-end font-bold min-w-[130px]">{isAr ? 'الإجراء' : 'Aksi'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)]">
                  {filteredReviews.map((r) => {
                    const gradeLabel = getGradeLabel(r.grade);
                    const statusBadge = getReviewStatusBadge(r.status);
                    return (
                      <tr key={r.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                        <td className="py-3.5 px-4 sm:px-6 font-medium text-[var(--nx-text)]">
                          <div className="font-bold text-[var(--nx-text)]">{r.employee?.full_name}</div>
                          <div className="text-[11px] text-[var(--nx-text-2)] font-mono nx-tabular mt-0.5">
                            {r.employee?.employee_code} &bull; {r.employee?.position_name}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)] me-1.5">
                            {r.employee?.branch?.toUpperCase()}
                          </span>
                          <span className="text-[var(--nx-text-2)] font-medium">{r.employee?.division_name}</span>
                        </td>
                        <td className="py-3.5 px-4 text-[var(--nx-text-2)] whitespace-nowrap font-medium">
                          {r.reviewer?.full_name || '-'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[var(--nx-text)] text-sm nx-tabular">
                              {r.total_score}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${gradeLabel.badgeClass}`}>
                              {r.grade} ({gradeLabel.id.split(' ')[0]})
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 min-w-[160px]">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {r.recommendations_json && r.recommendations_json.length > 0 ? (
                              r.recommendations_json.map((rec) => (
                                <span
                                  key={rec}
                                  className="whitespace-nowrap px-2 py-0.5 rounded-md text-[10px] bg-[var(--nx-field)] text-[var(--nx-text)] font-medium border border-[var(--nx-hairline)]"
                                >
                                  {getRecommendationLabel(rec)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[var(--nx-text-3)] text-[11px]">-</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium text-[11px] border ${statusBadge.className}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusBadge.dotColor}`} />
                            <span>{statusBadge.label}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-end whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Review Button */}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedReview(r);
                                const matchRubric = rubrics.find((rb) => rb.id === r.rubric_id) || rubrics[0];
                                setSelectedRubric(matchRubric);
                                setEvalModalOpen(true);
                              }}
                              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                            >
                              Beri Nilai / Edit
                            </button>

                            {/* Approve Button */}
                            {r.status === 'submitted' && (
                              <button
                                type="button"
                                onClick={() => void handleApproveReview(r.id)}
                                className="rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--nx-info)] bg-[var(--nx-info-bg)] border border-[var(--nx-hairline)] hover:opacity-90 transition flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Approve</span>
                              </button>
                            )}

                            {/* Release Button */}
                            {r.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => void handleReleaseReview(r.id)}
                                className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-white bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 transition flex items-center gap-1 cursor-pointer"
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
            )}
          </div>
        )}

        {/* TAB 2: EXECUTIVE DECISION SUPPORT REPORT */}
        {activeTab === 'decision_support' && decisionSupport && (
          <div className="p-6 space-y-6">
            <div className="p-5 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] space-y-2">
              <h3 className="font-bold text-[var(--nx-text)] text-sm flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center shrink-0 border border-[var(--nx-hairline)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                Executive Decision Support & Managerial Analytics
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
                Laporan ini menghubungkan hasil evaluasi kinerja dengan rekomendasi manajerial: bonus 6-bulanan, perpanjangan kontrak kerja, promosi, dan program pembinaan santri/pegawai.
              </p>
              <p className="text-[11px] text-[var(--nx-warning)] font-semibold pt-1">
                Aturan Kepatuhan: Rekomendasi di bawah merupakan data pendukung keputusan (decision support) dan tidak otomatis mengubah gaji atau status kontrak tanpa alur persetujuan tersendiri.
              </p>
            </div>

            {/* Decision Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
                  <span className="font-semibold">Rekomendasi Bonus 6-Bulan</span>
                  <div className="w-7 h-7 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center border border-[var(--nx-hairline)]">
                    <Award className="w-4 h-4 text-[var(--nx-brand)]" />
                  </div>
                </div>
                <div className="text-3xl font-bold text-[var(--nx-brand)] nx-tabular">
                  {decisionSupport.bonusEligibleCount} <span className="text-sm font-semibold text-[var(--nx-text-2)]">Pegawai</span>
                </div>
                <p className="text-[11px] text-[var(--nx-text-2)] leading-relaxed">
                  Pegawai berprestasi dengan predikat A (Istimewa) atau B (Baik).
                </p>
              </div>

              <div className="p-5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
                  <span className="font-semibold">Usulan Lanjut Kontrak</span>
                  <div className="w-7 h-7 rounded-xl bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center border border-[var(--nx-hairline)]">
                    <Briefcase className="w-4 h-4 text-[var(--nx-info)]" />
                  </div>
                </div>
                <div className="text-3xl font-bold text-[var(--nx-info)] nx-tabular">
                  {decisionSupport.renewalRecommendedCount} <span className="text-sm font-semibold text-[var(--nx-text-2)]">Pegawai</span>
                </div>
                <p className="text-[11px] text-[var(--nx-text-2)] leading-relaxed">
                  Memenuhi standar kinerja minimal Predikat C untuk perpanjangan masa kontrak.
                </p>
              </div>

              <div className="p-5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline)] space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nx-text-2)]">
                  <span className="font-semibold">Perlu Pembinaan (Coaching)</span>
                  <div className="w-7 h-7 rounded-xl bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center border border-[var(--nx-hairline)]">
                    <AlertTriangle className="w-4 h-4 text-[var(--nx-warning)]" />
                  </div>
                </div>
                <div className="text-3xl font-bold text-[var(--nx-warning)] nx-tabular">
                  {decisionSupport.coachingRequiredCount} <span className="text-sm font-semibold text-[var(--nx-text-2)]">Pegawai</span>
                </div>
                <p className="text-[11px] text-[var(--nx-text-2)] leading-relaxed">
                  Pegawai dengan predikat D atau E yang memerlukan pendampingan khusus Kepala Divisi.
                </p>
              </div>
            </div>

            {/* Grade Distribution Breakdown */}
            <div className="p-5 bg-[var(--nx-field)] rounded-2xl border border-[var(--nx-hairline)] space-y-3">
              <h4 className="font-bold text-[var(--nx-text)] text-xs uppercase tracking-wider">
                Distribusi Predikat Kinerja Yayasan (Skor 0 - 100)
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center text-xs">
                {(['A', 'B', 'C', 'D', 'E'] as const).map((g) => {
                  const count = decisionSupport.gradeDistribution[g] || 0;
                  const label = getGradeLabel(g);
                  return (
                    <div key={g} className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl">
                      <div className="text-xs font-bold text-[var(--nx-text-2)]">Predikat {g}</div>
                      <div className="text-2xl font-bold text-[var(--nx-text)] my-1 nx-tabular">
                        {count}
                      </div>
                      <div className="text-[10px] text-[var(--nx-text-2)] truncate">{label.id.split(' ')[0]}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: OBJECTIONS TABLE */}
        {activeTab === 'objections' && (
          <div className="overflow-x-auto scrollbar-thin">
            {objections.length === 0 ? (
              <div className="p-12 text-center text-[var(--nx-text-2)]">
                <div className="w-12 h-12 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 className="w-6 h-6 text-[var(--nx-brand)]" />
                </div>
                <p className="text-sm font-bold text-[var(--nx-text)]">Tidak ada sanggahan yang masuk.</p>
                <p className="text-xs text-[var(--nx-text-2)] mt-1">Seluruh hasil evaluasi yang dirilis diterima baik oleh pegawai.</p>
              </div>
            ) : (
              <table className="w-full text-start text-xs min-w-[750px]">
                <thead>
                  <tr className="bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] text-[var(--nx-text-2)] uppercase tracking-wider text-[11px] whitespace-nowrap">
                    <th className="py-3 px-6 font-bold min-w-[180px]">{isAr ? 'الموظف' : 'Pegawai'}</th>
                    <th className="py-3 px-4 font-bold min-w-[160px]">{isAr ? 'سبب التظلم' : 'Alasan Sanggahan'}</th>
                    <th className="py-3 px-4 font-bold min-w-[160px]">{isAr ? 'الأدلة / الحجج' : 'Bukti / Argumen'}</th>
                    <th className="py-3 px-4 font-bold min-w-[130px]">{isAr ? 'تاريخ التقديم' : 'Tanggal Pengajuan'}</th>
                    <th className="py-3 px-4 font-bold min-w-[100px]">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="py-3 px-6 text-end font-bold min-w-[160px]">{isAr ? 'الإجراء' : 'Aksi HR & Reviewer'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-hairline)]">
                  {objections.map((obj) => (
                    <tr key={obj.id} className="hover:bg-[var(--nx-surface-soft)] transition-colors">
                      <td className="py-3.5 px-6 font-medium text-[var(--nx-text)]">
                        <div className="font-bold">{obj.employee?.full_name}</div>
                        <div className="text-[11px] text-[var(--nx-text-2)] font-mono nx-tabular">{obj.employee?.employee_code}</div>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[var(--nx-text)] max-w-xs">
                        {obj.reason}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--nx-text-2)] max-w-xs">
                        {obj.counter_arguments || '-'}
                      </td>
                      <td className="py-3.5 px-4 font-mono nx-tabular text-[var(--nx-text-2)] whitespace-nowrap">
                        {new Date(obj.created_at).toLocaleDateString('id-ID')}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              obj.status === 'accepted' ? 'bg-[var(--nx-success)]' : obj.status === 'rejected' ? 'bg-[var(--nx-danger)]' : 'bg-[var(--nx-warning)]'
                            }`}
                          />
                          <span>{obj.status === 'accepted' ? 'Diterima' : obj.status === 'rejected' ? 'Ditolak' : 'Diajukan'}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-end whitespace-nowrap">
                        {obj.status === 'submitted' && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => void handleResolveObjection(obj.id, 'accepted')}
                              className="rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--nx-success)] bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] hover:opacity-90 transition cursor-pointer"
                            >
                              Terima Sanggahan
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolveObjection(obj.id, 'rejected')}
                              className="rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--nx-danger)] bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] hover:opacity-90 transition cursor-pointer"
                            >
                              Tolak
                            </button>
                          </div>
                        )}
                        {obj.status !== 'submitted' && (
                          <span className="text-[11px] text-[var(--nx-text-2)] italic font-medium">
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
          <div className="p-4 sm:p-6 space-y-4">
            <div>
              <h3 className="font-bold text-[var(--nx-text)] text-sm">
                Katalog Rubrik Standar Evaluasi Pegawai Yayasan
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] mt-0.5">
                Standar bobot penilaian dan kriteria evaluasi kinerja berkala yang diterapkan untuk seluruh pegawai.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {rubrics.map((r) => (
                <div key={r.id} className="p-5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3.5">
                  <div>
                    <h4 className="font-bold text-[var(--nx-text)] text-sm">{r.title}</h4>
                    <p className="text-xs text-[var(--nx-text-2)] mt-0.5">{r.description}</p>
                  </div>
                  <div className="space-y-2 pt-2.5 border-t border-[var(--nx-hairline)]">
                    {r.criteria_json.map((c, i) => (
                      <div key={c.key} className="flex items-center justify-between text-xs py-0.5">
                        <span className="text-[var(--nx-text)] font-medium">{i + 1}. {c.label}</span>
                        <span className="bg-[var(--nx-surface)] px-2.5 py-0.5 rounded-full font-mono font-bold text-[var(--nx-brand)] text-[11px] border border-[var(--nx-hairline)] nx-tabular">{c.weight}%</span>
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
