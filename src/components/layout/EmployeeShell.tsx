import { useEffect, useLayoutEffect, useMemo } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Home,
  CalendarPlus,
  Banknote,
  FileText,
  ClockAlert,
  Users,
  Monitor,
  ShieldCheck,
  AlertTriangle,
  Target,
  BookOpen,
  Award,
  Megaphone,
  Settings,
} from 'lucide-react';
import {
  RiApps2Fill,
  RiApps2Line,
  RiCalendarCheckFill,
  RiCalendarCheckLine,
  RiCashFill,
  RiCashLine,
  RiHome5Fill,
  RiHome5Line,
  RiShieldUserLine,
  RiTimeFill,
  RiTimeLine,
} from '@remixicon/react';
import { Avatar } from '../common/Avatar';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { NotificationBell } from './NotificationBell';
import { RoleSwitcher } from './RoleSwitcher';
import { FloatingBottomNav, type FloatingBottomNavItem } from './FloatingBottomNav';
import { NavGeoBadge } from './NavGeoIcon';
import { SidebarOrnamentLayer } from './SidebarOrnamentLayer';
import { EmployeeShellHeroProvider, useEmployeeShellHero } from './EmployeeHeroContext';
import { useUIStore } from '../../stores/useUIStore';
import { SkipToContentLink } from '../ux/SkipToContentLink';
import { NetworkStatusBanner } from '../ux/NetworkStatusBanner';
import { DynamicBreadcrumbs } from '../ux/DynamicBreadcrumbs';
import { AnimatedRouteStage } from '../motion/TibyanMotionPrimitives';
import { useAuthStore } from '../../stores/useAuthStore';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { cn } from '../../utils/cn';
import { syncStatusBarForSurface } from '../../utils/statusBar';
import { resetViewportScrollToTop, scheduleRouteScrollReset } from '../../utils/scrollReset';
import {
  preloadRouteByPath,
  scheduleIdlePortalRoutesWarmup,
} from '../../utils/routePreloader';
import {
  formatInstitutionDisplayName,
  resolveInstitutionBranchBadge,
} from '../../utils/institutionFormat';
import {
  isPortalDashboardRoute,
  PORTAL_HEADER_MELT_CLASS,
  PORTAL_NON_DASHBOARD_CANVAS_CLASS,
} from './portalHeaderWash';

interface NavItem {
  labelId: string;
  labelAr: string;
  path: string;
  icon: typeof Home;
}

const employeeNavItems: NavItem[] = [
  { labelId: 'Beranda', labelAr: 'الرئيسية', path: '/', icon: Home },
  { labelId: 'Data Pegawai', labelAr: 'بياناتي', path: '/employees', icon: Users },
  { labelId: 'Cuti', labelAr: 'الإجازة', path: '/leave', icon: CalendarPlus },
  { labelId: 'Izin', labelAr: 'الاستئذان', path: '/permissions', icon: ClockAlert },
  { labelId: 'Paycheck', labelAr: 'الراتب', path: '/payroll', icon: Banknote },
  { labelId: 'Dokumen', labelAr: 'الوثائق', path: '/documents', icon: FileText },
  { labelId: 'Penilaian Kinerja', labelAr: 'تقييم الأداء', path: '/performance', icon: Award },
  { labelId: 'KPI Saya', labelAr: 'مؤشراتي', path: '/kpi', icon: Target },
  { labelId: 'SOP Kerja', labelAr: 'إجراءات العمل', path: '/sop', icon: BookOpen },
  { labelId: 'Data Pelanggaran', labelAr: 'سجل المخالفات', path: '/disciplinary', icon: AlertTriangle },
  { labelId: 'Pengumuman', labelAr: 'الإعلانات', path: '/announcements', icon: Megaphone },
  { labelId: 'Pengaturan', labelAr: 'الإعدادات', path: '/settings', icon: Settings },
];

