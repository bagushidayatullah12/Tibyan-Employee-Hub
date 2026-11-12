import React from 'react';
import { cn } from '@/utils/cn';

export interface ProgressArcProps {
  value: number;
  label: string;
  sublabel?: string;
  centerValueText?: string;
  variant?: 'on-hero' | 'on-canvas';
  size?: number;
  strokeWidth?: number;
  topIcon?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

/**
 * Radial ProgressArc (--nx-*):
 * - Track in `--nx-hero-divider` (hero) or `--nx-hairline-strong` (canvas)
 * - Active arc in white (hero) or `--nx-ink` (canvas) with `stroke-dashoffset` transition
 * - Gold-2 (`--nx-gold-2`) r=8 endpoint dot
 * - Horizontal centered numeric readout (`tabular-nums`, font-weight >= 500)
 */
export function ProgressArc({
  value,
  label,
  sublabel,
  centerValueText,
  variant = 'on-hero',
  size = 196,
  strokeWidth = 6,
  topIcon,
  ariaLabel,
  className,
}: ProgressArcProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const roundedValue = Math.round(clamped);

  const cx = size / 2;
  const cy = size / 2;
  const radius = Math.max(24, (size - 32) / 2);

  // 240° sweep from 150° (bottom-left) clockwise over top apex (270°) to 390° (bottom-right)
  const startDeg = 150;
  const sweepDeg = 240;
  const endDeg = startDeg + sweepDeg;

  const startPt = polarToCartesian(cx, cy, radius, startDeg);
  const endPt = polarToCartesian(cx, cy, radius, endDeg);

  const arcPath = `M ${startPt.x.toFixed(2)} ${startPt.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;
  const totalLength = 2 * Math.PI * radius * (sweepDeg / 360);
  const progressOffset = totalLength * (1 - clamped / 100);

  const tipDeg = startDeg + (clamped / 100) * sweepDeg;
  const tipPt = polarToCartesian(cx, cy, radius, tipDeg);

  const onHero = variant === 'on-hero';

  return (
    <div
      role="img"
      aria-label={ariaLabel || `${label}: ${roundedValue}%`}
      className={cn(
        'relative inline-flex items-center justify-center select-none',
        onHero ? 'text-[var(--nx-hero-text)]' : 'text-[var(--nx-text)]',
        className
      )}
      style={{ width: size, height: Math.round(size * 0.88) }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        className="overflow-visible -mt-2"
      >
        <path
          d={arcPath}
          fill="none"
          stroke={onHero ? 'var(--nx-hero-divider)' : 'var(--nx-hairline-strong)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          d={arcPath}
          fill="none"
          stroke={onHero ? '#FFFFFF' : 'var(--nx-ink)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={totalLength}
          strokeDashoffset={progressOffset}
          className="transition-[stroke-dashoffset] duration-[400ms] ease-[var(--nx-ease)] motion-reduce:transition-none"
        />
        <circle
          cx={tipPt.x}
          cy={tipPt.y}
          r={8}
          fill="var(--nx-gold-2)"
          stroke={onHero ? '#0B3E22' : 'var(--nx-surface)'}
          strokeWidth={2.5}
        />
      </svg>

      {topIcon && (
        <div
          aria-hidden="true"
          className={cn(
            'absolute top-0 left-1/2 -translate-x-1/2 w-10 h-10 rounded-full flex items-center justify-center border',
            onHero
              ? 'bg-[var(--nx-hero-text)] text-[#0F4C2A] border-white/40'
              : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
          )}
        >
          {topIcon}
        </div>
      )}

      {/* Horizontal centered value & label (D7) */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pt-3 pointer-events-none">
        {sublabel && (
          <span
            className={cn(
              'text-[11px] font-normal leading-tight mb-1 truncate max-w-[20ch]',
              onHero ? 'text-[var(--nx-hero-text)]/85' : 'text-[var(--nx-text-2)]'
            )}
          >
            {sublabel}
          </span>
        )}
        <span
          className={cn(
            'leading-[1.15] font-medium nx-tabular tracking-tight',
            centerValueText ? 'text-[22px] sm:text-[24px]' : 'text-[30px]'
          )}
        >
          {centerValueText ?? `${roundedValue}%`}
        </span>
        <span
          className={cn(
            'text-xs font-normal leading-snug mt-1 max-w-[18ch]',
            onHero ? 'text-[var(--nx-hero-text)]/85' : 'text-[var(--nx-text-2)]'
          )}
        >
          {label}
        </span>
      </div>
    </div>
  );
}
