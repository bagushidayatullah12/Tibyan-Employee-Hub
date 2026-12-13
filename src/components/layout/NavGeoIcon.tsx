import React, { memo } from 'react';
import { cn } from '@/utils/cn';

export interface NavGeoBadgeProps {
  active?: boolean;
  size?: 'sm' | 'md';
  /** Surface context: `'surface'` for light/dark cards & BottomNav, `'on-hero'` for hero-matched atmospheric sidebar. */
  tone?: 'surface' | 'on-hero';
  /** Optional dynamic CSS color (e.g. `'var(--nx-sidebar-accent)'`) for the active medallion polygon. */
  medallionFill?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Geometric 8-point rounded medallion in `--nx-gold` (or dynamic solar accent when `medallionFill` is passed)
 * for active nav items in BottomNav (40x40) and Employee desktop sidebar (28x28).
 * Icon contrast is guaranteed via `#0A0A0A` ink over luminous medallions (>= 10.8:1).
 */
export const NavGeoBadge = memo(function NavGeoBadge({
  active = false,
  size = 'md',
  tone = 'surface',
  medallionFill,
  children,
  className,
}: NavGeoBadgeProps) {
  const dimensions = size === 'sm' ? 'w-7 h-7' : 'w-10 h-10';
  const inactiveToneClass =
    tone === 'on-hero'
      ? 'text-white/85 group-hover:text-white'
      : 'text-[var(--nx-ink)]';

  if (!active) {
    return (
      <span
        className={cn(
          'relative inline-flex items-center justify-center shrink-0 transition-colors duration-200',
          inactiveToneClass,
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
        style={medallionFill ? { fill: medallionFill } : undefined}
        className="absolute inset-0 w-full h-full fill-[var(--nx-gold)] nx-medallion-pop motion-reduce:animate-none"
      >
        <rect x="6" y="6" width="28" height="28" rx="5" />
        <rect x="6" y="6" width="28" height="28" rx="5" transform="rotate(45 20 20)" />
      </svg>
      <span className="relative z-10 inline-flex items-center justify-center text-[#0A0A0A]">
        {children}
      </span>
    </span>
  );
});
