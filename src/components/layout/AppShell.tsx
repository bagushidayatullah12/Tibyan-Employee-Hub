import { useCallback, useEffect, useLayoutEffect, useState, lazy, Suspense, type ReactNode } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, getShellForRoles } from '../../modules/auth/scopeResolver';
import { prayerNotificationService } from '../../services/prayerNotificationService';
import { AppAuthLoader, PageLoadingSkeleton } from '../feedback/LoadingSkeleton';
import { preloadActivePortalBundle } from '../../utils/routePreloader';
import { scheduleRouteScrollReset } from '../../utils/scrollReset';
import { PortalJumperBanner } from './PortalJumperBanner';
import { PushNotificationBanner } from '../notifications/PushNotificationBanner';
import { ApkUpdateBanner } from '../feedback/ApkUpdateBanner';

const AdminShell = lazy(() =>
  import('./AdminShell').then((m) => ({ default: m.AdminShell }))
);
const EmployeeShell = lazy(() =>
  import('./EmployeeShell').then((m) => ({ default: m.EmployeeShell }))
);

const DevRoleFixtureModal = lazy(() =>
  import('../dev/DevRoleFixtureModal').then((m) => ({ default: m.DevRoleFixtureModal }))
);
const DevPrayerThemeSimulator = lazy(() =>
  import('../dev/DevPrayerThemeSimulator').then((m) => ({ default: m.DevPrayerThemeSimulator }))
);
const CommandPalette = lazy(() =>
  import('../ux/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const MicroSurveyWidget = lazy(() =>
  import('../ux/MicroSurveyWidget').then((m) => ({ default: m.MicroSurveyWidget }))
);
const UserInterviewInterceptModal = lazy(() =>
  import('../ux/UserInterviewInterceptModal').then((m) => ({
    default: m.UserInterviewInterceptModal,
  }))
);

function isTestRuntime(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env.MODE === 'test'
  );
}

function ShellBootBeacon({
  onReady,
  children,
}: {
  onReady: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    onReady();
  }, [onReady]);

  return <>{children}</>;
}

export function AppShell() {
  const roles = useAuthStore((s) => s.roles);
  const shellKind = useAuthStore((s) => s.shellKind);
  const primaryDashboard = useAuthStore((s) => s.primaryDashboard);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const profileId = useAuthStore((s) => s.profile?.id);
  const activeViewMode = useUIStore((s) => s.activeViewMode);
  const [mountDeferredOverlays, setMountDeferredOverlays] = useState<boolean>(() => isTestRuntime());
  const [hasMountedShell, setHasMountedShell] = useState(false);
  const handleShellReady = useCallback(() => setHasMountedShell(true), []);

  // Defer secondary overlays & DEV simulators strictly until AFTER active shell & LCP mount
  // (or immediately when user invokes Cmd/Ctrl+K or Alt+D before idle)
  useEffect(() => {
    if (mountDeferredOverlays) return;
    if (typeof window === 'undefined') {
      setMountDeferredOverlays(true);
      return;
    }

    const triggerCommandPaletteMount = () => {
      setMountDeferredOverlays(true);
      void import('../ux/CommandPalette')
        .then(() => {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('tibyan:open-command-palette'));
          }, 16);
        })
        .catch(() => {});
    };

    const handleQuickTrigger = (event: Event) => {
      if (event.type === 'tibyan:open-command-palette') {
        triggerCommandPaletteMount();
        return;
      }
      if (event instanceof KeyboardEvent) {
        const key = event.key.toLowerCase();
        if ((event.metaKey || event.ctrlKey) && key === 'k') {
          event.preventDefault();
          triggerCommandPaletteMount();
        } else if (import.meta.env.DEV && event.altKey && key === 'd') {
          setMountDeferredOverlays(true);
        }
      }
    };

    window.addEventListener('keydown', handleQuickTrigger);
    window.addEventListener('tibyan:open-command-palette', handleQuickTrigger);

    if (!hasMountedShell) {
      return () => {
        window.removeEventListener('keydown', handleQuickTrigger);
        window.removeEventListener('tibyan:open-command-palette', handleQuickTrigger);
      };
    }

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(() => setMountDeferredOverlays(true), {
        timeout: 2800,
      });
      return () => {
        window.removeEventListener('keydown', handleQuickTrigger);
        window.removeEventListener('tibyan:open-command-palette', handleQuickTrigger);
        if (typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleId);
        }
      };
    }

    const timerId = window.setTimeout(() => setMountDeferredOverlays(true), 1200);
    return () => {
      window.removeEventListener('keydown', handleQuickTrigger);
      window.removeEventListener('tibyan:open-command-palette', handleQuickTrigger);
      window.clearTimeout(timerId);
    };
  }, [mountDeferredOverlays, hasMountedShell]);

  // Start global 5-time obligatory prayer push notification scheduler across all roles & portals
  useEffect(() => {
    if (!isAuthenticated && !profileId) return;
    return prayerNotificationService.startScheduler();
  }, [isAuthenticated, profileId]);

  // Strict verified shell from user active role lens assignments (defense-in-depth)
  const verifiedShell = shellKind || getShellForRoles(roles);

  // Dev preview override is strictly restricted to Super Admin
  const isSuperAdminDev = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );
  const effectiveShell = isSuperAdminDev ? activeViewMode : verifiedShell;

  // Preload shell + route + primary dashboard chunks in parallel to eliminate Suspense waterfall on /
  useEffect(() => {
    preloadActivePortalBundle(effectiveShell, primaryDashboard);
  }, [effectiveShell, primaryDashboard]);

  useLayoutEffect(() => {
    return scheduleRouteScrollReset();
  }, [effectiveShell, hasMountedShell]);

  return (
    <>
      <PortalJumperBanner />
      <ApkUpdateBanner />
      <PushNotificationBanner />
      {mountDeferredOverlays && (
        <Suspense fallback={null}>
          {import.meta.env.DEV && (
            <>
              <DevRoleFixtureModal />
              <DevPrayerThemeSimulator />
            </>
          )}
          <CommandPalette />
          <MicroSurveyWidget />
          <UserInterviewInterceptModal />
        </Suspense>
      )}
      <Suspense fallback={hasMountedShell ? <PageLoadingSkeleton /> : <AppAuthLoader />}>
        <ShellBootBeacon onReady={handleShellReady}>
          {effectiveShell === 'employee' ? <EmployeeShell /> : <AdminShell />}
        </ShellBootBeacon>
      </Suspense>
    </>
  );
}
