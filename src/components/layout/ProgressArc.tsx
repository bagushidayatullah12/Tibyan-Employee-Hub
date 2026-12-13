import React, { useEffect, useRef } from 'react';
import { cn } from '@/utils/cn';
import {
  hasCompletedInitialAppPaint,
  runAnimeSvgArcDraw,
  schedulePostLayoutFrame,
} from '@/utils/motionEngine';

export interface ProgressArcProps {
  value: number;
  label: string;
  sublabel?: string;
  centerValueText?: string;
  /** Optional unit suffix rendered inline at baseline next to `centerValueText` (e.g. "WIB") */
  centerUnitText?: string;
  /** Optional tertiary caption seated cleanly across the open bottom mouth of the 240° arc */
  bottomNote?: string;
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
 * - Proportional chord-safe 3-tier hierarchy inside the circle + optional open-mouth bottom note
 */
export function ProgressArc({
  value,
  label,
  sublabel,
  centerValueText,
  centerUnitText,
  bottomNote,
  variant = 'on-hero',
  size = 216,
  strokeWidth = 5,
  topIcon,
  ariaLabel,
  className,
}: ProgressArcProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  const roundedValue = Math.round(clamped);

  // Explicit geometric safe-zone computation so inner text & bottom open-mouth note never collide with the arc
  const dotOverhang = 11; // Covers r=8 tip medallion + 2.5px halo stroke
  const radius = Math.max(24, (size - dotOverhang * 2) / 2);
  const topBadgeSize = topIcon ? Math.round(Math.min(34, Math.max(26, size * 0.145))) : 0;
  const arcTopOffset = topIcon ? Math.ceil(topBadgeSize / 2) + 2 : dotOverhang;

  const cx = size / 2;
  const cy = arcTopOffset + radius;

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
  const activePathRef = useRef<SVGPathElement>(null);
  const tipCircleRef = useRef<SVGCircleElement>(null);
  const prevOffsetRef = useRef<number>(totalLength);

  useEffect(() => {
    const previous = prevOffsetRef.current;
    prevOffsetRef.current = progressOffset;
    if (!hasCompletedInitialAppPaint()) return;
    return schedulePostLayoutFrame(() =>
      runAnimeSvgArcDraw(
        activePathRef.current,
        tipCircleRef.current,
        progressOffset,
        previous,
        totalLength
      )
    );
  }, [progressOffset, totalLength]);

  // Bottom arc tips lie at cy + radius * sin(30°) = cy + 0.5 * radius
  const bottomTipY = cy + radius * 0.5;
  const svgHeight = Math.ceil(bottomTipY + (bottomNote ? 28 : dotOverhang + 6));

  // Inner stack vertical & lateral safe chord bounds
  const innerTopInset = topIcon ? arcTopOffset + Math.ceil(topBadgeSize / 2) + 6 : arcTopOffset + Math.round(size * 0.08);
  const innerBottomInset = bottomNote ? 28 : 12;
  const safeInnerWidth = Math.round(radius * 1.62);
  const safeEyebrowWidth = Math.round(radius * 1.38);
  const safeBottomMouthWidth = Math.round(radius * 1.56);

  const onHero = variant === 'on-hero';
  const isCompactCenter = Boolean(centerUnitText) || (centerValueText ? centerValueText.length <= 8 : false);

  return (
    <div
      role="img"
      aria-label={ariaLabel || `${label}: ${roundedValue}%`}
      data-arc-size={size}
      data-arc-radius={Math.round(radius)}
      className={cn(
        'relative inline-block select-none',
        onHero ? 'text-[var(--nx-hero-text)]' : 'text-[var(--nx-ink)]',
        className
      )}
      style={{ width: size, height: svgHeight }}
    >
      <svg
        width={size}
        height={svgHeight}
        viewBox={`0 0 ${size} ${svgHeight}`}
        aria-hidden="true"
        className="block overflow-visible"
      >
        <path
          d={arcPath}
          fill="none"
          stroke={onHero ? 'var(--nx-hero-divider)' : 'var(--nx-hairline-strong)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          ref={activePathRef}
          d={arcPath}
          fill="none"
          stroke={onHero ? '#FFFFFF' : 'var(--nx-ink)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={totalLength}
          strokeDashoffset={progressOffset}
          className="transition-[stroke-dashoffset] duration-400 ease-nx motion-reduce:transition-none"
        />
        <circle
          ref={tipCircleRef}
          cx={tipPt.x}
          cy={tipPt.y}
          r={8}
          fill={onHero ? 'var(--nx-gold-2)' : 'var(--nx-ink)'}
          stroke={onHero ? 'var(--nx-hero-ink-accent, #0B3E22)' : 'var(--nx-surface)'}
          strokeWidth={2.5}
        />
      </svg>

      {topIcon && (
        <div
          aria-hidden="true"
          data-arc-slot="top-icon"
          style={{
            top: Math.max(0, arcTopOffset - Math.round(topBadgeSize / 2)),
            width: topBadgeSize,
            height: topBadgeSize,
          }}
          className={cn(
            'absolute left-1/2 -translate-x-1/2 rounded-full flex items-center justify-center border-2',
            onHero
              ? 'bg-white text-[var(--nx-hero-ink-accent,#0F4C2A)] border-[var(--nx-hero-ink-accent,#0F4C2A)]'
              : 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border-[var(--nx-hairline)]'
          )}
        >
          {topIcon}
        </div>
      )}

      {/* 3-Tier Hierarchical Center Stack bounded strictly inside the circular chord safe-zone */}
      <div
        data-arc-slot="center-stack"
        style={{
          top: innerTopInset,
          bottom: innerBottomInset,
          maxWidth: safeInnerWidth,
        }}
        className="absolute left-1/2 -translate-x-1/2 w-full flex flex-col items-center justify-center text-center px-2 pointer-events-none"
      >
        {sublabel && (
          <span
            data-arc-slot="eyebrow"
            style={{ maxWidth: safeEyebrowWidth }}
            className={cn(
              'text-[11px] font-medium leading-tight mb-1 truncate',
              onHero ? 'text-[var(--nx-hero-text)]/80' : 'text-[var(--nx-ink)]/75'
            )}
          >
            {sublabel}
          </span>
        )}
        <div
          dir={centerUnitText ? 'ltr' : undefined}
          className="inline-flex items-baseline justify-center gap-1 max-w-full"
        >
          <span
            data-arc-slot="primary-value"
            className={cn(
              'leading-[1.04] nx-tabular tracking-[-0.025em]',
              centerValueText
                ? isCompactCenter
                  ? 'text-[30px] sm:text-[32px] font-semibold'
                  : 'text-[23px] sm:text-[25px] font-semibold'
                : 'text-[34px] sm:text-[36px] font-medium'
            )}
          >
            {centerValueText ?? `${roundedValue}%`}
          </span>
          {centerUnitText && (
            <span
              data-arc-slot="primary-unit"
              className={cn(
                'text-[11px] font-medium tracking-[0.03em] shrink-0',
                onHero ? 'text-[var(--nx-hero-text)]/75' : 'text-[var(--nx-ink)]/70'
              )}
            >
              {centerUnitText}
            </span>
          )}
        </div>
        <span
          data-arc-slot="supporting-label"
          className={cn(
            'text-[12.5px] sm:text-[13px] font-medium leading-[1.3] mt-1.5 nx-tabular max-w-full',
            onHero ? 'text-[var(--nx-hero-text)]/95' : 'text-[var(--nx-ink)]/90'
          )}
        >
          {label}
        </span>
      </div>

      {bottomNote && (
        <div
          data-arc-slot="bottom-note"
          style={{ maxWidth: safeBottomMouthWidth }}
          className={cn(
            'absolute bottom-0.5 left-1/2 -translate-x-1/2 w-full text-center pointer-events-none px-1',
            'text-[11px] font-normal leading-tight truncate nx-tabular',
            onHero ? 'text-[var(--nx-hero-text)]/75' : 'text-[var(--nx-ink)]/70'
          )}
        >
          {bottomNote}
        </div>
      )}
    </div>
  );
}
