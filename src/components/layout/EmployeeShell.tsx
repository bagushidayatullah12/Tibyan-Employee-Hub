import { useMemo } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Home,
  CalendarPlus,
  Banknote,
  FileText,
  ClockAlert,
  Users,
  Monitor,
  LogOut,
  Menu,
  Sparkles,
  ShieldCheck,
  Database,
  AlertTriangle,
  Target,
  BookOpen,
} from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { NotificationBell } from './NotificationBell';
import { RoleSwitcher } from './RoleSwitcher';
import { NavGeoBadge } from './NavGeoIcon';
import { EmployeeShellHeroProvider, useEmployeeShellHero } from './EmployeeHeroContext';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useIsMobile } from '../../hooks/useIsMobile';
import { cn } from '../../utils/cn';

interface NavItem {
  labelId: string;
  labelAr: string;
  path: string;
  icon: typeof Home;
}

interface MobileNavItem {
  labelId: string;
  labelAr: string;
  path: string;
  icon: typeof Home;
  end?: boolean;
}

const employeeNavItems: NavItem[] = [
  { labelId: 'Beranda', labelAr: 'الرئيسية', path: '/', icon: Home },
  { labelId: 'Data Pegawai', labelAr: 'بياناتي', path: '/employees', icon: Users },
  { labelId: 'Cuti', labelAr: 'الإجازة', path: '/leave', icon: CalendarPlus },
  { labelId: 'Izin', labelAr: 'الاستئذان', path: '/permissions', icon: ClockAlert },
  { labelId: 'Paycheck', labelAr: 'الراتب', path: '/payroll', icon: Banknote },
  { labelId: 'Dokumen', labelAr: 'الوثائق', path: '/documents', icon: FileText },
  { labelId: 'KPI Saya', labelAr: 'مؤشراتي', path: '/kpi', icon: Target },
  { labelId: 'SOP Kerja', labelAr: 'إجراءات العمل', path: '/sop', icon: BookOpen },
  { labelId: 'Data Pelanggaran', labelAr: 'سجل المخالفات', path: '/disciplinary', icon: AlertTriangle },
];

const mobileNavItems: MobileNavItem[] = [
  { labelId: 'Beranda', labelAr: 'الرئيسية', path: '/', icon: Home, end: true },
  { labelId: 'Cuti', labelAr: 'الإجازة', path: '/leave', icon: CalendarPlus },
  { labelId: 'Izin', labelAr: 'الاستئذان', path: '/permissions', icon: ClockAlert },
  { labelId: 'Paycheck', labelAr: 'الراتب', path: '/payroll', icon: Banknote },
  { labelId: 'Lainnya', labelAr: 'المزيد', path: '/menu', icon: Menu },
];

