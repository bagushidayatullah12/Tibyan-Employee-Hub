// [Prinsip: 41. High-Fidelity] - Implementasi kontrol tombol presisi tinggi berstandar token --nx-* dengan umpan balik sentuh mendelep (active:scale-[0.98]).
// [Prinsip: 48. Affordance] - Properti visual menekan tombol interaktif (kursor pointer, pill radius, batas hairline, dan status disabled yang jelas).
// [Prinsip: 49. Signifier] - Penanda visual fokus keyboard (focus-visible:outline), ukuran minimal ramah sentuh, dan variasi semantik (default/destructive/outline/ghost).

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';
import { runAnimeButtonRelease, schedulePostLayoutFrame } from '@/utils/motionEngine';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-[transform,opacity,background-color] duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] active:scale-[0.98] cursor-pointer disabled:pointer-events-none disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100',
        destructive:
          'bg-[var(--nx-danger)] text-white hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100',
        outline:
          'border border-[var(--nx-hairline-strong)] bg-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-field)]',
        secondary:
          'bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)] hover:opacity-90',
        ghost:
          'bg-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-field)]',
        link:
          'rounded-none p-0 h-auto underline underline-offset-4 text-[var(--nx-ink)]',
      },
      size: {
        xs: 'h-8 px-3 text-xs [&_svg]:size-3.5',
        sm: 'h-9 px-3.5 text-xs sm:text-[13px] [&_svg]:size-3.5',
        default: 'h-10 px-4 text-[13px] sm:text-sm [&_svg]:size-4',
        lg: 'h-11 px-6 text-sm sm:text-[15px] [&_svg]:size-4',
        iconXs: 'h-8 w-8 p-0 [&_svg]:size-3.5 bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]',
        iconSm: 'h-9 w-9 p-0 [&_svg]:size-4 bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]',
        iconMd: 'h-10 w-10 p-0 [&_svg]:size-4 bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]',
        icon: 'h-11 w-11 p-0 [&_svg]:size-[18px] bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)]',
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
  ({ className, variant, size, asChild = false, onPointerUp, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    const handlePointerUp = React.useCallback(
      (e: React.PointerEvent<HTMLButtonElement>) => {
        if (!asChild && !disabled) {
          const targetBtn = e.currentTarget;
          schedulePostLayoutFrame(() => runAnimeButtonRelease(targetBtn));
        }
        onPointerUp?.(e);
      },
      [asChild, disabled, onPointerUp]
    );
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...(asChild ? {} : { disabled })}
        onPointerUp={handlePointerUp}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
