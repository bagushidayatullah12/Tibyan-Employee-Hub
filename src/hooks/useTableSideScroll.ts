import { useState, useRef, useCallback, useEffect } from 'react';
import type React from 'react';

export type SliderWheelEvent = WheelEvent | React.WheelEvent<HTMLDivElement>;

export interface ApplyHorizontalWheelScrollOptions {
  event: SliderWheelEvent;
  container: HTMLDivElement | null;
  secondaryContainer?: HTMLDivElement | null;
  stopScrollAnimation: () => void;
  lockSliderSync: () => void;
  scheduleUnlockSliderSync: () => void;
  syncScrollStateFromPosition: (currentScroll: number, maxScroll: number) => void;
}

/**
 * Converts vertical/horizontal wheel movement on a slider bar into horizontal
 * table scrolling without triggering passive-listener `preventDefault()` errors.
 */
export function applyHorizontalWheelScroll({
  event,
  container,
  secondaryContainer,
  stopScrollAnimation,
  lockSliderSync,
  scheduleUnlockSliderSync,
  syncScrollStateFromPosition,
}: ApplyHorizontalWheelScrollOptions): void {
  if (!container) return;
  const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
  if (maxScroll <= 0) return;

  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  if (delta === 0) return;

  // Guard cancelable so non-cancelable native events never emit Chrome console errors.
  if (event.cancelable) {
    event.preventDefault();
  }
  stopScrollAnimation();
  const nextScroll = Math.min(maxScroll, Math.max(0, container.scrollLeft + delta));
  lockSliderSync();
  container.scrollLeft = nextScroll;
  if (secondaryContainer) {
    secondaryContainer.scrollLeft = nextScroll;
  }
  syncScrollStateFromPosition(nextScroll, maxScroll);
  scheduleUnlockSliderSync();
}

/**
 * Attaches a non-passive native `wheel` listener directly to a DOM node via
 * callback ref because React delegates JSX `onWheel` passively at the root.
 */
export function useNonPassiveWheel<T extends HTMLElement>(
  onWheel?: (event: WheelEvent) => void
) {
  const onWheelRef = useRef(onWheel);
  onWheelRef.current = onWheel;
  const cleanupRef = useRef<(() => void) | null>(null);
  const isEnabled = Boolean(onWheel);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return useCallback(
    (node: T | null) => {
      cleanupRef.current?.();
      cleanupRef.current = null;

      if (!node || !isEnabled) return;

      const listener = (event: WheelEvent) => {
        onWheelRef.current?.(event);
      };

      node.addEventListener('wheel', listener, { passive: false });
      cleanupRef.current = () => {
        node.removeEventListener('wheel', listener);
      };
    },
    [isEnabled]
  );
}

