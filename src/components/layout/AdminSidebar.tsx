import { memo, useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  FileText,
  Briefcase,
  CalendarDays,
  ClipboardCheck,
  SlidersHorizontal,
  Banknote,
  Fingerprint,
  BarChart3,
  ShieldCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Award,
  UserPlus,
  UserCog,
  Megaphone,
  Database,
  Compass,
  ClockAlert,
  AlertTriangle,
  Target,
  BookOpen,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import { RiShieldCheckLine } from '@remixicon/react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { getNavigationForRoles, isSuperAdmin } from '../../modules/auth/scopeResolver';
import { NavGeoBadge } from './NavGeoIcon';
import { SidebarOrnamentLayer } from './SidebarOrnamentLayer';
import { cn } from '../../utils/cn';
import { resetViewportScrollToTop } from '../../utils/scrollReset';
import { preloadRouteByPath } from '../../utils/routePreloader';

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  Users,
  UserCog,
  Compass,
  Building2,
  FileText,
  Briefcase,
  CalendarDays,
  ClipboardCheck,
  SlidersHorizontal,
  Award,
  UserPlus,
  Megaphone,
  Banknote,
  Fingerprint,
  BarChart3,
  ShieldCheck,
  Database,
  ClockAlert,
  AlertTriangle,
  Target,
  BookOpen,
  Settings,
};

