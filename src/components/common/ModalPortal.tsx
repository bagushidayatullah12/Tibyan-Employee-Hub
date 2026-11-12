import React, { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: ReactNode;
}

/**
 * Universal ModalPortal that mounts modals directly to document.body.
 * This guarantees the grey blurry backdrop (fixed inset-0) covers 100% of the viewport,
 * escaping any parent stacking contexts, overflow containers, headers, and sidebars.
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  if (
    typeof document === 'undefined' ||
    !document.body ||
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')
  ) {
    return <>{children}</>;
  }

  return createPortal(children, document.body);
};
