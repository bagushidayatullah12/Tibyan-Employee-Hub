import { useState, useRef, useCallback, useEffect } from 'react';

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
    updateMetrics();
    const el = containerRef.current;
    if (!el) return;

    const handleResize = () => {
      updateMetrics();
    };

    window.addEventListener('resize', handleResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(el);

    return () => {
      window.removeEventListener('resize', handleResize);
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

  const handleSliderChange = useCallback(
    (val: number) => {
      const el = containerRef.current;
      if (!el) return;
      stopScrollAnimation();

      const clampedVal = Math.min(100, Math.max(0, Number(val.toFixed(1))));
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetScroll = (clampedVal / 100) * maxScroll;

      scrollSyncLockRef.current = 'slider';
      el.scrollLeft = targetScroll;

      setScrollPercent(clampedVal);
      setCanScrollLeft(targetScroll > 2);
      setCanScrollRight(maxScroll > 2 && targetScroll < maxScroll - 2);

      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        if (scrollSyncLockRef.current === 'slider') {
          scrollSyncLockRef.current = null;
        }
      });
    },
    [stopScrollAnimation]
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
    (e: React.WheelEvent<HTMLDivElement>) => {
      const el = containerRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      if (maxScroll <= 0) return;

      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;

      e.preventDefault();
      stopScrollAnimation();
      const nextScroll = Math.min(maxScroll, Math.max(0, el.scrollLeft + delta));
      scrollSyncLockRef.current = 'slider';
      el.scrollLeft = nextScroll;
      syncScrollStateFromPosition(nextScroll, maxScroll);
      requestAnimationFrame(() => {
        if (scrollSyncLockRef.current === 'slider') {
          scrollSyncLockRef.current = null;
        }
      });
    },
    [stopScrollAnimation, syncScrollStateFromPosition]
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
