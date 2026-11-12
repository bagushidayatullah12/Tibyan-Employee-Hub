import { useMemo } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  FileText,
  Menu,
  Banknote,
  BarChart3,
  UserPlus,
  Fingerprint,
  ShieldCheck,
  Compass,
  Megaphone,
  Target,
  BookOpen,
  Building2,
} from 'lucide-react';
import { AdminSidebar } from './AdminSidebar';
import { AdminTopbar } from './AdminTopbar';
import { NavGeoBadge } from './NavGeoIcon';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { getAdminMobileNavForRoles } from '../../modules/auth/scopeResolver';
import { cn } from '../../utils/cn';

const MOBILE_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  CalendarDays,
  FileText,
  Banknote,
  BarChart3,
  UserPlus,
  Fingerprint,
  ShieldCheck,
  Compass,
  Megaphone,
  Target,
  BookOpen,
  Building2,
  Menu,
};

export function AdminShell() {
  const location = useLocation();
  const { locale } = useUIStore();
  const { roles, activeRoleCode } = useAuthStore();
  const isAr = locale === 'ar';

  const mobileNavItems = useMemo(() => {
    return getAdminMobileNavForRoles(roles);
  }, [roles]);

  const activeIndex = useMemo(() => {
    const path = location.pathname;
    const matchIndex = mobileNavItems.findIndex((item) => {
      if (item.path === '/') return path === '/' || path === '';
      return path.startsWith(item.path);
    });
    return matchIndex !== -1 ? matchIndex : mobileNavItems.length - 1;
  }, [location.pathname, mobileNavItems]);

  return (
    <div className="flex h-screen h-[100dvh] overflow-hidden bg-[var(--nx-canvas)] text-[var(--nx-text)] w-full">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden w-full">
        <AdminTopbar />
        <main className="flex-1 overflow-y-auto p-3 sm:p-5 md:p-8 pb-[calc(92px+var(--safe-bottom,20px))] md:pb-16 w-full">
          <div className="w-full space-y-4 sm:space-y-6">
            <Outlet key={activeRoleCode || 'admin'} />
          </div>
        </main>

        {/* Full-Width Opaque Bottom Navigation Bar (dynamic columns per role, solid card surface) */}
        <nav
          aria-label="Navigasi Utama Admin"
          data-testid="admin-bottom-nav"
          className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-[var(--nx-surface)] border-t border-[var(--nx-hairline)] rounded-t-[24px] shadow-[var(--nx-shadow-float)] pb-[var(--safe-bottom)]"
        >
          <div
            className="grid min-h-[68px] py-1.5 px-2 items-center"
            style={{
              gridTemplateColumns: `repeat(${mobileNavItems.length}, minmax(0, 1fr))`,
            }}
          >
            {mobileNavItems.map((item, idx) => {
              const Icon = MOBILE_ICON_MAP[item.iconName] || LayoutDashboard;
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
    </div>
  );
}
