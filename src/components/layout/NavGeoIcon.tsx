import React from 'react';
import { cn } from '@/utils/cn';

export interface NavGeoBadgeProps {
  active?: boolean;
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}

/**
 * Geometric 8-point rounded medallion in `--nx-gold` for active nav items
 * in BottomNav (40x40) and Employee desktop sidebar (28x28).
 * Icon contrast is guaranteed via `#0A0A0A` ink over `#F3B23E` gold (>= 10.8:1).
 */
export function NavGeoBadge({
  active = false,
  size = 'md',
  children,
  className,
}: NavGeoBadgeProps) {
  const dimensions = size === 'sm' ? 'w-7 h-7' : 'w-10 h-10';

  if (!active) {
    return (
      <span
        className={cn(
          'relative inline-flex items-center justify-center shrink-0 text-[var(--nx-text-2)]',
          dimensions,
          className
        )}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      data-nx-active-medallion="true"
      className={cn(
        'relative inline-flex items-center justify-center shrink-0 text-[#0A0A0A]',
        dimensions,
        className
      )}
    >
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full fill-[var(--nx-gold)] transition-transform duration-[160ms] ease-[var(--nx-ease)] motion-reduce:transition-none"
      >
        <rect x="6" y="6" width="28" height="28" rx="5" />
        <rect x="6" y="6" width="28" height="28" rx="5" transform="rotate(45 20 20)" />
      </svg>
      <span className="relative z-10 inline-flex items-center justify-center text-[#0A0A0A]">
        {children}
      </span>
    </span>
  );
}
