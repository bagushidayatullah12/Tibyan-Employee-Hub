import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
import { useOverlayBackHandler } from '../../hooks/useOverlayBackHandler';
import { readIsMobileViewport } from '../../hooks/useIsMobile';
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

interface FloatingPopoverPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxListHeight: number;
}

const MOBILE_BREAKPOINT_PX = 768;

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
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    readIsMobileViewport(MOBILE_BREAKPOINT_PX)
  );
  const [popoverPos, setPopoverPos] = useState<FloatingPopoverPosition>({
    top: 56,
    left: 16,
    width: 320,
    maxListHeight: 400,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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

  useOverlayBackHandler({
    isOpen,
    onClose: () => setIsOpen(false),
    id: `role-switcher-${variant}`,
    priority: 25,
  });

  const computeDesktopPopoverPosition = useCallback((): FloatingPopoverPosition => {
    if (typeof window === 'undefined') {
      return { top: 56, left: 16, width: 320, maxListHeight: 400 };
    }
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const isRtl =
      (typeof document !== 'undefined' && document.documentElement.dir === 'rtl') || isAr;
    const rect = triggerRef.current?.getBoundingClientRect();
    const hasMeasuredRect = Boolean(rect && (rect.width > 0 || rect.height > 0));
    const menuWidth = Math.min(340, Math.max(272, viewportWidth - 24));
    const headerAndPadding = 92;
    const estimatedListHeight = Math.min(440, availableRoleConfigs.length * 56 + 16);
    const estimatedTotalHeight = headerAndPadding + estimatedListHeight;

    if (!hasMeasuredRect || !rect) {
      return {
        top: 56,
        left: Math.max(12, Math.min(16, viewportWidth - menuWidth - 12)),
        width: menuWidth,
        maxListHeight: 420,
      };
    }

    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward =
      variant === 'drawer'
        ? spaceAbove >= 220 || spaceAbove > spaceBelow
        : spaceBelow < Math.min(estimatedTotalHeight, 320) && spaceAbove > spaceBelow;

    const availableVertical = Math.max(180, openUpward ? spaceAbove : spaceBelow);
    const maxListHeight = Math.max(
      140,
      Math.min(440, availableVertical - headerAndPadding)
    );

    const anchorEndLeft = isRtl ? rect.left : rect.right - menuWidth;
    const clampedLeft = Math.max(
      12,
      Math.min(anchorEndLeft, viewportWidth - menuWidth - 12)
    );

    if (openUpward) {
      return {
        bottom: Math.max(12, viewportHeight - rect.top + 8),
        left: clampedLeft,
        width: menuWidth,
        maxListHeight,
      };
    }

    return {
      top: Math.max(12, Math.min(rect.bottom + 8, viewportHeight - 180)),
      left: clampedLeft,
      width: menuWidth,
      maxListHeight,
    };
  }, [availableRoleConfigs.length, isAr, variant]);

  const syncLayoutMeasurements = useCallback(() => {
    const mobileNow = readIsMobileViewport(MOBILE_BREAKPOINT_PX);
    setIsMobileViewport(mobileNow);
    if (!mobileNow) {
      setPopoverPos(computeDesktopPopoverPosition());
    }
  }, [computeDesktopPopoverPosition]);

  // Keep layout/viewport coordinates synchronized while open
  useEffect(() => {
    if (!isOpen) return;

    syncLayoutMeasurements();

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const inContainer = Boolean(containerRef.current?.contains(target));
      const inMenu = Boolean(menuRef.current?.contains(target));
      if (!inContainer && !inMenu) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', syncLayoutMeasurements);
    window.addEventListener('scroll', syncLayoutMeasurements, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', syncLayoutMeasurements);
      window.removeEventListener('scroll', syncLayoutMeasurements, true);
    };
  }, [isOpen, syncLayoutMeasurements]);

  const handleToggleOpen = () => {
    if (!isOpen) {
      syncLayoutMeasurements();
    }
    setIsOpen((prev) => !prev);
  };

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
            'flex items-center gap-1 text-[11px] text-[var(--nx-ink)]',
            className
          )}
        >
          <CurrentIcon className="w-3 h-3 text-[var(--nx-ink)] shrink-0" />
          <span className="truncate max-w-[120px]">
            {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
          </span>
        </div>
      );
    }
    return null;
  }

  const menuHeaderNode = (
    <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--nx-hairline)] mb-2">
      <div className="flex flex-col text-start leading-tight min-w-0">
        <span className="text-xs font-semibold text-[var(--nx-ink)]">
          {isAr ? 'تبديل دور الحساب' : 'Beralih Peran Akun'}
        </span>
        <span className="text-[11px] text-[var(--nx-ink)] font-normal mt-0.5">
          {isAr
            ? `اختر دورًا من ${availableRoleConfigs.length} أدوار مسندة`
            : `Pilih 1 dari ${availableRoleConfigs.length} peran yang dipegang`}
        </span>
      </div>
      <button
        type="button"
        onClick={() => setIsOpen(false)}
        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:opacity-80 hover:bg-[var(--nx-field)] cursor-pointer transition-colors shrink-0"
        aria-label={isAr ? 'إغلاق القائمة' : 'Tutup menu'}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const roleItemsNode = availableRoleConfigs.map((cfg) => {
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
          'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[16px] text-xs text-start transition-colors duration-160 cursor-pointer select-none text-[var(--nx-ink)] min-h-[48px]',
          isActive
            ? 'bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] font-semibold'
            : 'bg-transparent hover:bg-[var(--nx-field)]/70 border border-transparent font-medium'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <RoleIcon className="w-4 h-4 shrink-0 text-[var(--nx-ink)]" />
          <div className="flex flex-col text-start leading-tight min-w-0">
            <span className="truncate text-xs font-semibold text-[var(--nx-ink)]">
              {isAr ? cfg.shortLabelAr : cfg.shortLabelId}
            </span>
            <span className="truncate text-[10px] text-[var(--nx-ink)] opacity-75 font-normal mt-0.5">
              {isAr ? cfg.titleAr : cfg.titleId}
            </span>
          </div>
        </div>

        {isActive ? (
          <span
            data-testid={`role-active-check-${cfg.roleCode}`}
            className="w-5 h-5 rounded-full flex items-center justify-center bg-[var(--nx-ink)] text-[var(--nx-on-ink)] shrink-0"
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </span>
        ) : (
          <span className="text-[11px] text-[var(--nx-ink)] shrink-0 font-semibold">
            {isAr ? 'تفعيل' : 'Pilih'}
          </span>
        )}
      </button>
    );
  });

  const floatingOverlayNode = isOpen ? (
    isMobileViewport ? (
      <div
        data-testid="role-switcher-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setIsOpen(false);
          }
        }}
        className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-0 animate-in fade-in duration-150"
      >
        <div
          ref={menuRef}
          data-testid="role-switcher-menu"
          data-role-switcher-layout="mobile-sheet"
          role="menu"
          aria-label={isAr ? 'قائمة تبديل الدور' : 'Menu Beralih Peran'}
          className="w-full max-w-md rounded-t-[28px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-b-0 border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] px-3.5 pt-2.5 pb-[calc(20px+var(--safe-bottom,0px))] animate-in slide-in-from-bottom-4 duration-200"
        >
          <span
            aria-hidden="true"
            className="block w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-2"
          />
          {menuHeaderNode}
          <div className="space-y-1.5 max-h-[65dvh] overflow-y-auto overscroll-contain p-0.5">
            {roleItemsNode}
          </div>
        </div>
      </div>
    ) : (
      <div
        ref={menuRef}
        data-testid="role-switcher-menu"
        data-role-switcher-layout="desktop-popover"
        role="menu"
        aria-label={isAr ? 'قائمة تبديل الدور' : 'Menu Beralih Peran'}
        style={{
          top: popoverPos.top,
          bottom: popoverPos.bottom,
          left: popoverPos.left,
          width: popoverPos.width,
        }}
        className="fixed z-[80] rounded-[20px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] p-2.5 animate-in fade-in zoom-in-95 duration-150"
      >
        {menuHeaderNode}
        <div
          style={{ maxHeight: `${popoverPos.maxListHeight}px` }}
          className="space-y-1 overflow-y-auto overscroll-contain p-0.5"
        >
          {roleItemsNode}
        </div>
      </div>
    )
  ) : null;

  const canPortalToBody = typeof document !== 'undefined' && Boolean(document.body);

  return (
    <div
      ref={containerRef}
      className={cn('relative inline-flex items-center', className)}
      data-testid="role-switcher-container"
    >
      {(variant === 'topbar' || variant === 'employee') && (
        <button
          ref={triggerRef}
          type="button"
          onClick={handleToggleOpen}
          data-testid="role-switcher-trigger"
          data-role-switcher-variant={variant}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={
            isAr
              ? `الدور الحالي: ${currentConfig?.shortLabelAr}. انقر لتغيير الدور.`
              : `Peran aktif: ${currentConfig?.shortLabelId}. Klik untuk beralih peran.`
          }
          className="group inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium text-[var(--nx-ink)] bg-transparent hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] transition-colors duration-160 ease-nx cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] select-none"
        >
          <CurrentIcon className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
          <span className="truncate max-w-[110px] sm:max-w-[140px]">
            {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
          </span>
          <ChevronDown
            className={cn(
              'w-3 h-3 text-[var(--nx-ink)] transition-transform duration-200 shrink-0',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      )}

      {variant === 'drawer' && (
        <button
          ref={triggerRef}
          type="button"
          onClick={handleToggleOpen}
          data-testid="role-switcher-drawer-trigger"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          className="w-full flex items-center justify-between gap-2 p-3 rounded-[20px] text-xs font-medium bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <div className="flex flex-col text-start leading-tight min-w-0">
              <span className="text-[10px] uppercase font-medium text-[var(--nx-ink)] tracking-wider">
                {isAr ? 'الدور النشط' : 'Peran Aktif'}
              </span>
              <span className="font-semibold text-xs truncate">
                {isAr ? currentConfig?.shortLabelAr : currentConfig?.shortLabelId}
              </span>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--nx-ink)] shrink-0">
            {availableRoleConfigs.length} {isAr ? 'أدوار' : 'Peran'}
          </span>
        </button>
      )}

      {floatingOverlayNode &&
        (canPortalToBody
          ? createPortal(floatingOverlayNode, document.body)
          : floatingOverlayNode)}
    </div>
  );
}
