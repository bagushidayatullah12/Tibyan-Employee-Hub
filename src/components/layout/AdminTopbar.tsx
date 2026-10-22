import { Search, Bell, Shield, MapPin, LogOut } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { LocaleToggle } from './LocaleToggle';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, isPembinaYayasan } from '../../modules/auth/scopeResolver';

export function AdminTopbar() {
  const { locale } = useUIStore();
  const { profile, roles, activeInstitution, institutions, switchInstitution, logout } = useAuthStore();
  const isAr = locale === 'ar';

  const canSwitchBranch = isSuperAdmin(roles) || isPembinaYayasan(roles);
  const primaryRoleName = roles[0]?.role_name || 'Pegawai';
  const displayName = profile?.full_name || 'Tamu HR';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <header className="h-16 bg-surface/80 dark:bg-surface-dark/80 backdrop-blur-md border-b border-gray-200/70 dark:border-surface-darkElevated/60 px-6 flex items-center justify-between sticky top-0 z-20">
      {/* Left: Branch Badge & Search */}
      <div className="flex items-center gap-4 flex-1 max-w-md">
        {canSwitchBranch ? (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary dark:text-primary-light text-xs font-semibold">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <select
              value={activeInstitution?.id}
              onChange={(e) => switchInstitution(e.target.value)}
              className="bg-transparent border-none outline-none font-semibold text-xs cursor-pointer text-primary dark:text-primary-light pr-1"
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id} className="text-black dark:text-white bg-surface dark:bg-surface-dark">
                  {inst.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 text-primary dark:text-primary-light text-xs font-semibold">
            <MapPin className="w-3.5 h-3.5" />
            <span>{activeInstitution?.name || (isAr ? 'فرع الإخوان' : 'Cabang Ikhwan')}</span>
          </div>
        )}

        <div className="relative flex-1 hidden md:block">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
          <input
            type="text"
            placeholder={isAr ? 'البحث عن موظف، مستند...' : 'Cari pegawai, dokumen, nomor NIK...'}
            className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-black/5 dark:bg-white/5 border border-transparent focus:border-primary focus:bg-white dark:focus:bg-surface-darkElevated outline-none text-appText dark:text-appText-dark transition-all"
          />
        </div>
      </div>

      {/* Right Controls: Language, Theme, Notifications, User */}
      <div className="flex items-center gap-3">
        <LocaleToggle />
        <ThemeToggle />

        {/* Notifications Button */}
        <button
          className="relative p-2.5 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200/80 dark:border-surface-darkElevated text-appText dark:text-appText-dark hover:scale-105 active:scale-95 transition-all shadow-sm"
          title="Notifikasi"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-primary ring-2 ring-surface dark:ring-surface-dark" />
        </button>

        {/* User Profile Pill */}
        <div className="flex items-center gap-3 pl-2 border-l border-gray-200/70 dark:border-surface-darkElevated/60">
          <div className="w-9 h-9 rounded-xl bg-primary text-white font-bold text-xs flex items-center justify-center shadow-sm">
            {initial}
          </div>
          <div className="hidden lg:flex flex-col text-left">
            <span className="text-xs font-semibold text-appText dark:text-appText-dark leading-snug">
              {displayName}
            </span>
            <div className="flex items-center gap-1 text-[10px] text-appText-muted dark:text-appText-darkMuted">
              <Shield className="w-3 h-3 text-primary" />
              <span>{primaryRoleName}</span>
            </div>
          </div>

          <button
            onClick={() => logout()}
            className="p-2 rounded-xl text-appText-muted hover:text-feedback-danger hover:bg-feedback-danger/10 transition-colors"
            title="Keluar dari Akun"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
