// Global soft-keyboard (IME), visualViewport, and form keyboard-shortcut manager
// across Android APK WebView, mobile PWA browsers, and desktop viewports.

export interface NativeKeyboardEventDetail {
  isOpen?: boolean;
  heightDp?: number;
  resizedByNative?: boolean;
}

const KEYBOARD_OPEN_CLASS = 'nx-keyboard-open';
const VIEWPORT_SHRINK_THRESHOLD_PX = 110;
const BLUR_CLOSE_DEBOUNCE_MS = 120;
const IME_SETTLE_DELAY_MS = 240;

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'file',
  'range',
  'color',
  'button',
  'submit',
  'reset',
  'hidden',
  'image',
]);

export function isTextEditableControl(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) {
    return !target.disabled && !target.readOnly;
  }
  if (target instanceof HTMLSelectElement) {
    return !target.disabled;
  }
  if (target instanceof HTMLInputElement) {
    const type = (target.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type) && !target.disabled && !target.readOnly;
  }
  if (target.isContentEditable || target.getAttribute('contenteditable') === 'true') {
    return true;
  }
  return false;
}

function isLikelyMobileTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = window.innerWidth > 0 && window.innerWidth < 768;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return narrow && (coarsePointer || hasTouch);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getEffectiveViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  const inner = window.innerHeight || 0;
  const vvHeight = window.visualViewport?.height;
  if (typeof vvHeight === 'number' && vvHeight > 0 && inner > 0) {
    return Math.min(inner, vvHeight);
  }
  return inner || vvHeight || 0;
}

export function ensureFocusedControlVisible(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined' || !el.isConnected) return;
  if (typeof el.getBoundingClientRect !== 'function') return;

  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  const vv = window.visualViewport;
  const vvTop = vv?.offsetTop ?? 0;
  const visibleHeight = getEffectiveViewportHeight();
  if (visibleHeight <= 0) return;

  const dialog = el.closest('[role="dialog"]');
  let topClearance = 64;
  let bottomClearance = 24;

  if (dialog) {
    const header = dialog.querySelector('[class*="border-b"]');
    if (header instanceof HTMLElement) {
      const hRect = header.getBoundingClientRect();
      if (hRect.height > 0 && hRect.height < 180) {
        topClearance = Math.max(topClearance, Math.round(hRect.bottom - vvTop) + 12);
      }
    }
    const footer = dialog.querySelector('form > div[class*="border-t"], div[class*="border-t"].shrink-0');
    if (footer instanceof HTMLElement && footer !== el && !footer.contains(el)) {
      const fRect = footer.getBoundingClientRect();
      if (fRect.height > 0 && fRect.height < 140) {
        bottomClearance = Math.max(bottomClearance, Math.round(fRect.height) + 16);
      }
    }
  } else if (isLikelyMobileTouchViewport()) {
    bottomClearance = 40;
  }

  const safeTop = vvTop + topClearance;
  const safeBottom = vvTop + visibleHeight - bottomClearance;

  if (rect.top < safeTop || rect.bottom > safeBottom) {
    try {
      el.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    } catch {
      try {
        el.scrollIntoView(false);
      } catch {
        // Ignore in non-DOM test environments
      }
    }
  }
}

