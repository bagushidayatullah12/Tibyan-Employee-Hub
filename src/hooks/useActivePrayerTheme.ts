import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
import { usePrayerLocationStore } from '@/stores/usePrayerLocationStore';
import { useUIStore } from '@/stores/useUIStore';
import type { ThemeMode } from '@/types/common';
import {
  getNextPrayerStatus,
  type PrayerTimeVisualTheme,
} from '@/utils/prayerTimes';

export interface UseActivePrayerThemeOptions {
  /** Override date (e.g. deterministic tests or previews); takes precedence over simulator & system clock. */
  referenceDate?: Date;
  /** Live clock refresh interval in milliseconds when not overridden (default: 1000ms). */
  intervalMs?: number;
}

function resolveIsDarkMode(theme: ThemeMode): boolean {
  if (typeof document === 'undefined') return false;
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return (
    document.documentElement.classList.contains('dark') ||
    (typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches))
  );
}

const PRAYER_STATUS_CACHE_MAX = 12;
const prayerStatusSecondCache = new Map<string, ReturnType<typeof getNextPrayerStatus>>();

function getCachedPrayerStatus(
  now: Date,
  coords: {
    latitude: number;
    longitude: number;
    timezoneOffset: number;
    elevation?: number;
  }
) {
  const secondBucket = Math.floor(now.getTime() / 1000);
  const key = `${secondBucket}|${coords.latitude.toFixed(4)}|${coords.longitude.toFixed(4)}|${coords.timezoneOffset}|${coords.elevation ?? 0}`;
  const cached = prayerStatusSecondCache.get(key);
  if (cached) {
    return cached;
  }
  const computed = getNextPrayerStatus(now, coords);
  if (prayerStatusSecondCache.size >= PRAYER_STATUS_CACHE_MAX) {
    const oldestKey = prayerStatusSecondCache.keys().next().value;
    if (oldestKey !== undefined) {
      prayerStatusSecondCache.delete(oldestKey);
    }
  }
  prayerStatusSecondCache.set(key, computed);
  return computed;
}

/**
 * Provides synchronized real-time solar prayer phase visual tokens shared between HeroHeader,
 * desktop Sidebars (Admin & Employee), and downstream UI surfaces.
 */
