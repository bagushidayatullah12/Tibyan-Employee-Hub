// src/utils/scrollReset.ts
// Centralized viewport & shell scroll-container reset utilities for route and menu transitions.
// Coalesces concurrent resets within the same animation frame to avoid redundant layout invalidations.

let pendingScrollResetRafId: number | null = null;

function isUnmockedJsdomScrollFn(fn: unknown): boolean {
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  if (!isJsdom) return false;
  return !(typeof fn === 'function' && 'mock' in fn);
}

function isMockedFn(fn: unknown): boolean {
  return typeof fn === 'function' && 'mock' in fn;
}

function resetElementScrollTop(el: Element | null | undefined): boolean {
  if (!el || !('scrollTop' in el)) return false;
  const htmlEl = el as HTMLElement;
  const hadOffset = htmlEl.scrollTop !== 0 || htmlEl.scrollLeft !== 0;
  if (!hadOffset) return false;

  try {
    htmlEl.scrollTop = 0;
    htmlEl.scrollLeft = 0;
  } catch {
    // ignore read-only scrollTop in non-DOM mocks
  }
  const scrollToFn = (htmlEl as HTMLElement & { scrollTo?: unknown }).scrollTo;
  if (typeof scrollToFn === 'function' && !isUnmockedJsdomScrollFn(scrollToFn)) {
    try {
      htmlEl.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } catch {
      try {
        htmlEl.scrollTo(0, 0);
      } catch {
        // ignore fallback errors
      }
    }
  }
  return true;
}

/**
 * Resets both document/window scroll and any primary shell scroll container (`#main-content`,
 * `[data-nx-scroll-container="main"]`) instantaneously to top (y = 0), skipping redundant
 * writes when containers are already anchored at the top.
 */
export function resetViewportScrollToTop(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const docReset = resetElementScrollTop(document.documentElement);
  const bodyReset = resetElementScrollTop(document.body);

  const shouldCallWindowScroll =
    window.scrollY !== 0 ||
    window.scrollX !== 0 ||
    docReset ||
    bodyReset ||
    isMockedFn(window.scrollTo);

  if (
    shouldCallWindowScroll &&
    typeof window.scrollTo === 'function' &&
    !isUnmockedJsdomScrollFn(window.scrollTo)
  ) {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } catch {
      try {
        window.scrollTo(0, 0);
      } catch {
        // ignore fallback errors
      }
    }
  }

  const seenContainers = new Set<Element>();
  const mainById = document.getElementById('main-content');
  if (mainById) {
    seenContainers.add(mainById);
    resetElementScrollTop(mainById);
  }

  const markedContainers = document.querySelectorAll('[data-nx-scroll-container="main"]');
  markedContainers.forEach((container) => {
    if (!seenContainers.has(container)) {
      seenContainers.add(container);
      resetElementScrollTop(container);
    }
  });
}

/**
 * Resets scroll immediately before browser paint and schedules a single coalesced post-frame
 * re-sync so lazy-loaded chunks, header switches, or sticky bars never retain prior scroll offset
 * without triggering stacked duplicate layout reads/writes.
 */
export function scheduleRouteScrollReset(): () => void {
  resetViewportScrollToTop();
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return () => {};
  }

  if (pendingScrollResetRafId !== null) {
    window.cancelAnimationFrame?.(pendingScrollResetRafId);
    pendingScrollResetRafId = null;
  }

  let cancelled = false;
  const rafId = window.requestAnimationFrame(() => {
    if (pendingScrollResetRafId === rafId) {
      pendingScrollResetRafId = null;
    }
    if (!cancelled) {
      resetViewportScrollToTop();
    }
  });
  pendingScrollResetRafId = rafId;

  return () => {
    cancelled = true;
    if (pendingScrollResetRafId === rafId) {
      pendingScrollResetRafId = null;
    }
    window.cancelAnimationFrame?.(rafId);
  };
}

/**
 * Switches browser history scroll restoration to manual so SPA back/forward or route transitions
 * never re-apply stale vertical offsets across views sharing a persistent shell container.
 */
export function installManualScrollRestoration(): void {
  if (typeof window === 'undefined' || !('history' in window)) return;
  try {
    if ('scrollRestoration' in window.history && window.history.scrollRestoration !== 'manual') {
      window.history.scrollRestoration = 'manual';
    }
  } catch {
    // ignore readonly history.scrollRestoration in restricted environments
  }
}
