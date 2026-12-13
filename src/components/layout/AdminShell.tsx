import { useEffect, useLayoutEffect, useMemo } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import {
  RiAlarmWarningFill,
  RiAlarmWarningLine,
  RiApps2Fill,
  RiApps2Line,
  RiAwardFill,
  RiAwardLine,
  RiBarChartBoxFill,
  RiBarChartBoxLine,
  RiBookOpenFill,
  RiBookOpenLine,
  RiBriefcaseFill,
  RiBriefcaseLine,
  RiBuilding2Fill,
  RiBuilding2Line,
  RiCalendar2Fill,
  RiCalendar2Line,
  RiCashFill,
  RiCashLine,
  RiCompass3Fill,
  RiCompass3Line,
  RiDashboardFill,
  RiDashboardLine,
  RiDatabase2Fill,
  RiDatabase2Line,
  RiFileTextFill,
  RiFileTextLine,
  RiFingerprintFill,
  RiFingerprintLine,
  RiFocus2Fill,
  RiFocus2Line,
  RiGroupFill,
  RiGroupLine,
  RiMegaphoneFill,
  RiMegaphoneLine,
  RiSettings3Fill,
  RiSettings3Line,
  RiShieldCheckFill,
  RiShieldCheckLine,
  RiTimeFill,
  RiTimeLine,
  RiUserAddFill,
  RiUserAddLine,
  RiUserSettingsFill,
  RiUserSettingsLine,
} from '@remixicon/react';
import { AdminSidebar } from './AdminSidebar';
import { AdminTopbar } from './AdminTopbar';
import { FloatingBottomNav, type BottomNavIconComponent } from './FloatingBottomNav';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { getAdminMobileNavForRoles, getNavigationForRoles } from '../../modules/auth/scopeResolver';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { SkipToContentLink } from '../ux/SkipToContentLink';
import { NetworkStatusBanner } from '../ux/NetworkStatusBanner';
import { DynamicBreadcrumbs } from '../ux/DynamicBreadcrumbs';
import { AnimatedRouteStage } from '../motion/TibyanMotionPrimitives';
import { cn } from '../../utils/cn';
import { syncStatusBarForSurface } from '../../utils/statusBar';
import { scheduleRouteScrollReset } from '../../utils/scrollReset';
import { scheduleIdlePortalRoutesWarmup } from '../../utils/routePreloader';
import { isPortalDashboardRoute, PORTAL_NON_DASHBOARD_CANVAS_CLASS } from './portalHeaderWash';

interface MobileIconPair {
  icon: BottomNavIconComponent;
  activeIcon: BottomNavIconComponent;
}

const MOBILE_ICON_MAP: Record<string, MobileIconPair> = {
  LayoutDashboard: { icon: RiDashboardLine, activeIcon: RiDashboardFill },
  Users: { icon: RiGroupLine, activeIcon: RiGroupFill },
  CalendarDays: { icon: RiCalendar2Line, activeIcon: RiCalendar2Fill },
  ClockAlert: { icon: RiTimeLine, activeIcon: RiTimeFill },
  FileText: { icon: RiFileTextLine, activeIcon: RiFileTextFill },
  Briefcase: { icon: RiBriefcaseLine, activeIcon: RiBriefcaseFill },
  Award: { icon: RiAwardLine, activeIcon: RiAwardFill },
  Banknote: { icon: RiCashLine, activeIcon: RiCashFill },
  BarChart3: { icon: RiBarChartBoxLine, activeIcon: RiBarChartBoxFill },
  UserPlus: { icon: RiUserAddLine, activeIcon: RiUserAddFill },
  UserCog: { icon: RiUserSettingsLine, activeIcon: RiUserSettingsFill },
  Fingerprint: { icon: RiFingerprintLine, activeIcon: RiFingerprintFill },
  ShieldCheck: { icon: RiShieldCheckLine, activeIcon: RiShieldCheckFill },
  AlertTriangle: { icon: RiAlarmWarningLine, activeIcon: RiAlarmWarningFill },
  Compass: { icon: RiCompass3Line, activeIcon: RiCompass3Fill },
  Megaphone: { icon: RiMegaphoneLine, activeIcon: RiMegaphoneFill },
  Target: { icon: RiFocus2Line, activeIcon: RiFocus2Fill },
  BookOpen: { icon: RiBookOpenLine, activeIcon: RiBookOpenFill },
  Building2: { icon: RiBuilding2Line, activeIcon: RiBuilding2Fill },
  Database: { icon: RiDatabase2Line, activeIcon: RiDatabase2Fill },
  Settings: { icon: RiSettings3Line, activeIcon: RiSettings3Fill },
  Menu: { icon: RiApps2Line, activeIcon: RiApps2Fill },
};

