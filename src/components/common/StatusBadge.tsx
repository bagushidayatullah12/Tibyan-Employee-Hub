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
  success: 'bg-[var(--nx-success-bg)] text-[var(--nx-success)] border-transparent',
  warning: 'bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] border-transparent',
  danger: 'bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border-transparent',
  info: 'bg-[var(--nx-info-bg)] text-[var(--nx-info)] border-transparent',
  neutral: 'bg-[var(--nx-field)] text-[var(--nx-text-2)] border-[var(--nx-hairline)]',
};

const DOT_STYLES: Record<StatusVariant, string> = {
  success: 'bg-[var(--nx-success)]',
  warning: 'bg-[var(--nx-gold-2)]',
  danger: 'bg-[var(--nx-danger)]',
  info: 'bg-[var(--nx-info)]',
  neutral: 'bg-[var(--nx-text-3)]',
};

const ICON_STYLES: Record<StatusVariant, string> = {
  success: 'text-[var(--nx-success)]',
  warning: 'text-[var(--nx-warning)]',
  danger: 'text-[var(--nx-danger)]',
  info: 'text-[var(--nx-info)]',
  neutral: 'text-[var(--nx-text-2)]',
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
        'inline-flex items-center gap-1.5 font-medium rounded-full border select-none transition-colors shadow-none',
        size === 'sm' ? 'h-6 px-2.5 text-[11px]' : 'h-7 px-2.5 text-xs',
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
