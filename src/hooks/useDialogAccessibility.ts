// [Prinsip: 42. Design Pattern] - Pengelolaan aksesibilitas dialog standar (Escape close, focus trap, lock scroll, pemulihan fokus awal).
// [Prinsip: 57. Jakob's Law] - Perilaku keyboard standar modal (Esc untuk tutup, Tab berputar di dalam dialog) sesuai kebiasaan pengguna.

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface UseDialogAccessibilityOptions {
  isOpen: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
}

function isTopMostOpenDialog(container: HTMLElement | null): boolean {
  if (!container || typeof document === 'undefined') return true;
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  ).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && el.dataset.open !== 'false'
  );
  if (dialogs.length === 0) return true;
  const topDialog = dialogs[dialogs.length - 1];
  return (
    topDialog === container ||
    container.contains(topDialog) ||
    topDialog.contains(container)
  );
}

export function useDialogAccessibility({
  isOpen,
  onClose,
  containerRef,
  initialFocusRef,
  closeOnEscape = true,
}: UseDialogAccessibilityOptions): void {
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    previousActiveElementRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Fokus otomatis ke elemen awal atau elemen fokus pertama dalam modal
    const focusTimer = setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }
      const container = containerRef.current;
      if (!container) return;
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      if (closeOnEscape && e.key === 'Escape') {
        // Yield Escape to any open child dropdown / combobox listbox before closing modal
        if (document.querySelector('[data-nx-dropdown-open="true"]')) {
          return;
        }
        // Only close the top-most dialog when modals are nested
        if (!isTopMostOpenDialog(containerRef.current)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;
      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement.closest('[data-nx-dropdown-open="true"]')
      ) {
        return;
      }
      const container = containerRef.current;
      if (!container) return;

      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);

      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !container.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !container.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevOverflow;
      const prevEl = previousActiveElementRef.current;
      if (prevEl && typeof prevEl.focus === 'function' && document.body.contains(prevEl)) {
        prevEl.focus();
      }
    };
  }, [isOpen, closeOnEscape, containerRef, initialFocusRef]);
}
