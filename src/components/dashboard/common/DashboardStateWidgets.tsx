import {
  RotateCcw,
  AlertTriangle,
  FolderOpen,
  Database,
  Clock,
} from 'lucide-react';

/**
 * 1. Loading Skeleton for Dashboard Cards & Widgets
 */
export function DashboardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-6" data-testid="dashboard-skeleton">
      <div className="h-10 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[16px] w-1/3 opacity-80" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[16px] p-5 h-32 flex flex-col justify-between"
          >
            <div className="flex justify-between items-center">
              <div className="h-3 bg-[var(--nx-field)] rounded w-1/2" />
              <div className="w-8 h-8 rounded-xl bg-[var(--nx-field)]" />
            </div>
            <div className="space-y-2">
              <div className="h-6 bg-[var(--nx-field)] rounded w-1/3" />
              <div className="h-2 bg-[var(--nx-field)] rounded w-3/4" />
            </div>
          </div>
        ))}
      </div>
      <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[16px] p-6 h-48 opacity-75" />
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
      className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] p-10 text-center flex flex-col items-center justify-center space-y-3"
      data-testid="dashboard-empty-state"
    >
      <div className="w-12 h-12 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-text-3)]">
        <FolderOpen className="w-6 h-6" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-semibold text-[var(--nx-text)]">{title}</h3>
        <p className="text-xs text-[var(--nx-text-2)] mt-1">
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
      className="bg-[var(--nx-surface)] rounded-[20px] p-8 border border-[var(--nx-danger)]/30 text-center flex flex-col items-center justify-center space-y-3"
      data-testid="dashboard-error-state"
    >
      <div className="w-12 h-12 rounded-2xl bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <div className="max-w-md">
        <h3 className="text-sm font-semibold text-[var(--nx-danger)]">Gagal Memuat Data Dashboard</h3>
        <p className="text-xs text-[var(--nx-text-2)] mt-1 font-mono break-words">
          {message}
        </p>
      </div>
      <button
        onClick={onRetry}
        className="bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border border-transparent hover:border-[var(--nx-danger)] text-xs flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold transition-all active:scale-[0.98] cursor-pointer"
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
      className="bg-[var(--nx-warning-bg)] p-3.5 border border-[var(--nx-warning)]/30 text-[var(--nx-warning)] rounded-[16px] flex items-start justify-between gap-3 text-xs"
      data-testid="dashboard-partial-error"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--nx-warning)]" />
        <div>
          <span className="font-semibold">Sebagian widget gagal diperbarui:</span>
          <ul className="list-disc list-inside mt-0.5 text-[11px] space-y-0.5 text-[var(--nx-text-2)]">
            {errorKeys.map((key) => (
              <li key={key}>
                <span className="font-semibold text-[var(--nx-text)] capitalize">{key}</span>:{' '}
                {partialErrors[key]}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[11px] h-7 px-3 flex items-center gap-1 flex-shrink-0 rounded-full font-medium cursor-pointer transition-colors"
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
    <div className="flex items-center justify-between gap-2 text-xs py-2 px-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
      {/* Source Indicator */}
      <div className="flex items-center gap-1.5 min-w-0">
        {isRealData ? (
          <span
            data-testid="source-indicator-real"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-success)] border border-[var(--nx-hairline)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)] shrink-0" />
            <Database className="w-3 h-3 text-[var(--nx-success)] shrink-0" />
            <span className="truncate">Data Terkini</span>
          </span>
        ) : (
          <span
            data-testid="source-indicator-demo"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface)] text-[var(--nx-warning)] border border-[var(--nx-hairline)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-warning)] shrink-0" />
            <Database className="w-3 h-3 text-[var(--nx-warning)] shrink-0" />
            <span className="truncate">Mode Simulasi</span>
          </span>
        )}
      </div>

      {/* Timestamp & Refresh Button */}
      <div className="flex items-center gap-2 text-[var(--nx-text-2)] text-[11px] sm:text-xs shrink-0">
        <div className="flex items-center gap-1.5 font-medium">
          <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--nx-text-3)] shrink-0" />
          <span className="hidden xs:inline">Terakhir diperbarui:</span>
          <span className="font-mono font-semibold text-[var(--nx-text)] nx-tabular">{formattedTime} WIB</span>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="w-7 h-7 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-text-2)] hover:text-[var(--nx-brand)] hover:border-[var(--nx-hairline-strong)] transition-colors disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            title="Segarkan data sekarang"
          >
            <RotateCcw className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isRefreshing ? 'animate-spin text-[var(--nx-brand)]' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}

