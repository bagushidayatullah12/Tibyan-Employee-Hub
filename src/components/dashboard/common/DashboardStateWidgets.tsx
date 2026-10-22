import {
  RotateCcw,
  AlertTriangle,
  FolderOpen,
  Database,
  Sparkles,
  Clock,
} from 'lucide-react';

/**
 * 1. Loading Skeleton for Dashboard Cards & Widgets
 */
export function DashboardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-6 animate-pulse" data-testid="dashboard-skeleton">
      <div className="h-10 bg-gray-200 dark:bg-surface-darkElevated rounded-xl w-1/3" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="neu-card p-5 h-32 flex flex-col justify-between bg-gray-100/50 dark:bg-surface-darkElevated/50"
          >
            <div className="flex justify-between items-center">
              <div className="h-3 bg-gray-300 dark:bg-gray-700 rounded w-1/2" />
              <div className="w-8 h-8 rounded-xl bg-gray-300 dark:bg-gray-700" />
            </div>
            <div className="space-y-2">
              <div className="h-6 bg-gray-300 dark:bg-gray-700 rounded w-1/3" />
              <div className="h-2 bg-gray-300 dark:bg-gray-700 rounded w-3/4" />
            </div>
          </div>
        ))}
      </div>
      <div className="neu-surface p-6 h-48 bg-gray-100/40 dark:bg-surface-darkElevated/40" />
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
      className="neu-surface p-10 text-center flex flex-col items-center justify-center space-y-3"
      data-testid="dashboard-empty-state"
    >
      <div className="w-12 h-12 rounded-2xl bg-gray-100 dark:bg-surface-darkElevated flex items-center justify-center text-appText-muted">
        <FolderOpen className="w-6 h-6" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-bold text-appText dark:text-appText-dark">{title}</h3>
        <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-1">
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <button onClick={onAction} className="btn-primary text-xs px-4 py-2 mt-2">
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
      className="neu-surface p-8 border border-feedback-danger/30 text-center flex flex-col items-center justify-center space-y-3"
      data-testid="dashboard-error-state"
    >
      <div className="w-12 h-12 rounded-2xl bg-feedback-danger/10 text-feedback-danger flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-bold text-feedback-danger">Gagal Memuat Data Dashboard</h3>
        <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-1 font-mono break-words">
          {message}
        </p>
      </div>
      <button
        onClick={onRetry}
        className="btn-primary text-xs px-4 py-2 flex items-center gap-1.5"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>Coba Lagi (Retry)</span>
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
      className="p-3 bg-feedback-warning/10 border border-feedback-warning/30 text-feedback-warning rounded-xl flex items-start justify-between gap-3 text-xs"
      data-testid="dashboard-partial-error"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-feedback-warning" />
        <div>
          <span className="font-bold">Sebagian widget gagal diperbarui:</span>
          <ul className="list-disc list-inside mt-0.5 text-[11px] space-y-0.5 text-appText-muted dark:text-appText-darkMuted">
            {errorKeys.map((key) => (
              <li key={key}>
                <span className="font-semibold text-appText dark:text-appText-dark capitalize">{key}</span>:{' '}
                {partialErrors[key]}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="btn-secondary text-[11px] px-2.5 py-1 flex items-center gap-1 flex-shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Segarkan</span>
        </button>
      )}
    </div>
  );
}

/**
 * 5. Dashboard Meta Header: Last Updated Timestamp & Real vs Demo Indicator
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
    <div className="flex items-center justify-between flex-wrap gap-2 text-xs py-1">
      {/* Source Indicator */}
      <div className="flex items-center gap-1.5">
        {isRealData ? (
          <span
            data-testid="source-indicator-real"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-success/10 text-feedback-success border border-feedback-success/20"
          >
            <Database className="w-3 h-3" />
            <span>Database Live</span>
          </span>
        ) : (
          <span
            data-testid="source-indicator-demo"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
          >
            <Sparkles className="w-3 h-3" />
            <span>Demo Fixture (Dev)</span>
          </span>
        )}
      </div>

      {/* Timestamp & Refresh Button */}
      <div className="flex items-center gap-2 text-appText-muted dark:text-appText-darkMuted text-[11px]">
        <div className="flex items-center gap-1">
          <Clock className="w-3 h-3" />
          <span>Terakhir diperbarui: {formattedTime} WIB</span>
        </div>
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-1 hover:bg-gray-100 dark:hover:bg-surface-darkElevated rounded-lg transition-all text-appText-muted hover:text-primary"
            title="Segarkan data sekarang"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}
