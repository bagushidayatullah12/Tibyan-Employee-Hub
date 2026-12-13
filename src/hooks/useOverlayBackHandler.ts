import { useEffect, useId, useRef } from 'react';
import {
  registerOverlayBackHandler,
  unregisterOverlayBackHandler,
  updateOverlayBackCloser,
} from '@/utils/overlayBackStack';

export interface UseOverlayBackHandlerOptions {
  /** Whether the overlay is currently visible. */
  isOpen: boolean;
  /** Callback invoked when system back, popstate swipe, or Escape closes this overlay. */
  onClose: () => void;
  /** Semantic identifier for debugging / deterministic stack ordering. */
  id?: string;
  /** Higher priority overlays remain above lower priority ones (e.g. child modal 20 > parent 10). */
  priority?: number;
}

/**
 * Hooks a modal, drawer, or full-screen overlay into the global LIFO back-navigation stack
 * so Android hardware/gesture Back, PWA swipe-back (`popstate`), and `Escape` close ONLY
 * the active top-most overlay without ejecting the user from the app.
 */
export function useOverlayBackHandler({
  isOpen,
  onClose,
  id,
  priority = 10,
}: UseOverlayBackHandlerOptions): void {
  const reactId = useId();
  const token = id ? `${id}:${reactId}` : `overlay:${reactId}`;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const stableClose = () => {
      onCloseRef.current();
    };

    registerOverlayBackHandler(token, stableClose, priority);
    return () => {
      unregisterOverlayBackHandler(token);
    };
  }, [isOpen, priority, token]);

  useEffect(() => {
    if (!isOpen) return;
    updateOverlayBackCloser(token, () => onCloseRef.current());
  }, [isOpen, onClose, token]);
}