export function submitParentFormSafely(form: HTMLFormElement | null): boolean {
  if (!form) return false;
  if (typeof form.requestSubmit === 'function') {
    const submitter = form.querySelector<HTMLElement>(
      'button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled])'
    );
    if (submitter && form.contains(submitter)) {
      form.requestSubmit(submitter);
    } else {
      form.requestSubmit();
    }
    return true;
  }

  const submitBtn = form.querySelector<HTMLButtonElement>(
    'button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled])'
  );
  if (submitBtn) {
    submitBtn.click();
    return true;
  }

  return form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

export function resetKeyboardViewportCssState(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove(KEYBOARD_OPEN_CLASS);
  root.style.setProperty('--nx-keyboard-inset', '0px');
  root.style.removeProperty('--nx-viewport-height');
}

export function installGlobalKeyboardViewportManager(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;
  let baselineHeight = window.innerHeight || 0;
  let lastInnerWidth = window.innerWidth || 0;
  let activeEditable: HTMLElement | null = null;
  let nativeImeOpen = false;
  let closeTimer: number | null = null;
  let settleTimer: number | null = null;

  const clearTimers = () => {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const syncViewportMetrics = () => {
    const innerH = window.innerHeight || 0;
    const innerW = window.innerWidth || 0;
    const vv = window.visualViewport;
    const vvH = vv?.height ?? innerH;
    const vvOffsetTop = vv?.offsetTop ?? 0;

    // Reset baseline when orientation/width changes and keyboard is not active
    if (Math.abs(innerW - lastInnerWidth) > 24 && !activeEditable && !nativeImeOpen) {
      baselineHeight = Math.max(innerH, vvH);
      lastInnerWidth = innerW;
    } else if (!activeEditable && !nativeImeOpen && innerH > baselineHeight) {
      baselineHeight = innerH;
    }

    const visualOverlapPx = Math.max(0, Math.round(innerH - vvH - vvOffsetTop));
    const shrinkFromBaselinePx =
      baselineHeight > 0 ? Math.max(0, Math.round(baselineHeight - vvH)) : 0;

    const effectiveHeight = Math.max(240, Math.round(getEffectiveViewportHeight() || innerH));
    root.style.setProperty('--nx-keyboard-inset', `${visualOverlapPx}px`);
    root.style.setProperty('--nx-viewport-height', `${effectiveHeight}px`);

    const editableFocused = isTextEditableControl(document.activeElement);
    const visualKeyboardDetected =
      nativeImeOpen ||
      visualOverlapPx >= VIEWPORT_SHRINK_THRESHOLD_PX ||
      (editableFocused && shrinkFromBaselinePx >= VIEWPORT_SHRINK_THRESHOLD_PX);

    const shouldMarkOpen =
      visualKeyboardDetected || (editableFocused && isLikelyMobileTouchViewport());

    if (shouldMarkOpen) {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
      root.classList.add(KEYBOARD_OPEN_CLASS);
      if (editableFocused && document.activeElement instanceof HTMLElement) {
        ensureFocusedControlVisible(document.activeElement);
      }
    } else {
      root.classList.remove(KEYBOARD_OPEN_CLASS);
    }
  };

  const handleFocusIn = (event: FocusEvent) => {
    if (!isTextEditableControl(event.target)) return;
    activeEditable = event.target;
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    syncViewportMetrics();

    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
    }
    const targetEl = event.target;
    settleTimer = window.setTimeout(() => {
      if (document.activeElement === targetEl) {
        syncViewportMetrics();
        ensureFocusedControlVisible(targetEl);
      }
    }, IME_SETTLE_DELAY_MS);
  };

  const handleFocusOut = () => {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
    }
    closeTimer = window.setTimeout(() => {
      if (!isTextEditableControl(document.activeElement)) {
        activeEditable = null;
      }
      syncViewportMetrics();
    }, BLUR_CLOSE_DEBOUNCE_MS);
  };

  const handleNativeKeyboard = (event: Event) => {
    const customEvent = event as CustomEvent<NativeKeyboardEventDetail>;
    nativeImeOpen = Boolean(customEvent.detail?.isOpen);
    syncViewportMetrics();
  };

  const handleFormKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const target = event.target;

    // 1. Ctrl+Enter / Cmd+Enter inside any <textarea> submits its enclosing <form>
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === 'Enter' &&
      target instanceof HTMLTextAreaElement &&
      target.form
    ) {
      event.preventDefault();
      submitParentFormSafely(target.form);
      return;
    }

    // 2. Filter/search helper inputs inside a <form> must NOT accidentally submit the form on Enter
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      target instanceof HTMLInputElement &&
      target.dataset.preventFormSubmitOnEnter === 'true' &&
      target.form
    ) {
      event.preventDefault();
    }
  };

  syncViewportMetrics();

  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('focusout', handleFocusOut, true);
  document.addEventListener('keydown', handleFormKeyDown, false);
  window.addEventListener('resize', syncViewportMetrics);
  window.addEventListener('tibyan:native-keyboard', handleNativeKeyboard);
  window.visualViewport?.addEventListener('resize', syncViewportMetrics);
  window.visualViewport?.addEventListener('scroll', syncViewportMetrics);

  return () => {
    clearTimers();
    document.removeEventListener('focusin', handleFocusIn, true);
    document.removeEventListener('focusout', handleFocusOut, true);
    document.removeEventListener('keydown', handleFormKeyDown, false);
    window.removeEventListener('resize', syncViewportMetrics);
    window.removeEventListener('tibyan:native-keyboard', handleNativeKeyboard);
    window.visualViewport?.removeEventListener('resize', syncViewportMetrics);
    window.visualViewport?.removeEventListener('scroll', syncViewportMetrics);
    resetKeyboardViewportCssState();
  };
}
