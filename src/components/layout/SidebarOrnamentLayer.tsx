import { memo, useId } from 'react';
import { cn } from '@/utils/cn';

export interface SidebarOrnamentLayerProps {
  /** Retained for backwards compatibility with legacy callers; noise grain is strictly monochromatic. */
  ornamentColor?: string;
  /** Retained for backwards compatibility with legacy callers; no radial/line ornaments are rendered. */
  glowClassName?: string;
  /** Optional class override for positioning or sizing on host surfaces. */
  className?: string;
}

/**
 * Renders a subtle, uniform monochromatic fine noise/grain texture overlay
 * shared across Hero Banner, Desktop Sidebars, and Mobile Bottom Navbar.
 * Strictly excludes geometric patterns, decorative lines, and ornamental motifs.
 */
export const SidebarOrnamentLayer = memo(function SidebarOrnamentLayer({
  ornamentColor: _ornamentColor,
  glowClassName: _glowClassName,
  className,
}: SidebarOrnamentLayerProps) {
  const rawId = useId();
  const filterId = `nx-noise-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div
      data-testid="sidebar-ornament-layer"
      data-ornament-style="subtle-noise-grain"
      data-noise-texture="subtle-monochromatic-grain"
      className={cn(
        'pointer-events-none absolute inset-0 z-[1] select-none overflow-hidden',
        className
      )}
      style={{
        opacity: 0.78,
        mixBlendMode: 'normal',
        contain: 'strict',
        transform: 'translateZ(0)',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
      }}
      aria-hidden="true"
    >
      <svg
        width="100%"
        height="100%"
        className="w-full h-[760px] md:h-full min-h-full block pointer-events-none transform-gpu"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter
            id={filterId}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="1.45"
              numOctaves="3"
              seed="7"
              stitchTiles="stitch"
            />
            <feColorMatrix
              type="matrix"
              values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  1 0 0 0 0"
            />
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0 0 0.08 0.25 0.42 0.5 0.58 0.75 0.92 1 1" />
              <feFuncG type="table" tableValues="0 0 0.08 0.25 0.42 0.5 0.58 0.75 0.92 1 1" />
              <feFuncB type="table" tableValues="0 0 0.08 0.25 0.42 0.5 0.58 0.75 0.92 1 1" />
              <feFuncA
                type="table"
                tableValues="0.14 0.12 0.09 0.065 0.04 0.005 0.035 0.055 0.075 0.095 0.11"
              />
            </feComponentTransfer>
          </filter>
        </defs>
        <rect width="100%" height="100%" fill="#808080" filter={`url(#${filterId})`} />
      </svg>
    </div>
  );
});

export const SubtleNoiseTextureLayer = SidebarOrnamentLayer;
