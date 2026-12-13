// [Prinsip: 51. Error Prevention] - Komponen umpan balik validasi lapangan seketika (real-time inline validation) dan pesan suportif.
// [Prinsip: 19. Empathy Map] - Tata bahasa kesalahan yang tenang, jelas, dan memberikan langkah perbaikan langsung.

import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface FieldValidationHintProps {
  id?: string;
  error?: string | null;
  validMessage?: string | null;
  helperText?: string | null;
  className?: string;
}

export const FieldValidationHint: React.FC<FieldValidationHintProps> = ({
  id,
  error,
  validMessage,
  helperText,
  className,
}) => {
  if (error) {
    return (
      <p
        id={id}
        role="alert"
        aria-live="polite"
        className={cn(
          'mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[var(--nx-ink)] leading-snug',
          className
        )}
      >
        <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
        <span>{error}</span>
      </p>
    );
  }

  if (validMessage) {
    return (
      <p
        id={id}
        aria-live="polite"
        className={cn(
          'mt-1.5 flex items-start gap-1.5 text-xs text-[var(--nx-ink)] opacity-80 leading-snug',
          className
        )}
      >
        <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
        <span>{validMessage}</span>
      </p>
    );
  }

  if (helperText) {
    return (
      <p
        id={id}
        className={cn(
          'mt-1.5 flex items-start gap-1.5 text-[11px] text-[var(--nx-ink)] opacity-70 leading-snug',
          className
        )}
      >
        <Info aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--nx-ink)]" />
        <span>{helperText}</span>
      </p>
    );
  }

  return null;
};
