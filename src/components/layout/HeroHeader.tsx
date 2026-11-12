import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Banknote,
  CalendarDays,
  CalendarPlus,
  ClockAlert,
  Compass,
  FileText,
  Sparkles,
} from 'lucide-react';
import { Avatar } from '@/components/common/Avatar';
import { NotificationBell } from './NotificationBell';
import { ProgressArc } from './ProgressArc';
import { KaabaEmblemIcon, PrayerScheduleModal } from './PrayerScheduleModal';
import { useEmployeeShellHero } from './EmployeeHeroContext';
import { canAccessModule } from '@/modules/auth/scopeResolver';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import type { AppModule, DashboardKind } from '@/types/auth';
import type { EmployeeDashboardMetrics } from '@/types/dashboard';
import { getHijriDateInfo, getNextPrayerStatus } from '@/utils/prayerTimes';
import { syncStatusBarForSurface, syncStatusBarWithTheme } from '@/utils/statusBar';
import { cn } from '@/utils/cn';

export type HeroHeaderState = 'compact' | 'default' | 'expanded';

export interface HeroQuickActionItem {
  id: string;
  path: string;
  labelId: string;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface HeroHeaderProps {
  portalKind?: DashboardKind;
  roleTitleId?: string;
  roleTitleAr?: string;
  customStatusPrimary?: React.ReactNode;
  customStatusSub?: React.ReactNode;
  customQuickActions?: HeroQuickActionItem[];
  arcLabelId?: string;
  arcLabelAr?: string;
  arcSublabelId?: string;
  arcSublabelAr?: string;
  metrics?: Partial<EmployeeDashboardMetrics> | null;
  profileCompleteness?: number;
  branchLabel?: string;
  displayName?: string;
  avatarUrl?: string | null;
  onQuickActionNavigate?: (path: string) => void;
  variant?: 'auto' | 'mobile' | 'desktop';
  initialState?: HeroHeaderState;
  referenceDate?: Date;
  className?: string;
}

interface QuickActionConfig extends HeroQuickActionItem {
  requiredModule: AppModule;
}

const HERO_QUICK_ACTIONS: QuickActionConfig[] = [
  {
    id: 'leave',
    path: '/leave',
    labelId: 'Ajukan Cuti',
    labelAr: 'طلب إجازة',
    requiredModule: 'leave_request',
    icon: CalendarPlus,
  },
  {
    id: 'permissions',
    path: '/permissions',
    labelId: 'Izin',
    labelAr: 'الاستئذان',
    requiredModule: 'permission_request',
    icon: ClockAlert,
  },
  {
    id: 'payroll',
    path: '/payroll',
    labelId: 'Paycheck',
    labelAr: 'الراتب',
    requiredModule: 'paycheck_view',
    icon: Banknote,
  },
  {
    id: 'documents',
    path: '/documents',
    labelId: 'Dokumen',
    labelAr: 'الوثائق',
    requiredModule: 'documents',
    icon: FileText,
  },
];

export function HeroHeader({
  portalKind = 'employee',
  roleTitleId,
  roleTitleAr,
  customStatusPrimary,
  customStatusSub,
  customQuickActions,
  arcLabelId,
  arcLabelAr,
  arcSublabelId,
  arcSublabelAr,
  metrics,
  profileCompleteness,
  branchLabel,
  displayName: displayNameProp,
  avatarUrl,
  onQuickActionNavigate,
  variant = 'auto',
  initialState = 'default',
  referenceDate,
  className,
}: HeroHeaderProps) {
  const navigate = useNavigate();
  const { locale } = useUIStore();
  const { profile, roles, activeInstitution } = useAuthStore();
  const isMobileViewport = useIsMobile(768);
  const heroContext = useEmployeeShellHero();
  const isAr = locale === 'ar';

  const effectiveMobile =
    variant === 'mobile' ? true : variant === 'desktop' ? false : isMobileViewport;

  const [heroMode, setHeroMode] = useState<'default' | 'expanded'>(
    initialState === 'expanded' ? 'expanded' : 'default'
  );
  const [arcDisplayMode, setArcDisplayMode] = useState<'status' | 'prayer'>('status');
  const [isPrayerModalOpen, setIsPrayerModalOpen] = useState(false);
  const [isScrolledCompact, setIsScrolledCompact] = useState<boolean>(
    initialState === 'compact'
  );
  const [now, setNow] = useState<Date>(() => referenceDate || new Date());

  const sentinelRef = useRef<HTMLDivElement>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (referenceDate) {
      setNow(referenceDate);
      return;
    }
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60000);
    return () => clearInterval(timer);
  }, [referenceDate]);

  const prayerStatus = useMemo(() => getNextPrayerStatus(now), [now]);
  const hijriInfo = useMemo(() => getHijriDateInfo(now), [now]);

  // Inform EmployeeShell synchronously before paint that Home hero handles mobile top chrome
  useLayoutEffect(() => {
    if (!effectiveMobile || !heroContext) return;
    heroContext.setHasCustomHero(true);
    return () => {
      heroContext.setHasCustomHero(false);
    };
  }, [effectiveMobile, heroContext]);

  // Synchronize native Android status bar icons to light over emerald hero
  useEffect(() => {
    if (!effectiveMobile) return;
    void syncStatusBarForSurface('hero');
    return () => {
      const isDark =
        typeof document !== 'undefined' &&
        document.documentElement.classList.contains('dark');
      void syncStatusBarWithTheme(isDark);
    };
  }, [effectiveMobile]);

  // Observe sentinel at bottom edge of hero: switch to compact sticky bar without layout thrashing
  useEffect(() => {
    if (!effectiveMobile) {
      setIsScrolledCompact(false);
      return;
    }

    if (initialState === 'compact') {
      setIsScrolledCompact(true);
    }

    const sentinelEl = sentinelRef.current;
    if (!sentinelEl || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsScrolledCompact(false);
          } else if (
            entry.boundingClientRect?.top === undefined ||
            entry.boundingClientRect.top <= 0
          ) {
            setIsScrolledCompact(true);
          }
        }
      },
      { threshold: 0 }
    );

    observer.observe(sentinelEl);
    return () => observer.disconnect();
  }, [effectiveMobile, initialState]);

  const resolvedName =
    displayNameProp || profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');

  const resolvedBranch = useMemo(() => {
    if (branchLabel) return branchLabel;
    const raw = (activeInstitution?.name || '').toLowerCase();
    if (raw.includes('ikhwan')) return isAr ? 'بنين' : 'Ikhwan';
    if (raw.includes('akhwat')) return isAr ? 'بنات' : 'Akhwat';
    return isAr ? 'التبيان' : 'At Tibyan';
  }, [branchLabel, activeInstitution?.name, isAr]);

  const remainingLeaveBalance = Math.max(0, metrics?.remainingLeaveBalance ?? 0);
  const pendingLeavesCount = Math.max(0, metrics?.pendingLeavesCount ?? 0);
  const completenessValue = Math.min(
    100,
    Math.max(0, profileCompleteness ?? metrics?.profileCompletenessScore ?? 0)
  );

  // Filter quick actions strictly using existing role permission guards (F-12) or custom portal actions
  const allowedQuickActions: HeroQuickActionItem[] = useMemo(() => {
    if (customQuickActions && customQuickActions.length > 0) {
      return customQuickActions;
    }
    return HERO_QUICK_ACTIONS.filter((action) =>
      canAccessModule(roles, action.requiredModule, activeInstitution?.id)
    );
  }, [customQuickActions, roles, activeInstitution?.id]);

  const handleActionClick = (path: string) => {
    if (onQuickActionNavigate) {
      onQuickActionNavigate(path);
      return;
    }
    if (path === '/careers') {
      window.open('/careers', '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(path);
  };

  const toggleExpandState = () => {
    setHeroMode((prev) => (prev === 'expanded' ? 'default' : 'expanded'));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleExpandState();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch' || !Number.isFinite(e.clientY)) return;
    swipeStartYRef.current = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch' || swipeStartYRef.current === null || !Number.isFinite(e.clientY)) {
      swipeStartYRef.current = null;
      return;
    }
    const deltaY = e.clientY - swipeStartYRef.current;
    swipeStartYRef.current = null;
    if (deltaY > 24) {
      setHeroMode('expanded');
    } else if (deltaY < -24) {
      setHeroMode('default');
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLButtonElement>) => {
    const startY = e.touches[0]?.clientY;
    touchStartYRef.current = Number.isFinite(startY) ? startY : null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLButtonElement>) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY;
    if (!Number.isFinite(endY)) {
      touchStartYRef.current = null;
      return;
    }
    const deltaY = endY - touchStartYRef.current;
    touchStartYRef.current = null;
    if (deltaY > 24) {
      setHeroMode('expanded');
    } else if (deltaY < -24) {
      setHeroMode('default');
    }
  };

  const scrollBackToHeroTop = () => {
    setIsScrolledCompact(false);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isExpanded = effectiveMobile && heroMode === 'expanded';
  const currentState: HeroHeaderState = isScrolledCompact
    ? 'compact'
    : isExpanded
      ? 'expanded'
      : 'default';

  const defaultStatusPrimaryNode = isAr ? (
    <>
      رصيد الإجازة <strong className="font-semibold nx-tabular">{remainingLeaveBalance} يوم</strong>
    </>
  ) : (
    <>
      Sisa cuti <strong className="font-semibold nx-tabular">{remainingLeaveBalance} hari</strong>
    </>
  );

  const statusPrimaryNode = customStatusPrimary ?? defaultStatusPrimaryNode;

  const defaultStatusSubNode =
    pendingLeavesCount > 0 ? (
      <p
        data-testid="hero-pending-sub"
        className="text-[13px] leading-[1.3] font-normal text-[var(--nx-hero-text)]/85 mt-0.5"
      >
        {isAr ? (
          <>
            <strong className="font-semibold nx-tabular">{pendingLeavesCount}</strong> طلبات قيد الانتظار
          </>
        ) : (
          <>
            <strong className="font-semibold nx-tabular">{pendingLeavesCount}</strong> pengajuan menunggu
          </>
        )}
      </p>
    ) : null;

  const statusSubNode =
    customStatusSub !== undefined ? (
      customStatusSub ? (
        <div
          data-testid="hero-pending-sub"
          className="text-[13px] leading-[1.3] font-normal text-[var(--nx-hero-text)]/85 mt-0.5"
        >
          {customStatusSub}
        </div>
      ) : null
    ) : (
      defaultStatusSubNode
    );

  const nextPrayerLabel = isAr
    ? prayerStatus.nextPrayer.labelAr
    : prayerStatus.nextPrayer.labelId;
  const nextPrayerReadout = `${nextPrayerLabel} ${prayerStatus.nextPrayer.time}`;
  const remainingPrayerText = isAr
    ? prayerStatus.remainingTextAr
    : prayerStatus.remainingTextId;
  const hijriFormatted = isAr ? hijriInfo.formattedAr : hijriInfo.formattedId;

  const resolvedArcLabel = isAr
    ? arcLabelAr || 'اكتمال الملف'
    : arcLabelId || 'Kelengkapan profil';
  const resolvedArcSublabel = isAr
    ? arcSublabelAr || 'حالة الملف'
    : arcSublabelId || 'Status Profil';

  const resolvedHeaderTitle =
    (isAr ? roleTitleAr : roleTitleId) || 'Tibyan Hub';

  // Non-employee portals live inside AdminShell (which already has AdminTopbar),
  // so they render as an in-page rounded hero card without overriding EmployeeShell context.
  const isInAdminPortal = portalKind !== 'employee' && !heroContext;

  // =========================================================================
  // DESKTOP CARD BANNER (>= 768px): Non-sticky emerald banner, rounded-[32px], NO drag handle
  // =========================================================================
  if (!effectiveMobile) {
    return (
      <>
        <section
          data-testid="employee-hero-header"
          data-portal-kind={portalKind}
          data-hero-state="default"
          aria-label={isAr ? 'ملخص الموظف والوصول السريع' : 'Ringkasan pegawai dan akses cepat'}
          className={cn(
            'nx-hero rounded-[32px] px-7 py-6 relative select-none',
            className
          )}
        >
          <div className="relative z-10 flex flex-col gap-5">
            {/* Top bar row */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[var(--nx-hero-glass)] flex items-center justify-center p-1.5 shrink-0">
                  <img
                    src="/tibyan-icon.svg"
                    alt="Tibyan Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold tracking-tight text-[var(--nx-hero-text)]">
                      {resolvedHeaderTitle}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)]">
                      {resolvedBranch}
                    </span>
                    <span
                      data-testid="hero-hijri-badge"
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)] nx-tabular"
                    >
                      {hijriFormatted}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--nx-hero-text)]/85 truncate mt-0.5">
                    {resolvedName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                {/* Prayer Schedule & Qibla Pill Button (Screenshot 3 & 4 trigger) */}
                <button
                  type="button"
                  data-testid="hero-prayer-trigger"
                  onClick={() => setIsPrayerModalOpen(true)}
                  aria-label={
                    isAr
                      ? `مواقيت الصلاة والقبلة: ${nextPrayerReadout}`
                      : `Jadwal Sholat dan Kiblat: ${nextPrayerReadout}`
                  }
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] text-[var(--nx-hero-text)] border border-white/25 transition-colors active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <KaabaEmblemIcon className="w-4 h-4 text-[var(--nx-gold-2)]" />
                  <span className="text-xs font-medium nx-tabular">
                    {nextPrayerReadout} WIB
                  </span>
                  <span className="text-[11px] text-[var(--nx-hero-text)]/80 hidden xl:inline nx-tabular">
                    • {isAr ? prayerStatus.shortCountdownAr : prayerStatus.shortCountdownId}
                  </span>
                </button>

                <Link
                  to="/profile"
                  aria-label={isAr ? 'ملفي الشخصي' : 'Profil saya'}
                  className="inline-flex items-center gap-2.5 rounded-full ps-1.5 pe-3 py-1 bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <Avatar name={resolvedName} src={avatarUrl} size="sm" variant="on-hero" />
                  <span className="text-xs font-medium text-[var(--nx-hero-text)] nx-tabular">
                    {completenessValue}% {isAr ? 'ملفي' : 'Profil'}
                  </span>
                </Link>
              </div>
            </div>

            {/* Middle row: Status widget + Prayer Countdown Widget + Quick Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-1">
              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center min-w-0">
                {/* Primary Role / Leave Status */}
                <div
                  data-testid="hero-default-widget"
                  className="flex items-center gap-3.5 min-w-0"
                >
                  <div className="relative w-12 h-12 rounded-full border border-white/40 bg-[var(--nx-hero-glass)] flex items-center justify-center shrink-0">
                    <CalendarDays className="w-5 h-5 text-[var(--nx-hero-text)]" />
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full bg-[var(--nx-gold-2)] border-2 border-[#0F4C2A]"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[20px] leading-[1.2] font-normal text-[var(--nx-hero-text)]">
                      {statusPrimaryNode}
                    </p>
                    {statusSubNode}
                  </div>
                </div>

                {/* Prayer Countdown & Qibla Card Widget (Screenshot 4) */}
                <button
                  type="button"
                  data-testid="hero-prayer-widget"
                  onClick={() => setIsPrayerModalOpen(true)}
                  className="flex items-center gap-3 rounded-2xl bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] border border-white/25 px-3.5 py-2.5 text-start transition-colors active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <div className="relative w-10 h-10 rounded-full bg-white text-[#0F4C2A] flex items-center justify-center shrink-0">
                    <KaabaEmblemIcon className="w-5 h-5" />
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[var(--nx-gold-2)] border border-[#0F4C2A]"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold text-[var(--nx-hero-text)] nx-tabular truncate">
                        {nextPrayerReadout}
                      </span>
                      <Compass className="w-3.5 h-3.5 text-[var(--nx-gold-2)] shrink-0" />
                    </div>
                    <span className="text-[11px] text-[var(--nx-hero-text)]/85 block truncate nx-tabular">
                      {remainingPrayerText}
                    </span>
                  </div>
                </button>
              </div>

              {allowedQuickActions.length > 0 && (
                <div
                  data-testid="hero-quick-actions"
                  className="lg:col-span-6 grid items-center divide-x divide-[var(--nx-hero-divider)] rtl:divide-x-reverse border-t lg:border-t-0 lg:border-s border-[var(--nx-hero-divider)] pt-4 lg:pt-0 lg:ps-5"
                  style={{
                    gridTemplateColumns: `repeat(${allowedQuickActions.length}, minmax(0, 1fr))`,
                  }}
                >
                  {allowedQuickActions.map((action) => {
                    const Icon = action.icon;
                    return (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => handleActionClick(action.path)}
                        className="flex flex-col items-center justify-center gap-1.5 min-h-[44px] py-2 px-2 text-center text-[var(--nx-hero-text)] hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] duration-[160ms] ease-[var(--nx-ease)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-xl"
                      >
                        <Icon className="w-5 h-5 stroke-[1.75]" />
                        <span className="text-xs font-normal leading-tight line-clamp-2">
                          {isAr ? action.labelAr : action.labelId}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        <PrayerScheduleModal
          isOpen={isPrayerModalOpen}
          onClose={() => setIsPrayerModalOpen(false)}
          referenceDate={referenceDate}
          branchLabel={resolvedBranch}
        />
      </>
    );
  }

  // =========================================================================
  // MOBILE HERO (< 768px): Compact fixed bar + Default/Expanded full-bleed hero
  // =========================================================================
  return (
    <>
      <div
        data-testid="employee-hero-header"
        data-portal-kind={portalKind}
        data-hero-state={currentState}
        data-nx-hero-status-bar="true"
        className={cn('relative w-full', className)}
      >
        {/* 1. Compact Sticky Bar (shown on scroll via IntersectionObserver; opacity + transform only) */}
        <div
          data-testid="hero-compact-bar"
          aria-hidden={!isScrolledCompact}
          className={cn(
            'fixed top-0 inset-x-0 z-30 nx-hero pt-[calc(var(--safe-top)+8px)] pb-3 px-4 rounded-b-[28px]',
            'transition-[transform,opacity] duration-[280ms] ease-[var(--nx-ease)] motion-reduce:transition-none',
            isScrolledCompact
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 -translate-y-full pointer-events-none'
          )}
        >
          <div className="relative z-10 flex items-center justify-between gap-2.5">
            {/* Status outline circle + 1-line summary */}
            <button
              type="button"
              onClick={scrollBackToHeroTop}
              aria-label={isAr ? 'العودة إلى البطاقة الرئيسية' : 'Kembali ke ringkasan hero'}
              className="flex items-center gap-2.5 min-w-0 max-w-[55%] text-start cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-full pe-2"
            >
              <span className="relative w-10 h-10 rounded-full border border-white/45 bg-[var(--nx-hero-glass)] flex items-center justify-center shrink-0">
                <ArrowUp className="w-4 h-4 text-[var(--nx-hero-text)]" />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -start-0.5 w-2.5 h-2.5 rounded-full bg-[var(--nx-gold-2)] border border-[#0B3E22]"
                />
              </span>
              <span className="min-w-0 flex flex-col leading-tight">
                <span className="text-[13px] font-medium text-[var(--nx-hero-text)] truncate nx-tabular">
                  {nextPrayerReadout} • {statusPrimaryNode}
                </span>
                {pendingLeavesCount > 0 && (
                  <span className="text-[11px] text-[var(--nx-hero-text)]/85 truncate">
                    {pendingLeavesCount} {isAr ? 'بانتظار الموافقة' : 'menunggu'}
                  </span>
                )}
              </span>
            </button>

            {/* Right actions inside compact bar (Prayer Pill + Bell + Avatar) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsPrayerModalOpen(true)}
                aria-label={isAr ? 'جدول الصلاة' : 'Jadwal Sholat'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)] text-[11px] font-medium nx-tabular cursor-pointer"
              >
                <KaabaEmblemIcon className="w-3.5 h-3.5 text-[var(--nx-gold-2)]" />
                <span>{prayerStatus.nextPrayer.time}</span>
              </button>
              <NotificationBell variant="on-hero" />
              <Link
                to="/profile"
                aria-label={isAr ? 'ملفي الشخصي' : 'Profil saya'}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <Avatar name={resolvedName} src={avatarUrl} size="sm" variant="on-hero" />
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Main Interactive Hero Surface (Default / Expanded) */}
        <section
          aria-label={isAr ? 'ترويسة الخدمات السريعة' : 'Header layanan cepat pegawai'}
          className={cn(
            'nx-hero pt-[calc(var(--safe-top)+12px)] px-5 pb-2 relative select-none',
            isInAdminPortal && 'rounded-[28px]',
            isExpanded ? 'min-h-[420px]' : 'min-h-[295px]'
          )}
        >
          <div className="relative z-10 flex flex-col justify-between gap-4">
            {/* Top Bar: Logo + Branch & Hijri Pill (Start) | Prayer Trigger + NotificationBell + Avatar (End) */}
            <div className="flex items-center justify-between gap-2 min-h-[44px]">
              <div className="flex items-center gap-2.5 min-w-0 max-w-[56%]">
                <div className="w-9 h-9 rounded-full bg-[var(--nx-hero-glass)] flex items-center justify-center p-1 shrink-0">
                  <img
                    src="/tibyan-icon.svg"
                    alt="Tibyan Logo"
                    className="w-7 h-7 object-contain"
                  />
                </div>
                <div className="min-w-0 flex flex-col leading-tight">
                  <span className="text-xs font-semibold tracking-tight text-[var(--nx-hero-text)] truncate">
                    {resolvedHeaderTitle}
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)] truncate">
                      {resolvedBranch}
                    </span>
                    <span
                      data-testid="hero-hijri-badge"
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-hero-glass)] text-[var(--nx-hero-text)] truncate nx-tabular"
                    >
                      {hijriFormatted}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right controls: Prayer Trigger + NotificationBell + Avatar */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="hero-prayer-trigger"
                  onClick={() => setIsPrayerModalOpen(true)}
                  aria-label={
                    isAr
                      ? `مواقيت الصلاة والقبلة: ${nextPrayerReadout}`
                      : `Jadwal Sholat dan Kiblat: ${nextPrayerReadout}`
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] border border-white/25 text-[var(--nx-hero-text)] text-[11px] font-medium nx-tabular active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <KaabaEmblemIcon className="w-3.5 h-3.5 text-[var(--nx-gold-2)]" />
                  <span>{nextPrayerReadout}</span>
                </button>
                <NotificationBell variant="on-hero" />
                <Link
                  to="/profile"
                  aria-label={isAr ? 'ملفي الشخصي' : 'Profil saya'}
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Avatar name={resolvedName} src={avatarUrl} size="md" variant="on-hero" />
                </Link>
              </div>
            </div>

            {/* Quick Actions Strip (Filtered via role guard F-12 or custom portal actions) */}
            {allowedQuickActions.length > 0 && (
              <div
                data-testid="hero-quick-actions"
                className="grid items-stretch border-y border-[var(--nx-hero-divider)] py-2.5 divide-x divide-[var(--nx-hero-divider)] rtl:divide-x-reverse"
                style={{
                  gridTemplateColumns: `repeat(${allowedQuickActions.length}, minmax(0, 1fr))`,
                }}
              >
                {allowedQuickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => handleActionClick(action.path)}
                      className="flex flex-col items-center justify-center gap-1.5 min-h-[44px] px-1 py-1 text-center text-[var(--nx-hero-text)] active:scale-[0.98] transition-transform duration-[160ms] ease-[var(--nx-ease)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-xl"
                    >
                      <Icon className="w-5 h-5 stroke-[1.75] shrink-0" />
                      <span className="text-[11px] font-normal leading-tight line-clamp-2">
                        {isAr ? action.labelAr : action.labelId}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Status Widget Area: Compact Summary (Default) or Radial Progress Arc (Expanded) */}
            {isExpanded ? (
              <div
                data-testid="hero-expanded-arc-area"
                className="flex flex-col items-center justify-center pt-1 pb-1 gap-2.5"
              >
                {/* Mode Switcher Pills: Status Profil vs Waktu Sholat (Screenshot 4 Arc) */}
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--nx-hero-glass)] border border-white/20">
                  <button
                    type="button"
                    data-testid="hero-arc-mode-status"
                    onClick={() => setArcDisplayMode('status')}
                    className={cn(
                      'px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer',
                      arcDisplayMode === 'status'
                        ? 'bg-white text-[#0B3E22]'
                        : 'text-[var(--nx-hero-text)]/85 hover:text-white'
                    )}
                  >
                    {isAr ? 'حالة الملف' : 'Status Profil'}
                  </button>
                  <button
                    type="button"
                    data-testid="hero-arc-mode-prayer"
                    onClick={() => setArcDisplayMode('prayer')}
                    className={cn(
                      'px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1',
                      arcDisplayMode === 'prayer'
                        ? 'bg-white text-[#0B3E22]'
                        : 'text-[var(--nx-hero-text)]/85 hover:text-white'
                    )}
                  >
                    <KaabaEmblemIcon className="w-3 h-3" />
                    <span>{isAr ? 'مواقيت الصلاة' : 'Waktu Sholat'}</span>
                  </button>
                </div>

                {arcDisplayMode === 'prayer' ? (
                  <ProgressArc
                    value={prayerStatus.progressPercent}
                    label={hijriFormatted}
                    sublabel={remainingPrayerText}
                    centerValueText={nextPrayerReadout}
                    ariaLabel={`${nextPrayerReadout} - ${remainingPrayerText}`}
                    variant="on-hero"
                    size={188}
                    topIcon={<KaabaEmblemIcon className="w-4 h-4" />}
                  />
                ) : (
                  <ProgressArc
                    value={completenessValue}
                    label={resolvedArcLabel}
                    sublabel={resolvedArcSublabel}
                    variant="on-hero"
                    size={188}
                    topIcon={<Sparkles className="w-4 h-4" />}
                  />
                )}

                <div className="text-center space-y-1">
                  <p className="text-sm font-normal text-[var(--nx-hero-text)]">
                    {statusPrimaryNode}
                  </p>
                  {statusSubNode}
                  <button
                    type="button"
                    data-testid="hero-open-prayer-modal-btn"
                    onClick={() => setIsPrayerModalOpen(true)}
                    className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] border border-white/25 text-[11px] font-medium text-[var(--nx-hero-text)] nx-tabular cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-[var(--nx-gold-2)]" />
                    <span>
                      {nextPrayerReadout} • {remainingPrayerText}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1.5 items-center">
                <div
                  data-testid="hero-default-widget"
                  className="flex items-center gap-3.5 min-w-0"
                >
                  <div className="relative w-12 h-12 rounded-full border border-white/40 bg-[var(--nx-hero-glass)] flex items-center justify-center shrink-0">
                    <CalendarDays className="w-5 h-5 text-[var(--nx-hero-text)]" />
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full bg-[var(--nx-gold-2)] border-2 border-[#0B3E22]"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[20px] leading-[1.2] font-normal text-[var(--nx-hero-text)]">
                      {statusPrimaryNode}
                    </p>
                    {statusSubNode}
                  </div>
                </div>

                {/* Mobile Prayer & Hijriyah Widget Pill (Screenshot 3 & 4) */}
                <button
                  type="button"
                  data-testid="hero-prayer-widget"
                  onClick={() => setIsPrayerModalOpen(true)}
                  className="flex items-center justify-between gap-2.5 rounded-2xl bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] border border-white/20 px-3.5 py-2 text-start active:scale-[0.98] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-white text-[#0B3E22] flex items-center justify-center shrink-0">
                      <KaabaEmblemIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-[var(--nx-hero-text)] block truncate nx-tabular">
                        {nextPrayerReadout} WIB
                      </span>
                      <span className="text-[11px] text-[var(--nx-hero-text)]/85 block truncate nx-tabular">
                        {remainingPrayerText}
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/15 text-[var(--nx-hero-text)] shrink-0">
                    {isAr ? 'القبلة' : 'Kiblat'}
                  </span>
                </button>
              </div>
            )}

            {/* Bottom Handle Pill (44px accessible hit target, Enter/Space & Touch swipe) */}
            <div className="flex justify-center">
              <button
                type="button"
                data-testid="hero-expand-handle"
                aria-expanded={isExpanded}
                aria-label={
                  isExpanded
                    ? isAr
                      ? 'طي مؤشر اكتمال الملف'
                      : 'Ciutkan detail hero'
                    : isAr
                      ? 'عرض مؤشر اكتمال الملف'
                      : 'Perluas detail hero dan kelengkapan profil'
                }
                onClick={toggleExpandState}
                onKeyDown={handleKeyDown}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="min-w-[44px] min-h-[44px] px-4 inline-flex items-center justify-center cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span
                  aria-hidden="true"
                  className="w-9 h-1 rounded-full bg-white/50 block"
                />
              </button>
            </div>
          </div>
        </section>

        {/* Scroll Sentinel for Compact Sticky Bar (Zero height-animation thrash) */}
        <div
          ref={sentinelRef}
          data-testid="hero-scroll-sentinel"
          aria-hidden="true"
          className="h-px w-full pointer-events-none"
        />
      </div>

      <PrayerScheduleModal
        isOpen={isPrayerModalOpen}
        onClose={() => setIsPrayerModalOpen(false)}
        referenceDate={referenceDate}
        branchLabel={resolvedBranch}
      />
    </>
  );
}
