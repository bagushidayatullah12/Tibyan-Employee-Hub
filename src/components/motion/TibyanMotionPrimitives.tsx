// [Prinsip: 41. High-Fidelity] - Primitif gerak React berbasis motion.dev (motion/react), Web Animations API GPU, dan anime.js untuk transisi & kaskade antarmuka.

import React, { useEffect, useLayoutEffect, useRef, type DependencyList, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { cn } from '@/utils/cn';
import { scheduleRouteScrollReset } from '@/utils/scrollReset';
import {
  hasCompletedInitialAppPaint,
  NX_MOTION_SPRINGS,
  runAnimeNumberTween,
  runAnimeStaggerCascade,
  runGpuRouteStageTransition,
  scheduleInitialAppPaintComplete,
  schedulePostLayoutFrame,
  shouldReduceMotion,
  type StaggerCascadeOptions,
} from '@/utils/motionEngine';

/** Provider motion global aplikasi yang menyinkronkan pegas standar & kebijakan reduced-motion. */
export function TibyanMotionProvider({ children }: { children: ReactNode }) {
  const reduce = shouldReduceMotion();

  useEffect(() => {
    return scheduleInitialAppPaintComplete();
  }, []);

  return (
    <MotionConfig
      reducedMotion={reduce ? 'always' : 'user'}
      transition={NX_MOTION_SPRINGS.gentleSpring}
    >
      {children}
    </MotionConfig>
  );
}

export interface AnimatedRouteStageProps {
  routeKey: string;
  children: ReactNode;
  className?: string;
}

/**
 * Panggung transisi rute/halaman tanpa remount DOM dan 100% GPU-composited:
 * - Frame awal (LCP boot): langsung render visible (opacity: 1) tanpa blocking atau measureHostInstance.
 * - Perpindahan menu berikutnya: sebelum paint browser, posisi scroll direset sekali secara sinkron dan
 *   animasi GPU-composited tunggal (opacity + translate3d) berjalan mulus di compositor thread (60-120fps)
 *   tanpa bentrok kaskade kartu ganda.
 */
export function AnimatedRouteStage({
  routeKey,
  children,
  className,
}: AnimatedRouteStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const prevRouteKeyRef = useRef<string | null>(null);
  const reduce = shouldReduceMotion();

  useLayoutEffect(() => {
    const isRouteSwitch = prevRouteKeyRef.current !== null && prevRouteKeyRef.current !== routeKey;
    prevRouteKeyRef.current = routeKey;

    const cancelScroll = scheduleRouteScrollReset();
    if (!isRouteSwitch || reduce || !hasCompletedInitialAppPaint()) {
      return cancelScroll;
    }

    const cancelGpuTransition = runGpuRouteStageTransition(stageRef.current);
    return () => {
      cancelScroll();
      cancelGpuTransition();
    };
  }, [routeKey, reduce]);

  return (
    <div
      ref={stageRef}
      data-testid="nx-animated-route-stage"
      data-motion-engine="motion-dev-animejs"
      data-route-key={routeKey}
      className={cn('w-full nx-route-stage', className)}
    >
      {children}
    </div>
  );
}

/**
 * Hook React untuk menjalankan efek kaskade anime.js pada elemen anak secara batched di requestAnimationFrame,
 * tanpa memicu forced reflow selama initial boot atau flushPassiveEffects.
 */
export function useAnimeStagger<T extends HTMLElement>(
  deps: DependencyList,
  selector = '[data-nx-motion-item]',
  options?: StaggerCascadeOptions
): React.RefObject<T | null> {
  const containerRef = useRef<T | null>(null);
  const staggerMs = options?.staggerMs;
  const duration = options?.duration;
  const translateY = options?.translateY;
  const maxTargets = options?.maxTargets;
  const depsKey = deps
    .map((dep) => {
      if (dep === null || dep === undefined) return String(dep);
      if (typeof dep === 'object') {
        try {
          return JSON.stringify(dep);
        } catch {
          return Object.prototype.toString.call(dep);
        }
      }
      return String(dep);
    })
    .join('::');

  useEffect(() => {
    if (!hasCompletedInitialAppPaint()) return;
    return schedulePostLayoutFrame(() =>
      runAnimeStaggerCascade(containerRef.current, selector, {
        staggerMs,
        duration,
        translateY,
        maxTargets,
      })
    );
  }, [depsKey, selector, staggerMs, duration, translateY, maxTargets]);

  return containerRef;
}

export interface AnimatedNumberProps {
  value: number;
  formatter?: (val: number) => string;
  duration?: number;
  className?: string;
}

/** Komponen angka tabular dengan interpolasi halus anime.js saat nilai berubah. */
export function AnimatedNumber({
  value,
  formatter = (val) => String(Math.round(val)),
  duration = 420,
  className,
}: AnimatedNumberProps) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const prevValueRef = useRef<number>(value);

  useEffect(() => {
    const previous = prevValueRef.current;
    prevValueRef.current = value;
    if (previous === value) return;
    return schedulePostLayoutFrame(() =>
      runAnimeNumberTween(spanRef.current, value, formatter, previous, duration)
    );
  }, [value, formatter, duration]);

  return (
    <span ref={spanRef} className={cn('nx-tabular', className)}>
      {formatter(value)}
    </span>
  );
}
