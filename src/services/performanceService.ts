// src/services/performanceService.ts
// Service layer for performance cycles, rubrics, reviews, release security, objections, and decision support

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { resolveLiveEmployeeUuid, isValidUuid } from '@/utils/uuid';
import {
  DecisionSupportSummary,
  PerformanceCycle,
  PerformanceObjection,
  PerformanceReview,
  PerformanceRubric,
} from '@/types/performance';
import {
  calculateWeightedScore,
  determineGrade,
  summarizeDecisionSupport,
} from '@/utils/performanceEngine';

const useLiveSupabase = () =>
  !import.meta.env.DEV ||
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE !== 'test' &&
    isSupabaseConfigured());

// In-Memory Seed / Fallback Data (DEV & test simulation ONLY)
const MOCK_CYCLES: PerformanceCycle[] = import.meta.env.DEV ? [
  {
    id: 'd0000000-0000-0000-0000-000000000001',
    name: 'Penilaian Kinerja Triwulan III 2026 (Juli - September)',
    cycle_type: 'quarterly',
    period_start: '2026-07-01',
    period_end: '2026-09-30',
    due_date: '2026-10-25',
    status: 'active',
    created_at: '2026-07-01T00:00:00Z',
  },
  {
    id: 'd0000000-0000-0000-0000-000000000002',
    name: 'Evaluasi Bulanan Pegawai Oktober 2026',
    cycle_type: 'monthly',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    due_date: '2026-11-05',
    status: 'draft',
    created_at: '2026-10-01T00:00:00Z',
  },
] : [];

const MOCK_RUBRICS: PerformanceRubric[] = import.meta.env.DEV ? [
  {
    id: 'e0000000-0000-0000-0000-000000000001',
    title: 'Rubrik Penilaian Guru & Ustadz Diniyah',
    description: 'Standar evaluasi pedagogik, hafalan Al-Qur`an, qudwah hasanah, dan kedisiplinan mengajar santri',
    criteria_json: [
      { key: 'pedagogik', label: 'Kompetensi Pedagogik & Pengajaran', weight: 25, description: 'Kemampuan menyampaikan materi kitab/pelajaran' },
      { key: 'qudwah', label: 'Keteladanan & Qudwah Hasanah', weight: 25, description: 'Keteladanan dalam akhlak dan ibadah harian' },
      { key: 'hafalan', label: 'Mutabaah Hafalan & Keilmuan', weight: 20, description: 'Kualitas mutabaah tahfidz dan peningkatan kapasitas ilmu' },
      { key: 'administrasi', label: 'Tertib Administrasi & Nilai', weight: 15, description: 'Ketepatan penyusunan RPP dan nilai santri' },
      { key: 'kedisiplinan', label: 'Kedisiplinan Jam Masuk & Presensi', weight: 15, description: 'Kehadiran di kelas tepat waktu' },
    ],
    active: true,
  },
  {
    id: 'e0000000-0000-0000-0000-000000000002',
    title: 'Rubrik Penilaian Musyrif / Kepengasuhan Asrama',
    description: 'Standar evaluasi pembinaan santri, pendampingan halaqah, dan ketertiban asrama',
    criteria_json: [
      { key: 'bimbingan', label: 'Bimbingan & Pendampingan Santri', weight: 30, description: 'Pendampingan adab harian santri' },
      { key: 'halaqah', label: 'Pendampingan Shalat & Halaqah', weight: 25, description: 'Kehadiran shalat lima waktu berjamaah' },
      { key: 'ketertiban', label: 'Ketertiban & Kebersihan Asrama', weight: 20, description: 'Penegakan tata tertib asrama' },
      { key: 'komunikasi', label: 'Komunikasi dengan Orang Tua', weight: 15, description: 'Laporan perkembangan santri kepada wali' },
      { key: 'kehadiran', label: 'Presensi & Shift Malam', weight: 10, description: 'Ketertiban shift jaga malam' },
    ],
    active: true,
  },
] : [];