export const AdminSidebar = memo(function AdminSidebar() {
  const location = useLocation();
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const locale = useUIStore((s) => s.locale);
  const activeViewMode = useUIStore((s) => s.activeViewMode);
  const setActiveViewMode = useUIStore((s) => s.setActiveViewMode);
  const roles = useAuthStore((s) => s.roles);
  const assignedRoles = useAuthStore((s) => s.assignedRoles);
  const activeRoleCode = useAuthStore((s) => s.activeRoleCode);
  const activeInstitutionId = useAuthStore((s) => s.activeInstitution?.id);
  const { visualTheme, sidebarDynamicStyle, sidebarWatermarkHex } = useActivePrayerTheme({
    intervalMs: 60_000,
  });
  const isAr = locale === 'ar';

  // Navigation sections derived dynamically based on user's authorized modules
  const navSections = useMemo(
    () =>
      getNavigationForRoles(roles, {
        institutionId: activeInstitutionId,
        activeRoleCode,
      }),
    [roles, activeInstitutionId, activeRoleCode]
  );

  // Accordion open state (auto-expands when visiting any child route, e.g. /leave or /leave/config)
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (location.pathname === '/leave' || location.pathname.startsWith('/leave/')) {
      initial.leave = true;
    }
    return initial;
  });

  useEffect(() => {
    for (const section of navSections) {
      for (const item of section.items) {
        if (!item.children?.length) continue;
        const hasActiveChild = item.children.some(
          (child) =>
            location.pathname === child.path ||
            (!child.end && location.pathname.startsWith(`${child.path}/`))
        );
        if (hasActiveChild) {
          setOpenAccordions((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }));
        }
      }
    }
  }, [location.pathname, navSections]);

  // Mobile / employee portal toggle for dev preview only
  const effectiveAssigned = assignedRoles?.length ? assignedRoles : roles;
  const canSwitchToMobile = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(effectiveAssigned)
  );

  return (
    <aside
      data-testid="admin-sidebar"
      data-prayer-phase={visualTheme.phaseId}
      style={sidebarDynamicStyle}
      className={cn(
        'hidden md:flex flex-col bg-[var(--nx-surface)] text-white border border-black/10 dark:border-white/15 rounded-[24px] h-full overflow-hidden transition-[width,background-image,border-color] duration-300 ease-nx motion-reduce:transition-none z-20 select-none shrink-0 relative',
        isSidebarOpen ? 'w-[260px]' : 'w-[72px]'
      )}
    >
      {/* Subtle monochromatic fine noise texture overlay synchronized with Hero theme */}
      <SidebarOrnamentLayer ornamentColor={sidebarWatermarkHex} glowClassName="hidden" />

      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-white/15 shrink-0 relative z-10">
        <div className={cn('flex items-center gap-3 overflow-hidden', !isSidebarOpen && 'justify-center w-full')}>
          <div
            className="w-10 h-10 rounded-full bg-white/95 border flex items-center justify-center shrink-0 overflow-hidden p-1.5 shadow-sm transition-colors"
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
          {isSidebarOpen && (
            <div className="flex flex-col gap-0.5 leading-tight">
              <span className="font-heading font-bold text-base leading-tight text-white tracking-tight">
                Tibyan Employee Hub
              </span>
              <span
                className="text-xs leading-4 font-semibold transition-colors"
                style={{ color: 'var(--nx-sidebar-accent, #FDE68A)' }}
              >
                Ponpes At Tibyan
              </span>
            </div>
          )}
        </div>
        {isSidebarOpen && (
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-9 h-9 rounded-full bg-white/[0.14] border border-white/20 hover:bg-white/[0.24] text-white/90 hover:text-white inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 cursor-pointer shrink-0"
            title="Sembunyikan sidebar"
            aria-label="Sembunyikan sidebar"
          >
            {isAr ? <ChevronRight className="w-4 h-4 rtl:rotate-0" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Desktop Sidebar Navigation List (Floating pill items + 28px hero-accent NavGeoBadge matching Employee portal) */}
      <div className="flex-1 overflow-y-auto nx-sidebar-scroll px-3 py-4 space-y-5 relative z-10">
        {navSections.map((section, idx) => (
          <div key={idx} className="space-y-2">
            {isSidebarOpen ? (
              <p className="px-3 text-[11px] leading-4 font-semibold uppercase tracking-[0.08em] text-white/80 truncate select-none">
                {isAr ? section.titleAr : section.titleId}
              </p>
            ) : (
              <div className="my-2 mx-auto w-6 h-[1px] bg-white/20" />
            )}
            <nav className="flex flex-col gap-2">
              {section.items.map((item) => {
                const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
                const hasChildren = Boolean(item.children && item.children.length > 0);

                if (hasChildren && item.children && isSidebarOpen) {
                  const isGroupActive = item.children.some(
                    (child) =>
                      location.pathname === child.path ||
                      (!child.end && location.pathname.startsWith(`${child.path}/`))
                  );
                  const isExpanded = Boolean(openAccordions[item.id]);
                  const showParentMedallion = isGroupActive && !isExpanded;

                  return (
                    <div key={item.id} className="flex flex-col gap-1">
                      <button
                        type="button"
                        data-testid={`nav-accordion-${item.id}`}
                        aria-expanded={isExpanded}
                        aria-controls={`sidebar-accordion-${item.id}`}
                        onPointerEnter={() => preloadRouteByPath(item.path, 'admin')}
                        onFocus={() => preloadRouteByPath(item.path, 'admin')}
                        onClick={() => {
                          preloadRouteByPath(item.path, 'admin');
                          setOpenAccordions((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }));
                        }}
                        data-nx-motion-item="nav-pill"
                        style={
                          showParentMedallion
                            ? {
                                background: 'var(--nx-sidebar-active-bg)',
                                borderColor: 'var(--nx-sidebar-active-border)',
                              }
                            : undefined
                        }
                        className={cn(
                          'group relative flex items-center justify-between w-full min-h-[44px] px-3 py-2 rounded-full text-sm leading-5 border select-none transition-[background-color,border-color,color,transform] duration-200 ease-nx active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
                          showParentMedallion
                            ? 'text-white font-semibold'
                            : isGroupActive
                              ? 'bg-white/[0.12] border-white/25 text-white font-semibold'
                              : 'border-transparent text-white/90 hover:bg-white/[0.12] hover:border-white/20 hover:text-white font-medium'
                        )}
                        title={isAr ? item.labelAr : item.labelId}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <NavGeoBadge
                            active={showParentMedallion}
                            size="sm"
                            tone="on-hero"
                            medallionFill="var(--nx-sidebar-accent)"
                          >
                            <Icon className="w-[17px] h-[17px] shrink-0 stroke-[1.75]" />
                          </NavGeoBadge>
                          <span className="truncate">
                            {isAr ? item.labelAr : item.labelId}
                          </span>
                        </div>
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            'w-4 h-4 shrink-0 text-white/80 transition-transform duration-200 ease-nx',
                            isExpanded && 'rotate-180'
                          )}
                        />
                      </button>

                      {isExpanded && (
                        <div
                          id={`sidebar-accordion-${item.id}`}
                          data-testid={`nav-accordion-panel-${item.id}`}
                          className="ms-4 ps-2.5 border-s border-white/20 flex flex-col gap-1.5 pt-1"
                        >
                          {item.children.map((child) => {
                            const ChildIcon = ICON_MAP[child.iconName] || CalendarDays;
                            const isChildAlreadyActive = location.pathname === child.path;
                            return (
                              <NavLink
                                key={child.path}
                                to={child.path}
                                end={child.end ?? true}
                                data-testid={`nav-subitem-${child.id}`}
                                onPointerEnter={() => preloadRouteByPath(child.path, 'admin')}
                                onPointerDown={() => preloadRouteByPath(child.path, 'admin')}
                                onTouchStart={() => preloadRouteByPath(child.path, 'admin')}
                                onFocus={() => preloadRouteByPath(child.path, 'admin')}
                                onClick={() => {
                                  if (isChildAlreadyActive) {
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
                                    'group relative flex items-center justify-between min-h-[44px] px-3 py-2 rounded-full text-[13px] leading-5 border select-none transition-[background-color,border-color,color,transform] duration-200 ease-nx active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
                                    isActive
                                      ? 'text-white font-semibold'
                                      : 'border-transparent text-white/85 hover:bg-white/[0.12] hover:border-white/20 hover:text-white font-medium'
                                  )
                                }
                                title={isAr ? child.labelAr : child.labelId}
                              >
                                {({ isActive }) => (
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <NavGeoBadge
                                      active={isActive}
                                      size="sm"
                                      tone="on-hero"
                                      medallionFill="var(--nx-sidebar-accent)"
                                    >
                                      <ChildIcon className="w-[15px] h-[15px] shrink-0 stroke-[1.75]" />
                                    </NavGeoBadge>
                                    <span className="truncate">
                                      {isAr ? child.labelAr : child.labelId}
                                    </span>
                                  </div>
                                )}
                              </NavLink>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                const isAlreadyActive =
                  item.path === '/'
                    ? location.pathname === '/' || location.pathname === ''
                    : hasChildren
                      ? location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
                      : location.pathname === item.path;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    onPointerEnter={() => preloadRouteByPath(item.path, 'admin')}
                    onPointerDown={() => preloadRouteByPath(item.path, 'admin')}
                    onTouchStart={() => preloadRouteByPath(item.path, 'admin')}
                    onFocus={() => preloadRouteByPath(item.path, 'admin')}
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
                        'group relative flex items-center min-h-[44px] rounded-full text-sm leading-5 border select-none transition-[background-color,border-color,color,transform] duration-200 ease-nx active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
                        isActive
                          ? 'text-white font-semibold'
                          : 'border-transparent text-white/90 hover:bg-white/[0.12] hover:border-white/20 hover:text-white font-medium',
                        isSidebarOpen
                          ? 'justify-between px-3 py-2'
                          : 'justify-center w-11 h-11 mx-auto px-0'
                      )
                    }
                    title={isAr ? item.labelAr : item.labelId}
                  >
                    {({ isActive }) => (
                      <div className={cn('flex items-center gap-3 min-w-0', !isSidebarOpen && 'justify-center')}>
                        <NavGeoBadge
                          active={isActive}
                          size="sm"
                          tone="on-hero"
                          medallionFill="var(--nx-sidebar-accent)"
                        >
                          <Icon className="w-[17px] h-[17px] shrink-0 stroke-[1.75]" />
                        </NavGeoBadge>
                        {isSidebarOpen && (
                          <span className="truncate">
                            {isAr ? item.labelAr : item.labelId}
                          </span>
                        )}
                      </div>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Footer / Switch View Mode Demo */}
      <div className="p-3 border-t border-white/15 space-y-2 shrink-0 relative z-10">
        {canSwitchToMobile && (
          <button
            type="button"
            onClick={() => setActiveViewMode(activeViewMode === 'admin' ? 'employee' : 'admin')}
            className={cn(
              'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-medium bg-white/[0.14] border border-white/20 text-white hover:bg-white/[0.24] active:scale-[0.98] transition-[transform,background-color] duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 cursor-pointer',
              !isSidebarOpen && 'px-0 w-11 h-11 mx-auto'
            )}
            title="Ganti ke tampilan mobile pegawai"
            aria-label="Ganti ke tampilan mobile pegawai"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            {isSidebarOpen && (
              <span className="truncate">
                {isAr ? 'عرض تطبيق الموظف' : 'Pratinjau Mobile Pegawai'}
              </span>
            )}
          </button>
        )}

        {!isSidebarOpen && (
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-11 h-11 mx-auto flex items-center justify-center rounded-full bg-white/[0.14] border border-white/20 hover:bg-white/[0.24] text-white/90 hover:text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 cursor-pointer"
            title="Buka sidebar"
            aria-label="Buka sidebar"
          >
            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}

        {isSidebarOpen && (
          <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs leading-4 text-white/85">
            <div className="flex items-center gap-2 min-w-0">
              <RiShieldCheckLine
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--nx-sidebar-accent, var(--nx-gold))' }}
              />
              <span className="truncate">Sistem Kepegawaian</span>
            </div>
            <span
              className="text-[11px] leading-none font-semibold shrink-0 opacity-95 nx-tabular"
              style={{ color: 'var(--nx-sidebar-accent, var(--nx-gold))' }}
            >
              v2.6
            </span>
          </div>
        )}
      </div>
    </aside>
  );
});
