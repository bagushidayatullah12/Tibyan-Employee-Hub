// src/utils/performanceEngine.ts
// Pure calculation and recommendation engine for Performance Management

import {
  CriterionScore,
  DecisionRecommendationType,
  DecisionSupportSummary,
  PerformanceCycle,
  PerformanceGrade,
  PerformanceReview,
  RubricCriterion,
} from '@/types/performance';

/**
 * Calculates weighted score from rubric criteria and employee criterion scores (0 - 100)
 */
export function calculateWeightedScore(
  criteria: RubricCriterion[] = [],
  scores: Record<string, CriterionScore> = {}
): number {
  if (!criteria || criteria.length === 0) return 0;
  const safeScores = scores || {};

  let totalWeightedScore = 0;
  let totalWeight = 0;

  for (const criterion of criteria) {
    const itemScore = safeScores[criterion.key]?.score ?? 0;
    const weight = criterion.weight;

    totalWeightedScore += (itemScore * weight) / 100;
    totalWeight += weight;
  }

  // Normalize if total weight does not equal 100
  if (totalWeight > 0 && totalWeight !== 100) {
    totalWeightedScore = (totalWeightedScore / totalWeight) * 100;
  }

  return Math.round(totalWeightedScore * 100) / 100;
}

/**
 * Maps numerical score (0 - 100) to Ponpes At Tibyan Performance Grade (A - E)
 * A: >= 90 (Istimewa)
 * B: 80 - 89.99 (Baik)
 * C: 70 - 79.99 (Cukup)
 * D: 60 - 69.99 (Kurang)
 * E: < 60 (Sangat Kurang)
 */
export function determineGrade(score: number): PerformanceGrade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'E';
}

/**
 * Returns human-readable label in Indonesian and Arabic for performance grades
 */
export function getGradeLabel(grade: PerformanceGrade): { id: string; ar: string; badgeClass: string } {
  switch (grade) {
    case 'A':
      return {
        id: 'Istimewa (Mumtaz)',
        ar: 'ممتاز',
        badgeClass: 'bg-transparent text-emerald-700 dark:text-emerald-400 border border-emerald-500/30',
      };
    case 'B':
      return {
        id: 'Baik (Jayyid Jiddan)',
        ar: 'جيد جداً',
        badgeClass: 'bg-transparent text-sky-700 dark:text-sky-400 border border-sky-500/30',
      };
    case 'C':
      return {
        id: 'Cukup (Jayyid)',
        ar: 'جيد',
        badgeClass: 'bg-transparent text-amber-700 dark:text-amber-400 border border-amber-500/30',
      };
    case 'D':
      return {
        id: 'Kurang (Maqbul)',
        ar: 'مقبول',
        badgeClass: 'bg-transparent text-orange-700 dark:text-orange-400 border border-orange-500/30',
      };
    case 'E':
      return {
        id: 'Sangat Kurang (Dhaif)',
        ar: 'ضعيف',
        badgeClass: 'bg-transparent text-rose-700 dark:text-rose-400 border border-rose-500/30',
      };
  }
}

/**
 * Suggests baseline managerial recommendation tags based on score & grade
 * Note: These are informational/decision support tags and DO NOT automatically mutate contracts or payroll
 */
export function getSuggestedRecommendations(grade: PerformanceGrade): DecisionRecommendationType[] {
  switch (grade) {
    case 'A':
      return ['bonus_six_month', 'promotion', 'contract_renewal'];
    case 'B':
      return ['bonus_six_month', 'contract_renewal'];
    case 'C':
      return ['contract_renewal'];
    case 'D':
      return ['coaching'];
    case 'E':
      return ['coaching', 'contract_termination'];
  }
}

/**
 * Summarizes decision support metrics across evaluated reviews in a cycle
 */
export function summarizeDecisionSupport(
  reviews: PerformanceReview[],
  cycle: PerformanceCycle
): DecisionSupportSummary {
  const gradeDistribution: Record<PerformanceGrade, number> = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
  };

  const recommendationsCount: Record<DecisionRecommendationType, number> = {
    bonus_six_month: 0,
    contract_renewal: 0,
    promotion: 0,
    salary_adjustment: 0,
    coaching: 0,
    contract_termination: 0,
  };

  let totalScoreSum = 0;

  for (const r of reviews) {
    gradeDistribution[r.grade] = (gradeDistribution[r.grade] || 0) + 1;
    totalScoreSum += r.total_score;

    for (const rec of r.recommendations_json) {
      if (recommendationsCount[rec] !== undefined) {
        recommendationsCount[rec]++;
      }
    }
  }

  const totalEvaluated = reviews.length;
  const averageScore =
    totalEvaluated > 0 ? Math.round((totalScoreSum / totalEvaluated) * 100) / 100 : 0;

  return {
    cycleId: cycle.id,
    cycleName: cycle.name,
    totalEvaluated,
    gradeDistribution,
    recommendationsCount,
    averageScore,
    bonusEligibleCount: recommendationsCount.bonus_six_month,
    coachingRequiredCount: recommendationsCount.coaching,
    renewalRecommendedCount: recommendationsCount.contract_renewal,
  };
}
