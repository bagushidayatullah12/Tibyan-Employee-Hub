import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  FileText,
  Briefcase,
  CalendarDays,
  Banknote,
  Fingerprint,
  BarChart3,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Sparkles,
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
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { getNavigationForRoles, isSuperAdmin } from '../../modules/auth/scopeResolver';
import { cn } from '../../utils/cn';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  UserCog,
  Compass,
  Building2,
  FileText,
  Briefcase,
  CalendarDays,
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
};

export function AdminSidebar() {
  const {
    isSidebarOpen,
    toggleSidebar,
    locale,
    activeViewMode,
    setActiveViewMode,
  } = useUIStore();
  const { roles, assignedRoles, activeInstitution } = useAuthStore();
  const isAr = locale === 'ar';

  // Navigation sections derived dynamically based on user's authorized modules
  const navSections = getNavigationForRoles(roles, { institutionId: activeInstitution?.id });

  // Mobile / employee portal toggle for dev preview only
  const effectiveAssigned = assignedRoles?.length ? assignedRoles : roles;
  const canSwitchToMobile = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(effectiveAssigned)
  );

  return (
    <aside
      data-testid="admin-sidebar"
      className={cn(
        'hidden md:flex flex-col bg-[var(--nx-surface)] border-e border-[var(--nx-hairline)] transition-[width] duration-[200ms] ease-[var(--nx-ease)] motion-reduce:transition-none z-30 select-none shrink-0',
        isSidebarOpen ? 'w-[260px]' : 'w-[72px]'
      )}
    >
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-[var(--nx-hairline)] shrink-0">
        <div className={cn('flex items-center gap-3 overflow-hidden', !isSidebarOpen && 'justify-center w-full')}>
          <div className="w-10 h-10 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
            <img
              src="/tibyan-icon.svg"
              alt="Tibyan Hub Logo"
              className="w-7 h-7 object-contain"
            />
          </div>
          {isSidebarOpen && (
            <div className="flex flex-col leading-tight">
              <span className="font-semibold text-sm text-[var(--nx-text)] tracking-tight">
                Tibyan Hub
              </span>
              <span className="text-[11px] text-[var(--nx-brand)] font-medium">
                Ponpes At Tibyan
              </span>
            </div>
          )}
        </div>
        {isSidebarOpen && (
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-9 h-9 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer shrink-0"
            title="Sembunyikan sidebar"
            aria-label="Sembunyikan sidebar"
          >
            {isAr ? <ChevronRight className="w-4 h-4 rtl:rotate-0" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Nav List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navSections.map((section, idx) => (
          <div key={idx} className="space-y-1.5">
            {isSidebarOpen && (
              <p className="px-2 text-[11px] font-medium uppercase tracking-wider mb-2 mt-1 text-[var(--nx-text-3)]">
                {isAr ? section.titleAr : section.titleId}
              </p>
            )}
            <nav className="space-y-1">
              {section.items.map((item) => {
                const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    preventScrollReset
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center min-h-[44px] px-3.5 py-2 rounded-[16px] text-[13px] select-none transition-colors duration-[160ms] ease-[var(--nx-ease)] cursor-pointer neuo-sidebar-nav-item focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]',
                        isActive && 'neuo-sidebar-nav-item-active active',
                        isSidebarOpen ? 'justify-between' : 'justify-center px-0'
                      )
                    }
                    title={isAr ? item.labelAr : item.labelId}
                  >
                    {({ isActive }) => (
                      <div className={cn('flex items-center gap-3 min-w-0', !isSidebarOpen && 'justify-center')}>
                        <div
                          className={cn(
                            'w-7 h-7 flex items-center justify-center shrink-0 transition-colors duration-[160ms]',
                            isActive
                              ? 'text-[var(--nx-text)]'
                              : 'text-[var(--nx-text-2)] group-hover:text-[var(--nx-text)]'
                          )}
                        >
                          <Icon className="w-[18px] h-[18px] shrink-0 stroke-[1.75]" />
                        </div>
                        {isSidebarOpen && (
                          <span
                            className={cn(
                              'truncate transition-colors duration-[160ms]',
                              isActive
                                ? 'font-semibold text-[var(--nx-text)]'
                                : 'font-medium text-[var(--nx-text-2)] group-hover:text-[var(--nx-text)]'
                            )}
                          >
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
      <div className="p-3 border-t border-[var(--nx-hairline)] space-y-2 shrink-0">
        {canSwitchToMobile && (
          <button
            type="button"
            onClick={() => setActiveViewMode(activeViewMode === 'admin' ? 'employee' : 'admin')}
            className={cn(
              'w-full flex items-center gap-2 px-3.5 py-2.5 rounded-full text-xs font-medium bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer',
              !isSidebarOpen && 'justify-center px-0 w-11 h-11 mx-auto'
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
            className="w-11 h-11 mx-auto flex items-center justify-center rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] cursor-pointer"
            title="Buka sidebar"
            aria-label="Buka sidebar"
          >
            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}

        {isSidebarOpen && (
          <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-[var(--nx-text-3)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--nx-gold-ink)] shrink-0" />
            <span>Sistem Kepegawaian Terpadu</span>
          </div>
        )}
      </div>
    </aside>
  );
}
