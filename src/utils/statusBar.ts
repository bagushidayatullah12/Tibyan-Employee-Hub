import { StatusBar, Style } from '@capacitor/status-bar';
import { getPrayerTimeVisualTheme } from './prayerTimes';

export type StatusBarSurface = 'light' | 'dark' | 'hero';

function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.Capacitor?.isNativePlatform?.()) return true;
    if (typeof window.TibyanNativeAndroid?.isNativeApk === 'function') {
      return Boolean(window.TibyanNativeAndroid.isNativeApk());
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Synchronizes Android/iOS native status bar icon polarity and background color
 * cleanly with the underlying surface:
 * - `'hero'`: dynamic atmospheric prayer color -> light (white) status bar icons
 * - `'dark'`: dark background -> light (white) status bar icons
 * - `'light'`: light `#F7F7F7` / `#FFFFFF` surface -> dark status bar icons
 * Pure safe no-op on web / test runtimes without crashing.
 */
export async function syncStatusBarForSurface(
  surface: StatusBarSurface,
  referenceDate?: Date
): Promise<void> {
  const useLightIcons = surface === 'hero' || surface === 'dark';
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.statusBarSurface = surface;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      if (surface === 'hero') {
        const prayerTheme = getPrayerTimeVisualTheme(referenceDate);
        themeMeta.setAttribute(
          'content',
          isDark ? prayerTheme.statusBarHexDark : prayerTheme.statusBarHexLight
        );
      } else if (surface === 'dark') {
        themeMeta.setAttribute('content', '#0C1210');
      } else {
        themeMeta.setAttribute('content', '#F7F7F7');
      }
    }
  }

  if (typeof window !== 'undefined' && window.TibyanNativeAndroid?.setStatusBarTheme) {
    try {
      window.TibyanNativeAndroid.setStatusBarTheme(useLightIcons);
    } catch {
      // ignore bridge errors in non-native environments
    }
  }

  if (!isNativePlatform()) {
    return;
  }

  try {
    await StatusBar.setStyle({
      style: useLightIcons ? Style.Dark : Style.Light,
    });
    if (surface === 'hero') {
      const prayerTheme = getPrayerTimeVisualTheme(referenceDate);
      const hex = isDark ? prayerTheme.statusBarHexDark : prayerTheme.statusBarHexLight;
      await StatusBar.setBackgroundColor({ color: hex });
    } else if (surface === 'dark') {
      await StatusBar.setBackgroundColor({ color: '#0C1210' });
    } else {
      await StatusBar.setBackgroundColor({ color: '#F7F7F7' });
    }
  } catch {
    // Web / unsupported plugin implementation safe no-op
  }
}

/**
 * Synchronizes status bar based on current dark/light theme, while respecting
 * an active top-anchored dynamic hero banner on mobile.
 */
export async function syncStatusBarWithTheme(
  isDark: boolean,
  referenceDate?: Date
): Promise<void> {
  const hasActiveMobileHero =
    typeof document !== 'undefined' &&
    Boolean(document.querySelector('[data-nx-hero-status-bar="true"]'));

  if (hasActiveMobileHero) {
    await syncStatusBarForSurface('hero', referenceDate);
    return;
  }

  await syncStatusBarForSurface(isDark ? 'dark' : 'light', referenceDate);
}