const INITIAL_MOCK_REVIEWS: PerformanceReview[] = import.meta.env.DEV ? [
  {
    id: 'rev-001',
    cycle_id: 'd0000000-0000-0000-0000-000000000001',
    employee_id: 'emp-uuid-ikhwan-a',
    institution_id: '11111111-1111-1111-1111-111111111111',
    reviewer_id: 'profile-kepala-divisi-pendidikan',
    rubric_id: 'e0000000-0000-0000-0000-000000000002',
    scores_json: {
      bimbingan: { score: 92, comments: 'Sangat dekat dengan santri asrama' },
      halaqah: { score: 95, comments: 'Selalu hadir shalat subuh berjamaah tepat waktu' },
      ketertiban: { score: 90, comments: 'Kamar asrama rapi dan disiplin' },
      komunikasi: { score: 88, comments: 'Cepat merespon pesan wali santri' },
      kehadiran: { score: 90, comments: 'Shift malam tertib' },
    },
    total_score: 91.7,
    grade: 'A',
    notes: 'Kinerja luar biasa dalam membina adab dan hafalan santri.',
    strengths: 'Keteladanan ibadah dan kedekatan emosional dengan santri.',
    improvements: 'Tingkatkan dokumentasi catatan kesehatan santri.',
    recommendations_json: ['bonus_six_month', 'contract_renewal', 'promotion'],
    status: 'released', // Released: Pegawai can view!
    submitted_at: '2026-10-15T08:00:00Z',
    approved_at: '2026-10-16T10:00:00Z',
    approved_by: 'profile-kepala-cabang-ikhwan',
    released_at: '2026-10-17T09:00:00Z',
    released_by: 'profile-admin-hr',
    employee: {
      id: 'emp-uuid-ikhwan-a',
      full_name: 'Ustadz Ahmad Fauzi, Lc.',
      employee_code: 'TY-IKH-001',
      division_name: 'Pendidikan & Kepengasuhan',
      unit_name: 'Unit Tahfidz & Asrama',
      position_name: 'Musyrif / Pembina Asrama',
      branch: 'ikhwan',
    },
    reviewer: {
      id: 'profile-kepala-divisi-pendidikan',
      full_name: 'Ustadz Abdullah, M.Pd. (Kepala Divisi)',
    },
  },
  {
    id: 'rev-002',
    cycle_id: 'd0000000-0000-0000-0000-000000000001',
    employee_id: 'emp-uuid-ikhwan-b',
    institution_id: '11111111-1111-1111-1111-111111111111',
    reviewer_id: 'profile-kepala-divisi-akademik',
    rubric_id: 'e0000000-0000-0000-0000-000000000001',
    scores_json: {
      pedagogik: { score: 85, comments: 'Pengajaran interaktif' },
      qudwah: { score: 88, comments: 'Sikap baik dan sopan' },
      hafalan: { score: 82, comments: 'Setoran tahfidz lancar' },
      administrasi: { score: 75, comments: 'Pengisian RPP kadang terlambat' },
      kedisiplinan: { score: 80, comments: 'Ada keterlambatan 2 kali di bulan Agustus' },
    },
    total_score: 83.0,
    grade: 'B',
    notes: 'Kinerja pengajaran baik, perlu disiplin administrasi nilai.',
    strengths: 'Penyampaian materi nahwu sharaf mudah dipahami.',
    improvements: 'Tepat waktu dalam pengumpulan nilai ujian.',
    recommendations_json: ['bonus_six_month', 'contract_renewal'],
    status: 'submitted', // In-Review / Submitted (NOT YET RELEASED!)
    submitted_at: '2026-10-18T11:00:00Z',
    employee: {
      id: 'emp-uuid-ikhwan-b',
      full_name: 'Ustadz Ridwan Hakim, M.Pd.',
      employee_code: 'TY-IKH-002',
      division_name: 'Akademik',
      unit_name: 'Unit Kurikulum',
      position_name: 'Guru Diniyah / Ustadz',
      branch: 'ikhwan',
    },
    reviewer: {
      id: 'profile-kepala-divisi-akademik',
      full_name: 'Ustadz Zulkifli, Lc. (Kepala Divisi)',
    },
  },
] : [];

let MOCK_REVIEWS: PerformanceReview[] = import.meta.env.DEV
  ? JSON.parse(JSON.stringify(INITIAL_MOCK_REVIEWS))
  : [];
const MOCK_OBJECTIONS: PerformanceObjection[] = [];

