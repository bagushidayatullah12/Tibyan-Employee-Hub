import { StatusBar, Style } from '@capacitor/status-bar';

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
 * Synchronizes Android/iOS native status bar icon polarity cleanly with the
 * underlying surface:
 * - `'hero'` / `'dark'`: dark background -> light (white) status bar icons
 * - `'light'`: light `#F7F7F7` / `#FFFFFF` surface -> dark status bar icons
 * Pure safe no-op on web / test runtimes without crashing.
 */
export async function syncStatusBarForSurface(surface: StatusBarSurface): Promise<void> {
  const useLightIcons = surface === 'hero' || surface === 'dark';

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.statusBarSurface = surface;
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
  } catch {
    // Web / unsupported plugin implementation safe no-op
  }
}

/**
 * Synchronizes status bar based on current dark/light theme, while respecting
 * an active top-anchored emerald hero banner on mobile.
 */
export async function syncStatusBarWithTheme(isDark: boolean): Promise<void> {
  const hasActiveMobileHero =
    typeof document !== 'undefined' &&
    Boolean(document.querySelector('[data-nx-hero-status-bar="true"]'));

  if (hasActiveMobileHero) {
    await syncStatusBarForSurface('hero');
    return;
  }

  await syncStatusBarForSurface(isDark ? 'dark' : 'light');
}
