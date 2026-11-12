import React from 'react';
import {
  MoveHorizontal,
  MapPin,
  Target,
  ArrowLeftRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export interface TableSideScrollSliderProps {
  position?: 'top' | 'bottom';
  scrollPercent: number;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  onScrollLeft: () => void;
  onScrollRight: () => void;
  onScrollToStart: () => void;
  onScrollToEnd: () => void;
  onSliderChange: (val: number) => void;
  onWheel?: (e: React.WheelEvent<HTMLDivElement>) => void;
  testIdPrefix?: string;
  startLabel?: string;
  endLabel?: string;
  isAr?: boolean;
}

export function TableSideScrollSlider({
  position = 'top',
  scrollPercent,
  canScrollLeft,
  canScrollRight,
  onScrollLeft,
  onScrollRight,
  onScrollToStart,
  onScrollToEnd,
  onSliderChange,
  onWheel,
  testIdPrefix = 'table-slider',
  startLabel,
  endLabel,
  isAr = false,
}: TableSideScrollSliderProps) {
  const displayPercent = Math.round(scrollPercent);
  const resolvedStartLabel =
    startLabel || (isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: No & Nama)');
  const resolvedEndLabel =
    endLabel || (isAr ? 'الطرف الأيسر (الإجراءات)' : 'Ujung Kanan (Status & Aksi Terlihat)');

  return (
    <div
      onWheel={onWheel}
      data-testid={`${testIdPrefix}-bar-${position}`}
      className={`px-4 py-2.5 bg-[var(--nx-field)] border-[var(--nx-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs select-none ${
        position === 'top' ? 'border-b rounded-t-[20px]' : 'border-t rounded-b-[20px]'
      }`}
    >
      {/* Label & Status Pill */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--nx-text)]">
          <MoveHorizontal className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
          <span className="text-[11px] font-semibold text-[var(--nx-brand)]">
            {position === 'top'
              ? isAr
                ? 'شريط التمرير الجانبي (أعلى)'
                : 'Side-Scroll Atas'
              : isAr
              ? 'شريط التمرير الجانبي (أسفل)'
              : 'Side-Scroll Bawah'}
            :
          </span>
        </div>

        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-[var(--nx-hairline)] bg-[var(--nx-surface)] text-[var(--nx-text-2)] transition-colors tabular-nums">
          {displayPercent <= 2 ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 shrink-0" />
              <span>{resolvedStartLabel}</span>
            </span>
          ) : displayPercent >= 98 ? (
            <span className="inline-flex items-center gap-1">
              <Target className="w-3 h-3 shrink-0" />
              <span>{resolvedEndLabel}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <ArrowLeftRight className="w-3 h-3 shrink-0" />
              <span>{isAr ? `تم التمرير ${displayPercent}%` : `Tergeser ${displayPercent}%`}</span>
            </span>
          )}
        </span>
      </div>

      {/* Controls: Prev, Range Slider, Next, Jump to End */}
      <div className="flex items-center gap-2 flex-1 max-w-lg min-w-[260px]">
        {/* Jump to start */}
        <button
          type="button"
          onClick={onScrollToStart}
          disabled={!canScrollLeft}
          className="p-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--nx-hairline-strong)] cursor-pointer transition-colors"
          title={isAr ? 'انتقال إلى البداية' : 'Geser ke Awal (Paling Kiri)'}
          aria-label={isAr ? 'انتقال إلى البداية' : 'Geser ke Awal'}
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>

        {/* Step left */}
        <button
          type="button"
          onClick={onScrollLeft}
          disabled={!canScrollLeft}
          className="px-3 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--nx-hairline-strong)] cursor-pointer flex items-center gap-1 text-[11px] font-medium transition-colors"
          title={isAr ? 'تمرير لليمين' : 'Geser Kiri (-300px)'}
          aria-label={isAr ? 'تمرير لليمين' : 'Geser Kiri'}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isAr ? 'يمين' : 'Kiri'}</span>
        </button>

        {/* Range Slider Track (1:1 Instant Sub-Pixel Tracking) */}
        <div className="flex-1 flex items-center gap-2 px-1.5 py-1">
          <input
            type="range"
            min={0}
            max={100}
            step={0.1}
            value={scrollPercent}
            onChange={(e) => onSliderChange(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, var(--nx-brand) 0%, var(--nx-brand) ${scrollPercent}%, var(--nx-hairline-strong) ${scrollPercent}%, var(--nx-hairline-strong) 100%)`,
            }}
            className="employee-table-range-slider w-full rounded-full cursor-pointer accent-[var(--nx-brand)]"
            title={`Geser kolom tabel: ${displayPercent}%`}
            aria-label={`Slider posisi kolom tabel ${position}`}
          />
        </div>

        {/* Step right */}
        <button
          type="button"
          onClick={onScrollRight}
          disabled={!canScrollRight}
          className="px-3 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--nx-hairline-strong)] cursor-pointer flex items-center gap-1 text-[11px] font-medium transition-colors"
          title={isAr ? 'تمرير لليسار' : 'Geser Kanan (+300px)'}
          aria-label={isAr ? 'تمرير لليسار' : 'Geser Kanan'}
        >
          <span className="hidden sm:inline">{isAr ? 'يسار' : 'Kanan'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {/* Jump to end (Status & Aksi) */}
        <button
          type="button"
          onClick={onScrollToEnd}
          disabled={!canScrollRight}
          className="px-3.5 py-1 rounded-full text-[11px] font-medium bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100 disabled:cursor-not-allowed flex items-center gap-1 transition-opacity cursor-pointer shrink-0"
          title={isAr ? 'انتقال إلى النهاية' : 'Geser ke Ujung Kanan (Lihat Status & Aksi)'}
          aria-label={isAr ? 'انتقال إلى النهاية' : 'Geser ke Ujung Kanan'}
        >
          <span>{isAr ? 'الطرف الأيسر' : 'Ujung Kanan'}</span>
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
