import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield,
  ShieldCheck,
  Building2,
  Users,
  Banknote,
  Compass,
  Briefcase,
  FileText,
  UserPlus,
  User,
  ChevronDown,
  Check,
  ArrowRightLeft,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  getDashboardsForRoles,
  canSwitchRole,
} from '../../modules/auth/scopeResolver';
import type { RoleCode } from '../../types/auth';
import { cn } from '../../utils/cn';

interface RoleSwitcherProps {
  variant?: 'topbar' | 'drawer' | 'employee';
  className?: string;
}

const ROLE_ICONS: Record<RoleCode, React.ComponentType<{ className?: string }>> = {
  super_admin: ShieldCheck,
  pembina_yayasan: Building2,
  admin_hr: Users,
  admin_payroll: Banknote,
  pimpinan_pesantren: Compass,
  kepala_divisi: Briefcase,
  kepala_unit: FileText,
  recruiter: UserPlus,
  pegawai: User,
};

export function RoleSwitcher({ variant = 'topbar', className }: RoleSwitcherProps) {
  const navigate = useNavigate();
  const { roles, assignedRoles, activeRoleCode, switchActiveRole } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Esc
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const effectiveAssigned =
    assignedRoles && assignedRoles.length > 0 ? assignedRoles : roles;
  const availableRoleConfigs = getDashboardsForRoles(effectiveAssigned);
  const multiRole = canSwitchRole(effectiveAssigned);

  const currentRoleCode =
    activeRoleCode || roles[0]?.role_code || effectiveAssigned[0]?.role_code || 'pegawai';
  const currentConfig =
    availableRoleConfigs.find((c) => c.roleCode === currentRoleCode) ||
    availableRoleConfigs[0];
  const CurrentIcon = ROLE_ICONS[currentRoleCode] || Shield;

  const handleSelectRole = (targetRoleCode: RoleCode) => {
    if (targetRoleCode === currentRoleCode) {
      setIsOpen(false);
      return;
    }
    const success = switchActiveRole(targetRoleCode);
    if (success) {
      setIsOpen(false);
      navigate('/', { replace: true });
    }
  };

  // Single-role non-interactive indicator
  if (!multiRole) {
    if (variant === 'topbar') {
      return (
        <div
          data-testid="single-role-indicator"
          className={cn(
            'flex items-center gap-1 text-[11px] text-[var(--nx-text-2)]',
            className
          )}
        >
          <CurrentIcon className="w-3 h-3 text-[var(--nx-brand)] shrink-0" />
          <span className="truncate max-w-[120px]">
            {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
          </span>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      ref={containerRef}
      className={cn('relative inline-flex items-center', className)}
      data-testid="role-switcher-container"
    >
      {(variant === 'topbar' || variant === 'employee') && (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="role-switcher-trigger"
          data-role-switcher-variant={variant}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={
            isAr
              ? `الدور الحالي: ${currentConfig?.shortLabelAr}. انقر لتغيير الدور.`
              : `Peran aktif: ${currentConfig?.shortLabelId}. Klik untuk beralih peran.`
          }
          className="group inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-[var(--nx-text)] bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] transition-colors duration-[160ms] ease-[var(--nx-ease)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] select-none"
        >
          <CurrentIcon className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
          <span className="truncate max-w-[110px] sm:max-w-[140px]">
            {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
          </span>
          <ChevronDown
            className={cn(
              'w-3 h-3 text-[var(--nx-text-3)] group-hover:text-[var(--nx-text)] transition-transform duration-200 shrink-0',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      )}

      {variant === 'drawer' && (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="role-switcher-drawer-trigger"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          className="w-full flex items-center justify-between gap-2 p-3 rounded-[20px] text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] hover:border-[var(--nx-hairline-strong)] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
            <div className="flex flex-col text-start leading-tight min-w-0">
              <span className="text-[10px] uppercase font-medium text-[var(--nx-text-3)] tracking-wider">
                {isAr ? 'الدور النشط' : 'Peran Aktif'}
              </span>
              <span className="font-semibold text-xs truncate">
                {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
              </span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shrink-0">
            {availableRoleConfigs.length} {isAr ? 'أدوار' : 'Peran'}
          </span>
        </button>
      )}

      {/* Dropdown Menu / Popover */}
      {isOpen && (
        <div
          data-testid="role-switcher-menu"
          role="menu"
          aria-label={isAr ? 'قائمة تبديل الدور' : 'Menu Beralih Peran'}
          className={cn(
            'absolute z-50 w-72 sm:w-80 rounded-[20px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] p-2.5 animate-in fade-in zoom-in-95 duration-150',
            variant === 'drawer'
              ? 'bottom-full mb-2 start-0 end-0 w-full'
              : 'top-full mt-2 end-0'
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--nx-hairline)] mb-2">
            <div className="flex flex-col text-start leading-tight">
              <span className="text-xs font-semibold text-[var(--nx-text)]">
                {isAr ? 'تبديل دور الحساب' : 'Beralih Peran Akun'}
              </span>
              <span className="text-[11px] text-[var(--nx-text-3)] font-normal mt-0.5">
                {isAr
                  ? `اختر دورًا من ${availableRoleConfigs.length} أدوار مسندة`
                  : `Pilih 1 dari ${availableRoleConfigs.length} peran yang dipegang`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--nx-text-3)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
              aria-label="Tutup menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* List of Roles */}
          <div className="space-y-1 max-h-64 overflow-y-auto p-0.5">
            {availableRoleConfigs.map((cfg) => {
              const RoleIcon = ROLE_ICONS[cfg.roleCode] || Shield;
              const isActive = cfg.roleCode === currentRoleCode;

              return (
                <button
                  key={cfg.roleCode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-testid={`role-switcher-item-${cfg.roleCode}`}
                  onClick={() => handleSelectRole(cfg.roleCode)}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[16px] text-xs text-start transition-colors duration-[160ms] cursor-pointer select-none',
                    isActive
                      ? 'bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-text)] font-semibold'
                      : 'bg-transparent hover:bg-[var(--nx-field)]/70 text-[var(--nx-text-2)] border border-transparent font-medium'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors',
                        isActive
                          ? 'bg-[var(--nx-surface)] border-[var(--nx-hairline)] text-[var(--nx-text)]'
                          : 'bg-[var(--nx-field)] border-transparent text-[var(--nx-text-2)]'
                      )}
                    >
                      <RoleIcon className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col text-start leading-tight min-w-0">
                      <span className="truncate text-xs font-semibold text-[var(--nx-text)]">
                        {isAr ? cfg.shortLabelAr : cfg.shortLabelId}
                      </span>
                      <span className="truncate text-[10px] text-[var(--nx-text-3)] font-normal mt-0.5">
                        {isAr ? cfg.titleAr : cfg.titleId}
                      </span>
                    </div>
                  </div>

                  {isActive ? (
                    <span
                      data-testid={`role-active-check-${cfg.roleCode}`}
                      className="w-5 h-5 rounded-full flex items-center justify-center bg-[var(--nx-brand)] text-white shrink-0"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  ) : (
                    <span className="text-[10px] text-[var(--nx-text-2)] shrink-0 font-medium px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
                      {isAr ? 'تفعيل' : 'Pilih'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
