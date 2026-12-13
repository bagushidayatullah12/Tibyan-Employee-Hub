import { useRef } from 'react';
import { ModalPortal } from '../common';
import { StaffMasterConfigManager, type ConfigTabType } from './StaffMasterConfigManager';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

export { type ConfigTabType };

interface StaffMasterConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: ConfigTabType;
}

export function StaffMasterConfigModal({
  isOpen,
  onClose,
  initialTab = 'divisions',
}: StaffMasterConfigModalProps) {
  const dialogCardRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Konfigurasi Master 5 Kolom Kepegawaian"
        className="fixed inset-0 z-[120] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
        onClick={onClose}
        data-testid="staff-master-config-modal-backdrop"
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          className="relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] p-4 sm:p-6 md:my-auto focus:outline-none"
          onClick={(e) => e.stopPropagation()}
          data-testid="staff-master-config-modal-content"
        >
          <div className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-3" />
          <StaffMasterConfigManager
            initialTab={initialTab}
            onClose={onClose}
            showHeaderClose={true}
          />
        </div>
      </div>
    </ModalPortal>
  );
}
