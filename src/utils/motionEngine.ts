// [Prinsip: 41. High-Fidelity] - Mesin orkestrasi motion.dev & anime.js v4 berstandar Design System Nusuk (--nx-*).
// [Prinsip: 15. Contextual Inquiry] - Menghormati prefers-reduced-motion, mencegah forced reflow di flushPassiveEffects, dan menjaga LCP Frame-1.

import { animate, createTimeline, stagger, type JSAnimation, type Timeline } from 'animejs';

declare global {
  interface Window {
    __TIBYAN_FORCE_MOTION__?: boolean;
  }
}

export const NX_MOTION_SPRINGS = {
  snappyTap: { type: 'spring' as const, stiffness: 520, damping: 32, mass: 0.7 },
  gentleSpring: { type: 'spring' as const, stiffness: 340, damping: 30, mass: 0.85 },
  routeTransition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
};

export const NX_MOTION_VARIANTS = {
  pageStageVariants: {
    hidden: { opacity: 0.01, y: 10, scale: 0.996 },
    visible: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -4, scale: 0.998 },
  },
  fadeSlideUpVariants: {
    hidden: { opacity: 0.9, y: 8 },
    visible: { opacity: 1, y: 0 },
  },
  scalePopVariants: {
    hidden: { opacity: 0.92, scale: 0.96 },
    visible: { opacity: 1, scale: 1 },
  },
};

let initialAppPaintCompleted = false;

function isVitestOrNodeTestRuntime(): boolean {
  const mode = typeof import.meta !== 'undefined' ? import.meta.env?.MODE : undefined;
  const nodeEnv = typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined;
  return mode === 'test' || nodeEnv === 'test';
}

export function isForcedMotionRuntime(): boolean {
  return typeof window !== 'undefined' && window.__TIBYAN_FORCE_MOTION__ === true;
}

/** Menentukan apakah gerak animasi harus disederhanakan demi aksesibilitas atau kestabilan uji. */
export function shouldReduceMotion(): boolean {
  if (isForcedMotionRuntime()) {
    return false;
  }

  if (isVitestOrNodeTestRuntime()) {
    return true;
  }

  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-reduced-motion');
    if (attr === 'reduce') return true;
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Mengembalikan true hanya setelah frame cat pertama selesai (atau saat motion dipaksa dalam pengujian).
 * Mencegah komponen LCP (Hero h1, PageHeader, Shell) terblokir oleh opacity:0 atau measureHostInstance saat initial load.
 */
export function hasCompletedInitialAppPaint(): boolean {
  if (isForcedMotionRuntime()) {
    return true;
  }
  return initialAppPaintCompleted;
}

/** Menandai fase boot LCP telah tercat lewat double-rAF agar animasi navigasi selanjutnya aktif penuh. */
export function scheduleInitialAppPaintComplete(): () => void {
  if (initialAppPaintCompleted || typeof window === 'undefined' || shouldReduceMotion()) {
    return () => {};
  }

  if (typeof window.requestAnimationFrame !== 'function') {
    initialAppPaintCompleted = true;
    return () => {};
  }

  let raf1 = 0;
  let raf2 = 0;
  raf1 = window.requestAnimationFrame(() => {
    raf2 = window.requestAnimationFrame(() => {
      initialAppPaintCompleted = true;
    });
  });

  return () => {
    if (raf1) window.cancelAnimationFrame(raf1);
    if (raf2) window.cancelAnimationFrame(raf2);
  };
}

/** Reset internal untuk keperluan isolasi pengujian unit. */
export function resetMotionBootStateForTests(): void {
  initialAppPaintCompleted = false;
}

/** Menunda eksekusi anime.js ke requestAnimationFrame berikutnya untuk mencegah Forced Reflow di flushPassiveEffects. */
export function schedulePostLayoutFrame(task: () => (() => void) | void): () => void {
  if (shouldReduceMotion()) {
    return () => {};
  }

  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    const cleanup = task();
    return typeof cleanup === 'function' ? cleanup : () => {};
  }

  let activeCleanup: (() => void) | undefined;
  let cancelled = false;

  const rafId = window.requestAnimationFrame(() => {
    if (cancelled) return;
    const res = task();
    if (typeof res === 'function') {
      if (cancelled) {
        res();
      } else {
        activeCleanup = res;
      }
    }
  });

  return () => {
    cancelled = true;
    window.cancelAnimationFrame(rafId);
    activeCleanup?.();
  };
}

