import React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { cn } from '../../utils/cn';
import { resetViewportScrollToTop } from '../../utils/scrollReset';
import { preloadRouteByPath } from '../../utils/routePreloader';
import type { ShellKind } from '../../types/auth';
import { SidebarOrnamentLayer } from './SidebarOrnamentLayer';
import {
  hasCompletedInitialAppPaint,
  NX_MOTION_SPRINGS,
  shouldReduceMotion,
} from '../../utils/motionEngine';

export type BottomNavIconComponent = React.ComponentType<{
  className?: string;
  style?: React.CSSProperties;
  'aria-hidden'?: boolean | 'true' | 'false';
}>;

export interface FloatingBottomNavItem {
  path: string;
  labelId: string;
  labelAr: string;
  icon: BottomNavIconComponent;
  activeIcon?: BottomNavIconComponent;
  end?: boolean;
}

export interface FloatingBottomNavProps {
  items: FloatingBottomNavItem[];
  activeIndex: number;
  isAr: boolean;
  ariaLabel: string;
  testId: string;
  shellKind?: ShellKind;
}

const STATIC_ACTIVE_ICON_STYLE: React.CSSProperties = {
  color: '#000000',
  fill: '#000000',
};

/**
 * Fixed floating mobile bottom navigation dock whose surrounding surface dynamically
 * mirrors the active solar/prayer Hero Banner gradient across all portals and themes,
 * while rendering a clean, halo-free active icon with a static solid black (#000000) fill.
 */
export const FloatingBottomNav = React.memo(function FloatingBottomNav({
  items,
  activeIndex,
  isAr,
  ariaLabel,
  testId,
  shellKind = 'admin',
}: FloatingBottomNavProps) {
  const { visualTheme, heroDynamicStyle, sidebarDynamicStyle, sidebarWatermarkHex } =
    useActivePrayerTheme({ intervalMs: 60_000 });
  const reduce = shouldReduceMotion();
  const shouldAnimateActiveIcon = !reduce && hasCompletedInitialAppPaint();

  const heroBg = (heroDynamicStyle as Record<string, string>)['--nx-hero-bg'] ?? '';
  const activeBorder =
    (sidebarDynamicStyle as Record<string, string>)['--nx-sidebar-active-border'] ||
    'rgba(255, 255, 255, 0.24)';

  const dockDynamicStyle: React.CSSProperties = {
    ...heroDynamicStyle,
    ...sidebarDynamicStyle,
    background: heroBg,
    backgroundImage: heroBg,
    borderColor: activeBorder,
    boxShadow: '0 14px 36px rgba(10, 10, 10, 0.26), 0 4px 12px rgba(10, 10, 10, 0.14)',
  };

  return (
    <nav
      aria-label={ariaLabel}
      data-testid={testId}
      data-floating-nav="true"
      data-prayer-phase={visualTheme.phaseId}
      style={dockDynamicStyle}
      className="md:hidden fixed inset-x-3 sm:inset-x-6 bottom-[calc(14px+var(--safe-bottom,0px))] mx-auto max-w-[460px] z-40 overflow-hidden rounded-[30px] border text-white transition-[transform,opacity,background-image,border-color,box-shadow] duration-200 motion-reduce:transition-none"
    >
      <SidebarOrnamentLayer ornamentColor={sidebarWatermarkHex} glowClassName="hidden" />

      <div
        className="relative z-10 grid min-h-[68px] py-1.5 px-2 gap-1 items-center"
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item, idx) => {
          const InactiveIcon = item.icon;
          const ActiveIcon = item.activeIcon ?? item.icon;
          const isActive = activeIndex === idx;
          const displayLabel = isAr ? item.labelAr : item.labelId;
          const isMultiWordLabel = displayLabel.includes(' ') && displayLabel.length > 11;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onPointerEnter={() => preloadRouteByPath(item.path, shellKind)}
              onPointerDown={() => preloadRouteByPath(item.path, shellKind)}
              onTouchStart={() => preloadRouteByPath(item.path, shellKind)}
              onFocus={() => preloadRouteByPath(item.path, shellKind)}
              onClick={() => {
                if (isActive) {
                  resetViewportScrollToTop();
                }
              }}
              data-nx-motion-item="bottom-nav"
              className={({ isActive: linkActive }) =>
                cn(
                  'group relative flex flex-col items-center justify-center min-h-[50px] py-1.5 px-1 rounded-2xl bg-transparent select-none cursor-pointer transition-[transform,color] duration-200 ease-nx active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/75',
                  linkActive ? 'text-white' : 'text-white/85 hover:text-white'
                )
              }
            >
              {isActive ? (
                shouldAnimateActiveIcon ? (
                  <motion.span
                    data-bottom-nav-icon="active"
                    data-icon-variant="fill"
                    data-static-icon-color="#000000"
                    style={STATIC_ACTIVE_ICON_STYLE}
                    initial={{ scale: 0.88, y: 1 }}
                    animate={{ scale: 1, y: 0 }}
                    transition={NX_MOTION_SPRINGS.snappyTap}
                    className="inline-flex items-center justify-center w-8 h-8 shrink-0 text-[#000000]"
                  >
                    <ActiveIcon
                      aria-hidden="true"
                      style={STATIC_ACTIVE_ICON_STYLE}
                      className="w-[23px] h-[23px] transition-transform duration-200 scale-105"
                    />
                  </motion.span>
                ) : (
                  <span
                    data-bottom-nav-icon="active"
                    data-icon-variant="fill"
                    data-static-icon-color="#000000"
                    style={STATIC_ACTIVE_ICON_STYLE}
                    className="inline-flex items-center justify-center w-8 h-8 shrink-0 text-[#000000]"
                  >
                    <ActiveIcon
                      aria-hidden="true"
                      style={STATIC_ACTIVE_ICON_STYLE}
                      className="w-[23px] h-[23px] transition-transform duration-200 scale-105"
                    />
                  </span>
                )
              ) : (
                <span
                  data-bottom-nav-icon="inactive"
                  data-icon-variant="line"
                  className="inline-flex items-center justify-center w-8 h-8 shrink-0 text-white/85 group-hover:text-white transition-[color,transform] duration-200"
                >
                  <InactiveIcon
                    aria-hidden="true"
                    className="w-[21px] h-[21px]"
                  />
                </span>
              )}
              <span
                className={cn(
                  'mt-0.5 tracking-tight w-full text-center px-0.5 transition-colors duration-200',
                  isMultiWordLabel
                    ? 'text-[10px] sm:text-[11px] leading-[1.12] line-clamp-2 whitespace-normal break-words'
                    : 'text-[11px] leading-[1.2] truncate',
                  isActive ? 'font-semibold text-white' : 'font-medium text-white/85 group-hover:text-white'
                )}
              >
                {displayLabel}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
});
