import { NavLink, Outlet } from 'react-router-dom';
import { Home, CalendarPlus, Banknote, FileText, User, Monitor, LogOut } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { NotificationBell } from './NotificationBell';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { cn } from '../../utils/cn';

interface MobileNavItem {
  labelId: string;
  labelAr: string;
  path: string;
  icon: typeof Home;
}

const mobileNavItems: MobileNavItem[] = [
  { labelId: 'Beranda', labelAr: 'الرئيسية', path: '/', icon: Home },
  { labelId: 'Izin/Cuti', labelAr: 'الإجازة', path: '/leave', icon: CalendarPlus },
  { labelId: 'Paycheck', labelAr: 'الراتب', path: '/payroll', icon: Banknote },
  { labelId: 'Dokumen', labelAr: 'الوثائق', path: '/documents', icon: FileText },
  { labelId: 'Profil', labelAr: 'ملفي', path: '/profile', icon: User },
];

export function EmployeeShell() {
  const { locale, activeViewMode, setActiveViewMode } = useUIStore();
  const { profile, activeInstitution, roles, logout } = useAuthStore();
  const isAr = locale === 'ar';

  const displayName = profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');
  const initial = displayName.charAt(0).toUpperCase();
  const branchName = activeInstitution?.name || (isAr ? 'معهد التبيan' : 'Ponpes At Tibyan');

  // Preview toggle button only visible for Super Admin in development mode
  const canSwitchToAdmin = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') &&
      roles.some((r) => r.role_code === 'super_admin')
  );

  return (
    <div className="min-h-screen flex flex-col bg-background dark:bg-background-dark max-w-md mx-auto md:max-w-none">
      {/* Employee Mobile Header */}
      <header className="sticky top-0 z-30 bg-surface/90 dark:bg-surface-dark/90 backdrop-blur-md border-b border-gray-200/70 dark:border-surface-darkElevated/60 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary text-white flex items-center justify-center font-bold text-sm shadow-md">
            {initial}
          </div>
          <div>
            <h1 className="text-xs font-bold text-appText dark:text-appText-dark leading-snug">
              {displayName}
            </h1>
            <span className="text-[10px] text-primary dark:text-primary-light font-medium">
              {branchName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Switch to Admin View Button (Strictly Developer / Super Admin Only) */}
          {canSwitchToAdmin && (
            <button
              onClick={() => setActiveViewMode(activeViewMode === 'employee' ? 'admin' : 'employee')}
              className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200/80 dark:border-surface-darkElevated text-appText dark:text-appText-dark hover:scale-105 active:scale-95 transition-all shadow-sm"
              title="Kembali ke Tampilan Admin (Super Admin Dev Preview)"
            >
              <Monitor className="w-4 h-4 text-primary" />
            </button>
          )}
          <NotificationBell />
          <LocaleToggle />
          <ThemeToggle />
          <button
            onClick={() => logout()}
            className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200/80 dark:border-surface-darkElevated text-appText-muted hover:text-feedback-danger transition-colors shadow-sm"
            title="Keluar"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 p-4 pb-24 md:p-8 max-w-lg mx-auto w-full space-y-5">
        <Outlet />
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-surface/95 dark:bg-surface-dark/95 backdrop-blur-lg border-t border-gray-200/80 dark:border-surface-darkElevated/80 shadow-2xl">
        <div className="max-w-md mx-auto flex items-center justify-around py-2 px-1">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-150',
                    isActive
                      ? 'text-primary dark:text-primary-light font-bold scale-105'
                      : 'text-appText-muted dark:text-appText-darkMuted hover:text-appText'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn('w-5 h-5 mb-0.5', isActive && 'stroke-[2.5]')} />
                    <span className="text-[10px] leading-none">
                      {isAr ? item.labelAr : item.labelId}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
