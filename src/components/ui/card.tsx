// [Prinsip: 02. User Interface (UI)] - Tata letak permukaan kartu datar terstandar menggunakan token semantik terpusat (--nx-surface, --nx-hairline, --nx-ink).
// [Prinsip: 43. Design System] - Komposisi desain konsisten tanpa bayangan ganda atau gaya inline liar.
// [Prinsip: 44. Component] - Primitif komponen modular (Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter).
// [Prinsip: 45. Visual Hierarchy] - Hierarki visual jelas melalui bobot judul, garis pemisah hairline, dan ritme padding seragam.

import * as React from 'react';
import { cn } from '@/utils/cn';

const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    data-nx-motion-item="card"
    className={cn(
      'rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] shadow-none',
      className
    )}
    {...props}
  />
));
Card.displayName = 'Card';

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex flex-col space-y-1.5 p-5 border-b border-[var(--nx-hairline)]', className)}
    {...props}
  />
));
CardHeader.displayName = 'CardHeader';

const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn('text-[15px] sm:text-base font-semibold leading-snug tracking-tight text-[var(--nx-ink)]', className)}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-[13px] sm:text-sm text-[var(--nx-ink)] opacity-80 leading-relaxed', className)}
    {...props}
  />
));
CardDescription.displayName = 'CardDescription';

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('p-5', className)} {...props} />
));
CardContent.displayName = 'CardContent';

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex items-center p-5 pt-4 border-t border-[var(--nx-hairline)] mt-2', className)}
    {...props}
  />
));
CardFooter.displayName = 'CardFooter';

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
