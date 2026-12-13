import { useEffect, useRef, type HTMLAttributes } from 'react';
import { motion } from 'motion/react';
import { cn } from '../../utils/cn';
import { useUIStore } from '../../stores/useUIStore';
import {
  NX_MOTION_SPRINGS,
  runAnimeLoadingCrestTimeline,
  schedulePostLayoutFrame,
  shouldReduceMotion,
} from '../../utils/motionEngine';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

/** Official At-Tibyan monogram crest with animated three-dot loading indicator. */
export function TibyanOrbitalCrest({
  size = 'lg',
  showBrandText = true,
}: {
  size?: 'md' | 'lg';
  showBrandText?: boolean;
}) {
  const crestRef = useRef<HTMLDivElement>(null);
  const reduce = shouldReduceMotion();
  const isLg = size === 'lg';
  const outerClass = isLg ? 'w-12 h-12' : 'w-9 h-9';
  const badgeClass = isLg
    ? 'w-12 h-12 rounded-[14px] p-[7px]'
    : 'w-9 h-9 rounded-[11px] p-1.5';
  const imgPx = isLg ? 34 : 24;
  const dotSizeClass = !isLg ? 'nx-loading-dot--sm' : '';

  useEffect(() => {
    return schedulePostLayoutFrame(() => runAnimeLoadingCrestTimeline(crestRef.current));
  }, []);

  return (
    <motion.div
      ref={crestRef}
      initial={reduce ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={NX_MOTION_SPRINGS.gentleSpring}
      className="flex flex-col items-center justify-center gap-3.5 select-none"
    >
      <div
        className={cn(
          'relative flex items-center justify-center shrink-0',
          outerClass
        )}
        aria-hidden="true"
      >
        <div
          className={cn(
            'bg-white flex items-center justify-center border border-[var(--nx-hairline)] overflow-hidden nx-loading-logo-pulse motion-reduce:animate-none',
            badgeClass
          )}
        >
          <img
            src="/tibyan-icon.svg"
            alt=""
            width={imgPx}
            height={imgPx}
            className="w-full h-full object-contain"
          />
        </div>
      </div>
      {showBrandText && (
        <p
          data-testid="loading-brand-title"
          className={cn(
            'm-0 font-display font-bold tracking-[-0.015em] text-[var(--nx-ink)] text-center leading-[1.25]',
            isLg ? 'text-[15px]' : 'text-[13px]'
          )}
          style={{
            fontFamily:
              "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          Tibyan Employee Hub
        </p>
      )}
      <div data-testid="loading-dots" className="nx-loading-dots" aria-hidden="true">
        <span className={cn('nx-loading-dot motion-reduce:animate-none', dotSizeClass)} />
        <span className={cn('nx-loading-dot motion-reduce:animate-none', dotSizeClass)} />
        <span className={cn('nx-loading-dot motion-reduce:animate-none', dotSizeClass)} />
      </div>
    </motion.div>
  );
}

/**
 * App-level branded crest loader reserved strictly for app boot (hard refresh/reset),
 * login submission, and logout transitions — never for in-app components/sections.
 */
export function AppAuthLoader({
  overlay = false,
  label,
  className,
}: {
  overlay?: boolean;
  label?: string;
  className?: string;
}) {
  const locale = useUIStore((state) => state.locale);
  const isAr = locale === 'ar';
  const resolvedLabel =
    label || (isAr ? 'جاري تحميل بوابة التبيان للموظفين' : 'Memuat aplikasi Tibyan Employee Hub');
  const srText = label || (isAr ? 'جاري تحميل البيانات...' : 'Memuat data...');

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="app-auth-loader"
      aria-label={resolvedLabel}
      className={cn(
        overlay
          ? 'fixed inset-0 z-[220] min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 bg-[var(--nx-canvas)] text-[var(--nx-ink)]'
          : 'flex-1 min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 bg-[var(--nx-canvas)] text-[var(--nx-ink)]',
        className
      )}
    >
      <TibyanOrbitalCrest size="lg" />
      <span className="sr-only">{srText}</span>
    </div>
  );
}

/** Base warm-stone shimmer placeholder preserving design token class contracts. */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      className={cn(
        'nx-skeleton-shimmer motion-reduce:animate-none rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]',
        className
      )}
      {...props}
    />
  );
}