export function useTableSideScroll() {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollAnimFrameRef = useRef<number | null>(null);
  const scrollSyncLockRef = useRef<'slider' | 'anim' | null>(null);

  const [scrollPercent, setScrollPercent] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const stopScrollAnimation = useCallback(() => {
    if (scrollAnimFrameRef.current !== null) {
      cancelAnimationFrame(scrollAnimFrameRef.current);
      scrollAnimFrameRef.current = null;
    }
    if (scrollSyncLockRef.current === 'anim') {
      scrollSyncLockRef.current = null;
    }
  }, []);

  const syncScrollStateFromPosition = useCallback((currentScroll: number, maxScroll: number) => {
    const rawPercent = maxScroll > 0 ? (currentScroll / maxScroll) * 100 : 0;
    const clampedPercent = Math.min(100, Math.max(0, Number(rawPercent.toFixed(1))));
    setScrollPercent(clampedPercent);
    setCanScrollLeft(currentScroll > 2);
    setCanScrollRight(maxScroll > 2 && currentScroll < maxScroll - 2);
  }, []);

  const updateMetrics = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    syncScrollStateFromPosition(el.scrollLeft, maxScroll);
  }, [syncScrollStateFromPosition]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let metricsRafId: number | null = null;
    const scheduleMetricsUpdate = () => {
      if (typeof requestAnimationFrame !== 'function') {
        updateMetrics();
        return;
      }
      if (metricsRafId !== null) {
        cancelAnimationFrame(metricsRafId);
      }
      metricsRafId = requestAnimationFrame(() => {
        metricsRafId = null;
        updateMetrics();
      });
    };

    scheduleMetricsUpdate();

    window.addEventListener('resize', scheduleMetricsUpdate);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMetricsUpdate) : null;
    ro?.observe(el);

    return () => {
      if (metricsRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(metricsRafId);
      }
      window.removeEventListener('resize', scheduleMetricsUpdate);
      ro?.disconnect();
      stopScrollAnimation();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, [updateMetrics, stopScrollAnimation]);

  const handleContainerScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;

    if (scrollSyncLockRef.current === 'slider' || scrollSyncLockRef.current === 'anim') {
      return;
    }

    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const currentEl = containerRef.current;
      if (!currentEl) return;
      const maxScroll = Math.max(0, currentEl.scrollWidth - currentEl.clientWidth);
      syncScrollStateFromPosition(currentEl.scrollLeft, maxScroll);
    });
  }, [syncScrollStateFromPosition]);

  const lockSliderSync = useCallback(() => {
    scrollSyncLockRef.current = 'slider';
  }, []);

  const scheduleUnlockSliderSync = useCallback(() => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      if (scrollSyncLockRef.current === 'slider') {
        scrollSyncLockRef.current = null;
      }
    });
  }, []);

  const handleSliderChange = useCallback(
    (val: number) => {
      const el = containerRef.current;
      if (!el) return;
      stopScrollAnimation();

      const clampedVal = Math.min(100, Math.max(0, Number(val.toFixed(1))));
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetScroll = (clampedVal / 100) * maxScroll;

      lockSliderSync();
      el.scrollLeft = targetScroll;

      setScrollPercent(clampedVal);
      setCanScrollLeft(targetScroll > 2);
      setCanScrollRight(maxScroll > 2 && targetScroll < maxScroll - 2);

      scheduleUnlockSliderSync();
    },
    [stopScrollAnimation, lockSliderSync, scheduleUnlockSliderSync]
  );

  const animateScrollTo = useCallback(
    (targetLeft: number, durationMs = 240) => {
      const el = containerRef.current;
      if (!el) return;
      stopScrollAnimation();

      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const clampedTarget = Math.min(maxScroll, Math.max(0, targetLeft));
      const startLeft = el.scrollLeft;
      const delta = clampedTarget - startLeft;

      if (Math.abs(delta) < 1 || maxScroll === 0 || typeof requestAnimationFrame === 'undefined') {
        el.scrollLeft = clampedTarget;
        syncScrollStateFromPosition(clampedTarget, maxScroll);
        return;
      }

      const startTime = performance.now();
      scrollSyncLockRef.current = 'anim';

      const stepFrame = (now: number) => {
        const currentEl = containerRef.current;
        if (!currentEl) {
          scrollSyncLockRef.current = null;
          scrollAnimFrameRef.current = null;
          return;
        }

        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        const nextLeft = startLeft + delta * eased;

        currentEl.scrollLeft = nextLeft;
        syncScrollStateFromPosition(nextLeft, maxScroll);

        if (progress < 1) {
          scrollAnimFrameRef.current = requestAnimationFrame(stepFrame);
        } else {
          currentEl.scrollLeft = clampedTarget;
          syncScrollStateFromPosition(clampedTarget, maxScroll);
          scrollSyncLockRef.current = null;
          scrollAnimFrameRef.current = null;
        }
      };

      scrollAnimFrameRef.current = requestAnimationFrame(stepFrame);
    },
    [stopScrollAnimation, syncScrollStateFromPosition]
  );

  const handleScrollLeft = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    animateScrollTo(el.scrollLeft - 300, 220);
  }, [animateScrollTo]);

  const handleScrollRight = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    animateScrollTo(el.scrollLeft + 300, 220);
  }, [animateScrollTo]);

  const handleScrollToStart = useCallback(() => {
    animateScrollTo(0, 280);
  }, [animateScrollTo]);

  const handleScrollToEnd = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    animateScrollTo(el.scrollWidth, 280);
  }, [animateScrollTo]);

  const handleSliderBarWheel = useCallback(
    (e: WheelEvent) => {
      applyHorizontalWheelScroll({
        event: e,
        container: containerRef.current,
        stopScrollAnimation,
        lockSliderSync,
        scheduleUnlockSliderSync,
        syncScrollStateFromPosition,
      });
    },
    [stopScrollAnimation, lockSliderSync, scheduleUnlockSliderSync, syncScrollStateFromPosition]
  );

  return {
    containerRef,
    scrollPercent,
    canScrollLeft,
    canScrollRight,
    handleContainerScroll,
    handleSliderChange,
    handleScrollLeft,
    handleScrollRight,
    handleScrollToStart,
    handleScrollToEnd,
    handleSliderBarWheel,
    updateMetrics,
  };
}
