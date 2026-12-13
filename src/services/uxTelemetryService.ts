// [Prinsip: 11. User Research] - Wrapper modul analitik terpusat bebas PII untuk mengevaluasi pola penggunaan fitur secara etis.
// [Prinsip: 25. Problem Statement] - Cakupan layanan ini dibatasi khusus untuk telemetri UX, CWV, observasi DOM, metrik kuantitatif/kualitatif, dan validasi asumsi.

import type {
  AssumptionValidationRecord,
  FunnelStepMetric,
  QualitativeFeedbackRecord,
  TelemetryEventRecord,
  WebVitalMetricName,
  WebVitalSample,
} from '../types/ux';

const TELEMETRY_RING_LIMIT = 150;
const QUALITATIVE_STORAGE_KEY = 'tibyan_ux_qualitative_feedback';
const TELEMETRY_EVENTS_KEY = 'tibyan_ux_telemetry_buffer';
const SENSITIVE_KEY_PATTERN = /(nik|nip|phone|telepon|email|password|token|secret|salary|gaji|address|alamat)/i;

function nowIso(): string {
  return new Date().toISOString();
}

function getCurrentRoute(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname || '/';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// [Prinsip: 11. User Research] - Sanitasi otomatis metadata agar data sensitif pegawai (PII) tidak pernah masuk ke telemetri.
export function sanitizeTelemetryMetadata(
  raw?: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> | undefined {
  if (!raw) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue;
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
      continue;
    }
    if (typeof v === 'string') {
      clean[k] = v.slice(0, 120);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function rateWebVital(name: WebVitalMetricName, value: number): WebVitalSample['rating'] {
  if (name === 'LCP') return value <= 2500 ? 'good' : value <= 4000 ? 'needs-improvement' : 'poor';
  if (name === 'CLS') return value <= 0.05 ? 'good' : value <= 0.1 ? 'needs-improvement' : 'poor';
  if (name === 'INP') return value <= 150 ? 'good' : value <= 500 ? 'needs-improvement' : 'poor';
  return value <= 100 ? 'good' : value <= 300 ? 'needs-improvement' : 'poor';
}

interface TelemetryState {
  events: TelemetryEventRecord[];
  vitals: WebVitalSample[];
  funnels: FunnelStepMetric[];
  qualitative: QualitativeFeedbackRecord[];
  assumptions: AssumptionValidationRecord[];
  activeTaskStarts: Record<string, number>;
  scrollMilestonesHit: Set<string>;
}

const state: TelemetryState = {
  events: [],
  vitals: [],
  funnels: [],
  qualitative: loadQualitativeFromStorage(),
  assumptions: [],
  activeTaskStarts: {},
  scrollMilestonesHit: new Set(),
};

function loadQualitativeFromStorage(): QualitativeFeedbackRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUALITATIVE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch {
    return [];
  }
}

function persistRingBuffer(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(TELEMETRY_EVENTS_KEY, JSON.stringify(state.events.slice(-60)));
  } catch {
    // Abaikan kuota penuh
  }
}

function pushEvent(
  name: string,
  category: TelemetryEventRecord['category'],
  metadata?: Record<string, string | number | boolean | undefined>
): TelemetryEventRecord {
  const record: TelemetryEventRecord = {
    id: makeId('evt'),
    name,
    category,
    route: getCurrentRoute(),
    timestamp: nowIso(),
    metadata: sanitizeTelemetryMetadata(metadata),
  };
  state.events = [...state.events.slice(-(TELEMETRY_RING_LIMIT - 1)), record];
  persistRingBuffer();
  return record;
}

// [Prinsip: 01. User Experience] - Instrumentasi Core Web Vitals (LCP, CLS < 0.05, INP < 150ms) untuk memantau stabilitas dan responsivitas UI.
export function recordWebVital(name: WebVitalMetricName, value: number): WebVitalSample {
  const normalizedValue = name === 'CLS' ? Number(value.toFixed(4)) : Math.round(value);
  const sample: WebVitalSample = {
    name,
    value: normalizedValue,
    rating: rateWebVital(name, normalizedValue),
    timestamp: nowIso(),
    route: getCurrentRoute(),
  };
  state.vitals = [...state.vitals.slice(-49), sample];
  pushEvent(`cwv_${name.toLowerCase()}`, 'vital', {
    metric: name,
    value: normalizedValue,
    rating: sample.rating,
  });
  return sample;
}

export function observeCoreWebVitals(): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const observers: PerformanceObserver[] = [];
  let clsTotal = 0;

  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last && typeof last.startTime === 'number') {
        recordWebVital('LCP', last.startTime);
      }
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(lcpObs);
  } catch {
    // Browser/jsdom tidak mendukung entryType LCP
  }

  try {
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
        if (!shift.hadRecentInput && typeof shift.value === 'number') {
          clsTotal += shift.value;
          recordWebVital('CLS', clsTotal);
        }
      }
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
    observers.push(clsObs);
  } catch {
    // Abaikan jika browser tidak mendukung layout-shift
  }

  try {
    const fidObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const evt = entry as PerformanceEntry & {
          processingStart?: number;
          duration?: number;
        };
        if (typeof evt.processingStart === 'number') {
          recordWebVital('FID', Math.max(0, evt.processingStart - evt.startTime));
        } else if (typeof evt.duration === 'number') {
          recordWebVital('INP', evt.duration);
        }
      }
    });
    fidObs.observe({ type: 'first-input', buffered: true });
    observers.push(fidObs);
  } catch {
    // Abaikan jika browser tidak mendukung first-input
  }

  return () => {
    observers.forEach((o) => {
      try {
        o.disconnect();
      } catch {
        // Ignore
      }
    });
  };
}

