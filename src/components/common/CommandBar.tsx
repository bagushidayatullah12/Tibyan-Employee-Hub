// [Prinsip: 03. Usability] - Bilah perintah pencarian & aksi cepat yang efisien dalam satu baris tanpa kebingungan navigasi.
// [Prinsip: 06. User Goal] - Menempatkan aksi utama (primaryAction) dan filter tugas inti secara langsung pada area atas halaman.
// [Prinsip: 21. Jobs to Be Done (JTBD)] - Membantu admin/pegawai mengeksekusi pencarian, filter, dan ekspor langsung dari konteks halaman.
// [Prinsip: 47. Responsive Design] - Tata letak otomatis menumpuk rapi dari mobile kolom tunggal ke baris desktop (flex-col -> md:flex-row).
// [Prinsip: 56. Fitts's Law] - Kotak pencarian h-11 (44px) dan tombol bersihkan teks minimal 44x44px ramah sentuhan.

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
        'p-3.5 sm:p-4 rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] neuo-card min-surface flex flex-col md:flex-row md:items-center justify-between gap-3',
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
        {onSearchChange !== undefined && (
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 absolute start-4 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full h-11 ps-10 pe-11 text-sm neuo-search-input rounded-full"
            />
            {Boolean(searchValue) && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Bersihkan kata kunci pencarian"
                className="absolute end-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] opacity-70 hover:opacity-100 cursor-pointer"
              >
                <span aria-hidden="true" className="text-base leading-none font-semibold">×</span>
              </button>
            )}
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
