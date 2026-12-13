import type { ComponentType } from 'react';
import { cn } from '../../utils/cn';

export type StatusVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  pulse?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

const VARIANT_CONTAINER: Record<StatusVariant, string> = {
  success: 'bg-transparent text-[var(--nx-ink)] border-transparent',
  warning: 'bg-transparent text-[var(--nx-ink)] border-transparent',
  danger: 'bg-transparent text-[var(--nx-ink)] border-transparent',
  info: 'bg-transparent text-[var(--nx-ink)] border-transparent',
  neutral: 'bg-transparent text-[var(--nx-ink)] border-transparent',
};

const DOT_STYLES: Record<StatusVariant, string> = {
  success: 'bg-[var(--nx-ink)]',
  warning: 'bg-[var(--nx-ink)]',
  danger: 'bg-[var(--nx-ink)]',
  info: 'bg-[var(--nx-ink)]',
  neutral: 'bg-[var(--nx-ink)]',
};

const ICON_STYLES: Record<StatusVariant, string> = {
  success: 'text-[var(--nx-ink)]',
  warning: 'text-[var(--nx-ink)]',
  danger: 'text-[var(--nx-ink)]',
  info: 'text-[var(--nx-ink)]',
  neutral: 'text-[var(--nx-ink)]',
};

export function StatusBadge({
  variant,
  label,
  icon: Icon,
  pulse = false,
  className,
  size = 'md',
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-medium select-none transition-colors shadow-none',
        size === 'sm' ? 'text-[11px]' : 'text-xs',
        VARIANT_CONTAINER[variant],
        className
      )}
    >
      {Icon ? (
        <Icon className={cn('shrink-0', size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5', ICON_STYLES[variant], pulse && 'animate-pulse')} />
      ) : (
        <span
          className={cn(
            'rounded-full shrink-0 w-1.5 h-1.5',
            DOT_STYLES[variant],
            pulse && 'animate-pulse'
          )}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