// [Prinsip: 14. Observation] - Pemantau interaksi DOM untuk merekam rage click, dead click, dan kedalaman gulir (scroll depth) secara anonim.
export function startDomObservation(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const recentClicks: Array<{ time: number; x: number; y: number; sig: string }> = [];

  const isInteractiveTarget = (el: HTMLElement | null): boolean => {
    if (!el) return false;
    const interactive = el.closest(
      'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[role="option"],[role="combobox"],[role="menuitem"],[tabindex]'
    );
    return Boolean(interactive);
  };

  const buildElementSignature = (el: HTMLElement): string => {
    const testId = el.getAttribute('data-testid');
    if (testId) return `${el.tagName.toLowerCase()}[data-testid=${testId}]`;
    const role = el.getAttribute('role');
    return role ? `${el.tagName.toLowerCase()}[role=${role}]` : el.tagName.toLowerCase();
  };

  const handleClick = (e: MouseEvent) => {
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (!target) return;

    const now = Date.now();
    const x = e.clientX || 0;
    const y = e.clientY || 0;
    const sig = buildElementSignature(target);

    // Deteksi dead click: klik berulang atau tunggal pada elemen statis non-interaktif yang bukan area teks biasa
    const interactive = isInteractiveTarget(target);
    if (!interactive && target.getAttribute('data-ux-decorative') !== 'true') {
      const hasClickableStyle = window.getComputedStyle(target).cursor === 'pointer';
      if (hasClickableStyle) {
        pushEvent('dead_click', 'observation', { target: sig });
      }
    }

    // Deteksi rage click: >= 3 klik cepat dalam 750ms dalam radius 40px
    const windowCutoff = now - 750;
    while (recentClicks.length > 0 && recentClicks[0].time < windowCutoff) {
      recentClicks.shift();
    }
    const nearby = recentClicks.filter(
      (c) => Math.abs(c.x - x) <= 40 && Math.abs(c.y - y) <= 40
    );
    recentClicks.push({ time: now, x, y, sig });

    if (nearby.length >= 2) {
      pushEvent('rage_click', 'observation', {
        target: sig,
        burstCount: nearby.length + 1,
      });
      recentClicks.length = 0;
    }
  };

  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  const handleScroll = (e: Event) => {
    if (scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = null;
      const el =
        e.target instanceof HTMLElement && e.target.scrollHeight > e.target.clientHeight
          ? e.target
          : document.documentElement;
      const scrollable = Math.max(1, el.scrollHeight - el.clientHeight);
      const current = el === document.documentElement ? window.scrollY || el.scrollTop : el.scrollTop;
      const pct = Math.min(100, Math.round((current / scrollable) * 100));
      const thresholds = [25, 50, 75, 100];
      const route = getCurrentRoute();

      thresholds.forEach((mark) => {
        const key = `${route}:${mark}`;
        if (pct >= mark && !state.scrollMilestonesHit.has(key)) {
          state.scrollMilestonesHit.add(key);
          pushEvent('scroll_depth', 'observation', { depthPercent: mark });
        }
      });
    }, 200);
  };

  document.addEventListener('click', handleClick, { passive: true, capture: true });
  window.addEventListener('scroll', handleScroll, { passive: true, capture: true });

  return () => {
    document.removeEventListener('click', handleClick, { capture: true });
    window.removeEventListener('scroll', handleScroll, { capture: true });
    if (scrollTimer) clearTimeout(scrollTimer);
  };
}

// [Prinsip: 17. Quantitative Research] - Instrumentasi waktu penyelesaian tugas, konversi formulir, dan rasio drop-off per langkah.
export function startTaskTimer(flowId: string): void {
  state.activeTaskStarts[flowId] = Date.now();
  pushEvent('funnel_start', 'form_funnel', { flowId });
}

export function recordFunnelStep(flowId: string, stepId: string, stepIndex: number): void {
  const metric: FunnelStepMetric = {
    flowId,
    stepId,
    stepIndex,
    action: 'enter',
    timestamp: nowIso(),
  };
  state.funnels = [...state.funnels.slice(-99), metric];
  pushEvent('funnel_step', 'form_funnel', { flowId, stepId, stepIndex });
}

