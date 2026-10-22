// src/types/performance.ts
// Performance Management Domain Types for Yayasan Ponpes At Tibyan

export type PerformanceCycleType = 'monthly' | 'quarterly' | 'semi_annual' | 'annual';
export type PerformanceCycleStatus = 'draft' | 'active' | 'in_review' | 'completed' | 'closed';

export interface PerformanceCycle {
  id: string;
  institution_id?: string | null;
  name: string;
  cycle_type: PerformanceCycleType;
  period_start: string; // YYYY-MM-DD
  period_end: string;
  due_date: string;
  status: PerformanceCycleStatus;
  created_at?: string;
  updated_at?: string;
}

export interface RubricCriterion {
  key: string;
  label: string;
  weight: number; // Percentage, e.g. 25
  description?: string;
  max_score?: number;
}

export interface PerformanceRubric {
  id: string;
  institution_id?: string | null;
  division_id?: string | null;
  position_id?: string | null;
  title: string;
  description?: string | null;
  criteria_json: RubricCriterion[];
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export type PerformanceGrade = 'A' | 'B' | 'C' | 'D' | 'E';
export type PerformanceReviewStatus = 'draft' | 'submitted' | 'approved' | 'released';

export type DecisionRecommendationType =
  | 'bonus_six_month'
  | 'contract_renewal'
  | 'promotion'
  | 'salary_adjustment'
  | 'coaching'
  | 'contract_termination';

export interface CriterionScore {
  score: number; // 0 - 100
  comments?: string;
}

export interface PerformanceReview {
  id: string;
  cycle_id: string;
  employee_id: string;
  institution_id: string;
  reviewer_id: string;
  rubric_id?: string | null;
  scores_json: Record<string, CriterionScore>;
  total_score: number;
  grade: PerformanceGrade;
  notes?: string | null;
  strengths?: string | null;
  improvements?: string | null;
  recommendations_json: DecisionRecommendationType[];
  status: PerformanceReviewStatus;
  submitted_at?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  released_at?: string | null;
  released_by?: string | null;
  created_at?: string;
  updated_at?: string;
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
    division_name?: string;
    unit_name?: string;
    position_name?: string;
    branch?: 'ikhwan' | 'akhwat';
  };
  reviewer?: {
    id: string;
    full_name: string;
  };
  cycle?: PerformanceCycle;
  rubric?: PerformanceRubric;
}

export type ObjectionStatus = 'submitted' | 'under_review' | 'accepted' | 'rejected';

export interface PerformanceObjection {
  id: string;
  review_id: string;
  employee_id: string;
  reason: string;
  counter_arguments?: string | null;
  status: ObjectionStatus;
  resolution_notes?: string | null;
  resolved_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at?: string;
  employee?: {
    id: string;
    full_name: string;
    employee_code: string;
  };
  review?: PerformanceReview;
}

export interface DecisionSupportSummary {
  cycleId: string;
  cycleName: string;
  totalEvaluated: number;
  gradeDistribution: Record<PerformanceGrade, number>;
  recommendationsCount: Record<DecisionRecommendationType, number>;
  averageScore: number;
  bonusEligibleCount: number;
  coachingRequiredCount: number;
  renewalRecommendedCount: number;
}
