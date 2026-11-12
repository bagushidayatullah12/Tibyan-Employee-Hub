import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { ErrorBoundary, NativeModal, PwaUpdateToast } from './components/feedback';
import { useUIStore } from './stores/useUIStore';
import { useAuthStore } from './stores/useAuthStore';
import { showNativeAlert } from './stores/useNativeModalStore';
import { cloudSyncService } from './services/cloudSyncService';
import { syncStatusBarWithTheme } from './utils/statusBar';

export function App() {
  const { theme, locale } = useUIStore();
  const { initializeAuth } = useAuthStore();

  // Initialize Auth & Global Cloud Realtime Sync on startup
  useEffect(() => {
    initializeAuth();
    cloudSyncService.initializeGlobalRealtimeSync();
  }, [initializeAuth]);

  // Global browser alert interceptor to ensure zero Chrome OS popups appear
  useEffect(() => {
    const originalAlert = window.alert;
    window.alert = (msg?: unknown) => {
      showNativeAlert(String(msg ?? ''));
    };
    return () => {
      window.alert = originalAlert;
    };
  }, []);

  // Initialize native safe area insets if running inside Android APK
  useEffect(() => {
    if (typeof window !== 'undefined' && window.TibyanNativeAndroid?.getStatusBarHeightDp) {
      try {
        const top = window.TibyanNativeAndroid.getStatusBarHeightDp();
        if (top > 0) {
          document.documentElement.style.setProperty('--android-safe-top', `${top}px`);
        }
        const bottom = window.TibyanNativeAndroid.getNavigationBarHeightDp?.() ?? 0;
        if (bottom > 0) {
          document.documentElement.style.setProperty('--android-safe-bottom', `${bottom}px`);
        }
      } catch {
        // ignore
      }
    }
  }, []);

  // Sync theme with DOM and native status bar
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      // system preference
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    }

    const isDark = root.classList.contains('dark');
    void syncStatusBarWithTheme(isDark);
  }, [theme]);

  // Sync locale & RTL direction with DOM
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('lang', locale);
    root.setAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  }, [locale]);

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
      <NativeModal />
      <PwaUpdateToast />
    </ErrorBoundary>
  );
}

export default App;