export function AdminShell() {
  const location = useLocation();
  const locale = useUIStore((s) => s.locale);
  const theme = useUIStore((s) => s.theme);
  const roles = useAuthStore((s) => s.roles);
  const activeRoleCode = useAuthStore((s) => s.activeRoleCode);
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const { heroDynamicStyle, visualTheme } = useActivePrayerTheme({ intervalMs: 60_000 });
  const isAr = locale === 'ar';

  const mobileNavItems = useMemo(() => {
    return getAdminMobileNavForRoles(roles, { institutionId: activeInstitutionId });
  }, [roles, activeInstitutionId]);

  const floatingNavItems = useMemo(
    () =>
      mobileNavItems.map((item) => {
        const pair = MOBILE_ICON_MAP[item.iconName] || MOBILE_ICON_MAP.LayoutDashboard;
        return {
          path: item.path,
          labelId: item.labelId,
          labelAr: item.labelAr,
          icon: pair.icon,
          activeIcon: pair.activeIcon,
          end: item.end,
        };
      }),
    [mobileNavItems]
  );

  const activeIndex = useMemo(() => {
    const path = location.pathname;
    const matchIndex = mobileNavItems.findIndex((item) => {
      if (item.path === '/') return path === '/' || path === '';
      return path.startsWith(item.path);
    });
    return matchIndex !== -1 ? matchIndex : mobileNavItems.length - 1;
  }, [location.pathname, mobileNavItems]);

  const applySeamlessGoldCanvas = !isPortalDashboardRoute(location.pathname);

  // Warm active admin portal's primary menu chunks during browser idle so menu taps feel instant
  useEffect(() => {
    const sidebarPaths = getNavigationForRoles(roles, {
      institutionId: activeInstitutionId,
      activeRoleCode,
    }).flatMap((section) =>
      section.items.flatMap((item) => [
        item.path,
        ...(item.children ? item.children.map((child) => child.path) : []),
      ])
    );
    const priorityPaths = [
      ...mobileNavItems.map((item) => item.path),
      ...sidebarPaths,
    ];
    return scheduleIdlePortalRoutesWarmup(priorityPaths, 'admin');
  }, [roles, activeInstitutionId, activeRoleCode, mobileNavItems]);

  useLayoutEffect(() => {
    return scheduleRouteScrollReset();
  }, [location.pathname, activeRoleCode]);

  // Keep native Android status bar icons crisp and readable on every non-Beranda admin route
  // (Beranda status bar synchronization stays exclusively owned by HeroHeader).
  useEffect(() => {
    if (!applySeamlessGoldCanvas) return;
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');
    void syncStatusBarForSurface(isDark ? 'dark' : 'light');
  }, [applySeamlessGoldCanvas, location.pathname, theme]);

  return (
    <div
      data-prayer-phase={visualTheme.phaseId}
      style={heroDynamicStyle}
      className="flex h-screen h-[100dvh] overflow-hidden bg-[var(--nx-canvas)] text-[var(--nx-ink)] w-full md:p-4 md:gap-4"
    >
      <SkipToContentLink targetId="main-content" />
      <AdminSidebar />
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 overflow-hidden w-full transition-[background-color] duration-200 ease-nx',
          applySeamlessGoldCanvas && PORTAL_NON_DASHBOARD_CANVAS_CLASS
        )}
      >
        <AdminTopbar />
        <main
          id="main-content"
          data-nx-scroll-container="main"
          tabIndex={-1}
          className="flex-1 overflow-y-auto p-3 sm:p-5 md:p-8 pb-[calc(108px+var(--safe-bottom,20px))] md:pb-16 w-full focus:outline-none"
        >
          <NetworkStatusBanner />
          <AnimatedRouteStage
            routeKey={`${activeRoleCode || 'admin'}:${location.pathname}`}
            className="space-y-4 sm:space-y-6"
          >
            <DynamicBreadcrumbs className="mb-1" />
            <Outlet key={activeRoleCode || 'admin'} />
          </AnimatedRouteStage>
        </main>

        {/* Fixed Floating Hero-Synced Bottom Navigation Dock */}
        <FloatingBottomNav
          items={floatingNavItems}
          activeIndex={activeIndex}
          isAr={isAr}
          shellKind="admin"
          ariaLabel="Navigasi Utama Admin"
          testId="admin-bottom-nav"
        />
      </div>
    </div>
  );
}
