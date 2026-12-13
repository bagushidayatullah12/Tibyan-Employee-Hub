import { useLayoutEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { NativeSelect } from '../ui/NativeSelect';
import { resetViewportScrollToTop, scheduleRouteScrollReset } from '../../utils/scrollReset';

export interface TablePaginationFooterProps {
  totalItems: number;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  itemLabelId?: string;
  itemLabelAr?: string;
  isAr?: boolean;
  pageSizeOptions?: Array<{ value: string; label: string }>;
  testIdPrefix?: string;
}

const DEFAULT_PAGE_SIZE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '50', label: '50' },
  { value: '100', label: '100' },
  { value: '200', label: 'Semua' },
];

/**
 * Shared table/list pagination footer that automatically resets viewport and shell scroll position
 * back to the top whenever the user changes page or page size.
 */
export function TablePaginationFooter({
  totalItems,
  currentPage,
  totalPages,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabelId = 'total data',
  itemLabelAr = 'سجل',
  isAr = false,
  pageSizeOptions,
  testIdPrefix = 'table-pagination',
}: TablePaginationFooterProps) {
  const [paginationScrollSeq, setPaginationScrollSeq] = useState(0);

  // Re-anchor scroll synchronously after the newly paginated rows/cards render and post-frame.
  useLayoutEffect(() => {
    if (paginationScrollSeq <= 0) return;
    return scheduleRouteScrollReset();
  }, [paginationScrollSeq, currentPage, pageSize]);

  const resolvedOptions =
    pageSizeOptions ||
    DEFAULT_PAGE_SIZE_OPTIONS.map((opt) =>
      opt.value === '200' ? { value: opt.value, label: isAr ? 'الكل' : 'Semua' } : opt
    );

  const startRow = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endRow = Math.min(currentPage * pageSize, totalItems);

  const handlePrev = () => {
    if (currentPage <= 1) return;
    resetViewportScrollToTop();
    setPaginationScrollSeq((seq) => seq + 1);
    onPageChange(Math.max(1, currentPage - 1));
  };

  const handleNext = () => {
    if (currentPage >= totalPages) return;
    resetViewportScrollToTop();
    setPaginationScrollSeq((seq) => seq + 1);
    onPageChange(Math.min(totalPages, currentPage + 1));
  };

  const handlePageSizeSelect = (val: string) => {
    resetViewportScrollToTop();
    setPaginationScrollSeq((seq) => seq + 1);
    onPageSizeChange(Number(val));
  };

  return (
    <div
      data-testid={testIdPrefix}
      className="p-3 sm:p-4 border-t border-[var(--nx-hairline)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--nx-ink)] font-medium text-center sm:text-start"
    >
      <div>
        {isAr ? (
          <>
            عرض الصفوف{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{startRow}</strong>{' '}
            إلى{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{endRow}</strong>{' '}
            من إجمالي{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{totalItems}</strong>{' '}
            {itemLabelAr}
          </>
        ) : (
          <>
            Menampilkan baris{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{startRow}</strong>{' '}
            sampai{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{endRow}</strong>{' '}
            dari{' '}
            <strong className="text-[var(--nx-ink)] font-mono font-bold nx-tabular">{totalItems}</strong>{' '}
            {itemLabelId}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2.5 sm:gap-3 w-full sm:w-auto">
        <div className="flex items-center gap-1.5">
          <span>{isAr ? 'صفوف لكل صفحة:' : 'Baris per halaman:'}</span>
          <NativeSelect
            aria-label={isAr ? 'صفوف لكل صفحة' : 'Baris per halaman'}
            value={String(pageSize)}
            onValueChange={handlePageSizeSelect}
            options={resolvedOptions}
            size="sm"
            className="w-24"
          />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid={`${testIdPrefix}-prev`}
            onClick={handlePrev}
            disabled={currentPage <= 1}
            className="p-1.5 rounded-xl bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
            title={isAr ? 'الصفحة السابقة' : 'Halaman Sebelumnya'}
            aria-label={isAr ? 'الصفحة السابقة' : 'Halaman Sebelumnya'}
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
          </button>

          <span className="px-2 font-medium nx-tabular" data-testid={`${testIdPrefix}-indicator`}>
            {isAr ? (
              <>
                صفحة <strong className="text-[var(--nx-ink)] font-mono">{currentPage}</strong> من{' '}
                <strong className="text-[var(--nx-ink)] font-mono">{totalPages}</strong>
              </>
            ) : (
              <>
                Halaman <strong className="text-[var(--nx-ink)] font-mono">{currentPage}</strong> dari{' '}
                <strong className="text-[var(--nx-ink)] font-mono">{totalPages}</strong>
              </>
            )}
          </span>

          <button
            type="button"
            data-testid={`${testIdPrefix}-next`}
            onClick={handleNext}
            disabled={currentPage >= totalPages}
            className="p-1.5 rounded-xl bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
            title={isAr ? 'الصفحة التالية' : 'Halaman Selanjutnya'}
            aria-label={isAr ? 'الصفحة التالية' : 'Halaman Selanjutnya'}
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
}
