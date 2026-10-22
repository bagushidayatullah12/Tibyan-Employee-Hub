import { cn } from '../../utils/cn';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-xl bg-gray-200/80 dark:bg-surface-darkElevated/70',
        className
      )}
    />
  );
}

export function PageLoadingSkeleton() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 space-y-4">
      <div className="w-14 h-14 rounded-2xl bg-primary/20 flex items-center justify-center animate-bounce">
        <div className="w-7 h-7 rounded-xl bg-primary" />
      </div>
      <p className="text-sm font-medium text-appText-muted dark:text-appText-darkMuted animate-pulse">
        Memuat data...
      </p>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="neu-card space-y-3">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}
