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
import { ModalPortal } from '@/components/common';

export const NativeModal: React.FC = () => {
  const { isOpen, options, handleConfirm, handleCancel } = useNativeModalStore();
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

      const timer = setTimeout(() => {
        if (options.type === 'prompt') {
          inputRef.current?.focus();
        } else {
          dialogRef.current?.focus();
        }
      }, 20);

      return () => {
        clearTimeout(timer);
        const prev = previousFocusRef.current;
        if (prev && typeof prev.focus === 'function' && prev.isConnected) {
          prev.focus();
        }
      };
    }
  }, [isOpen, options]);

  // Handle Escape & focus trap
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-10 h-10 stroke-[1.5]" />
          </div>
        );
      case 'warning':
        return (
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-10 h-10 stroke-[1.5]" />
          </div>
        );
      case 'danger':
        return (
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-center justify-center shrink-0">
            <AlertOctagon className="w-10 h-10 stroke-[1.5]" />
          </div>
        );
      case 'prompt':
        return (
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-field)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
            <HelpCircle className="w-10 h-10 stroke-[1.5]" />
          </div>
        );
      case 'confirm':
        return (
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-10 h-10 stroke-[1.5]" />
          </div>
        );
      case 'info':
      default:
        return (
          <div className="mx-auto mb-5 w-28 h-28 rounded-full bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center shrink-0">
            <Info className="w-10 h-10 stroke-[1.5]" />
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
        className="fixed inset-0 z-[120] bg-black/45 animate-in fade-in duration-150"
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
        className="fixed inset-x-0 bottom-0 z-[121] mx-auto w-full max-w-[520px] max-h-[90dvh] overflow-y-auto rounded-t-[32px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] px-6 pb-[calc(24px+var(--safe-bottom))] pt-3 shadow-[var(--nx-shadow-float)] animate-in fade-in slide-in-from-bottom duration-[320ms] md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:max-w-[480px] md:rounded-[28px] md:p-7 md:shadow-[var(--nx-shadow-menu)] md:slide-in-from-bottom-0 md:zoom-in-95 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet handle */}
        <div
          className="mx-auto mb-5 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden"
          aria-hidden="true"
        />

        {/* Close X icon */}
        <button
          type="button"
          onClick={handleCancel}
          className="absolute top-4 end-4 h-9 w-9 rounded-full bg-[var(--nx-field)] text-[var(--nx-text-2)] hover:bg-[var(--nx-surface-pressed)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
          aria-label={isAr ? 'إغلاق' : 'Tutup'}
        >
          <X className="w-4 h-4" />
        </button>

        <form onSubmit={onConfirmClick} className="pt-2">
          {renderIcon()}

          <h3
            id="native-modal-title"
            className="text-center text-2xl [font-weight:var(--nx-display-weight,300)] text-[var(--nx-text)] tracking-tight leading-[1.2]"
          >
            {options.title || (isAr ? 'إشعار' : 'Informasi')}
          </h3>

          <p
            id="native-modal-description"
            className="mx-auto mt-3 max-w-[34ch] text-center text-[15px] text-[var(--nx-text-2)] leading-relaxed whitespace-pre-wrap break-words"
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
                className={`w-full min-h-[48px] px-4 py-3 text-[15px] rounded-[20px] bg-[var(--nx-field)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-3)] transition-colors focus:outline-none focus:ring-2 ${
                  inputError
                    ? 'ring-2 ring-[var(--nx-danger)] focus:ring-[var(--nx-danger)]'
                    : 'focus:ring-[var(--nx-focus)]'
                }`}
              />
              {inputError && (
                <p className="text-xs text-[var(--nx-danger)] font-medium mt-1.5 text-start">
                  {isAr ? 'هذا الحقل مطلوب' : 'Kolom ini wajib diisi'}
                </p>
              )}
            </div>
          )}

          {/* Actions Footer */}
          <div className="mt-7 flex flex-col items-center gap-3">
            <button
              type="submit"
              className={`w-[70%] min-w-[200px] h-12 px-6 text-[15px] font-medium rounded-full transition-[transform,opacity] duration-[160ms] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer ${confirmBtnClass}`}
            >
              {options.confirmText || (isAr ? 'موافق' : 'Mengerti')}
            </button>

            {(isConfirm || isPrompt) && (
              <button
                type="button"
                onClick={handleCancel}
                className="text-[15px] font-medium text-[var(--nx-text)] underline underline-offset-4 hover:opacity-75 transition-opacity py-1.5 px-3 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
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
