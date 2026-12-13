import {
  RotateCcw,
  AlertTriangle,
  FolderOpen,
  Database,
  Clock,
} from 'lucide-react';
import { CardSkeleton, Skeleton } from '../../feedback/LoadingSkeleton';

/**
 * 1. Dashboard Summary Loading Skeleton for Employee Home & Admin Dashboard Views
 */
export function DashboardSkeleton({ count = 4 }: { count?: number }) {
  const cardCount = Math.max(1, Math.min(6, count));

  return (
    <div
      className="w-full space-y-5 py-2 text-[var(--nx-ink)]"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Memuat ringkasan dashboard..."
      data-testid="dashboard-skeleton"
    >
      {cardCount <= 2 && (
        <Skeleton className="h-44 sm:h-48 w-full rounded-[24px]" />
      )}

      {/* Meta strip skeleton */}
      <div className="flex items-center justify-between gap-3 px-1">
        <Skeleton className="h-4 w-44 rounded-full" />
        <Skeleton className="h-8 w-8 rounded-full shrink-0" />
      </div>

      {/* KPI Card Grid Skeleton */}
      <div
        className={
          cardCount <= 2
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4'
            : cardCount === 3
            ? 'grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4'
            : 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4'
        }
      >
        {Array.from({ length: cardCount }).map((_, idx) => (
          <CardSkeleton key={idx} />
        ))}
      </div>

      {/* Analytics / Activity Panel Skeletons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[0, 1].map((panelIdx) => (
          <div
            key={panelIdx}
            className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-40 rounded-full" />
              <Skeleton className="h-6 w-16 rounded-full shrink-0" />
            </div>
            <div className="space-y-2.5 pt-1">
              {[0, 1, 2].map((rowIdx) => (
                <div
                  key={rowIdx}
                  className="flex items-center justify-between gap-3 py-2 border-t border-[var(--nx-hairline)]"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <Skeleton className="h-3.5 w-3/5 max-w-[200px] rounded-full" />
                    <Skeleton className="h-2.5 w-2/5 max-w-[140px] rounded-full" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full shrink-0" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Memuat ringkasan dashboard...</span>
    </div>
  );
}

/**
 * 2. Empty State when data has 0 records
 */
export function DashboardEmptyState({
  title = 'Belum Ada Data',
  description = 'Data operasional untuk periode atau lingkup ini belum tersedia.',
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div
      className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[22px] p-10 text-center flex flex-col items-center justify-center space-y-3.5"
      data-testid="dashboard-empty-state"
    >
      <div className="w-20 h-20 rounded-full bg-[var(--nx-field)] border border-dashed border-[var(--nx-hairline-strong)] flex items-center justify-center text-[var(--nx-ink)]">
        <FolderOpen className="w-7 h-7 stroke-[1.5]" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-semibold text-[var(--nx-ink)]">{title}</h3>
        <p className="text-xs text-[var(--nx-ink)] opacity-75 mt-1">
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] transition-all mt-2 text-xs px-5 py-2.5 rounded-full font-medium cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/**
 * 3. Error State with Retry Button
 */
export function DashboardErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="bg-[var(--nx-surface)] rounded-[22px] p-8 border border-[var(--nx-hairline-strong)] text-center flex flex-col items-center justify-center space-y-3.5 text-[var(--nx-ink)]"
      data-testid="dashboard-error-state"
    >
      <div className="w-16 h-16 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] flex items-center justify-center">
        <AlertTriangle className="w-7 h-7 stroke-[1.6]" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-semibold text-[var(--nx-ink)]">Gagal Memuat Data Dashboard</h3>
        <p className="text-xs text-[var(--nx-ink)] mt-1 font-mono break-words">
          {message}
        </p>
      </div>
      <button
        onClick={onRetry}
        className="bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-xs flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold transition-all active:scale-[0.98] cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>Coba Lagi</span>
      </button>
    </div>
  );
}

/**
 * 4. Partial Failure Banner (when some sub-queries failed)
 */
export function DashboardPartialErrorAlert({
  partialErrors,
  onRetry,
}: {
  partialErrors: Record<string, string>;
  onRetry?: () => void;
}) {
  const errorKeys = Object.keys(partialErrors);
  if (errorKeys.length === 0) return null;

  return (
    <div
      className="bg-[var(--nx-surface)] p-3.5 border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-start justify-between gap-3 text-xs"
      data-testid="dashboard-partial-error"
    >
      <div className="flex items-start gap-2 text-[var(--nx-ink)]">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--nx-ink)]" />
        <div>
          <span className="font-semibold text-[var(--nx-ink)]">Sebagian widget gagal diperbarui:</span>
          <ul className="list-disc list-inside mt-0.5 text-[11px] space-y-0.5 text-[var(--nx-ink)]">
            {errorKeys.map((key) => (
              <li key={key}>
                <span className="font-semibold text-[var(--nx-ink)] capitalize">{key}</span>:{' '}
                {partialErrors[key]}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[11px] h-7 px-3 flex items-center gap-1 flex-shrink-0 rounded-full font-medium cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Segarkan</span>
        </button>
      )}
    </div>
  );
}

/**
 * 5. Dashboard Meta Header: Last Updated Timestamp & Real vs Demo Indicator (Clean Monochrome)
 */
export function DashboardMetaHeader({
  lastUpdated,
  isRealData,
  onRefresh,
  isRefreshing,
}: {
  lastUpdated?: string;
  isRealData: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}) {
  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '-';

  return (
    <div className="flex items-center justify-between gap-2 text-xs py-2.5 px-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
      {/* Source Indicator */}
      <div className="flex items-center gap-1.5 min-w-0">
        {isRealData ? (
          <span
            data-testid="source-indicator-real"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <Database className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span className="truncate">Data Terkini</span>
          </span>
        ) : (
          <span
            data-testid="source-indicator-demo"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
            <Database className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span className="truncate">Mode Simulasi</span>
          </span>
        )}
      </div>

      {/* Timestamp & Refresh Button */}
      <div className="flex items-center gap-2 text-[var(--nx-ink)] text-[11px] sm:text-xs shrink-0">
        <div className="flex items-center gap-1.5 font-medium">
          <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--nx-ink)] shrink-0" />
          <span className="hidden xs:inline text-[var(--nx-ink)]">Terakhir diperbarui:</span>
          <span className="font-mono font-semibold text-[var(--nx-ink)] nx-tabular">{formattedTime} WIB</span>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="w-7 h-7 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-center justify-center text-[var(--nx-ink)] hover:border-[var(--nx-ink)] transition-colors disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            title="Segarkan data sekarang"
          >
            <RotateCcw className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}

