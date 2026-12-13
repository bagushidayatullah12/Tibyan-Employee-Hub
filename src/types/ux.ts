// [Prinsip: 32. Taxonomy] - Skema tipe data terstruktur dan hierarkis untuk domain UX, telemetri, navigasi, dan preferensi antarmuka.
// [Prinsip: 25. Problem Statement] - Kontrak tipe terpusat ini mencegah duplikasi antarmuka UX lintas modul UI/layanan.

export type ReducedMotionPreference = 'system' | 'reduce' | 'no-preference';
export type InterfaceDensity = 'guided' | 'compact';
export type FontScale = 'normal' | 'large';

export type UxEnvironmentNetworkQuality = 'offline' | 'slow' | 'moderate' | 'fast';

export interface UxEnvironmentSnapshot {
  isOnline: boolean;
  networkQuality: UxEnvironmentNetworkQuality;
  effectiveType: string;
  saveData: boolean;
  systemReducedMotion: boolean;
  systemHighContrast: boolean;
  lowPowerMode: boolean;
  ambientContrastBoost: boolean;
}

export type WebVitalMetricName = 'LCP' | 'CLS' | 'INP' | 'FID';

export interface WebVitalSample {
  name: WebVitalMetricName;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  timestamp: string;
  route: string;
}

export type UxCategoryTaxonomy =
  | 'overview'
  | 'self_service'
  | 'workforce_hr'
  | 'attendance_leave'
  | 'payroll_finance'
  | 'governance_audit'
  | 'system_settings'
  | 'public_portal';

export type UxActorScenario =
  | 'guest'
  | 'authenticated_employee'
  | 'admin_scoped'
  | 'unauthorized_scope'
  | 'quota_limited';

export type UxFeatureFlagKey =
  | 'interview_intercept_enabled'
  | 'wizard_compact_stepper'
  | 'command_palette_fuzzy_v2'
  | 'csat_post_action_enabled';

export type FeatureFlagVariant = 'control' | 'variant_b';

export interface UxFeatureFlagConfig {
  key: UxFeatureFlagKey;
  enabled: boolean;
  variant: FeatureFlagVariant;
  hypothesis: string;
  updatedAt: string;
}

export interface TelemetryEventRecord {
  id: string;
  name: string;
  category:
    | 'navigation'
    | 'interaction'
    | 'form_funnel'
    | 'observation'
    | 'vital'
    | 'experiment'
    | 'assumption';
  route: string;
  timestamp: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface FunnelStepMetric {
  flowId: string;
  stepId: string;
  stepIndex: number;
  action: 'enter' | 'complete' | 'dropoff' | 'submit';
  durationMs?: number;
  reason?: string;
  timestamp: string;
}

export interface QualitativeFeedbackRecord {
  id: string;
  source: 'leave_abandon' | 'error_boundary' | 'route_error' | 'csat_survey' | 'interview_opt_in';
  category: string;
  narrative: string;
  rating?: number;
  route: string;
  stepId?: string;
  timestamp: string;
}

export interface AssumptionValidationRecord {
  assumptionId: string;
  expectedOutcome: string;
  observedOutcome: string;
  matched: boolean;
  route: string;
  timestamp: string;
}

export interface NavigationSitemapItem {
  path: string;
  labelId: string;
  labelAr: string;
  descriptionId: string;
  descriptionAr: string;
  taxonomy: UxCategoryTaxonomy;
  depth: 1 | 2 | 3;
  parentPath?: string;
  keywords: string[];
  recommended?: boolean;
}
