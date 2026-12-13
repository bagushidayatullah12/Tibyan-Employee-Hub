import { memo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { NotificationBell } from './NotificationBell';
import { ScopeSelector } from '../common/ScopeSelector';
import { RoleSwitcher } from './RoleSwitcher';
import { useAuthStore } from '../../stores/useAuthStore';
import { isSuperAdmin } from '../../modules/auth/scopeResolver';
import { cn } from '../../utils/cn';
import { preloadRouteByPath } from '../../utils/routePreloader';
import { isPortalDashboardRoute, PORTAL_HEADER_MELT_CLASS } from './portalHeaderWash';

export const AdminTopbar = memo(function AdminTopbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const profileFullName = useAuthStore((s) => s.profile?.full_name);
  const profileAvatarUrl = useAuthStore((s) => s.profile?.avatar_url);
  const roles = useAuthStore((s) => s.roles);
  const isImpersonating = useAuthStore((s) => s.isImpersonating);

  const canUseJumper = isSuperAdmin(roles) || isImpersonating;
  const displayName = profileFullName || 'Tamu HR';
  const applySeamlessGoldHeader = !isPortalDashboardRoute(location.pathname);

  return (
    <header
      data-testid="admin-topbar-header"
      className={cn(
        'pt-[var(--safe-top)] px-3 sm:px-5 md:px-8 sticky top-0 z-30 transition-colors w-full shrink-0',
        applySeamlessGoldHeader ? PORTAL_HEADER_MELT_CLASS : 'bg-[var(--nx-canvas)]'
      )}
    >
      <div className="w-full flex items-center justify-between gap-2 sm:gap-3 h-14 sm:h-16 transition-opacity duration-200 ease-nx">
        {/* Left: Mobile Brand Logo & Scope/Branch Context */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 flex-1 min-w-0">
          {/* Mobile Brand Logo Icon (clean flat circle, zero neuo-raised) */}
          <div className="md:hidden w-9 h-9 rounded-full bg-white border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 select-none overflow-hidden p-1.5">
            <img
              src="/tibyan-icon.svg"
              alt="Tibyan Logo"
              className="w-6 h-6 object-contain"
            />
          </div>

          {/* Branch Context Label / Selector */}
          <div className="min-w-0 max-w-full flex items-center">
            <ScopeSelector />
          </div>

          {canUseJumper && (
            <button
              type="button"
              onClick={() => navigate('/portal-jumper')}
              onPointerEnter={() => preloadRouteByPath('/portal-jumper', 'admin')}
              onTouchStart={() => preloadRouteByPath('/portal-jumper', 'admin')}
              onFocus={() => preloadRouteByPath('/portal-jumper', 'admin')}
              data-testid="admin-topbar-portal-jumper-btn"
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)] active:scale-[0.98] transition-[transform,background-color] duration-160 ease-nx cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] shrink-0"
              title="Portal Jumpers - Akses Akun Pegawai Lain"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
              <span className="hidden md:inline">Portal Jumpers</span>
            </button>
          )}
        </div>

        {/* Right Controls: Language, Theme, Notifications, User Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden sm:inline-flex items-center">
            <LocaleToggle />
          </div>
          <div className="hidden sm:inline-flex items-center">
            <ThemeToggle />
          </div>

          <NotificationBell />

          {/* User Profile Pill */}
          <div className="flex items-center gap-2 sm:gap-2.5 ps-2 sm:ps-2.5 border-s border-[var(--nx-hairline)]">
            <Avatar name={displayName} src={profileAvatarUrl} size="sm" />
            <div className="hidden md:flex flex-col text-start leading-tight">
              <span className="text-xs font-semibold text-[var(--nx-ink)] truncate max-w-[140px]">
                {displayName}
              </span>
              <RoleSwitcher variant="topbar" />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
});
