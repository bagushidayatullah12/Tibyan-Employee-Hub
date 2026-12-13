import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'bg-transparent text-[var(--nx-text)]',
        secondary: 'bg-transparent text-[var(--nx-text-2)]',
        destructive: 'bg-transparent text-feedback-danger',
        success: 'bg-transparent text-feedback-success',
        warning: 'bg-transparent text-feedback-warning',
        info: 'bg-transparent text-feedback-info',
        outline: 'bg-transparent text-[var(--nx-text-2)]',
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
