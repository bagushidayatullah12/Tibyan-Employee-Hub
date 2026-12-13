import { memo, useEffect, useLayoutEffect, useMemo } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { AppAuthLoader, ErrorBoundary, NativeModal } from './components/feedback';
import { TibyanMotionProvider } from './components/motion/TibyanMotionPrimitives';
import { syncThemeClassToDom, useUIStore } from './stores/useUIStore';
import { useUxEnvironment } from './hooks/useUxEnvironment';
import { uxTelemetryService } from './services/uxTelemetryService';
import { useAuthStore } from './stores/useAuthStore';
import { showNativeAlert } from './stores/useNativeModalStore';
import { cloudSyncService } from './services/cloudSyncService';
import { syncStatusBarWithTheme } from './utils/statusBar';
import { offlineMutationQueue } from './utils/offlineMutationQueue';
import { registerOfflineMutationExecutors } from './utils/offlineMutationExecutors';
import { installGlobalKeyboardViewportManager } from './utils/keyboardViewport';
import { installManualScrollRestoration, scheduleRouteScrollReset } from './utils/scrollReset';

function isTestRuntime(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env.MODE === 'test'
  );
}

const UxEnvironmentSync = memo(function UxEnvironmentSync() {
  const highContrast = useUIStore((s) => s.highContrast);
  const reducedMotionPreference = useUIStore((s) => s.reducedMotionPreference);
  const interfaceDensity = useUIStore((s) => s.interfaceDensity);
  const fontScale = useUIStore((s) => s.fontScale);

  const uxPreferences = useMemo(
    () => ({
      highContrast,
      reducedMotionPreference,
      interfaceDensity,
      fontScale,
    }),
    [highContrast, reducedMotionPreference, interfaceDensity, fontScale]
  );

  // [Prinsip: 05. User-Centered Design] & [Prinsip: 15. Contextual Inquiry] - Terisolasi agar pembaruan sensor/baterai tidak me-render ulang RouterProvider.
  useUxEnvironment(uxPreferences);
  return null;
});

const AppStartupEffects = memo(function AppStartupEffects() {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Initialize Auth on startup immediately
  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  // Defer CWV telemetry & DOM interaction observers until after initial paint idle
  useEffect(() => {
    if (isTestRuntime() || typeof window === 'undefined') {
      const stopVitals = uxTelemetryService.observeCoreWebVitals();
      const stopDom = uxTelemetryService.startDomObservation();
      return () => {
        stopVitals();
        stopDom();
      };
    }

    let cancelled = false;
    let stopVitals: (() => void) | undefined;
    let stopDom: (() => void) | undefined;

    const startTelemetry = () => {
      if (cancelled) return;
      stopVitals = uxTelemetryService.observeCoreWebVitals();
      stopDom = uxTelemetryService.startDomObservation();
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(startTelemetry, { timeout: 1500 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(idleId);
        stopVitals?.();
        stopDom?.();
      };
    }

    const timerId = window.setTimeout(startTelemetry, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      stopVitals?.();
      stopDom?.();
    };
  }, []);

  // Defer offline outbox registration & global cloud realtime subscriptions past LCP boot path
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnlineSync = () => {
      void offlineMutationQueue.flushAll();
    };

    window.addEventListener('online', handleOnlineSync);

    const runBackgroundSyncSetup = () => {
      registerOfflineMutationExecutors();
      if (isAuthenticated) {
        cloudSyncService.initializeGlobalRealtimeSync();
        void offlineMutationQueue.flushAll();
      }
    };

    if (isTestRuntime()) {
      runBackgroundSyncSetup();
      return () => {
        window.removeEventListener('online', handleOnlineSync);
      };
    }

    let cancelled = false;
    const startSync = () => {
      if (!cancelled) {
        runBackgroundSyncSetup();
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(startSync, { timeout: 1800 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(idleId);
        window.removeEventListener('online', handleOnlineSync);
      };
    }

    const timerId = window.setTimeout(startSync, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      window.removeEventListener('online', handleOnlineSync);
    };
  }, [isAuthenticated]);

  return null;
});

export function App() {
  const theme = useUIStore((s) => s.theme);
  const locale = useUIStore((s) => s.locale);
  const authTransition = useAuthStore((s) => s.authTransition);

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

  // Global soft-keyboard (IME) viewport resize, auto-scroll, and form shortcut handling
  useEffect(() => {
    return installGlobalKeyboardViewportManager();
  }, []);

  // Ensure switching routes/menus always starts at top (prevents inherited browser/shell scroll offset)
  useEffect(() => {
    installManualScrollRestoration();
    let prevPathname = router.state.location.pathname;
    let cancelPendingReset: (() => void) | undefined;
    const unsubscribe = router.subscribe((state) => {
      const nextPathname = state.location.pathname;
      if (nextPathname !== prevPathname) {
        prevPathname = nextPathname;
        cancelPendingReset?.();
        cancelPendingReset = scheduleRouteScrollReset();
      }
    });
    return () => {
      cancelPendingReset?.();
      unsubscribe();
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

  // Sync theme with DOM synchronously before paint and keep system listener reactive
  useLayoutEffect(() => {
    const applyAndSyncStatusBar = () => {
      const isDark = syncThemeClassToDom(theme);
      void syncStatusBarWithTheme(isDark);
    };

    applyAndSyncStatusBar();

    if (theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener?.('change', applyAndSyncStatusBar);
    return () => {
      mediaQuery.removeEventListener?.('change', applyAndSyncStatusBar);
    };
  }, [theme]);

  // Sync locale & RTL direction with DOM
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('lang', locale);
    root.setAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  }, [locale]);

  const authOverlayLabel =
    authTransition === 'logging_out'
      ? locale === 'ar'
        ? 'جاري تسجيل الخروج من بوابة التبيان للموظفين'
        : 'Keluar dari Tibyan Employee Hub'
      : locale === 'ar'
      ? 'جاري تسجيل الدخول إلى بوابة التبيان للموظفين'
      : 'Masuk ke Tibyan Employee Hub';

  return (
    <ErrorBoundary>
      <UxEnvironmentSync />
      <AppStartupEffects />
      <TibyanMotionProvider>
        <RouterProvider router={router} />
        <NativeModal />
        {(authTransition === 'logging_in' || authTransition === 'logging_out') && (
          <AppAuthLoader overlay label={authOverlayLabel} />
        )}
      </TibyanMotionProvider>
    </ErrorBoundary>
  );
}

export default App;