const mobileNavItems: FloatingBottomNavItem[] = [
  { labelId: 'Beranda', labelAr: 'الرئيسية', path: '/', icon: RiHome5Line, activeIcon: RiHome5Fill, end: true },
  { labelId: 'Cuti', labelAr: 'الإجازة', path: '/leave', icon: RiCalendarCheckLine, activeIcon: RiCalendarCheckFill },
  { labelId: 'Izin', labelAr: 'الاستئذان', path: '/permissions', icon: RiTimeLine, activeIcon: RiTimeFill },
  { labelId: 'Paycheck', labelAr: 'الراتب', path: '/payroll', icon: RiCashLine, activeIcon: RiCashFill },
  { labelId: 'Lainnya', labelAr: 'المزيد', path: '/menu', icon: RiApps2Line, activeIcon: RiApps2Fill },
];

function EmployeeShellInner() {
  const location = useLocation();
  const locale = useUIStore((s) => s.locale);
  const theme = useUIStore((s) => s.theme);
  const setActiveViewMode = useUIStore((s) => s.setActiveViewMode);
  const profile = useAuthStore((s) => s.profile);
  const activeInstitution = useAuthStore((s) => s.activeInstitution);
  const roles = useAuthStore((s) => s.roles);
  const assignedRoles = useAuthStore((s) => s.assignedRoles);
  const activeRoleCode = useAuthStore((s) => s.activeRoleCode);
  const isMobile = useIsMobile(768);
  const heroContext = useEmployeeShellHero();
  const { visualTheme, heroDynamicStyle, sidebarDynamicStyle, sidebarWatermarkHex } = useActivePrayerTheme({
    intervalMs: 60_000,
  });
  const isAr = locale === 'ar';

  const displayName = profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');
  const branchName =
    formatInstitutionDisplayName(activeInstitution?.name) || (isAr ? 'معهد التبيان' : 'Ponpes At Tibyan');

  const branchBadge = useMemo(
    () => resolveInstitutionBranchBadge(activeInstitution, isAr),
    [activeInstitution, isAr]
  );

  const activeIndex = useMemo(() => {
    const path = location.pathname;
    if (path === '/' || path === '') return 0;
    if (path.startsWith('/leave')) return 1;
    if (path.startsWith('/permissions')) return 2;
    if (path.startsWith('/payroll')) return 3;
    if (
      path.startsWith('/menu') ||
      path.startsWith('/employees') ||
      path.startsWith('/profile') ||
      path.startsWith('/documents') ||
      path.startsWith('/performance') ||
      path.startsWith('/announcements') ||
      path.startsWith('/notifications') ||
      path.startsWith('/organization') ||
      path.startsWith('/attendance') ||
      path.startsWith('/contracts') ||
      path.startsWith('/disciplinary') ||
      path.startsWith('/kpi') ||
      path.startsWith('/sop') ||
      path.startsWith('/reports') ||
      path.startsWith('/audit') ||
      path.startsWith('/recruitment')
    ) {
      return 4;
    }
    return 0;
  }, [location.pathname]);

  // Perspective switch button visible for any user holding administrative roles (e.g. multi-role employees)
  const effectiveAssigned = assignedRoles?.length ? assignedRoles : roles;
  const canSwitchToAdmin = effectiveAssigned.some((r) => r.role_code !== 'pegawai');
  const isDashboardRoute = isPortalDashboardRoute(location.pathname);

  // Warm employee portal's primary routes during idle so bottom-dock & sidebar switches are instantaneous
  useEffect(() => {
    const priorityPaths = [
      ...mobileNavItems.map((item) => item.path),
      ...employeeNavItems.map((item) => item.path),
    ];
    return scheduleIdlePortalRoutesWarmup(priorityPaths, 'employee');
  }, []);

  useLayoutEffect(() => {
    return scheduleRouteScrollReset();
  }, [location.pathname, activeRoleCode, isMobile]);

  // Keep native Android status bar icons crisp and readable on every non-Beranda mobile route
  // (Beranda status bar synchronization stays exclusively owned by HeroHeader).
  useEffect(() => {
    if (!isMobile || isDashboardRoute) return;
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark');
    void syncStatusBarForSurface(isDark ? 'dark' : 'light');
  }, [isMobile, isDashboardRoute, location.pathname, theme]);

  // =========================================================================
  // MOBILE LAYOUT (< 768px): Flat Canvas Header (or Home Hero) + Flat BottomNav
  // =========================================================================
  if (isMobile) {
    const heroManagesTopChrome = Boolean(heroContext?.hasCustomHero);
    const applySeamlessGoldHeader = !isDashboardRoute && !heroManagesTopChrome;

    return (
      <div
        data-prayer-phase={visualTheme.phaseId}
        style={heroDynamicStyle}
        className={cn(
          'flex flex-col text-[var(--nx-text)] w-full',
          applySeamlessGoldHeader
            ? cn('h-screen h-[100dvh] overflow-hidden', PORTAL_NON_DASHBOARD_CANVAS_CLASS)
            : 'min-h-screen min-h-[100dvh] overflow-x-clip bg-[var(--nx-canvas)]'
        )}
      >
        <SkipToContentLink targetId="main-content" />
        {/* Pinned Non-Beranda Mobile Header (yields when EmployeeHome mounts HeroHeader on Beranda) */}
        {!heroManagesTopChrome && (
          <header
            data-testid="employee-mobile-header"
            className={cn(
              'shrink-0 sticky top-0 z-30 pt-[var(--safe-top)] transition-colors',
              applySeamlessGoldHeader ? PORTAL_HEADER_MELT_CLASS : 'bg-[var(--nx-canvas)]'
            )}
          >
            <div className="w-full px-5 flex items-center justify-between gap-2 h-16">
              {/* Left: Brand Logo + Branch Pill + Name (Center left open for Dynamic Island / Notch) */}
              <div className="flex items-center gap-2.5 min-w-0 max-w-[60%]">
                <div className="w-9 h-9 rounded-full bg-white border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 select-none overflow-hidden p-1.5">
                  <img
                    src="/tibyan-icon.svg"
                    alt="Tibyan Logo"
                    className="w-6 h-6 object-contain"
                  />
                </div>

                <div className="min-w-0 flex flex-col justify-center leading-tight">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--nx-text)] shrink-0">
                      Tibyan Employee Hub
                    </span>
                    <span className="text-[11px] font-medium text-[var(--nx-brand)] truncate">
                      • {branchBadge}
                    </span>
                  </div>
                  <span className="text-[11px] font-normal text-[var(--nx-text-2)] truncate">
                    {displayName}
                  </span>
                </div>
              </div>

              {/* Right: Quick Action Controls (44px circle buttons, zero blur) */}
              <div className="flex items-center gap-2 shrink-0">
                <NotificationBell />
                <ThemeToggle />
              </div>
            </div>
          </header>
        )}

        {/* Main Content Area (non-Beranda scrolls strictly below pinned header so content never bleeds into Android status bar) */}
        <main
          id="main-content"
          data-nx-scroll-container="main"
          tabIndex={-1}
          className={cn(
            'flex-1 w-full pb-[calc(108px+var(--safe-bottom,20px))] focus:outline-none',
            applySeamlessGoldHeader && 'overflow-y-auto overscroll-y-contain',
            heroManagesTopChrome ? 'px-0 pt-0 space-y-6' : 'px-5 pt-3 space-y-6'
          )}
        >
          <NetworkStatusBanner />
          <AnimatedRouteStage routeKey={`${activeRoleCode || 'employee'}:${location.pathname}`}>
            <Outlet key={activeRoleCode || 'employee'} />
          </AnimatedRouteStage>
        </main>

        {/* Fixed Floating Hero-Synced Bottom Navigation Dock */}
        <FloatingBottomNav
          items={mobileNavItems}
          activeIndex={activeIndex}
          isAr={isAr}
          shellKind="employee"
          ariaLabel="Navigasi Utama Pegawai"
          testId="employee-bottom-nav"
        />
      </div>
    );
  }

  // =========================================================================
  // DESKTOP & TABLET LAYOUT (>= 768px): Floating White Card Sidebar + Max-1100 Content
  // =========================================================================
  return (
    <div
      data-prayer-phase={visualTheme.phaseId}
      style={heroDynamicStyle}
      className="flex h-screen h-[100dvh] overflow-hidden bg-[var(--nx-canvas)] text-[var(--nx-text)] w-full md:p-4 md:gap-4"
    >
      <SkipToContentLink targetId="main-content" />
      {/* Floating Card Employee Sidebar synced dynamically with Hero Banner prayer palette */}
      <aside
        data-testid="employee-sidebar"
        data-prayer-phase={visualTheme.phaseId}
        style={sidebarDynamicStyle}
        className="hidden md:flex flex-col w-64 bg-[var(--nx-surface)] text-white border border-black/10 dark:border-white/15 rounded-[24px] select-none shrink-0 h-full overflow-hidden z-20 relative transition-[background-image,border-color] duration-300"
      >
        {/* Subtle monochromatic fine noise texture overlay synchronized with Hero theme */}
        <SidebarOrnamentLayer ornamentColor={sidebarWatermarkHex} glowClassName="hidden" />

        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/15 shrink-0 relative z-10">
          <div className="flex items-center gap-3 overflow-hidden">
            <div
              className="w-10 h-10 rounded-full bg-white/95 border flex items-center justify-center shrink-0 overflow-hidden p-1.5 shadow-sm"
              style={{
                borderColor: 'var(--nx-sidebar-active-border, rgba(255, 255, 255, 0.35))',
              }}
            >
              <img
                src="/tibyan-icon.svg"
                alt="Tibyan Employee Hub Logo"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="flex flex-col gap-0.5 leading-tight">
              <span className="font-heading font-bold text-base leading-tight text-white tracking-tight">
                Tibyan Employee Hub
              </span>
              <span
                className="text-xs leading-4 font-semibold transition-colors"
                style={{ color: 'var(--nx-sidebar-accent, #FDE68A)' }}
              >
                {isAr ? 'بوابة الموظف' : 'Portal Pegawai'}
              </span>
            </div>
          </div>
        </div>

        {/* Employee Profile Quick Card in Sidebar */}
        <div className="p-3.5 bg-white/[0.12] border border-white/[0.18] mx-3 my-3 rounded-[20px] shrink-0 relative z-10">
          <div className="flex items-center gap-3">
            <Avatar name={displayName} src={profile?.avatar_url} size="md" />
            <div className="min-w-0 flex-1 leading-tight">
              <span className="text-xs font-semibold text-white block truncate">
                {isAr ? 'موظف معتمد' : 'Pegawai Terverifikasi'}
              </span>
              <span className="text-[11px] text-white/75 font-normal block truncate mt-0.5">
                {branchName}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop Sidebar Navigation List (Pill items, small 28px hero-accent geometric badge when active) */}
        <nav
          aria-label="Navigasi Utama Pegawai"
          className="flex-1 overflow-y-auto nx-sidebar-scroll px-3 py-4 space-y-2 relative z-10"
        >
          <p className="px-3 text-[11px] leading-4 font-semibold uppercase tracking-[0.08em] text-white/80">
            {isAr ? 'قائمة الموظف' : 'MENU LAYANAN MANDIRI'}
          </p>
          <div className="flex flex-col gap-2">
            {employeeNavItems.map((item) => {
              const Icon = item.icon;
              const isAlreadyActive =
                item.path === '/'
                  ? location.pathname === '/' || location.pathname === ''
                  : location.pathname === item.path;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  onPointerEnter={() => preloadRouteByPath(item.path, 'employee')}
                  onPointerDown={() => preloadRouteByPath(item.path, 'employee')}
                  onTouchStart={() => preloadRouteByPath(item.path, 'employee')}
                  onFocus={() => preloadRouteByPath(item.path, 'employee')}
                  onClick={() => {
                    if (isAlreadyActive) {
                      resetViewportScrollToTop();
                    }
                  }}
                  data-nx-motion-item="nav-pill"
                  style={({ isActive }) =>
                    isActive
                      ? {
                          background: 'var(--nx-sidebar-active-bg)',
                          borderColor: 'var(--nx-sidebar-active-border)',
                        }
                      : undefined
                  }
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center justify-between px-3 py-2 min-h-[44px] rounded-full text-sm leading-5 border select-none transition-[background-color,border-color,color,transform] duration-200 ease-nx active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
                      isActive
                        ? 'text-white font-semibold'
                        : 'border-transparent text-white/90 hover:bg-white/[0.12] hover:border-white/20 hover:text-white font-medium'
                    )
                  }
                  title={isAr ? item.labelAr : item.labelId}
                >
                  {({ isActive }) => (
                    <div className="flex items-center gap-3 min-w-0">
                      <NavGeoBadge
                        active={isActive}
                        size="sm"
                        tone="on-hero"
                        medallionFill="var(--nx-sidebar-accent)"
                      >
                        <Icon className="w-[17px] h-[17px] shrink-0 stroke-[1.75]" />
                      </NavGeoBadge>
                      <span className="truncate">
                        {isAr ? item.labelAr : item.labelId}
                      </span>
                      {item.path === '/employees' && (
                        <span className="sr-only">{isAr ? 'ملفي' : 'Profil'}</span>
                      )}
                    </div>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-3 border-t border-white/15 space-y-2 shrink-0 relative z-10">
          {canSwitchToAdmin && (
            <button
              type="button"
              onClick={() => setActiveViewMode('admin')}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-medium bg-white/[0.14] border border-white/20 text-white hover:bg-white/[0.24] active:scale-[0.98] transition-[transform,background-color] duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 cursor-pointer"
              title="Kembali ke Dashboard Admin"
              aria-label="Kembali ke Dashboard Admin"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isAr ? 'التبديل إلى لوحة الإدارة' : 'Kembali ke Dashboard Admin'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-2 px-2 py-1 text-xs leading-4 text-white/85">
            <RiShieldUserLine
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--nx-sidebar-accent, var(--nx-gold))' }}
            />
            <span>Portal Layanan Pegawai</span>
          </div>
        </div>
      </aside>

      {/* Main Layout Area on Desktop */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 overflow-hidden',
          !isDashboardRoute && PORTAL_NON_DASHBOARD_CANVAS_CLASS
        )}
      >
        {/* Seamless Non-Dashboard Desktop Topbar (zero hairline border divider) */}
        <header
          className={cn(
            'h-16 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shrink-0 transition-colors',
            !isDashboardRoute ? PORTAL_HEADER_MELT_CLASS : 'bg-transparent'
          )}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
            <span className="text-xs font-semibold text-[var(--nx-text)]">
              {isAr ? 'بوابة الخدمة الذاتية للموظف' : 'Portal Layanan Mandiri Pegawai'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex items-center">
              <LocaleToggle />
            </div>
            <div className="hidden sm:inline-flex items-center">
              <ThemeToggle />
            </div>
            <NotificationBell />

            {/* User Profile Pill with Unified RoleSwitcher */}
            <div className="flex items-center gap-2.5 ps-2.5 border-s border-[var(--nx-hairline)]">
              <Avatar name={displayName} src={profile?.avatar_url} size="sm" />
              <div className="hidden md:flex flex-col text-start leading-tight">
                <span className="text-xs font-semibold text-[var(--nx-text)] truncate max-w-[140px] sm:max-w-[180px]">
                  {displayName}
                </span>
                <RoleSwitcher variant="topbar" />
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Desktop Main Content (max-w-1100 centered while retaining w-full contract) */}
        <main
          id="main-content"
          data-nx-scroll-container="main"
          tabIndex={-1}
          className="flex-1 overflow-y-auto px-4 sm:px-6 pb-12 w-full focus:outline-none"
        >
          <NetworkStatusBanner />
          <AnimatedRouteStage
            routeKey={`${activeRoleCode || 'employee'}:${location.pathname}`}
            className="max-w-[1100px] mx-auto space-y-6"
          >
            <DynamicBreadcrumbs />
            <Outlet key={activeRoleCode || 'employee'} />
          </AnimatedRouteStage>
        </main>
      </div>
    </div>
  );
}

export function EmployeeShell() {
  return (
    <EmployeeShellHeroProvider>
      <EmployeeShellInner />
    </EmployeeShellHeroProvider>
  );
}