function EmployeeShellInner() {
  const location = useLocation();
  const { locale, setActiveViewMode } = useUIStore();
  const {
    profile,
    activeInstitution,
    roles,
    assignedRoles,
    activeRoleCode,
    logout,
    isDemoSession,
  } = useAuthStore();
  const isMobile = useIsMobile(768);
  const heroContext = useEmployeeShellHero();
  const isAr = locale === 'ar';

  const displayName = profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');
  const branchName = activeInstitution?.name || (isAr ? 'معهد التبيان' : 'Ponpes At Tibyan');

  const branchBadge = useMemo(() => {
    const lower = branchName.toLowerCase();
    if (lower.includes('ikhwan')) return isAr ? 'بنين' : 'Ikhwan';
    if (lower.includes('akhwat')) return isAr ? 'بنات' : 'Akhwat';
    return isAr ? 'التبيان' : 'At Tibyan';
  }, [branchName, isAr]);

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

  // =========================================================================
  // MOBILE LAYOUT (< 768px): Flat Canvas Header (or Home Hero) + Flat BottomNav
  // =========================================================================
  if (isMobile) {
    const heroManagesTopChrome = Boolean(heroContext?.hasCustomHero);

    return (
      <div className="min-h-screen min-h-[100dvh] flex flex-col bg-[var(--nx-canvas)] text-[var(--nx-text)] w-full overflow-x-hidden">
        {/* Flat Canvas Mobile Header (yields seamlessly when EmployeeHome mounts HeroHeader) */}
        {!heroManagesTopChrome && (
          <header className="sticky top-0 z-30 bg-[var(--nx-canvas)] pt-[var(--safe-top)] transition-colors">
            <div className="w-full px-5 flex items-center justify-between gap-2 h-16">
              {/* Left: Brand Logo + Branch Pill + Name (Center left open for Dynamic Island / Notch) */}
              <div className="flex items-center gap-2.5 min-w-0 max-w-[60%]">
                <div className="w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 select-none overflow-hidden p-1.5">
                  <img
                    src="/tibyan-icon.svg"
                    alt="Tibyan Logo"
                    className="w-6 h-6 object-contain"
                  />
                </div>

                <div className="min-w-0 flex flex-col justify-center leading-tight">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--nx-text)] shrink-0">
                      Tibyan Hub
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] truncate">
                      {branchBadge}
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

        {/* Main Content Area (safe-area aware padding above bottom navigation bar) */}
        <main
          className={cn(
            'flex-1 w-full pb-[calc(92px+var(--safe-bottom,20px))]',
            heroManagesTopChrome ? 'px-0 pt-0 space-y-6' : 'px-5 pt-3 space-y-6'
          )}
        >
          <Outlet key={activeRoleCode || 'employee'} />
        </main>

        {/* Full-Width Opaque Bottom Navigation Bar (rounded-t-[24px], solid white card, logical RTL-safe grid) */}
        <nav
          aria-label="Navigasi Utama Pegawai"
          data-testid="employee-bottom-nav"
          className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-[var(--nx-surface)] border-t border-[var(--nx-hairline)] rounded-t-[24px] shadow-[var(--nx-shadow-float)] pb-[var(--safe-bottom)]"
        >
          <div
            className="grid min-h-[68px] py-1.5 px-2 items-center"
            style={{
              gridTemplateColumns: `repeat(${mobileNavItems.length}, minmax(0, 1fr))`,
            }}
          >
            {mobileNavItems.map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeIndex === idx;

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.end}
                  className={cn(
                    'flex flex-col items-center justify-center min-h-[44px] py-1 px-0.5 rounded-2xl select-none cursor-pointer transition-colors duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]',
                    isActive
                      ? 'text-[var(--nx-text)]'
                      : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
                  )}
                >
                  <NavGeoBadge active={isActive} size="md">
                    <Icon className="w-[22px] h-[22px] stroke-[1.75]" />
                  </NavGeoBadge>
                  <span
                    className={cn(
                      'text-[11px] leading-[1.2] mt-1 tracking-tight truncate w-full text-center px-0.5',
                      isActive
                        ? 'font-semibold text-[var(--nx-text)]'
                        : 'font-medium text-[var(--nx-text-2)]'
                    )}
                  >
                    {isAr ? item.labelAr : item.labelId}
                  </span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP & TABLET LAYOUT (>= 768px): Floating White Card Sidebar + Max-1100 Content
  // =========================================================================
  return (
    <div className="flex h-screen h-[100dvh] overflow-hidden bg-[var(--nx-canvas)] text-[var(--nx-text)] w-full md:p-4 md:gap-4">
      {/* Floating White Card Employee Sidebar (radius 24, hairline border, zero shadow) */}
      <aside
        data-testid="employee-sidebar"
        className="hidden md:flex flex-col w-64 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[24px] select-none shrink-0 h-full overflow-hidden z-20"
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-[var(--nx-hairline)] shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
              <img
                src="/tibyan-icon.svg"
                alt="Tibyan Hub Logo"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-semibold text-sm text-[var(--nx-text)] tracking-tight">
                Tibyan Hub
              </span>
              <span className="text-[11px] text-[var(--nx-brand)] font-medium">
                {isAr ? 'بوابة الموظف' : 'Portal Pegawai'}
              </span>
            </div>
          </div>
        </div>

        {/* Employee Profile Quick Card in Sidebar */}
        <div className="p-3.5 bg-[var(--nx-field)] mx-3 my-3 rounded-[20px] shrink-0">
          <div className="flex items-center gap-3">
            <Avatar name={displayName} src={profile?.avatar_url} size="md" />
            <div className="min-w-0 flex-1 leading-tight">
              <span className="text-xs font-semibold text-[var(--nx-text)] block truncate">
                {isAr ? 'موظف معتمد' : 'Pegawai Terverifikasi'}
              </span>
              <span className="text-[11px] text-[var(--nx-text-2)] font-normal block truncate mt-0.5">
                {branchName}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop Sidebar Navigation List (Pill items, small 28px gold geometric badge when active) */}
        <nav
          aria-label="Navigasi Utama Pegawai"
          className="flex-1 overflow-y-auto px-3 py-2 space-y-2"
        >
          <p className="px-2 text-[11px] font-medium uppercase tracking-wider mb-2 mt-1 text-[var(--nx-text-3)]">
            {isAr ? 'قائمة الموظف' : 'MENU LAYANAN MANDIRI'}
          </p>
          <div className="space-y-1">
            {employeeNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  preventScrollReset
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center justify-between px-3 py-2 min-h-[44px] rounded-full text-[13px] select-none transition-colors duration-[160ms] ease-[var(--nx-ease)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]',
                      isActive
                        ? 'bg-[var(--nx-field)] text-[var(--nx-text)] font-semibold'
                        : 'text-[var(--nx-text-2)] hover:bg-[var(--nx-field)]/70 hover:text-[var(--nx-text)] font-medium'
                    )
                  }
                  title={isAr ? item.labelAr : item.labelId}
                >
                  {({ isActive }) => (
                    <div className="flex items-center gap-3 min-w-0">
                      <NavGeoBadge active={isActive} size="sm">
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
        <div className="p-3 border-t border-[var(--nx-hairline)] space-y-2 shrink-0">
          {canSwitchToAdmin && (
            <button
              type="button"
              onClick={() => setActiveViewMode('admin')}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-medium bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
              title="Kembali ke Dashboard Admin"
              aria-label="Kembali ke Dashboard Admin"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isAr ? 'التبديل إلى لوحة الإدارة' : 'Kembali ke Dashboard Admin'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-2 px-2 py-0.5 text-[11px] text-[var(--nx-text-3)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--nx-gold-ink)] shrink-0" />
            <span>Portal Layanan Pegawai</span>
          </div>
        </div>
      </aside>

      {/* Main Layout Area on Desktop */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Transparent Desktop Topbar (zero hairline border divider) */}
        <header className="h-16 bg-transparent px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
              <span className="text-xs font-semibold text-[var(--nx-text)]">
                {isAr ? 'بوابة الخدمة الذاتية للموظف' : 'Portal Layanan Mandiri Pegawai'}
              </span>
            </div>
            {isDemoSession ? (
              <span
                data-testid="shell-source-indicator-demo"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-gold-2)]" />
                <Database className="w-3 h-3 text-[var(--nx-text-2)]" />
                <span>Mode Simulasi</span>
              </span>
            ) : (
              <span
                data-testid="shell-source-indicator-real"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                <Database className="w-3 h-3 text-[var(--nx-text-2)]" />
                <span>Data Terkini</span>
              </span>
            )}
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

              <button
                type="button"
                onClick={() => logout()}
                className="w-11 h-11 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] duration-[160ms] ease-[var(--nx-ease)] flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-danger)] cursor-pointer shrink-0"
                title="Keluar dari Akun"
                aria-label="Keluar dari Akun"
              >
                <LogOut className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Desktop Main Content (max-w-1100 centered while retaining w-full contract) */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 pb-12 w-full">
          <div className="w-full max-w-[1100px] mx-auto space-y-6">
            <Outlet key={activeRoleCode || 'employee'} />
          </div>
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
