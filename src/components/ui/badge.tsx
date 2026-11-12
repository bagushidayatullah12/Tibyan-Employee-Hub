import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] focus:ring-offset-2',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--nx-field)] text-[var(--nx-text)] border-[var(--nx-hairline)]',
        secondary:
          'bg-[var(--nx-field)] text-[var(--nx-text-2)] border-[var(--nx-hairline)]',
        destructive:
          'bg-[var(--nx-danger-bg)] text-feedback-danger border-transparent',
        success:
          'bg-[var(--nx-success-bg)] text-feedback-success border-transparent',
        warning:
          'bg-[var(--nx-warning-bg)] text-feedback-warning border-transparent',
        info:
          'bg-[var(--nx-info-bg)] text-feedback-info border-transparent',
        outline:
          'bg-transparent text-[var(--nx-text-2)] border-[var(--nx-hairline-strong)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
