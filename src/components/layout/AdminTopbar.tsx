import { useNavigate } from 'react-router-dom';
import { Search, LogOut, Compass } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { NotificationBell } from './NotificationBell';
import { ScopeSelector } from '../common/ScopeSelector';
import { RoleSwitcher } from './RoleSwitcher';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin } from '../../modules/auth/scopeResolver';

export function AdminTopbar() {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const { profile, roles, logout, isImpersonating } = useAuthStore();
  const isAr = locale === 'ar';

  const canUseJumper = isSuperAdmin(roles) || isImpersonating;
  const displayName = profile?.full_name || 'Tamu HR';

  return (
    <header className="bg-[var(--nx-canvas)] pt-[var(--safe-top)] px-3 sm:px-6 sticky top-0 z-30 transition-colors w-full shrink-0">
      <div className="w-full flex items-center justify-between gap-2 h-14 sm:h-16">
        {/* Left: Mobile Brand Logo + Scope/Branch Context & Search */}
        <div className="flex items-center gap-2 sm:gap-3.5 flex-1 min-w-0 max-w-xl">
          {/* Mobile Brand Logo Icon (clean flat circle, zero neuo-raised) */}
          <div className="md:hidden w-9 h-9 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 select-none overflow-hidden p-1.5">
            <img
              src="/tibyan-icon.svg"
              alt="Tibyan Logo"
              className="w-6 h-6 object-contain"
            />
          </div>

          {/* Branch Context Selector */}
          <div className="shrink min-w-0 max-w-[130px] xs:max-w-[160px] sm:max-w-[220px]">
            <ScopeSelector />
          </div>

          {canUseJumper && (
            <button
              type="button"
              onClick={() => navigate('/portal-jumper')}
              data-testid="admin-topbar-portal-jumper-btn"
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full text-xs font-medium bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] active:scale-[0.98] transition-[transform,background-color] duration-[160ms] ease-[var(--nx-ease)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] shrink-0"
              title="Portal Jumpers - Akses Akun Pegawai Lain"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--nx-brand)]" />
              <span className="hidden md:inline">Portal Jumpers</span>
            </button>
          )}

          {/* Global Search Bar (Desktop — preserves neuo-search-input class) */}
          <div className="relative flex-1 hidden md:block max-w-sm">
            <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
            <input
              type="text"
              placeholder={isAr ? 'البحث عن موظف، مستند...' : 'Cari pegawai, dokumen, nomor NIK...'}
              className="w-full ps-10 pe-4 py-2 neuo-search-input text-xs h-10 transition-colors"
              aria-label={isAr ? 'البحث' : 'Pencarian global'}
            />
          </div>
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
            <Avatar name={displayName} src={profile?.avatar_url} size="sm" />
            <div className="hidden md:flex flex-col text-start leading-tight">
              <span className="text-xs font-semibold text-[var(--nx-text)] truncate max-w-[140px]">
                {displayName}
              </span>
              <RoleSwitcher variant="topbar" />
            </div>

            <button
              type="button"
              onClick={() => logout()}
              className="w-11 h-11 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] duration-[160ms] ease-[var(--nx-ease)] inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-danger)] cursor-pointer shrink-0"
              title="Keluar dari Akun"
              aria-label="Keluar dari Akun"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