/** Structural skeleton for lazy-loaded in-app routes inside authenticated shells. */
export function PageLoadingSkeleton({ className }: { className?: string }) {
  const locale = useUIStore((state) => state.locale);
  const isAr = locale === 'ar';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="page-loading-skeleton"
      aria-label={isAr ? 'جاري تحميل محتوى الصفحة...' : 'Memuat konten halaman...'}
      className={cn('w-full space-y-5 text-[var(--nx-ink)]', className)}
    >
      {/* Header / Action Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-28 rounded-full" />
          <Skeleton className="h-7 w-56 sm:w-72 rounded-[12px]" />
          <Skeleton className="h-3.5 w-64 sm:w-96 rounded-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-full shrink-0" />
      </div>

      {/* KPI / Summary Card Grid Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>

      {/* Main Content List / Panel Skeleton */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-9 w-full sm:w-72 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full shrink-0" />
        </div>
        <div className="space-y-3 pt-1">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 py-2.5 border-t border-[var(--nx-hairline)]"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <Skeleton className="h-3.5 w-2/5 max-w-[200px] rounded-full" />
                  <Skeleton className="h-2.5 w-3/5 max-w-[280px] rounded-full" />
                </div>
              </div>
              <Skeleton className="h-6 w-20 rounded-full shrink-0 hidden sm:block" />
            </div>
          ))}
        </div>
      </div>

      <span className="sr-only">
        {isAr ? 'جاري تحميل البيانات...' : 'Memuat data...'}
      </span>
    </div>
  );
}

/** Proportional monochrome card skeleton matching dashboard and module card anatomy. */
export function CardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-4',
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3 w-24 rounded-full" />
        <Skeleton className="h-8 w-8 rounded-full shrink-0" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-7 w-1/2 rounded-[10px]" />
        <Skeleton className="h-3 w-3/4 rounded-full" />
      </div>
    </div>
  );
}

interface SectionLoadingStateProps {
  label?: string;
  className?: string;
  rows?: number;
}

/** Structural skeleton for inline data sections, panels, and filtered tables. */
export function SectionLoadingState({
  label = 'Memuat data...',
  className,
  rows = 4,
}: SectionLoadingStateProps) {
  const rowCount = Math.max(1, Math.min(8, rows));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="section-loading-skeleton"
      aria-label={label}
      className={cn(
        'rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 w-full space-y-3 text-[var(--nx-ink)]',
        className
      )}
    >
      <div className="flex items-center justify-between gap-3 pb-1">
        <Skeleton className="h-4 w-36 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full shrink-0" />
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: rowCount }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-3 py-2.5 border-t border-[var(--nx-hairline)]"
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
              <div className="space-y-2 flex-1 min-w-0">
                <Skeleton className="h-3.5 w-2/5 max-w-[190px] rounded-full" />
                <Skeleton className="h-2.5 w-3/5 max-w-[270px] rounded-full" />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-6 w-20 rounded-full hidden sm:block" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Table row shimmer placeholders for data tables while fetching records. */
export function TableRowSkeleton({
  columns = 6,
  rows = 5,
  label = 'Memuat data tabel...',
}: {
  columns?: number;
  rows?: number;
  label?: string;
}) {
  const colCount = Math.max(1, Math.min(12, columns));
  const rowCount = Math.max(1, Math.min(10, rows));

  return (
    <>
      {Array.from({ length: rowCount }).map((_, rIdx) => (
        <tr
          key={rIdx}
          data-testid={rIdx === 0 ? 'table-row-skeleton' : undefined}
          aria-hidden={rIdx > 0 ? true : undefined}
        >
          {Array.from({ length: colCount }).map((__, cIdx) => (
            <td key={cIdx} className="p-3 sm:px-4">
              {rIdx === 0 && cIdx === 0 && <span className="sr-only">{label}</span>}
              <Skeleton
                className={cn(
                  'h-4 rounded-full',
                  cIdx === 0 ? 'w-28' : cIdx === colCount - 1 ? 'w-16 ms-auto' : 'w-24'
                )}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
