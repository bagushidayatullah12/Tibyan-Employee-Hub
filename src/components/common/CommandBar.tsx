import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface CommandBarProps {
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  className?: string;
}

export function CommandBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari...',
  filters,
  primaryAction,
  secondaryActions,
  className,
}: CommandBarProps) {
  return (
    <div
      className={cn(
        'p-3 sm:p-4 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] neuo-card min-surface flex flex-col md:flex-row md:items-center justify-between gap-3',
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
        {onSearchChange !== undefined && (
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 absolute start-4 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
            <input
              type="text"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-11 ps-10 pe-4 text-sm neuo-search-input rounded-full"
            />
          </div>
        )}

        {filters && (
          <div className="flex items-center gap-2 flex-wrap">
            {filters}
          </div>
        )}
      </div>

      {(primaryAction || secondaryActions) && (
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </div>
  );
}