export interface StaggerCascadeOptions {
  staggerMs?: number;
  duration?: number;
  translateY?: number;
  maxTargets?: number;
}

/**
 * Menjalankan transisi masuk halaman murni pada GPU Compositor Thread (Web Animations API
 * untuk opacity + translate3d) tanpa remount DOM, tanpa forced reflow, dan tanpa antrean stutter
 * saat pengguna berpindah menu dengan cepat.
 */
export function runGpuRouteStageTransition(el: HTMLElement | null): () => void {
  if (!el || shouldReduceMotion() || !hasCompletedInitialAppPaint()) {
    return () => {};
  }

  if (typeof el.animate === 'function') {
    try {
      const anim = el.animate(
        [
          { opacity: 0.01, transform: 'translate3d(0, 10px, 0) scale(0.996)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        {
          duration: 240,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
        }
      );

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        try {
          anim.cancel();
        } catch {
          // ignore animation cancel errors on detached nodes
        }
      };

      if (anim.finished && typeof anim.finished.then === 'function') {
        void anim.finished.then(
          () => {
            if (!cleaned) {
              try {
                anim.cancel();
              } catch {
                // ignore
              }
            }
          },
          () => {}
        );
      }

      return cleanup;
    } catch {
      // Fall through to CSS compositor keyframe fallback below
    }
  }

  el.classList.remove('nx-route-stage-enter');
  // Toggle CSS keyframe cleanly without synchronous forced reflow on fallback path
  const rafId =
    typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
      ? window.requestAnimationFrame(() => {
          if (el.isConnected) {
            el.classList.add('nx-route-stage-enter');
          }
        })
      : 0;

  return () => {
    if (rafId && typeof window !== 'undefined') {
      window.cancelAnimationFrame?.(rafId);
    }
    el.classList.remove('nx-route-stage-enter');
  };
}

