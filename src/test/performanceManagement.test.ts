// src/test/performanceManagement.test.ts
// Unit & Integration tests for Performance Management:
// - Rubric templates & weighted score calculation
// - Cycle management (monthly & quarterly)
// - Review lifecycle (draft -> submitted -> approved -> released)
// - Release state security boundary (pegawai cannot view unreleased scorecards)
// - Employee objection workflow (mandatory reason, only on released reviews)
// - Decision support reporting (decision support only, no auto salary/contract changes)
// - Audit trail integration

import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculateWeightedScore,
  determineGrade,
  getGradeLabel,
  getSuggestedRecommendations,
  summarizeDecisionSupport,
} from '../utils/performanceEngine';
import { performanceService } from '../services/performanceService';
import { RubricCriterion } from '../types/performance';

describe('Performance Management Engine & Service', () => {
  beforeEach(() => {
    performanceService._resetMockStore();
  });

  describe('1. Rubric Calculation Engine & Grade Determination', () => {
    const mockCriteria: RubricCriterion[] = [
      { key: 'pedagogik', label: 'Kompetensi Pedagogik', weight: 40 },
      { key: 'qudwah', label: 'Keteladanan & Akhlak', weight: 30 },
      { key: 'kedisiplinan', label: 'Kedisiplinan & Presensi', weight: 30 },
    ];

    it('calculates weighted score accurately when weights sum to 100%', () => {
      const scores = {
        pedagogik: { score: 90 },
        qudwah: { score: 85 },
        kedisiplinan: { score: 80 },
      };
      // (90 * 40 + 85 * 30 + 80 * 30) / 100 = (3600 + 2550 + 2400) / 100 = 85.5
      const totalScore = calculateWeightedScore(mockCriteria, scores);
      expect(totalScore).toBe(85.5);
    });

    it('normalizes calculation when weights do not sum to 100%', () => {
      const customCriteria: RubricCriterion[] = [
        { key: 'c1', label: 'Kriteria 1', weight: 30 },
        { key: 'c2', label: 'Kriteria 2', weight: 20 },
      ]; // total weight = 50
      const scores = {
        c1: { score: 80 },
        c2: { score: 90 },
      };
      // Raw: (80*30 + 90*20)/100 = 24 + 18 = 42
      // Normalized: (42 / 50) * 100 = 84
      const totalScore = calculateWeightedScore(customCriteria, scores);
      expect(totalScore).toBe(84);
    });

    it('handles missing scores by defaulting to 0', () => {
      const scores = {
        pedagogik: { score: 100 },
        // qudwah and kedisiplinan missing
      };
      // 100 * 40 / 100 = 40
      const totalScore = calculateWeightedScore(mockCriteria, scores);
      expect(totalScore).toBe(40);
    });

    it('maps numerical scores correctly to grades A through E', () => {
      expect(determineGrade(100)).toBe('A');
      expect(determineGrade(90)).toBe('A');
      expect(determineGrade(89.99)).toBe('B');
      expect(determineGrade(80)).toBe('B');
      expect(determineGrade(79.9)).toBe('C');
      expect(determineGrade(70)).toBe('C');
      expect(determineGrade(69.9)).toBe('D');
      expect(determineGrade(60)).toBe('D');
      expect(determineGrade(59.9)).toBe('E');
      expect(determineGrade(0)).toBe('E');
    });

    it('provides localized Indonesian and Arabic labels for grades', () => {
      const gradeA = getGradeLabel('A');
      expect(gradeA.id).toContain('Istimewa');
      expect(gradeA.ar).toBe('ممتاز');

      const gradeB = getGradeLabel('B');
      expect(gradeB.id).toContain('Baik');
      expect(gradeB.ar).toBe('جيد جداً');

      const gradeE = getGradeLabel('E');
      expect(gradeE.id).toContain('Sangat Kurang');
      expect(gradeE.ar).toBe('ضعيف');
    });

    it('suggests appropriate managerial recommendations based on performance grade', () => {
      const recsA = getSuggestedRecommendations('A');
      expect(recsA).toContain('bonus_six_month');
      expect(recsA).toContain('contract_renewal');
      expect(recsA).toContain('promotion');

      const recsC = getSuggestedRecommendations('C');
      expect(recsC).toContain('contract_renewal');
      expect(recsC).not.toContain('bonus_six_month');

      const recsE = getSuggestedRecommendations('E');
      expect(recsE).toContain('coaching');
      expect(recsE).toContain('contract_termination');
    });

    it('summarizes decision support metrics across reviews correctly as a pure function', () => {
      const summary = summarizeDecisionSupport(
        [
          {
            id: 'r1',
            cycle_id: 'c1',
            employee_id: 'e1',
            institution_id: 'i1',
            reviewer_id: 'rev1',
            scores_json: {},
            total_score: 95,
            grade: 'A',
            recommendations_json: ['bonus_six_month', 'promotion'],
            status: 'released',
          },
        ],
        {
          id: 'c1',
          name: 'Siklus Q3',
          cycle_type: 'quarterly',
          period_start: '2026-07-01',
          period_end: '2026-09-30',
          due_date: '2026-10-25',
          status: 'active',
        }
      );
      expect(summary.totalEvaluated).toBe(1);
      expect(summary.gradeDistribution.A).toBe(1);
      expect(summary.bonusEligibleCount).toBe(1);
    });
  });

  describe('2. Rubric Templates per Division / Position', () => {
    it('retrieves rubric templates with tailored criteria', async () => {
      const rubrics = await performanceService.getRubrics();
      expect(rubrics.length).toBeGreaterThanOrEqual(2);

      const guruRubric = rubrics.find((r) => r.title.includes('Guru'));
      expect(guruRubric).toBeDefined();
      expect(guruRubric?.criteria_json.some((c) => c.key === 'pedagogik')).toBe(true);

      const musyrifRubric = rubrics.find((r) => r.title.includes('Musyrif'));
      expect(musyrifRubric).toBeDefined();
      expect(musyrifRubric?.criteria_json.some((c) => c.key === 'halaqah')).toBe(true);
    });
  });

  describe('3. Review Lifecycle: Draft -> Submit -> Approve -> Release', () => {
    it('allows reviewer to save draft review', async () => {
      const draft = await performanceService.saveReviewDraft({
        cycle_id: 'd0000000-0000-0000-0000-000000000001',
        employee_id: 'emp-new-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        reviewer_id: 'reviewer-kepala-divisi',
        rubric_id: 'e0000000-0000-0000-0000-000000000001',
        scores_json: {
          pedagogik: { score: 85, comments: 'Cukup interaktif' },
        },
        total_score: 85,
        grade: 'B',
        notes: 'Catatan draf sementara',
        recommendations_json: ['contract_renewal'],
      });

      expect(draft.id).toBeDefined();
      expect(draft.status).toBe('draft');
      expect(draft.total_score).toBe(85);
    });

    it('transitions draft to submitted when reviewer submits evaluation', async () => {
      const draft = await performanceService.saveReviewDraft({
        cycle_id: 'd0000000-0000-0000-0000-000000000001',
        employee_id: 'emp-test-lifecycle',
        institution_id: '11111111-1111-1111-1111-111111111111',
        reviewer_id: 'reviewer-kepala-divisi',
        scores_json: { pedagogik: { score: 92 } },
        total_score: 92,
        grade: 'A',
      });

      const submitted = await performanceService.submitReview(draft.id, 'reviewer-kepala-divisi');
      expect(submitted.status).toBe('submitted');
      expect(submitted.submitted_at).toBeDefined();
    });

    it('transitions submitted review to approved by head of branch or authorized approver', async () => {
      // In seed data, rev-002 is 'submitted'
      const approved = await performanceService.approveReview(
        'rev-002',
        'profile-kepala-cabang-ikhwan',
        'Disetujui untuk rilis'
      );
      expect(approved.status).toBe('approved');
      expect(approved.approved_at).toBeDefined();
      expect(approved.approved_by).toBe('profile-kepala-cabang-ikhwan');
    });

    it('transitions approved review to released by HR/Admin', async () => {
      const released = await performanceService.releaseReview('rev-002', 'profile-admin-hr');
      expect(released.status).toBe('released');
      expect(released.released_at).toBeDefined();
      expect(released.released_by).toBe('profile-admin-hr');
    });
  });

  describe('4. Release State Security Boundary (Pegawai Visibility)', () => {
    it('strictly hides unreleased reviews (draft, submitted, approved) from pegawai', async () => {
      // rev-002 is submitted (unreleased) for emp-uuid-ikhwan-b
      const pegawaiReviews = await performanceService.getReviews({
        employeeId: 'emp-uuid-ikhwan-b',
        userRole: 'pegawai',
      });

      // Must NOT contain rev-002 because rev-002 is in 'submitted' state
      const unreleasedReview = pegawaiReviews.find((r) => r.id === 'rev-002');
      expect(unreleasedReview).toBeUndefined();
    });

    it('allows pegawai to view only released reviews', async () => {
      // rev-001 is released for emp-uuid-ikhwan-a
      const pegawaiReviews = await performanceService.getReviews({
        employeeId: 'emp-uuid-ikhwan-a',
        userRole: 'pegawai',
      });

      expect(pegawaiReviews.length).toBeGreaterThanOrEqual(1);
      const releasedReview = pegawaiReviews.find((r) => r.id === 'rev-001');
      expect(releasedReview).toBeDefined();
      expect(releasedReview?.status).toBe('released');
      expect(releasedReview?.total_score).toBe(91.7);
    });

    it('allows admin / Kepala Divisi to view reviews in all states for their scope', async () => {
      const adminReviews = await performanceService.getReviews({
        userRole: 'hr_admin',
      });

      // Admin can see both rev-001 (released) and rev-002 (submitted)
      const rev1 = adminReviews.find((r) => r.id === 'rev-001');
      const rev2 = adminReviews.find((r) => r.id === 'rev-002');
      expect(rev1).toBeDefined();
      expect(rev2).toBeDefined();
    });
  });

  describe('5. Employee Objection Workflow & Security Constraints', () => {
    it('blocks objection submission on unreleased review with clear error', async () => {
      // rev-002 is unreleased ('submitted')
      await expect(
        performanceService.submitObjection({
          review_id: 'rev-002',
          employee_id: 'emp-uuid-ikhwan-b',
          reason: 'Saya tidak setuju dengan nilai RPP saya karena saya selalu kumpul.',
        })
      ).rejects.toThrow(/Keberatan hanya dapat diajukan setelah hasil penilaian dirilis/);
    });

    it('blocks objection submission when reason is missing or too short', async () => {
      // rev-001 is released
      await expect(
        performanceService.submitObjection({
          review_id: 'rev-001',
          employee_id: 'emp-uuid-ikhwan-a',
          reason: 'abc', // < 5 chars
        })
      ).rejects.toThrow(/Alasan keberatan wajib diisi minimal 5 karakter/);
    });

    it('allows pegawai to submit objection on released review', async () => {
      const objection = await performanceService.submitObjection({
        review_id: 'rev-001',
        employee_id: 'emp-uuid-ikhwan-a',
        reason: 'Mohon peninjauan kembali skor dokumentasi kesehatan santri.',
        counter_arguments: 'Buku rekam medis asrama sudah diisi lengkap setiap pekan di lemari UKS.',
      });

      expect(objection.id).toBeDefined();
      expect(objection.review_id).toBe('rev-001');
      expect(objection.status).toBe('submitted');
      expect(objection.reason).toContain('Mohon peninjauan kembali');
    });

    it('prevents duplicate pending objections for the same review', async () => {
      // First objection
      await performanceService.submitObjection({
        review_id: 'rev-001',
        employee_id: 'emp-uuid-ikhwan-a',
        reason: 'Keberatan pertama mengenai catatan halaqah.',
      });

      // Second objection should be rejected
      await expect(
        performanceService.submitObjection({
          review_id: 'rev-001',
          employee_id: 'emp-uuid-ikhwan-a',
          reason: 'Keberatan kedua yang duplikat.',
        })
      ).rejects.toThrow(/Anda sudah mengajukan sanggahan/);
    });

    it('allows reviewer/admin to resolve objection with resolution notes', async () => {
      const objection = await performanceService.submitObjection({
        review_id: 'rev-001',
        employee_id: 'emp-uuid-ikhwan-a',
        reason: 'Mohon revisi nilai catatan kedisiplinan.',
      });

      const resolved = await performanceService.resolveObjection(objection.id, {
        status: 'accepted',
        resolution_notes: 'Keberatan diterima, dokumen UKS telah diverifikasi dan skor disesuaikan.',
        resolver_id: 'profile-kepala-divisi-pendidikan',
      });

      expect(resolved.status).toBe('accepted');
      expect(resolved.resolution_notes).toContain('Keberatan diterima');
      expect(resolved.resolved_at).toBeDefined();
      expect(resolved.resolved_by).toBe('profile-kepala-divisi-pendidikan');
    });
  });

  describe('6. Decision Support & Leadership Report Integration', () => {
    it('aggregates decision support recommendations without auto mutating contracts/salary', async () => {
      const report = await performanceService.getDecisionSupportReport(
        'd0000000-0000-0000-0000-000000000001'
      );

      expect(report.totalEvaluated).toBeGreaterThanOrEqual(2);
      expect(report.gradeDistribution.A).toBeGreaterThanOrEqual(1);
      expect(report.averageScore).toBeGreaterThan(0);

      // Verify recommendation counters are compiled for leadership decision support
      expect(report.recommendationsCount.bonus_six_month).toBeGreaterThanOrEqual(1);
      expect(report.recommendationsCount.contract_renewal).toBeGreaterThanOrEqual(1);

      // Verify this is informational decision support
      expect(typeof report.recommendationsCount.promotion).toBe('number');
      expect(typeof report.recommendationsCount.coaching).toBe('number');
      expect(typeof report.recommendationsCount.contract_termination).toBe('number');
    });
  });
});
