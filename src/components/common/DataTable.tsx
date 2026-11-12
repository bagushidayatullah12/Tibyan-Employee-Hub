import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface ColumnHeader {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  width?: string;
}

export interface DataTableProps {
  headers: ColumnHeader[];
  children: ReactNode;
  caption?: string;
  className?: string;
  stickyHeader?: boolean;
}

export function DataTable({
  headers,
  children,
  caption,
  className,
  stickyHeader = false,
}: DataTableProps) {
  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] neuo-table-wrapper min-data-surface',
        className
      )}
    >
      <div className="overflow-x-auto w-full">
        <table className="w-full text-start border-collapse text-xs sm:text-sm tabular-nums">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead
            className={cn(
              'border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)] text-[var(--nx-text-2)] font-medium text-[13px] select-none',
              stickyHeader && 'sticky top-0 z-10'
            )}
          >
            <tr>
              {headers.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  style={col.width ? { width: col.width } : undefined}
                  className={cn(
                    'px-4 py-3.5 font-medium whitespace-nowrap',
                    col.align === 'center' && 'text-center',
                    col.align === 'right' && 'text-end'
                  )}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nx-hairline)] font-normal text-[var(--nx-text)] tabular-nums">
            {children}
          </tbody>
        </table>
      </div>
    </div>
  );
}
