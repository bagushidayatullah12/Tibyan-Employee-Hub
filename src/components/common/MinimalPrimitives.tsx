import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface MinimalContainerProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Surface: Surface datar standar untuk card, widget, dan panel informasi.
 * Menggunakan border tipis 1px dan warna solid tanpa bayangan.
 */
export function Surface({
  children,
  className,
  interactive = false,
  size = 'md',
  ...rest
}: MinimalContainerProps) {
  return (
    <div
      data-nx-motion-item="card"
      className={cn(
        'min-surface neuo-card',
        interactive && 'min-card-interactive neuo-card-interactive',
        size === 'sm' ? 'p-3 sm:p-4 rounded-xl' : size === 'lg' ? 'p-6 sm:p-8 rounded-2xl' : 'p-4 sm:p-5 rounded-2xl',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/**
 * SurfaceSolid: Surface solid sunken untuk tabel, summary, dan panel data.
 */
export function SurfaceSolid({
  children,
  className,
  size = 'md',
  ...rest
}: MinimalContainerProps) {
  return (
    <div
      data-nx-motion-item="card"
      className={cn(
        'min-surface-solid neuo-well border border-[var(--neuo-border)] rounded-2xl',
        size === 'sm' ? 'p-3 sm:p-4' : size === 'lg' ? 'p-6 sm:p-8' : 'p-4 sm:p-5',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/**
 * Elevated: Surface melayang untuk dialog, popover, dan dropdown menu.
 */
export function Elevated({
  children,
  className,
  size = 'md',
  ...rest
}: MinimalContainerProps) {
  return (
    <div
      data-nx-motion-item="card"
      className={cn(
        'min-elevated neuo-card border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] rounded-[24px]',
        size === 'sm' ? 'p-4' : size === 'lg' ? 'p-6 sm:p-8' : 'p-5 sm:p-6',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