export const performanceService = {
  /**
   * Get all performance review cycles
   */
  async getCycles(institutionId?: string): Promise<PerformanceCycle[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('performance_cycles').select('*').order('period_start', { ascending: false });
        if (institutionId && isValidUuid(institutionId)) {
          query = query.or(`institution_id.is.null,institution_id.eq.${institutionId}`);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) return data as PerformanceCycle[];
      } catch {
        // Production/live mode never falls back to synthetic cycles
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];
    return [...MOCK_CYCLES];
  },

  /**
   * Get performance rubrics by division or position
   */
  async getRubrics(divisionId?: string, positionId?: string): Promise<PerformanceRubric[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('performance_rubrics').select('*').eq('active', true);
        if (divisionId) query = query.eq('division_id', divisionId);
        if (positionId) query = query.eq('position_id', positionId);
        const { data, error } = await query;
        if (!error && Array.isArray(data)) return data as PerformanceRubric[];
      } catch {
        // Production/live mode never falls back to synthetic rubrics
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];
    return [...MOCK_RUBRICS];
  },

  /**
   * Get performance reviews with strict Release State Visibility Enforced:
   * Pegawai can ONLY see reviews where status is 'released'.
   */
  async getReviews(filter: {
    cycleId?: string;
    employeeId?: string;
    reviewerId?: string;
    status?: string;
    userRole?: string;
    userProfileId?: string;
    userEmployeeId?: string;
  }): Promise<PerformanceReview[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('performance_reviews').select(`
          *,
          employees (id, full_name, employee_code),
          reviewer:profiles!performance_reviews_reviewer_id_fkey(id, full_name)
        `);

        if (filter.cycleId && isValidUuid(filter.cycleId)) {
          query = query.eq('cycle_id', filter.cycleId);
        }
        if (filter.employeeId) {
          const empUuid = await resolveLiveEmployeeUuid(filter.employeeId);
          if (empUuid) query = query.eq('employee_id', empUuid);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          let mapped = data.map((d) => ({
            ...d,
            employee: d.employees || undefined,
            reviewer: d.reviewer || undefined,
          })) as PerformanceReview[];
          if (filter.userRole === 'pegawai') {
            const targetEmpId = filter.userEmployeeId || filter.employeeId;
            mapped = mapped.filter(
              (r) =>
                r.status === 'released' &&
                (!targetEmpId || r.employee_id === targetEmpId)
            );
          }
          return mapped;
        }
      } catch {
        // Production/live mode never falls back to synthetic reviews
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];

    let list = [...MOCK_REVIEWS];

    // Security Check: If requesting user is 'pegawai', enforce strict release policy
    if (filter.userRole === 'pegawai') {
      const targetEmpId = filter.userEmployeeId || filter.employeeId;
      list = list.filter(
        (r) => r.employee_id === targetEmpId && r.status === 'released'
      );
      return list;
    }

    if (filter.cycleId) {
      list = list.filter((r) => r.cycle_id === filter.cycleId);
    }
    if (filter.employeeId) {
      list = list.filter((r) => r.employee_id === filter.employeeId);
    }
    if (filter.reviewerId) {
      list = list.filter((r) => r.reviewer_id === filter.reviewerId);
    }
    if (filter.status) {
      list = list.filter((r) => r.status === filter.status);
    }

    return list;
  },

  /**
   * Save or Update draft review by Reviewer (Kepala Divisi)
   */
  async saveReviewDraft(payload: {
    cycleId?: string;
    cycle_id?: string;
    employeeId?: string;
    employee_id?: string;
    institutionId?: string;
    institution_id?: string;
    reviewerId?: string;
    reviewer_id?: string;
    rubricId?: string;
    rubric_id?: string;
    scores?: Record<string, { score: number; comments?: string }>;
    scores_json?: Record<string, { score: number; comments?: string }>;
    notes?: string;
    strengths?: string;
    improvements?: string;
    recommendations?: PerformanceReview['recommendations_json'];
    recommendations_json?: PerformanceReview['recommendations_json'];
    employeeInfo?: PerformanceReview['employee'];
    total_score?: number;
    grade?: PerformanceReview['grade'];
  }): Promise<PerformanceReview> {
    const cycleId = payload.cycleId || payload.cycle_id || '';
    const employeeId = payload.employeeId || payload.employee_id || '';
    const institutionId = payload.institutionId || payload.institution_id || '';
    const reviewerId = payload.reviewerId || payload.reviewer_id || '';
    const rubricId = payload.rubricId || payload.rubric_id || '';
    const scores = payload.scores || payload.scores_json || {};
    const recommendations = payload.recommendations || payload.recommendations_json || [];

    const rubric = MOCK_RUBRICS.find((r) => r.id === rubricId) || MOCK_RUBRICS[0];
    const totalScore = payload.total_score ?? calculateWeightedScore(rubric.criteria_json, scores);
    const grade = payload.grade ?? determineGrade(totalScore);

    const existingIdx = MOCK_REVIEWS.findIndex(
      (r) => r.cycle_id === cycleId && r.employee_id === employeeId
    );

    const now = new Date().toISOString();
    const reviewData: PerformanceReview = {
      id: existingIdx !== -1 ? MOCK_REVIEWS[existingIdx].id : `rev-${Date.now()}`,
      cycle_id: cycleId,
      employee_id: employeeId,
      institution_id: institutionId,
      reviewer_id: reviewerId,
      rubric_id: rubricId,
      scores_json: scores,
      total_score: totalScore,
      grade,
      notes: payload.notes,
      strengths: payload.strengths,
      improvements: payload.improvements,
      recommendations_json: recommendations,
      status: 'draft',
      created_at: now,
      updated_at: now,
      employee: payload.employeeInfo,
    };

    if (existingIdx !== -1) {
      MOCK_REVIEWS[existingIdx] = { ...MOCK_REVIEWS[existingIdx], ...reviewData, status: 'draft' };
      return MOCK_REVIEWS[existingIdx];
    } else {
      MOCK_REVIEWS.push(reviewData);
      return reviewData;
    }
  },

  /**
   * Submit review by Reviewer to HR / Pimpinan (status: 'submitted')
   */
  async submitReview(reviewId: string, reviewerId: string): Promise<PerformanceReview> {
    const review = MOCK_REVIEWS.find((r) => r.id === reviewId);
    if (!review) throw new Error('Review tidak ditemukan');

    review.status = 'submitted';
    review.submitted_at = new Date().toISOString();
    review.updated_at = new Date().toISOString();

    // Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: reviewerId,
          action: 'performance.submitted',
          entity_type: 'performance_reviews',
          entity_id: reviewId,
          after_json: { status: 'submitted', total_score: review.total_score, grade: review.grade },
          reason: 'Review kinerja diajukan oleh Kepala Divisi / Reviewer',
        });
      } catch {
        // Fallback
      }
    }

    return review;
  },

  /**
   * Approve review by Approver / Pimpinan Pesantren (status: 'approved')
   */
  async approveReview(
    reviewId: string,
    approverId: string,
    approvalNotes?: string
  ): Promise<PerformanceReview> {
    const review = MOCK_REVIEWS.find((r) => r.id === reviewId);
    if (!review) throw new Error('Review tidak ditemukan');

    review.status = 'approved';
    review.approved_at = new Date().toISOString();
    review.approved_by = approverId;
    if (approvalNotes) {
      review.notes = review.notes ? `${review.notes} | ${approvalNotes}` : approvalNotes;
    }
    review.updated_at = new Date().toISOString();

    // Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: approverId,
          action: 'performance.approved',
          entity_type: 'performance_reviews',
          entity_id: reviewId,
          after_json: { status: 'approved' },
          reason: 'Review kinerja disetujui oleh atasan',
        });
      } catch {
        // Fallback
      }
    }

    return review;
  },

  /**
   * Release review to Employee (status: 'released')
   * After release, employee can see the scorecard and submit objection if necessary
   */
  async releaseReview(reviewId: string, releaserId: string): Promise<PerformanceReview> {
    const review = MOCK_REVIEWS.find((r) => r.id === reviewId);
    if (!review) throw new Error('Review tidak ditemukan');

    review.status = 'released';
    review.released_at = new Date().toISOString();
    review.released_by = releaserId;
    review.updated_at = new Date().toISOString();

    // Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: releaserId,
          action: 'performance.released',
          entity_type: 'performance_reviews',
          entity_id: reviewId,
          after_json: { status: 'released', released_at: review.released_at },
          reason: 'Hasil evaluasi kinerja dirilis secara resmi kepada pegawai',
        });
      } catch {
        // Fallback
      }
    }

    return review;
  },

  /**
   * Submit Objection by Employee on a RELEASED review
   * Throws error if review is not yet released!
   */
  async submitObjection(params: {
    reviewId?: string;
    review_id?: string;
    employeeId?: string;
    employee_id?: string;
    reason: string;
    counterArguments?: string;
    counter_arguments?: string;
  }): Promise<PerformanceObjection> {
    const reviewId = params.reviewId || params.review_id || '';
    const employeeId = params.employeeId || params.employee_id || '';
    const counterArgs = params.counterArguments || params.counter_arguments;

    const review = MOCK_REVIEWS.find((r) => r.id === reviewId);
    if (!review) throw new Error('Review tidak ditemukan');

    // Security Gate: Objection is only allowed if review is RELEASED!
    if (review.status !== 'released') {
      throw new Error('Keberatan hanya dapat diajukan setelah hasil penilaian dirilis (status: released).');
    }

    if (!params.reason || params.reason.trim().length < 5) {
      throw new Error('Alasan keberatan wajib diisi minimal 5 karakter.');
    }

    // Duplicate pending check
    const existingPending = MOCK_OBJECTIONS.find(
      (o) => o.review_id === reviewId && (o.status === 'submitted' || o.status === 'under_review')
    );
    if (existingPending) {
      throw new Error('Anda sudah mengajukan sanggahan yang sedang diproses untuk penilaian ini.');
    }

    const objection: PerformanceObjection = {
      id: `obj-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      review_id: reviewId,
      employee_id: employeeId,
      reason: params.reason.trim(),
      counter_arguments: counterArgs,
      status: 'submitted',
      created_at: new Date().toISOString(),
      review,
      employee: review.employee
        ? { id: review.employee.id, full_name: review.employee.full_name, employee_code: review.employee.employee_code }
        : undefined,
    };

    MOCK_OBJECTIONS.push(objection);

    // Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: params.employeeId,
          action: 'performance.objection_submitted',
          entity_type: 'performance_objections',
          entity_id: objection.id,
          after_json: { review_id: params.reviewId, reason: params.reason },
          reason: 'Pegawai mengajukan keberatan / sanggahan terhadap hasil evaluasi kinerja',
        });
      } catch {
        // Fallback
      }
    }

    return objection;
  },

  /**
   * Get all objections
   */
  async getObjections(employeeId?: string): Promise<PerformanceObjection[]> {
    let list = [...MOCK_OBJECTIONS];
    if (employeeId) {
      list = list.filter((o) => o.employee_id === employeeId);
    }
    return list;
  },

  /**
   * Resolve Objection by Reviewer or HR
   */
  async resolveObjection(
    objectionId: string,
    resolution: {
      status: 'accepted' | 'rejected';
      resolution_notes: string;
      resolver_id: string;
    }
  ): Promise<PerformanceObjection> {
    const obj = MOCK_OBJECTIONS.find((o) => o.id === objectionId);
    if (!obj) throw new Error('Objection tidak ditemukan');

    obj.status = resolution.status;
    obj.resolution_notes = resolution.resolution_notes;
    obj.resolved_by = resolution.resolver_id;
    obj.resolved_at = new Date().toISOString();

    // Audit log
    if (useLiveSupabase() && supabase) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: resolution.resolver_id,
          action: 'performance.objection_resolved',
          entity_type: 'performance_objections',
          entity_id: objectionId,
          after_json: { status: resolution.status, notes: resolution.resolution_notes },
          reason: `Keberatan kinerja diselesaikan dengan status ${resolution.status}`,
        });
      } catch {
        // Fallback
      }
    }

    return obj;
  },

  /**
   * Generate Executive Decision Support Summary for leadership
   */
  async getDecisionSupportReport(cycleId: string): Promise<DecisionSupportSummary> {
    const cycle = MOCK_CYCLES.find((c) => c.id === cycleId) || MOCK_CYCLES[0];
    const reviews = MOCK_REVIEWS.filter((r) => r.cycle_id === cycleId);
    return summarizeDecisionSupport(reviews, cycle);
  },

  /**
   * Reset mock store for test runs
   */
  _resetMockStore(): void {
    MOCK_REVIEWS = JSON.parse(JSON.stringify(INITIAL_MOCK_REVIEWS));
    MOCK_OBJECTIONS.length = 0;
  },
};
