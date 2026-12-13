// src/components/feedback/NativeModal.tsx
// Native App Modal Renderer for PWA Tibyan Employee Hub (Replaces browser popups)

import React, { useState, useEffect, useRef } from 'react';
import {
  Info,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  HelpCircle,
  X,
} from 'lucide-react';
import { useNativeModalStore } from '@/stores/useNativeModalStore';
import { useUIStore } from '@/stores/useUIStore';
import { useOverlayBackHandler } from '@/hooks/useOverlayBackHandler';
import { ModalPortal } from '@/components/common';
import { runAnimeModalEntrance, schedulePostLayoutFrame } from '@/utils/motionEngine';

export const NativeModal: React.FC = () => {
  const { isOpen, options, handleConfirm, handleSecondary, handleCancel } = useNativeModalStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen && options) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setInputValue(options.promptDefaultValue || '');
      setInputError(false);

      const cancelEntrance = schedulePostLayoutFrame(() =>
        runAnimeModalEntrance(dialogRef.current)
      );

      const timer = setTimeout(() => {
        if (options.type === 'prompt') {
          inputRef.current?.focus();
        } else {
          dialogRef.current?.focus();
        }
      }, 20);

      return () => {
        cancelEntrance();
        clearTimeout(timer);
        const prev = previousFocusRef.current;
        if (prev && typeof prev.focus === 'function' && prev.isConnected) {
          prev.focus();
        }
      };
    }
  }, [isOpen, options]);

  useOverlayBackHandler({
    isOpen,
    onClose: handleCancel,
    id: 'native-modal-dialog',
    priority: 40,
  });

  // Handle Escape & focus trap
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleCancel();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCancel]);

  if (!isOpen || !options) return null;

  const isPrompt = options.type === 'prompt';
  const isChoice = options.type === 'choice';
  const isConfirm =
    options.type === 'confirm' || options.type === 'warning' || options.type === 'danger';
  const isDanger = options.type === 'danger';

  const onConfirmClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPrompt && options.promptRequired && !inputValue.trim()) {
      setInputError(true);
      inputRef.current?.focus();
      return;
    }
    handleConfirm(inputValue);
  };

  const renderIcon = () => {
    switch (options.type) {
      case 'success':
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
      case 'warning':
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
      case 'danger':
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <AlertOctagon className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
      case 'prompt':
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <HelpCircle className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
      case 'confirm':
      case 'choice':
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
      case 'info':
      default:
        return (
          <div className="mx-auto mb-4 nx-sheet-icon-medallion w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center shrink-0">
            <Info className="w-7 h-7 stroke-[1.6]" />
          </div>
        );
    }
  };

  const confirmBtnClass = isDanger
    ? 'bg-[var(--nx-danger)] text-white hover:opacity-90'
    : 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90';

  return (
    <ModalPortal>
      {/* Solid scrim without blur */}
      <div
        className="fixed inset-0 z-[160] bg-black/45 animate-in fade-in duration-150"
        onClick={() => {
          if (!isDanger) {
            handleCancel();
          }
        }}
        aria-hidden="true"
      />

      {/* Responsive bottom sheet on mobile, centered dialog on desktop (F-6) */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="native-modal-title"
        aria-describedby="native-modal-description"
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 z-[161] mx-auto w-full max-w-[520px] max-h-[90dvh] overflow-y-auto rounded-t-[32px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] px-6 pb-[calc(24px+var(--safe-bottom))] pt-3 shadow-[var(--nx-shadow-float)] animate-in fade-in slide-in-from-bottom duration-320 md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:max-w-[480px] md:rounded-[28px] md:p-7 md:shadow-[var(--nx-shadow-menu)] md:slide-in-from-bottom-0 md:zoom-in-95 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet handle */}
        <div
          className="mx-auto mb-5 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden"
          aria-hidden="true"
        />

        {/* Close X icon — strictly dismisses / cancels action */}
        <button
          type="button"
          onClick={handleCancel}
          className="absolute top-4 end-4 h-9 w-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
          aria-label={isAr ? 'إغلاق' : 'Tutup'}
        >
          <X className="w-4 h-4" />
        </button>

        <form onSubmit={onConfirmClick} className="pt-2">
          <div data-nx-modal-icon="true">{renderIcon()}</div>

          <h3
            id="native-modal-title"
            className="text-center text-lg sm:text-xl [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)] tracking-tight leading-snug"
          >
            {options.title || (isAr ? 'إشعار' : 'Informasi')}
          </h3>

          <p
            id="native-modal-description"
            className="mx-auto mt-2.5 max-w-[36ch] text-center text-[13px] sm:text-sm text-[var(--nx-ink)] opacity-80 leading-relaxed whitespace-pre-wrap break-words"
          >
            {options.message}
          </p>

          {/* Prompt Input */}
          {isPrompt && (
            <div className="mt-5">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  if (inputError) setInputError(false);
                }}
                placeholder={options.promptPlaceholder}
                aria-invalid={inputError}
                className={`w-full min-h-[44px] px-4 py-2.5 text-[13px] sm:text-sm rounded-[20px] bg-[var(--nx-field)] text-[var(--nx-ink)] placeholder:text-[var(--nx-text-3)] transition-colors focus:outline-none focus:ring-2 ${
                  inputError
                    ? 'ring-2 ring-[var(--nx-ink)] focus:ring-[var(--nx-ink)]'
                    : 'focus:ring-[var(--nx-focus)]'
                }`}
              />
              {inputError && (
                <p className="text-xs text-[var(--nx-ink)] font-medium mt-1.5 text-start">
                  {isAr ? 'هذا الحقل مطلوب' : 'Kolom ini wajib diisi'}
                </p>
              )}
            </div>
          )}

          {/* Actions Footer */}
          <div className="mt-6 flex flex-col items-center gap-2.5">
            <button
              type="submit"
              className={`w-[70%] min-w-[180px] h-10 px-5 text-[13px] sm:text-sm font-semibold rounded-full transition-[transform,opacity] duration-160 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer ${confirmBtnClass}`}
            >
              {options.confirmText || (isAr ? 'موافق' : 'Mengerti')}
            </button>

            {isChoice && options.secondaryText && (
              <button
                type="button"
                onClick={handleSecondary}
                className="w-[70%] min-w-[180px] h-9 px-5 text-[13px] sm:text-sm font-semibold rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-[transform,colors] duration-160 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
              >
                {options.secondaryText}
              </button>
            )}

            {(isConfirm || isChoice || isPrompt) && (
              <button
                type="button"
                onClick={handleCancel}
                className="h-9 px-4 text-[13px] sm:text-sm font-medium text-[var(--nx-ink)] underline underline-offset-4 hover:opacity-75 transition-opacity rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
              >
                {options.cancelText || (isAr ? 'إلغاء' : 'Batal')}
              </button>
            )}
          </div>
        </form>
      </div>
    </ModalPortal>
  );
};