export function useActivePrayerTheme(options: UseActivePrayerThemeOptions = {}) {
  const { referenceDate, intervalMs = 1000 } = options;

  const devSimulatedDate = useDevPrayerSimulatorStore((s) => s.simulatedDate);
  const activeEffectiveDate = referenceDate || devSimulatedDate || null;

  const [now, setNow] = useState<Date>(() => activeEffectiveDate || new Date());
  const prevEffectiveDateRef = useRef<Date | null>(activeEffectiveDate);
  const [systemDarkTick, setSystemDarkTick] = useState(0);

  useEffect(() => {
    const prevEffectiveDate = prevEffectiveDateRef.current;
    prevEffectiveDateRef.current = activeEffectiveDate;

    if (activeEffectiveDate) {
      if (prevEffectiveDate?.getTime() !== activeEffectiveDate.getTime()) {
        setNow(activeEffectiveDate);
      }
      return;
    }

    if (prevEffectiveDate !== null) {
      setNow(new Date());
    }

    const timer = setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeEffectiveDate, intervalMs]);

  const theme = useUIStore((s) => s.theme);

  useEffect(() => {
    if (theme !== 'system' || typeof document === 'undefined') return;
    const bump = () => setSystemDarkTick((prev) => prev + 1);

    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(bump)
        : null;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    const mediaQuery =
      typeof window !== 'undefined'
        ? window.matchMedia?.('(prefers-color-scheme: dark)')
        : null;
    mediaQuery?.addEventListener?.('change', bump);

    return () => {
      observer?.disconnect();
      mediaQuery?.removeEventListener?.('change', bump);
    };
  }, [theme]);

  const isDarkMode = useMemo(() => {
    void systemDarkTick;
    return resolveIsDarkMode(theme);
  }, [theme, systemDarkTick]);

  const locationType = usePrayerLocationStore((s) => s.type);
  const locationDisplayNameId = usePrayerLocationStore((s) => s.displayNameId);
  const locationDisplayNameAr = usePrayerLocationStore((s) => s.displayNameAr);
  const locationLatitude = usePrayerLocationStore((s) => s.latitude);
  const locationLongitude = usePrayerLocationStore((s) => s.longitude);
  const locationTimezoneOffset = usePrayerLocationStore((s) => s.timezoneOffset);
  const locationTimezoneLabel = usePrayerLocationStore((s) => s.timezoneLabel);
  const locationElevationMeters = usePrayerLocationStore((s) => s.elevationMeters);
  const locationIsCustom = usePrayerLocationStore((s) => s.isCustom);

  const locationCoords = useMemo(
    () => ({
      latitude: locationLatitude,
      longitude: locationLongitude,
      timezoneOffset: locationTimezoneOffset,
      elevation: locationElevationMeters,
    }),
    [locationLatitude, locationLongitude, locationTimezoneOffset, locationElevationMeters]
  );

  const prayerLocation = useMemo(
    () => ({
      type: locationType,
      displayNameId: locationDisplayNameId,
      displayNameAr: locationDisplayNameAr,
      latitude: locationLatitude,
      longitude: locationLongitude,
      timezoneOffset: locationTimezoneOffset,
      timezoneLabel: locationTimezoneLabel,
      elevationMeters: locationElevationMeters,
      isCustom: locationIsCustom,
    }),
    [
      locationType,
      locationDisplayNameId,
      locationDisplayNameAr,
      locationLatitude,
      locationLongitude,
      locationTimezoneOffset,
      locationTimezoneLabel,
      locationElevationMeters,
      locationIsCustom,
    ]
  );

  const prayerStatus = useMemo(
    () => getCachedPrayerStatus(now, locationCoords),
    [now, locationCoords]
  );

  const visualTheme: PrayerTimeVisualTheme = prayerStatus.visualTheme;

  const heroDynamicStyle = useMemo(() => {
    const bg = isDarkMode ? visualTheme.heroBgDark : visualTheme.heroBgLight;
    const sidebarBg = isDarkMode ? visualTheme.sidebarBgDark : visualTheme.sidebarBgLight;
    return {
      '--nx-hero-bg': bg,
      '--nx-sidebar-bg': sidebarBg,
      '--nx-hero-ink-accent': visualTheme.heroInkAccent,
      '--nx-prayer-banner-bg': visualTheme.prayerBannerBg,
      '--nx-prayer-banner-hover': visualTheme.prayerBannerHoverBg,
      '--nx-prayer-banner-border': visualTheme.prayerBannerBorder,
      '--nx-prayer-accent': visualTheme.prayerAccentColor,
      '--nx-prayer-emblem-bg': visualTheme.prayerEmblemBg,
      '--nx-prayer-emblem-fg': visualTheme.prayerEmblemFg,
    } as React.CSSProperties;
  }, [isDarkMode, visualTheme]);

  const sidebarDynamicStyle = useMemo(() => {
    const bg = isDarkMode ? visualTheme.heroBgDark : visualTheme.heroBgLight;
    const sidebarBg = isDarkMode ? visualTheme.sidebarBgDark : visualTheme.sidebarBgLight;
    return {
      '--nx-hero-bg': bg,
      '--nx-sidebar-bg': sidebarBg,
      '--nx-sidebar-glow': isDarkMode ? visualTheme.sidebarGlowDark : visualTheme.sidebarGlowLight,
      '--nx-sidebar-accent': isDarkMode ? visualTheme.sidebarAccentColorDark : visualTheme.sidebarAccentColorLight,
      '--nx-sidebar-accent-soft': isDarkMode ? visualTheme.sidebarAccentSoftDark : visualTheme.sidebarAccentSoftLight,
      '--nx-sidebar-active-bg': isDarkMode ? visualTheme.sidebarActiveBgDark : visualTheme.sidebarActiveBgLight,
      '--nx-sidebar-active-border': isDarkMode ? visualTheme.sidebarActiveBorderDark : visualTheme.sidebarActiveBorderLight,
      '--nx-sidebar-hover-bg': isDarkMode ? visualTheme.sidebarHoverBgDark : visualTheme.sidebarHoverBgLight,
      '--nx-sidebar-hover-border': isDarkMode ? visualTheme.sidebarHoverBorderDark : visualTheme.sidebarHoverBorderLight,
      '--nx-sidebar-indicator': isDarkMode ? visualTheme.sidebarIndicatorDark : visualTheme.sidebarIndicatorLight,
      backgroundImage: sidebarBg,
    } as React.CSSProperties;
  }, [isDarkMode, visualTheme]);

  const sidebarWatermarkHex = isDarkMode
    ? visualTheme.sidebarWatermarkHexDark
    : visualTheme.sidebarWatermarkHexLight;

  // Light mode uses the interpolated Hero mid-sky hex (clamped <= 0.12 luminance for >= 4.5:1 contrast on white);
  // Dark mode uses the luminous Hero accent tint for legible crisp ring borders on dark surfaces.
  const heroRingColor = isDarkMode
    ? visualTheme.prayerAccentColor
    : visualTheme.statusBarHexLight;

  return useMemo(
    () => ({
      now,
      activeEffectiveDate,
      prayerLocation,
      locationCoords,
      prayerStatus,
      visualTheme,
      isDarkMode,
      heroDynamicStyle,
      sidebarDynamicStyle,
      sidebarWatermarkHex,
      heroRingColor,
    }),
    [
      now,
      activeEffectiveDate,
      prayerLocation,
      locationCoords,
      prayerStatus,
      visualTheme,
      isDarkMode,
      heroDynamicStyle,
      sidebarDynamicStyle,
      sidebarWatermarkHex,
      heroRingColor,
    ]
  );
}
