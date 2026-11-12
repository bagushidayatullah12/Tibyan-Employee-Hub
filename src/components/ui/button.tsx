import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] font-medium transition-[transform,opacity,background-color] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] active:scale-[0.98] cursor-pointer disabled:pointer-events-none disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100',
        destructive:
          'bg-[var(--nx-danger)] text-white hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100',
        outline:
          'border border-[var(--nx-hairline-strong)] bg-transparent text-[var(--nx-text)] hover:bg-[var(--nx-field)]',
        secondary:
          'bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90',
        ghost:
          'bg-transparent text-[var(--nx-text)] hover:bg-[var(--nx-field)]',
        link:
          'rounded-none p-0 h-auto underline underline-offset-4 text-[var(--nx-text)]',
      },
      size: {
        default: 'h-12 px-6',
        sm: 'h-10 px-4 text-sm',
        lg: 'h-[52px] px-8 text-base',
        icon: 'h-11 w-11 p-0 bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