/** Menjalankan efek kaskade berurutan dengan anime.js pada daftar kartu/baris/item navigasi. */
export function runAnimeStaggerCascade(
  container: HTMLElement | null,
  selector = '[data-nx-motion-item]',
  options: StaggerCascadeOptions = {}
): () => void {
  if (!container || shouldReduceMotion()) {
    return () => {};
  }

  const {
    staggerMs = 28,
    duration = 280,
    translateY = 8,
    maxTargets = 24,
  } = options;

  try {
    const targets = Array.from(container.querySelectorAll<HTMLElement>(selector)).slice(0, maxTargets);
    if (targets.length === 0) {
      return () => {};
    }

    const anim: JSAnimation = animate(targets, {
      opacity: [0.85, 1],
      translateY: [translateY, 0],
      delay: stagger(staggerMs),
      duration,
      ease: 'outQuart',
    });

    return () => {
      anim.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Menggambar garis busur SVG dan medallion ujung emas secara progresif pada ProgressArc tanpa forced layout read. */
export function runAnimeSvgArcDraw(
  pathEl: SVGPathElement | null,
  tipEl: SVGCircleElement | null,
  progressOffset: number,
  fromOffset?: number,
  knownTotalLength?: number
): () => void {
  if (!pathEl || shouldReduceMotion()) {
    return () => {};
  }

  try {
    const totalLength =
      (knownTotalLength && Number.isFinite(knownTotalLength) ? knownTotalLength : 0) ||
      Number(pathEl.getAttribute('stroke-dasharray')) ||
      progressOffset;
    const startOffset = Number.isFinite(fromOffset) ? Number(fromOffset) : totalLength;

    const tl: Timeline = createTimeline({
      defaults: { ease: 'outQuart' },
    });

    tl.add(pathEl, {
      strokeDashoffset: [startOffset, progressOffset],
      duration: 460,
      ease: 'outQuart',
    });

    if (tipEl) {
      tl.add(
        tipEl,
        {
          scale: [0.82, 1],
          opacity: [0.75, 1],
          duration: 240,
          ease: 'outBack(1.4)',
        },
        '-=200'
      );
    }

    return () => {
      tl.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Orkestrasi masuk logo badge dan tipografi merek pada layar muat autentikasi. */
export function runAnimeLoadingCrestTimeline(container: HTMLElement | null): () => void {
  if (!container || shouldReduceMotion()) {
    return () => {};
  }

  try {
    const badge = container.querySelector<HTMLElement>('.nx-loading-logo-pulse');
    const brandTitle = container.querySelector<HTMLElement>('[data-testid="loading-brand-title"]');
    if (!badge && !brandTitle) {
      return () => {};
    }

    const tl: Timeline = createTimeline({
      defaults: { ease: 'outQuart' },
    });

    if (badge) {
      tl.add(badge, {
        scale: [0.92, 1],
        duration: 240,
      });
    }

    if (brandTitle) {
      tl.add(
        brandTitle,
        {
          translateY: [5, 0],
          opacity: [0.6, 1],
          duration: 220,
        },
        badge ? '-=140' : 0
      );
    }

    return () => {
      tl.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Umpan balik pantulan taktil halus saat tombol interaktif dilepas. */
export function runAnimeButtonRelease(buttonEl: HTMLElement | null): () => void {
  if (!buttonEl || shouldReduceMotion()) {
    return () => {};
  }

  try {
    const anim: JSAnimation = animate(buttonEl, {
      scale: [0.98, 1],
      duration: 180,
      ease: 'outBack(1.4)',
    });

    return () => {
      anim.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Animasi masuk dialog/sheet dan ikon status tanpa menimpa transform pemusatan dialog desktop. */
export function runAnimeModalEntrance(
  dialogEl: HTMLElement | null,
  iconEl?: HTMLElement | null
): () => void {
  if (!dialogEl || shouldReduceMotion()) {
    return () => {};
  }

  try {
    const tl: Timeline = createTimeline({
      defaults: { ease: 'outQuart' },
    });

    tl.add(dialogEl, {
      opacity: [0.85, 1],
      duration: 200,
    });

    const targetInner = iconEl ?? dialogEl.querySelector<HTMLElement>('[data-nx-modal-icon], form');
    if (targetInner) {
      tl.add(
        targetInner,
        {
          scale: [0.96, 1],
          translateY: [6, 0],
          opacity: [0.8, 1],
          duration: 220,
          ease: 'outBack(1.4)',
        },
        '-=120'
      );
    }

    return () => {
      tl.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Transisi halus saat panel tab aktif ditampilkan. */
export function runAnimeTabReveal(panelEl: HTMLElement | null): () => void {
  if (!panelEl || shouldReduceMotion()) {
    return () => {};
  }

  try {
    const anim: JSAnimation = animate(panelEl, {
      opacity: [0.82, 1],
      translateY: [5, 0],
      duration: 200,
      ease: 'outQuart',
    });

    return () => {
      anim.cancel();
    };
  } catch {
    return () => {};
  }
}

/** Interpolasi angka metrik secara halus dan sinkron pada elemen nx-tabular. */
export function runAnimeNumberTween(
  el: HTMLElement | null,
  toValue: number,
  formatter: (val: number) => string,
  fromValue = 0,
  duration = 420
): () => void {
  if (!el) {
    return () => {};
  }

  const safeTo = Number.isFinite(toValue) ? toValue : 0;
  const safeFrom = Number.isFinite(fromValue) ? fromValue : 0;

  if (shouldReduceMotion() || safeFrom === safeTo) {
    el.textContent = formatter(safeTo);
    return () => {};
  }

  try {
    const tweenState = { value: safeFrom };
    const anim: JSAnimation = animate(tweenState, {
      value: safeTo,
      duration,
      ease: 'outCubic',
      onUpdate: () => {
        if (el.isConnected) {
          el.textContent = formatter(tweenState.value);
        }
      },
      onComplete: () => {
        if (el.isConnected) {
          el.textContent = formatter(safeTo);
        }
      },
    });

    return () => {
      anim.cancel();
    };
  } catch {
    el.textContent = formatter(safeTo);
    return () => {};
  }
}
