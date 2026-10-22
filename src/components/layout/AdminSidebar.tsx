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
  Megaphone,
  Database,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { getNavigationForRoles, isSuperAdmin } from '../../modules/auth/scopeResolver';
import { cn } from '../../utils/cn';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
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
};

export function AdminSidebar() {
  const { isSidebarOpen, toggleSidebar, locale, activeViewMode, setActiveViewMode } = useUIStore();
  const { roles, activeInstitution } = useAuthStore();
  const isAr = locale === 'ar';

  // Navigation sections derived dynamically based on user's authorized modules
  const navSections = getNavigationForRoles(roles, { institutionId: activeInstitution?.id });

  // Mobile preview button is strictly restricted to Super Admin in DEV/TEST
  const canSwitchToMobile = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );

  return (
    <aside
      data-testid="admin-sidebar"
      className={cn(
        'hidden md:flex flex-col bg-surface dark:bg-surface-dark border-r border-gray-200/70 dark:border-surface-darkElevated/60 transition-all duration-300 z-30 select-none',
        isSidebarOpen ? 'w-64' : 'w-20'
      )}
    >
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-gray-200/70 dark:border-surface-darkElevated/60">
        <div className={cn('flex items-center gap-3 overflow-hidden', !isSidebarOpen && 'justify-center w-full')}>
          <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center font-bold text-lg shadow-md shrink-0">
            T
          </div>
          {isSidebarOpen && (
            <div className="flex flex-col leading-tight">
              <span className="font-bold text-sm text-appText dark:text-appText-dark tracking-tight">
                Tibyan Hub
              </span>
              <span className="text-[10px] text-primary dark:text-primary-light font-semibold">
                Ponpes At Tibyan
              </span>
            </div>
          )}
        </div>
        {isSidebarOpen && (
          <button
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
            title="Sembunyikan sidebar"
          >
            {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Nav List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navSections.map((section, idx) => (
          <div key={idx} className="space-y-1">
            {isSidebarOpen && (
              <p className="px-3 text-[10px] font-bold tracking-wider text-appText-muted/80 dark:text-appText-darkMuted uppercase">
                {isAr ? section.titleAr : section.titleId}
              </p>
            )}
            {section.items.map((item) => {
              const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150',
                      isActive
                        ? 'bg-primary text-white shadow-md'
                        : 'text-appText dark:text-appText-dark hover:bg-black/5 dark:hover:bg-white/5',
                      !isSidebarOpen && 'justify-center px-0'
                    )
                  }
                  title={isAr ? item.labelAr : item.labelId}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {isSidebarOpen && <span>{isAr ? item.labelAr : item.labelId}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>

      {/* Footer / Switch View Mode Demo */}
      <div className="p-3 border-t border-gray-200/70 dark:border-surface-darkElevated/60 space-y-2">
        {canSwitchToMobile && (
          <button
            onClick={() => setActiveViewMode(activeViewMode === 'admin' ? 'employee' : 'admin')}
            className={cn(
              'w-full flex items-center gap-2 p-2 rounded-xl text-xs font-medium border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 transition-colors',
              !isSidebarOpen && 'justify-center'
            )}
            title="Ganti ke tampilan mobile pegawai"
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
            onClick={toggleSidebar}
            className="w-full flex items-center justify-center p-2 rounded-xl text-appText-muted hover:bg-gray-100 dark:hover:bg-surface-darkElevated transition-colors"
            title="Buka sidebar"
          >
            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}

        {isSidebarOpen && (
          <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-appText-muted dark:text-appText-darkMuted">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Fase 1A: MVP HR Core</span>
          </div>
        )}
      </div>
    </aside>
  );
}