export function completeTaskTimer(flowId: string, finalStepId = 'submit'): number {
  const startedAt = state.activeTaskStarts[flowId];
  const durationMs = startedAt ? Math.max(1, Date.now() - startedAt) : 0;
  delete state.activeTaskStarts[flowId];

  const metric: FunnelStepMetric = {
    flowId,
    stepId: finalStepId,
    stepIndex: -1,
    action: 'submit',
    durationMs,
    timestamp: nowIso(),
  };
  state.funnels = [...state.funnels.slice(-99), metric];
  pushEvent('task_completed', 'form_funnel', { flowId, durationMs });
  return durationMs;
}

export function recordFunnelDropOff(
  flowId: string,
  stepId: string,
  stepIndex: number,
  reason?: string
): void {
  const startedAt = state.activeTaskStarts[flowId];
  const durationMs = startedAt ? Math.max(0, Date.now() - startedAt) : 0;
  delete state.activeTaskStarts[flowId];

  const metric: FunnelStepMetric = {
    flowId,
    stepId,
    stepIndex,
    action: 'dropoff',
    durationMs,
    reason,
    timestamp: nowIso(),
  };
  state.funnels = [...state.funnels.slice(-99), metric];
  pushEvent('funnel_dropoff', 'form_funnel', {
    flowId,
    stepId,
    stepIndex,
    durationMs,
    hasReason: Boolean(reason?.trim()),
  });
}

// [Prinsip: 16. Qualitative Research] - Pengumpul masukan naratif terbuka saat pembatalan alur, galat sistem, atau survei CSAT.
export function recordQualitativeFeedback(
  input: Omit<QualitativeFeedbackRecord, 'id' | 'timestamp' | 'route'> & { route?: string }
): QualitativeFeedbackRecord {
  const record: QualitativeFeedbackRecord = {
    id: makeId('qual'),
    source: input.source,
    category: input.category,
    narrative: input.narrative.trim().slice(0, 600),
    rating: input.rating,
    route: input.route || getCurrentRoute(),
    stepId: input.stepId,
    timestamp: nowIso(),
  };

  state.qualitative = [...state.qualitative.slice(-39), record];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUALITATIVE_STORAGE_KEY, JSON.stringify(state.qualitative));
    } catch {
      // Abaikan kuota penuh
    }
  }

  pushEvent('qualitative_feedback_submitted', 'interaction', {
    source: record.source,
    category: record.category,
    hasRating: record.rating !== undefined,
  });

  return record;
}

// [Prinsip: 28. Assumption] - Logging khusus untuk memvalidasi apakah asumsi perilaku dan alur fitur benar-benar terbukti.
export function validateUxAssumption(
  assumptionId: string,
  expectedOutcome: string,
  observedOutcome: string,
  matched: boolean
): AssumptionValidationRecord {
  const entry: AssumptionValidationRecord = {
    assumptionId,
    expectedOutcome,
    observedOutcome,
    matched,
    route: getCurrentRoute(),
    timestamp: nowIso(),
  };
  state.assumptions = [...state.assumptions.slice(-49), entry];
  pushEvent('assumption_validation', 'assumption', {
    assumptionId,
    matched,
  });
  return entry;
}

export const uxTelemetryService = {
  trackEvent(
    name: string,
    category: TelemetryEventRecord['category'] = 'interaction',
    metadata?: Record<string, string | number | boolean | undefined>
  ) {
    return pushEvent(name, category, metadata);
  },
  recordWebVital,
  observeCoreWebVitals,
  startDomObservation,
  startTaskTimer,
  recordFunnelStep,
  completeTaskTimer,
  recordFunnelDropOff,
  recordQualitativeFeedback,
  validateUxAssumption,
  getSnapshot() {
    return {
      events: [...state.events],
      vitals: [...state.vitals],
      funnels: [...state.funnels],
      qualitative: [...state.qualitative],
      assumptions: [...state.assumptions],
    };
  },
  getFunnelConversionSummary(flowId: string) {
    const relevant = state.funnels.filter((f) => f.flowId === flowId);
    const starts = state.events.filter(
      (e) => e.name === 'funnel_start' && e.metadata?.flowId === flowId
    ).length;
    const completes = relevant.filter((f) => f.action === 'submit').length;
    const dropOffs = relevant.filter((f) => f.action === 'dropoff').length;
    return {
      flowId,
      starts,
      completes,
      dropOffs,
      conversionRate: starts > 0 ? Number(((completes / starts) * 100).toFixed(1)) : 0,
    };
  },
  clearAll() {
    state.events = [];
    state.vitals = [];
    state.funnels = [];
    state.qualitative = [];
    state.assumptions = [];
    state.activeTaskStarts = {};
    state.scrollMilestonesHit.clear();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(QUALITATIVE_STORAGE_KEY);
        window.sessionStorage.removeItem(TELEMETRY_EVENTS_KEY);
      } catch {
        // Ignore
      }
    }
  },
};
