import type { HTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      className={cn(
        'animate-pulse motion-reduce:animate-none rounded-[16px] bg-[var(--nx-field)]',
        className
      )}
      {...props}
    />
  );
}

export function PageLoadingSkeleton() {
  return (
    <div className="min-h-[60vh] flex flex-col justify-center max-w-2xl mx-auto p-6 space-y-5">
      <div className="space-y-2.5">
        <Skeleton className="h-3.5 w-24 rounded-full" />
        <Skeleton className="h-8 w-56 rounded-[14px]" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <Skeleton className="h-24 w-full rounded-[24px]" />
      <p className="text-sm font-normal text-[var(--nx-text-3)] animate-pulse motion-reduce:animate-none text-center">
        Memuat data...
      </p>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3">
      <Skeleton className="h-4 w-1/3 rounded-full" />
      <Skeleton className="h-7 w-2/3 rounded-[12px]" />
      <Skeleton className="h-3.5 w-1/2 rounded-full" />
    </div>
  );
}
