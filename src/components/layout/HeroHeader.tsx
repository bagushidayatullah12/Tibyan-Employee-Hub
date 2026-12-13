import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  ArrowUpRight,
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  Clock,
  ClockAlert,
  Compass,
  FileText,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { RiVerifiedBadgeLine } from '@remixicon/react';
import { Avatar } from '@/components/common/Avatar';
import { NotificationBell } from './NotificationBell';
import { ProgressArc } from './ProgressArc';
import { KaabaEmblemIcon } from './KaabaEmblemIcon';
import { useAnimeStagger } from '../motion/TibyanMotionPrimitives';

const PrayerScheduleModal = lazy(() =>
  import('./PrayerScheduleModal').then((m) => ({ default: m.PrayerScheduleModal }))
);
import { SidebarOrnamentLayer } from './SidebarOrnamentLayer';
import { useEmployeeShellHero } from './EmployeeHeroContext';
import { canAccessModule, canAdminRoleOpenPath, isSuperAdmin } from '@/modules/auth/scopeResolver';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDevPrayerSimulatorStore } from '@/stores/useDevPrayerSimulatorStore';
import { useUIStore } from '@/stores/useUIStore';
import { useActivePrayerTheme } from '@/hooks/useActivePrayerTheme';
import { useCurrentEmployeeCompleteness } from '@/hooks/useCurrentEmployeeCompleteness';
import { useIsMobile } from '@/hooks/useIsMobile';
import type { AppModule, DashboardKind } from '@/types/auth';
import type { EmployeeDashboardMetrics } from '@/types/dashboard';
import {
  getHijriDateInfo,
  getNextPrayerStatus,
  getTibyanQiblaInfo,
  type PrayerCoordinates,
  type QiblaMetadata,
} from '@/utils/prayerTimes';
import { computeQiblaAsync } from '@/utils/computeWorkerClient';
import { syncStatusBarForSurface, syncStatusBarWithTheme } from '@/utils/statusBar';
import { cn } from '@/utils/cn';
import {
  formatInstitutionDisplayName,
  resolveInstitutionBranchBadge,
} from '@/utils/institutionFormat';

export type HeroHeaderState = 'compact' | 'default' | 'expanded';

export interface HeroQuickActionItem {
  id: string;
  path: string;
  labelId: string;
  labelAr: string;
  requiredModule?: AppModule;
  icon: React.ComponentType<{ className?: string }>;
}

export interface HeroHeaderProps {
  portalKind?: DashboardKind;
  roleTitleId?: string | null;
  roleTitleAr?: string | null;
  pageTitleId?: string | null;
  pageTitleAr?: string | null;
  pageSubtitleId?: string | null;
  pageSubtitleAr?: string | null;
  headerAction?: React.ReactNode;
  customStatusPrimary?: React.ReactNode;
  customStatusSub?: React.ReactNode;
  customQuickActions?: HeroQuickActionItem[];
  arcLabelId?: string;
  arcLabelAr?: string;
  arcSublabelId?: string;
  arcSublabelAr?: string;
  arcValue?: number;
  metrics?: Partial<EmployeeDashboardMetrics> | null;
  profileCompleteness?: number;
  branchLabel?: string | null;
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

function getPortalStatusIcon(portalKind: DashboardKind): React.ComponentType<{ className?: string }> {
  switch (portalKind) {
    case 'hr':
    case 'leader':
    case 'unit':
      return Users;
    case 'payroll':
      return Banknote;
    case 'recruiter':
      return Briefcase;
    case 'super_admin':
      return ShieldCheck;
    case 'pembina':
      return Building2;
    default:
      return CalendarDays;
  }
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

function inferQuickActionModule(path: string, isInAdminPortal: boolean): AppModule | null {
  switch (path) {
    case '/':
      return 'dashboard';
    case '/employees':
      return isInAdminPortal ? 'employees' : 'profile';
    case '/organization':
      return 'organization';
    case '/documents':
      return 'documents';
    case '/contracts':
      return 'contracts';
    case '/leave':
      return isInAdminPortal ? 'leave_approval' : 'leave_request';
    case '/permissions':
      return isInAdminPortal ? 'permission_approval' : 'permission_request';
    case '/payroll':
    case '/paychecks':
      return isInAdminPortal ? 'payroll_import' : 'paycheck_view';
    case '/attendance':
      return 'attendance';
    case '/performance':
      return 'performance';
    case '/kpi':
      return 'kpi';
    case '/sop':
      return 'work_sop';
    case '/disciplinary':
      return 'disciplinary';
    case '/recruitment':
      return 'recruitment';
    case '/announcements':
      return 'announcements';
    case '/reports':
      return 'reports';
    case '/audit':
      return 'audit_logs';
    case '/users':
      return 'user_management';
    case '/portal-jumper':
      return 'portal_jumper';
    case '/migration':
      return 'migration';
    case '/profile':
      return 'profile';
    case '/settings':
      return 'settings';
    case '/careers':
      return null;
    default:
      return null;
  }
}

const HERO_SPRING_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const HERO_EXPAND_DURATION_MS = 340;
const HERO_COLLAPSE_DURATION_MS = 300;
const HANDLE_DRAG_SLOP_PX = 3;
const SURFACE_DRAG_SLOP_PX = 8;
const QUICK_SWIPE_THRESHOLD_PX = 24;
const DEFAULT_SWIPE_SPAN_PX = 168;
const COMMIT_PROGRESS_THRESHOLD = 0.32;
const FLICK_VELOCITY_PX_PER_MS = 0.24;
const FALLBACK_DEFAULT_HEIGHT_PX = 132;
const FALLBACK_EXPANDED_HEIGHT_PX = 316;

type HeroInteractionStage = 'idle' | 'dragging' | 'animating';

interface ActiveSwipeGesture {
  source: 'pointer' | 'touch' | 'surface-pointer' | 'surface-touch';
  pointerId?: number;
  pointerType?: string;
  startedOnHandle: boolean;
  startExpanded: boolean;
  startY: number;
  dragOriginY: number;
  startX: number;
  lastY: number;
  lastTime: number;
  velocityY: number;
  engaged: boolean;
  fromHeight: number;
  toHeight: number;
  currentProgress: number;
  currentHeight: number;
}

interface HeroTransitionSnapshot {
  fromHeight: number;
  fromProgress: number;
}

function prefersReducedMotionEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function applyRubberBandProgress(rawProgress: number): number {
  if (rawProgress < 0) {
    const over = -rawProgress;
    return -((over * 0.24) / (1 + over * 1.4));
  }
  if (rawProgress > 1) {
    const over = rawProgress - 1;
    return 1 + (over * 0.34) / (1 + over * 1.15);
  }
  return rawProgress;
}

function computeLayerMotion(visualP: number) {
  const clamped = Math.max(0, Math.min(1, visualP));
  return {
    defOpacity: Math.max(0, 1 - clamped * 1.85),
    defY: -clamped * 12,
    defScale: 1 - clamped * 0.025,
    expOpacity: Math.max(0, Math.min(1, (clamped - 0.1) / 0.75)),
    expY: (1 - clamped) * -18,
    expScale: 0.94 + 0.06 * clamped,
  };
}

interface PrayerCountdownDisplayProps {
  hours: number;
  minutes: number;
  seconds: number;
  isAr: boolean;
  nextPrayerLabel: string;
  countdownFormatted: string;
  remainingPrayerText: string;
  referenceDate?: Date;
  locationCoords?: PrayerCoordinates;
  testId?: string;
  compact?: boolean;
  inline?: boolean;
}

/**
 * Shared live HH | MM | SS countdown readout used across desktop and mobile HeroHeader cards.
 * Isolates the 1-second timer tick so HeroHeader itself does not re-render every second during gestures.
 */
const PrayerCountdownDisplay = React.memo(function PrayerCountdownDisplay({
  hours,
  minutes,
  seconds,
  isAr,
  nextPrayerLabel,
  countdownFormatted,
  remainingPrayerText,
  referenceDate,
  locationCoords,
  testId,
  compact = false,
  inline = false,
}: PrayerCountdownDisplayProps) {
  const devSimulatedDate = useDevPrayerSimulatorStore((s) => s.simulatedDate);
  const activeFixedDate = referenceDate || devSimulatedDate || null;
  const [tickNow, setTickNow] = useState<Date | null>(null);

  useEffect(() => {
    if (activeFixedDate) {
      setTickNow(null);
      return;
    }
    const id = window.setInterval(() => {
      setTickNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeFixedDate]);

  const liveStatus = useMemo(
    () => (tickNow && !activeFixedDate ? getNextPrayerStatus(tickNow, locationCoords) : null),
    [tickNow, activeFixedDate, locationCoords]
  );

  const effectiveHours = liveStatus ? liveStatus.countdownHours : hours;
  const effectiveMinutes = liveStatus ? liveStatus.countdownMinutes : minutes;
  const effectiveSeconds = liveStatus ? liveStatus.countdownSeconds : seconds;
  const effectiveFormatted = liveStatus ? liveStatus.countdownFormatted : countdownFormatted;
  const effectiveRemainingText = liveStatus
    ? isAr
      ? liveStatus.remainingTextAr
      : liveStatus.remainingTextId
    : remainingPrayerText;
  const effectiveNextPrayerLabel = liveStatus
    ? isAr
      ? liveStatus.nextPrayer.labelAr
      : liveStatus.nextPrayer.labelId
    : nextPrayerLabel;

  const hh = String(Math.max(0, effectiveHours)).padStart(2, '0');
  const mm = String(Math.max(0, effectiveMinutes)).padStart(2, '0');
  const ss = String(Math.max(0, effectiveSeconds)).padStart(2, '0');

  return (
    <div
      data-testid={testId}
      aria-label={
        isAr
          ? `العد التنازلي لموعد الأذان: ${effectiveHours} ساعات و ${effectiveMinutes} دقائق و ${effectiveSeconds} ثوان`
          : `Hitung mundur sholat: ${effectiveHours} jam ${effectiveMinutes} menit ${effectiveSeconds} detik`
      }
      title={
        isAr
          ? `الوقت المتبقي حتى ${effectiveNextPrayerLabel}: ${effectiveFormatted}`
          : `Waktu tersisa menuju ${effectiveNextPrayerLabel}: ${effectiveFormatted}`
      }
      className={cn(
        'flex items-center nx-tabular select-none',
        inline
          ? 'gap-1.5 text-[11px] text-[var(--nx-hero-text)]/90'
          : compact
            ? 'gap-1.5 text-xs text-[var(--nx-hero-text)]/90 mt-1'
            : 'gap-2 text-xs lg:text-[13px] text-[var(--nx-hero-text)]/90 mt-1'
      )}
    >
      <Clock
        className={cn(
          'text-[var(--nx-prayer-accent)] shrink-0',
          inline ? 'w-3 h-3' : 'w-3.5 h-3.5'
        )}
      />
      <span
        dir="ltr"
        className={cn(
          'inline-flex items-center font-semibold text-white',
          inline
            ? 'gap-1 tracking-wider text-[11px]'
            : compact
              ? 'gap-1 tracking-wider text-xs sm:text-[13px]'
              : 'gap-1.5 tracking-widest text-[13px] lg:text-[14px]'
        )}
      >
        <span
          className={cn(
            inline ? 'min-w-[1.05rem]' : compact ? 'min-w-[1.15rem]' : 'min-w-[1.25rem]',
            'text-center'
          )}
        >
          {hh}
        </span>
        <span className="text-white/40 font-normal select-none" aria-hidden="true">|</span>
        <span
          className={cn(
            inline ? 'min-w-[1.05rem]' : compact ? 'min-w-[1.15rem]' : 'min-w-[1.25rem]',
            'text-center'
          )}
        >
          {mm}
        </span>
        <span className="text-white/40 font-normal select-none" aria-hidden="true">|</span>
        <span
          className={cn(
            inline ? 'min-w-[1.05rem]' : compact ? 'min-w-[1.15rem]' : 'min-w-[1.25rem]',
            'text-center text-[var(--nx-prayer-accent)] font-bold'
          )}
        >
          {ss}
        </span>
      </span>
      <span className="sr-only">{effectiveRemainingText}</span>
    </div>
  );
});

export const HeroHeader = React.memo(function HeroHeader({
  portalKind = 'employee',
  roleTitleId,
  roleTitleAr,
  pageTitleId,
  pageTitleAr,
  pageSubtitleId,
  pageSubtitleAr,
  headerAction,
  customStatusPrimary,
  customStatusSub,
  customQuickActions,
  arcLabelId,
  arcLabelAr,
  arcSublabelId,
  arcSublabelAr,
  arcValue,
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
  const locale = useUIStore((s) => s.locale);
  const profile = useAuthStore((s) => s.profile);
  const roles = useAuthStore((s) => s.roles);
  const activeRoleCode = useAuthStore((s) => s.activeRoleCode);
  const activeInstitution = useAuthStore((s) => s.activeInstitution);
  const needsOwnCompleteness =
    profileCompleteness === undefined && metrics?.profileCompletenessScore === undefined;
  const { completeness: resolvedEmployeeCompleteness } = useCurrentEmployeeCompleteness({
    enabled: needsOwnCompleteness,
  });
  const isMobileViewport = useIsMobile(768);
  const heroContext = useEmployeeShellHero();
  const setHasCustomHero = heroContext?.setHasCustomHero;
  const isAr = locale === 'ar';

  // Non-employee portals live inside AdminShell (which renders AdminTopbar above <main>),
  // so they render as an in-page rounded hero card without overriding EmployeeShell context.
  const isInAdminPortal = portalKind !== 'employee' && !heroContext;

  const effectiveMobile =
    variant === 'mobile' ? true : variant === 'desktop' ? false : isMobileViewport;

  // Sticky compact header on scroll applies to ALL mobile Beranda roles EXCEPT Super Admin
  // (pegawai, pembina_yayasan, admin_hr, admin_payroll, pimpinan_pesantren, kepala_divisi, kepala_unit, recruiter).
  const isSuperAdminRoleActive =
    portalKind === 'super_admin' ||
    activeRoleCode === 'super_admin' ||
    (!activeRoleCode && isSuperAdmin(roles));
  const canUseStickyCompactBar = effectiveMobile && !isSuperAdminRoleActive;

  const collapsibleViewportId = useId();

  const [heroMode, setHeroMode] = useState<'default' | 'expanded'>(
    initialState === 'expanded' ? 'expanded' : 'default'
  );
  const [heroStage, setHeroStage] = useState<HeroInteractionStage>('idle');
  const [snapNonce, setSnapNonce] = useState(0);
  const [isHandlePressed, setIsHandlePressed] = useState(false);
  const [isLayerWarmed, setIsLayerWarmed] = useState(false);
  const [arcDisplayMode, setArcDisplayMode] = useState<'status' | 'prayer'>('status');
  const [isPrayerModalOpen, setIsPrayerModalOpen] = useState(false);
  const [isScrolledCompact, setIsScrolledCompact] = useState<boolean>(
    initialState === 'compact' && canUseStickyCompactBar
  );

  const sentinelRef = useRef<HTMLDivElement>(null);
  const heroSectionRef = useRef<HTMLElement>(null);
  const handleButtonRef = useRef<HTMLButtonElement>(null);
  const handlePillRef = useRef<HTMLSpanElement>(null);
  const collapsibleViewportRef = useRef<HTMLDivElement>(null);
  const defaultLayerRef = useRef<HTMLDivElement>(null);
  const expandedLayerRef = useRef<HTMLDivElement>(null);

  const activeGestureRef = useRef<ActiveSwipeGesture | null>(null);
  const transitionSnapshotRef = useRef<HeroTransitionSnapshot | null>(null);
  const lastDefaultHeightRef = useRef<number>(0);
  const lastExpandedHeightRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);
  const animCleanupRef = useRef<(() => void) | null>(null);
  const suppressHandleClickRef = useRef(false);
  const suppressSurfaceClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const warmCooldownTimerRef = useRef<number | null>(null);
  const lastProcessedNativeEventRef = useRef<Event | null>(null);
  const isReturningToTopRef = useRef(false);
  const returnToTopTimerRef = useRef<number | null>(null);
  const lastObservedScrollYRef = useRef(0);

  const {
    now,
    activeEffectiveDate,
    prayerLocation,
    locationCoords,
    prayerStatus,
    visualTheme,
    heroDynamicStyle,
  } = useActivePrayerTheme({ referenceDate, intervalMs: 60_000 });

  const latestNowRef = useRef(now);
  latestNowRef.current = now;

  const hijriInfo = useMemo(() => getHijriDateInfo(now), [now]);
  const [workerQiblaState, setWorkerQiblaState] = useState<{
    key: string;
    data: QiblaMetadata;
  } | null>(null);

  const customQiblaKey = prayerLocation.isCustom
    ? `${locationCoords.latitude.toFixed(6)},${locationCoords.longitude.toFixed(6)},${locationCoords.elevation ?? ''}|${prayerLocation.displayNameId}|${prayerLocation.displayNameAr}`
    : '';

  useEffect(() => {
    if (!prayerLocation.isCustom || typeof Worker === 'undefined') {
      return;
    }

    let cancelled = false;
    void computeQiblaAsync(
      locationCoords,
      prayerLocation.displayNameId,
      prayerLocation.displayNameAr
    )
      .then((computed) => {
        if (!cancelled) {
          setWorkerQiblaState({ key: customQiblaKey, data: computed });
        }
      })
      .catch(() => {
        // Fallback sinkron ditangani oleh useMemo dibawah
      });

    return () => {
      cancelled = true;
    };
  }, [
    customQiblaKey,
    locationCoords,
    prayerLocation.displayNameAr,
    prayerLocation.displayNameId,
    prayerLocation.isCustom,
  ]);

  const qiblaInfo = useMemo(() => {
    if (
      prayerLocation.isCustom &&
      typeof Worker !== 'undefined' &&
      workerQiblaState?.key === customQiblaKey
    ) {
      return workerQiblaState.data;
    }
    if (prayerLocation.isCustom && typeof Worker !== 'undefined') {
      return getTibyanQiblaInfo();
    }
    return getTibyanQiblaInfo(
      locationCoords,
      prayerLocation.displayNameId,
      prayerLocation.displayNameAr
    );
  }, [
    customQiblaKey,
    locationCoords,
    prayerLocation.displayNameAr,
    prayerLocation.displayNameId,
    prayerLocation.isCustom,
    workerQiblaState,
  ]);

  // Inform EmployeeShell synchronously before paint that Home hero handles mobile top chrome
  useLayoutEffect(() => {
    if (!effectiveMobile || !setHasCustomHero) return;
    setHasCustomHero(true);
    return () => {
      setHasCustomHero(false);
    };
  }, [effectiveMobile, setHasCustomHero]);

  // Allow opening Prayer Schedule modal when tapping a prayer notification
  useEffect(() => {
    const handleOpenPrayer = () => setIsPrayerModalOpen(true);
    window.addEventListener('tibyan:open-prayer-schedule', handleOpenPrayer);
    return () => window.removeEventListener('tibyan:open-prayer-schedule', handleOpenPrayer);
  }, []);

  // Synchronize native Android status bar icons to light over atmospheric dynamic hero / sticky compact bar
  const shouldUseHeroStatusBar = effectiveMobile && (!isInAdminPortal || (canUseStickyCompactBar && isScrolledCompact));
  useEffect(() => {
    if (!effectiveMobile) return;
    const effectiveDateForStatus = activeEffectiveDate || latestNowRef.current;
    let cancelled = false;
    let rafId: number | null = null;

    const applyStatusBar = () => {
      if (cancelled) return;
      if (shouldUseHeroStatusBar) {
        void syncStatusBarForSurface('hero', effectiveDateForStatus);
      } else {
        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');
        void syncStatusBarWithTheme(isDark, effectiveDateForStatus);
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(applyStatusBar);
    } else {
      applyStatusBar();
    }

    return () => {
      cancelled = true;
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      const isDark =
        typeof document !== 'undefined' &&
        document.documentElement.classList.contains('dark');
      void syncStatusBarWithTheme(isDark, activeEffectiveDate || latestNowRef.current);
    };
  }, [effectiveMobile, shouldUseHeroStatusBar, activeEffectiveDate, visualTheme.phaseId]);

  // Coordinate mobile AdminTopbar visibility while portaled compact sticky bar covers the top edge (zero CLS)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (canUseStickyCompactBar && isScrolledCompact) {
      document.documentElement.setAttribute('data-nx-hero-compact-active', 'true');
    } else {
      document.documentElement.removeAttribute('data-nx-hero-compact-active');
    }
    return () => {
      document.documentElement.removeAttribute('data-nx-hero-compact-active');
    };
  }, [canUseStickyCompactBar, isScrolledCompact]);

  // Observe sentinel + passive scroll listener at bottom edge of hero:
  // switch to compact sticky bar cleanly without layout thrashing across browsers & Android WebView.
  // Applies to ALL roles except Super Admin (covers EmployeeShell window scroll & AdminShell #main-content scroll).
  useEffect(() => {
    if (!canUseStickyCompactBar) {
      setIsScrolledCompact(false);
      return;
    }

    if (initialState === 'compact') {
      setIsScrolledCompact(true);
    }

    const sentinelEl = sentinelRef.current;
    const getMainScrollContainer = (): HTMLElement | null =>
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-nx-scroll-container="main"]')
        : null;

    const getScrollRootTop = (mainContainer: HTMLElement | null): number => {
      if (!isInAdminPortal || !mainContainer) return 0;
      const rect = mainContainer.getBoundingClientRect?.();
      return rect && rect.top > 0 ? rect.top : 0;
    };

    const readEffectiveScrollY = (): number => {
      if (typeof window === 'undefined') return 0;
      const mainContainer = getMainScrollContainer();
      return Math.max(
        window.scrollY || 0,
        window.pageYOffset || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0,
        mainContainer?.scrollTop || 0
      );
    };

    const evaluateScrollCompact = (isInitialCheck = false) => {
      const mainContainer = getMainScrollContainer();
      const scrollRootTop = getScrollRootTop(mainContainer);
      const scrollY = readEffectiveScrollY();
      const prevScrollY = lastObservedScrollYRef.current;
      lastObservedScrollYRef.current = scrollY;

      if (isReturningToTopRef.current) {
        if (scrollY <= 16) {
          isReturningToTopRef.current = false;
          if (returnToTopTimerRef.current !== null && typeof window !== 'undefined') {
            window.clearTimeout(returnToTopTimerRef.current);
            returnToTopTimerRef.current = null;
          }
          setIsScrolledCompact(false);
          return;
        }
        // If user actively scrolls back down during smooth return-to-top, release lock immediately
        if (scrollY > prevScrollY + 12) {
          isReturningToTopRef.current = false;
          if (returnToTopTimerRef.current !== null && typeof window !== 'undefined') {
            window.clearTimeout(returnToTopTimerRef.current);
            returnToTopTimerRef.current = null;
          }
        } else {
          return;
        }
      }

      const heroRect = heroSectionRef.current?.getBoundingClientRect?.();
      const sentinelRect = sentinelEl?.getBoundingClientRect?.();
      const hasMeasuredHero = Boolean(heroRect && heroRect.height > 0);
      const hasMeasuredSentinel = Boolean(
        sentinelRect && (sentinelRect.top !== 0 || sentinelRect.bottom !== 0)
      );

      if (hasMeasuredHero && heroRect) {
        const showThreshold = scrollRootTop + 20;
        const hideThreshold = scrollRootTop + 44;
        setIsScrolledCompact((prev) => {
          if (scrollY <= 8 && heroRect.bottom > scrollRootTop + 24) return false;
          if (heroRect.bottom <= showThreshold) return true;
          if (heroRect.bottom >= hideThreshold) return false;
          return prev;
        });
        return;
      }

      if (hasMeasuredSentinel && sentinelRect) {
        setIsScrolledCompact(sentinelRect.top <= scrollRootTop + 4);
        return;
      }

      if (scrollY >= 180) {
        setIsScrolledCompact(true);
      } else if (!isInitialCheck && scrollY <= 8) {
        setIsScrolledCompact(false);
      }
    };

    const initialMainContainer = getMainScrollContainer();
    const isMainScrollRoot = Boolean(
      isInAdminPortal &&
        initialMainContainer &&
        sentinelEl &&
        initialMainContainer.contains(sentinelEl)
    );

    let observer: IntersectionObserver | null = null;
    if (sentinelEl && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (isReturningToTopRef.current) {
            const currentY = readEffectiveScrollY();
            if (currentY <= 16) {
              isReturningToTopRef.current = false;
            } else {
              return;
            }
          }
          const currentMain = getMainScrollContainer();
          const fallbackTopEdge = getScrollRootTop(currentMain);
          for (const entry of entries) {
            const topEdge = entry.rootBounds?.top ?? fallbackTopEdge;
            if (entry.isIntersecting) {
              setIsScrolledCompact(false);
            } else if (
              entry.boundingClientRect?.top === undefined ||
              entry.boundingClientRect.top <= topEdge + 4
            ) {
              setIsScrolledCompact(true);
            }
          }
        },
        { root: isMainScrollRoot ? initialMainContainer : null, threshold: 0 }
      );
      observer.observe(sentinelEl);
    }

    let scrollRafId: number | null = null;
    let scrollRafPending = false;
    const handleViewportScroll = (event?: Event) => {
      if (event && event.type === 'scroll') {
        const target = event.target;
        if (target && typeof Element !== 'undefined' && target instanceof Element) {
          const mainContainer = getMainScrollContainer();
          const isPageScrollElement =
            target === document.documentElement ||
            target === document.body ||
            (mainContainer !== null && target === mainContainer);
          if (!isPageScrollElement) {
            return;
          }
        }
      }

      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        if (scrollRafPending) return;
        scrollRafPending = true;
        scrollRafId = window.requestAnimationFrame(() => {
          scrollRafPending = false;
          scrollRafId = null;
          evaluateScrollCompact(false);
        });
      } else {
        evaluateScrollCompact(false);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('scroll', handleViewportScroll, { passive: true });
      // Capture phase on document catches scroll events even if document.body or #main-content acts as the scroll root
      document.addEventListener('scroll', handleViewportScroll, { passive: true, capture: true });
      window.addEventListener('resize', handleViewportScroll, { passive: true });
      if (initialState !== 'compact') {
        evaluateScrollCompact(true);
      }
    }

    return () => {
      observer?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('scroll', handleViewportScroll);
        document.removeEventListener('scroll', handleViewportScroll, { capture: true });
        window.removeEventListener('resize', handleViewportScroll);
        if (scrollRafId !== null && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(scrollRafId);
        }
        if (returnToTopTimerRef.current !== null) {
          window.clearTimeout(returnToTopTimerRef.current);
          returnToTopTimerRef.current = null;
        }
      }
      isReturningToTopRef.current = false;
    };
  }, [canUseStickyCompactBar, initialState, isInAdminPortal]);

  const resolvedName =
    displayNameProp || profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');

  const fallbackInstitutionLabel = useMemo(
    () => resolveInstitutionBranchBadge(activeInstitution, isAr),
    [activeInstitution, isAr]
  );

  const resolvedBranch = useMemo(() => {
    if (branchLabel === null || branchLabel === '') return '';
    if (branchLabel !== undefined) return branchLabel;
    return fallbackInstitutionLabel;
  }, [branchLabel, fallbackInstitutionLabel]);

  const modalInstitutionLabel =
    (branchLabel && branchLabel.trim()) ||
    formatInstitutionDisplayName(activeInstitution?.name) ||
    fallbackInstitutionLabel;

  const remainingLeaveBalance = Math.max(0, metrics?.remainingLeaveBalance ?? 0);
  const pendingLeavesCount = Math.max(0, metrics?.pendingLeavesCount ?? 0);
  const completenessValue = Math.min(
    100,
    Math.max(
      0,
      profileCompleteness ??
        metrics?.profileCompletenessScore ??
        resolvedEmployeeCompleteness.percentage
    )
  );
  const arcProgressValue = Math.min(
    100,
    Math.max(
      0,
      arcValue ??
        profileCompleteness ??
        metrics?.profileCompletenessScore ??
        resolvedEmployeeCompleteness.percentage
    )
  );

  // Filter quick actions strictly using existing role permission guards (F-12) for both default and custom portal actions
  const allowedQuickActions: HeroQuickActionItem[] = useMemo(() => {
    if (customQuickActions && customQuickActions.length > 0) {
      return customQuickActions.filter((action) => {
        const mod = action.requiredModule ?? inferQuickActionModule(action.path, isInAdminPortal);
        if (!mod) return true;
        if (isInAdminPortal) {
          return canAdminRoleOpenPath(roles, action.path, mod, activeInstitution?.id);
        }
        return canAccessModule(roles, mod, activeInstitution?.id);
      });
    }
    return HERO_QUICK_ACTIONS.filter((action) =>
      canAccessModule(roles, action.requiredModule, activeInstitution?.id)
    );
  }, [customQuickActions, roles, activeInstitution?.id, isInAdminPortal]);

  const quickActionsStaggerRef = useAnimeStagger<HTMLDivElement>(
    [effectiveMobile, allowedQuickActions.length],
    '[data-nx-motion-item="hero-action"]',
    { staggerMs: 28, duration: 260, translateY: 6 }
  );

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

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const clearWarmTimer = useCallback(() => {
    if (warmCooldownTimerRef.current !== null) {
      window.clearTimeout(warmCooldownTimerRef.current);
      warmCooldownTimerRef.current = null;
    }
  }, []);

  const warmLayerNow = useCallback(() => {
    clearWarmTimer();
    setIsLayerWarmed(true);
  }, [clearWarmTimer]);

  const coolLayerAfterTapGrace = useCallback(() => {
    clearWarmTimer();
    warmCooldownTimerRef.current = window.setTimeout(() => {
      warmCooldownTimerRef.current = null;
      setIsLayerWarmed(false);
    }, 120);
  }, [clearWarmTimer]);

  const syncMeasuredHeights = useCallback(() => {
    const defaultEl = defaultLayerRef.current;
    const expandedEl = expandedLayerRef.current;

    if (defaultEl && defaultEl.scrollHeight > 0) {
      lastDefaultHeightRef.current = defaultEl.scrollHeight;
    }
    if (
      expandedEl &&
      expandedEl.scrollHeight > 0 &&
      (heroMode === 'expanded' || expandedEl.scrollHeight > (lastDefaultHeightRef.current || 0))
    ) {
      lastExpandedHeightRef.current = expandedEl.scrollHeight;
    }
  }, [heroMode]);

  const clearInlineMotionStyles = useCallback(() => {
    const viewport = collapsibleViewportRef.current;
    const defaultEl = defaultLayerRef.current;
    const expandedEl = expandedLayerRef.current;
    const pillEl = handlePillRef.current;
    const sectionEl = heroSectionRef.current;

    if (viewport) {
      viewport.style.height = '';
      viewport.style.transition = '';
    }
    if (defaultEl) {
      defaultEl.style.opacity = '';
      defaultEl.style.transform = '';
      defaultEl.style.transition = '';
    }
    if (expandedEl) {
      expandedEl.style.opacity = '';
      expandedEl.style.transform = '';
      expandedEl.style.transition = '';
    }
    if (pillEl) {
      pillEl.style.transform = '';
      pillEl.style.opacity = '';
      pillEl.style.transition = '';
    }
    if (sectionEl) {
      sectionEl.style.paddingBottom = '';
      sectionEl.style.transition = '';
    }
  }, []);

  const applyLiveVisualProgress = useCallback(
    (progress: number) => {
      const viewport = collapsibleViewportRef.current;
      const defaultEl = defaultLayerRef.current;
      const expandedEl = expandedLayerRef.current;
      const pillEl = handlePillRef.current;
      const sectionEl = heroSectionRef.current;
      const gesture = activeGestureRef.current;

      if (
        lastDefaultHeightRef.current <= 0 ||
        (lastExpandedHeightRef.current <= lastDefaultHeightRef.current &&
          expandedEl &&
          expandedEl.scrollHeight > 0)
      ) {
        syncMeasuredHeights();
      }

      const collapsedH =
        lastDefaultHeightRef.current ||
        (gesture ? (!gesture.startExpanded ? gesture.fromHeight : gesture.toHeight) : 0);
      const expandedH =
        lastExpandedHeightRef.current ||
        (gesture ? (gesture.startExpanded ? gesture.fromHeight : gesture.toHeight) : 0);

      const motion = computeLayerMotion(progress);

      if (viewport && collapsedH > 0 && expandedH > collapsedH) {
        const span = expandedH - collapsedH;
        const liveH = Math.max(collapsedH * 0.94, collapsedH + Math.max(-0.06, progress) * span);
        viewport.style.transition = 'none';
        viewport.style.height = `${liveH.toFixed(2)}px`;
        if (gesture) {
          gesture.currentHeight = liveH;
        }
      }

      if (defaultEl) {
        defaultEl.style.transition = 'none';
        defaultEl.style.opacity = motion.defOpacity.toFixed(3);
        defaultEl.style.transform = `translate3d(0, ${motion.defY.toFixed(2)}px, 0) scale(${motion.defScale.toFixed(4)})`;
      }

      if (expandedEl) {
        expandedEl.style.transition = 'none';
        expandedEl.style.opacity = motion.expOpacity.toFixed(3);
        expandedEl.style.transform = `translate3d(0, ${motion.expY.toFixed(2)}px, 0) scale(${motion.expScale.toFixed(4)})`;
      }

      if (pillEl) {
        const baseline = gesture?.startExpanded ? 1 : 0;
        const pullDelta = Math.abs(progress - baseline);
        const stretchX = 1 + Math.min(0.45, pullDelta * 0.45);
        const nudgeY = Math.max(-3, Math.min(4, (progress - baseline) * 4));
        pillEl.style.transition = 'none';
        pillEl.style.transform = `translate3d(0, ${nudgeY.toFixed(2)}px, 0) scaleX(${stretchX.toFixed(3)})`;
        pillEl.style.opacity = '1';
      }

      if (sectionEl) {
        const overPull = Math.max(0, progress - 1);
        sectionEl.style.transition = 'none';
        sectionEl.style.paddingBottom = overPull > 0 ? `${(8 + overPull * 28).toFixed(1)}px` : '';
      }
    },
    [syncMeasuredHeights]
  );

  const commitModeTransition = useCallback(
    (
      targetMode: 'default' | 'expanded',
      overrideFromHeight?: number,
      overrideFromProgress?: number
    ) => {
      animCleanupRef.current?.();
      animCleanupRef.current = null;
      cancelPendingRaf();
      clearWarmTimer();
      setIsLayerWarmed(false);

      const viewport = collapsibleViewportRef.current;
      const measuredRectHeight = viewport ? viewport.getBoundingClientRect().height : 0;
      const defaultEl = defaultLayerRef.current;
      const expandedEl = expandedLayerRef.current;

      syncMeasuredHeights();

      const fallbackCurrentHeight =
        heroMode === 'expanded'
          ? lastExpandedHeightRef.current || expandedEl?.scrollHeight || 0
          : lastDefaultHeightRef.current || defaultEl?.scrollHeight || 0;

      const liveHeight =
        overrideFromHeight && overrideFromHeight > 0
          ? overrideFromHeight
          : measuredRectHeight > 0
            ? measuredRectHeight
            : fallbackCurrentHeight;

      let derivedProgress = heroMode === 'expanded' ? 1 : 0;
      if (overrideFromProgress !== undefined) {
        derivedProgress = Math.max(0, Math.min(1, overrideFromProgress));
      } else if (
        liveHeight > 0 &&
        lastDefaultHeightRef.current > 0 &&
        lastExpandedHeightRef.current > lastDefaultHeightRef.current
      ) {
        derivedProgress = Math.max(
          0,
          Math.min(
            1,
            (liveHeight - lastDefaultHeightRef.current) /
              (lastExpandedHeightRef.current - lastDefaultHeightRef.current)
          )
        );
      }

      transitionSnapshotRef.current = {
        fromHeight: liveHeight,
        fromProgress: derivedProgress,
      };

      setHeroStage('animating');
      setHeroMode((prev) => {
        if (prev === targetMode) {
          setSnapNonce((n) => n + 1);
        }
        return targetMode;
      });
    },
    [cancelPendingRaf, clearWarmTimer, heroMode, syncMeasuredHeights]
  );

  // Smooth spring layout transition engine (runs synchronously before browser paint)
  useLayoutEffect(() => {
    if (!effectiveMobile) return;

    if (heroStage === 'idle') {
      if (isHandlePressed || isLayerWarmed) {
        syncMeasuredHeights();
        const gesture = activeGestureRef.current;
        if (
          gesture &&
          lastDefaultHeightRef.current > 0 &&
          lastExpandedHeightRef.current > lastDefaultHeightRef.current
        ) {
          gesture.fromHeight = gesture.startExpanded
            ? lastExpandedHeightRef.current
            : lastDefaultHeightRef.current;
          gesture.toHeight = gesture.startExpanded
            ? lastDefaultHeightRef.current
            : lastExpandedHeightRef.current;
        }
      }
      return;
    }

    if (heroStage === 'dragging') {
      if (
        lastDefaultHeightRef.current <= 0 ||
        lastExpandedHeightRef.current <= lastDefaultHeightRef.current
      ) {
        syncMeasuredHeights();
      }
      if (activeGestureRef.current) {
        applyLiveVisualProgress(activeGestureRef.current.currentProgress);
      }
      return;
    }

    if (heroStage !== 'animating') {
      return;
    }

    const viewport = collapsibleViewportRef.current;
    const defaultEl = defaultLayerRef.current;
    const expandedEl = expandedLayerRef.current;
    const pillEl = handlePillRef.current;
    const sectionEl = heroSectionRef.current;

    // All DOM reads occur before DOM mutations in this layout phase
    syncMeasuredHeights();

    const targetEl = heroMode === 'expanded' ? expandedEl : defaultEl;
    const toHeight = targetEl?.scrollHeight || 0;
    const from = transitionSnapshotRef.current;
    const hasOverPullPadding = Boolean(sectionEl && sectionEl.style.paddingBottom);

    if (prefersReducedMotionEnabled() || !viewport || !from || from.fromHeight <= 0 || toHeight <= 0) {
      transitionSnapshotRef.current = null;
      clearInlineMotionStyles();
      setIsLayerWarmed(false);
      setHeroStage('idle');
      return;
    }

    const heightDelta = Math.abs(from.fromHeight - toHeight);
    if (heightDelta < 0.5 && !hasOverPullPadding) {
      transitionSnapshotRef.current = null;
      clearInlineMotionStyles();
      setIsLayerWarmed(false);
      setHeroStage('idle');
      return;
    }

    const startP = Math.max(0, Math.min(1, from.fromProgress));
    const targetP = heroMode === 'expanded' ? 1 : 0;
    const remainingDistance = Math.abs(targetP - startP);
    const baseDurMs =
      heroMode === 'expanded' ? HERO_EXPAND_DURATION_MS : HERO_COLLAPSE_DURATION_MS;
    const durMs = Math.round(
      Math.max(165, baseDurMs * (0.45 + 0.55 * remainingDistance))
    );
    const startMotion = computeLayerMotion(startP);
    const endMotion = computeLayerMotion(targetP);
    const fadeDelayMs = remainingDistance > 0.92 ? 35 : 0;

    // Phase 1: freeze pre-paint frame cleanly without transition
    viewport.style.transition = 'none';
    viewport.style.height = `${from.fromHeight.toFixed(2)}px`;

    if (defaultEl) {
      defaultEl.style.transition = 'none';
      defaultEl.style.opacity = startMotion.defOpacity.toFixed(3);
      defaultEl.style.transform = `translate3d(0, ${startMotion.defY.toFixed(2)}px, 0) scale(${startMotion.defScale.toFixed(4)})`;
    }

    if (expandedEl) {
      expandedEl.style.transition = 'none';
      expandedEl.style.opacity = startMotion.expOpacity.toFixed(3);
      expandedEl.style.transform = `translate3d(0, ${startMotion.expY.toFixed(2)}px, 0) scale(${startMotion.expScale.toFixed(4)})`;
    }

    let settled = false;
    let phase2RafId: number | null = null;
    let fallbackTimer: number | null = null;

    const finishAnimation = () => {
      if (settled) return;
      settled = true;
      animCleanupRef.current = null;
      transitionSnapshotRef.current = null;
      viewport.removeEventListener('transitionend', onTransitionEnd);
      if (phase2RafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(phase2RafId);
        phase2RafId = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      clearInlineMotionStyles();
      setIsLayerWarmed(false);
      setHeroStage('idle');
    };

    const onTransitionEnd = (ev: TransitionEvent) => {
      if (ev.target === viewport && ev.propertyName === 'height') {
        finishAnimation();
      }
    };

    const applyTargetFrame = () => {
      phase2RafId = null;
      if (settled) return;

      // Phase 2: animate cleanly to target spring rest state on next animation frame (zero synchronous reflow)
      viewport.style.transition = `height ${durMs}ms ${HERO_SPRING_EASE}`;
      viewport.style.height = `${toHeight.toFixed(2)}px`;

      if (pillEl) {
        pillEl.style.transition = `transform 220ms ${HERO_SPRING_EASE}, opacity 180ms ease`;
        pillEl.style.transform = '';
        pillEl.style.opacity = '';
      }

      if (hasOverPullPadding && sectionEl) {
        sectionEl.style.transition = `padding-bottom ${durMs}ms ${HERO_SPRING_EASE}`;
        sectionEl.style.paddingBottom = '';
      }

      if (heroMode === 'expanded') {
        if (defaultEl) {
          defaultEl.style.transition = `opacity ${Math.min(180, Math.round(durMs * 0.5))}ms ease-out, transform ${durMs}ms ${HERO_SPRING_EASE}`;
          defaultEl.style.opacity = endMotion.defOpacity.toFixed(3);
          defaultEl.style.transform = `translate3d(0, ${endMotion.defY.toFixed(2)}px, 0) scale(${endMotion.defScale.toFixed(4)})`;
        }
        if (expandedEl) {
          expandedEl.style.transition = `opacity ${Math.round(durMs * 0.82)}ms ${HERO_SPRING_EASE} ${fadeDelayMs}ms, transform ${durMs}ms ${HERO_SPRING_EASE}`;
          expandedEl.style.opacity = endMotion.expOpacity.toFixed(3);
          expandedEl.style.transform = `translate3d(0, ${endMotion.expY.toFixed(2)}px, 0) scale(${endMotion.expScale.toFixed(4)})`;
        }
      } else {
        if (expandedEl) {
          expandedEl.style.transition = `opacity ${Math.min(180, Math.round(durMs * 0.5))}ms ease-out, transform ${durMs}ms ${HERO_SPRING_EASE}`;
          expandedEl.style.opacity = endMotion.expOpacity.toFixed(3);
          expandedEl.style.transform = `translate3d(0, ${endMotion.expY.toFixed(2)}px, 0) scale(${endMotion.expScale.toFixed(4)})`;
        }
        if (defaultEl) {
          defaultEl.style.transition = `opacity ${Math.round(durMs * 0.82)}ms ${HERO_SPRING_EASE} ${fadeDelayMs}ms, transform ${durMs}ms ${HERO_SPRING_EASE}`;
          defaultEl.style.opacity = endMotion.defOpacity.toFixed(3);
          defaultEl.style.transform = `translate3d(0, ${endMotion.defY.toFixed(2)}px, 0) scale(${endMotion.defScale.toFixed(4)})`;
        }
      }
    };

    viewport.addEventListener('transitionend', onTransitionEnd);
    const settleFallbackMs = heightDelta < 0.5 ? 260 : durMs + 60;
    fallbackTimer = window.setTimeout(finishAnimation, settleFallbackMs);

    if (typeof requestAnimationFrame === 'function') {
      phase2RafId = requestAnimationFrame(applyTargetFrame);
    } else {
      applyTargetFrame();
    }

    animCleanupRef.current = () => {
      if (settled) return;
      settled = true;
      viewport.removeEventListener('transitionend', onTransitionEnd);
      if (phase2RafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(phase2RafId);
        phase2RafId = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    return () => {
      animCleanupRef.current?.();
      animCleanupRef.current = null;
    };
  }, [
    effectiveMobile,
    heroMode,
    heroStage,
    isHandlePressed,
    isLayerWarmed,
    snapNonce,
    applyLiveVisualProgress,
    clearInlineMotionStyles,
    syncMeasuredHeights,
  ]);

  useEffect(() => {
    return () => {
      cancelPendingRaf();
      clearWarmTimer();
      animCleanupRef.current?.();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, [cancelPendingRaf, clearWarmTimer]);

  const armClickSuppression = useCallback((forHandle: boolean, forSurface: boolean) => {
    if (forHandle) suppressHandleClickRef.current = true;
    if (forSurface) suppressSurfaceClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressHandleClickRef.current = false;
      suppressSurfaceClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 240);
  }, []);

  const beginSwipeGesture = useCallback(
    (
      source: ActiveSwipeGesture['source'],
      clientY: number,
      clientX: number,
      startedOnHandle: boolean,
      pointerId?: number,
      pointerType?: string
    ) => {
      animCleanupRef.current?.();
      animCleanupRef.current = null;
      cancelPendingRaf();

      const startExpanded = heroMode === 'expanded';
      const viewportHeight =
        collapsibleViewportRef.current?.getBoundingClientRect().height || 0;
      const defH =
        lastDefaultHeightRef.current ||
        defaultLayerRef.current?.scrollHeight ||
        (!startExpanded && viewportHeight > 0 ? viewportHeight : FALLBACK_DEFAULT_HEIGHT_PX);
      const expH =
        lastExpandedHeightRef.current ||
        (startExpanded && expandedLayerRef.current?.scrollHeight) ||
        (startExpanded && viewportHeight > 0 ? viewportHeight : FALLBACK_EXPANDED_HEIGHT_PX);

      const initialFrom = startExpanded ? expH : defH;
      const initialTo = startExpanded ? defH : expH;

      let initialProgress = startExpanded ? 1 : 0;
      if (viewportHeight > 0 && expH > defH) {
        initialProgress = Math.max(0, Math.min(1, (viewportHeight - defH) / (expH - defH)));
      }

      activeGestureRef.current = {
        source,
        pointerId,
        pointerType,
        startedOnHandle,
        startExpanded,
        startY: clientY,
        dragOriginY: clientY,
        startX: clientX,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        engaged: false,
        fromHeight: initialFrom,
        toHeight: initialTo,
        currentProgress: initialProgress,
        currentHeight: viewportHeight > 0 ? viewportHeight : initialFrom,
      };
    },
    [cancelPendingRaf, heroMode]
  );

  const updateSwipeGesture = useCallback(
    (clientY: number, clientX: number): boolean => {
      const gesture = activeGestureRef.current;
      if (!gesture || !Number.isFinite(clientY)) return false;

      const nowTs = performance.now();
      const dy = clientY - gesture.startY;
      const dx = clientX - gesture.startX;

      if (!gesture.engaged) {
        const slop = gesture.startedOnHandle ? HANDLE_DRAG_SLOP_PX : SURFACE_DRAG_SLOP_PX;
        if (Math.abs(dy) < slop) {
          return false;
        }
        // Abort surface swipe if scrolling horizontally or swiping in a non-expandable scroll direction
        if (!gesture.startedOnHandle) {
          if (Math.abs(dx) * 1.15 > Math.abs(dy)) {
            activeGestureRef.current = null;
            coolLayerAfterTapGrace();
            return false;
          }
          if (!gesture.startExpanded && dy < 0) {
            activeGestureRef.current = null;
            coolLayerAfterTapGrace();
            return false;
          }
          if (gesture.startExpanded && dy > 0) {
            activeGestureRef.current = null;
            coolLayerAfterTapGrace();
            return false;
          }
          const scrollTop = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
          if (scrollTop > 6) {
            activeGestureRef.current = null;
            coolLayerAfterTapGrace();
            return false;
          }
        }

        gesture.dragOriginY = gesture.startY + Math.sign(dy) * Math.max(0, slop - 1);
        gesture.engaged = true;
        armClickSuppression(gesture.startedOnHandle, true);
        setHeroStage('dragging');
      }

      const dt = Math.max(8, nowTs - gesture.lastTime);
      const instVy = (clientY - gesture.lastY) / dt;
      gesture.velocityY = gesture.velocityY * 0.45 + instVy * 0.55;
      gesture.lastY = clientY;
      gesture.lastTime = nowTs;

      const span = Math.max(
        110,
        lastExpandedHeightRef.current > lastDefaultHeightRef.current
          ? lastExpandedHeightRef.current - lastDefaultHeightRef.current
          : DEFAULT_SWIPE_SPAN_PX
      );

      const effectiveDy = clientY - gesture.dragOriginY;
      const rawProgress = gesture.startExpanded ? 1 + effectiveDy / span : effectiveDy / span;
      const damped = applyRubberBandProgress(rawProgress);
      gesture.currentProgress = damped;

      if (typeof requestAnimationFrame === 'function') {
        if (rafIdRef.current === null) {
          let executedSync = false;
          const nextId = requestAnimationFrame(() => {
            executedSync = true;
            rafIdRef.current = null;
            if (activeGestureRef.current) {
              applyLiveVisualProgress(activeGestureRef.current.currentProgress);
            }
          });
          rafIdRef.current = executedSync ? null : nextId;
        }
      } else {
        applyLiveVisualProgress(damped);
      }

      return true;
    },
    [applyLiveVisualProgress, armClickSuppression, coolLayerAfterTapGrace]
  );

  const finishSwipeGesture = useCallback(
    (endY: number | null, cancelled = false) => {
      const gesture = activeGestureRef.current;
      activeGestureRef.current = null;
      setIsHandlePressed(false);
      cancelPendingRaf();

      if (!gesture) {
        coolLayerAfterTapGrace();
        return;
      }

      const resolvedY = endY !== null && Number.isFinite(endY) ? endY : gesture.lastY;
      const totalDeltaY = resolvedY - gesture.startY;
      const liveHeight =
        collapsibleViewportRef.current?.getBoundingClientRect().height ||
        gesture.currentHeight;

      if (cancelled) {
        if (gesture.engaged) {
          commitModeTransition(
            gesture.startExpanded ? 'expanded' : 'default',
            liveHeight,
            gesture.currentProgress
          );
        } else {
          coolLayerAfterTapGrace();
        }
        return;
      }

      if (gesture.engaged) {
        let shouldExpand: boolean;
        if (!gesture.startExpanded) {
          shouldExpand =
            gesture.currentProgress >= COMMIT_PROGRESS_THRESHOLD ||
            (totalDeltaY >= QUICK_SWIPE_THRESHOLD_PX &&
              gesture.velocityY >= FLICK_VELOCITY_PX_PER_MS) ||
            totalDeltaY >= 50;
        } else {
          const shouldCollapse =
            gesture.currentProgress <= 1 - COMMIT_PROGRESS_THRESHOLD ||
            (totalDeltaY <= -QUICK_SWIPE_THRESHOLD_PX &&
              gesture.velocityY <= -FLICK_VELOCITY_PX_PER_MS) ||
            totalDeltaY <= -50;
          shouldExpand = !shouldCollapse;
        }

        armClickSuppression(gesture.startedOnHandle, true);
        commitModeTransition(
          shouldExpand ? 'expanded' : 'default',
          liveHeight,
          gesture.currentProgress
        );
        return;
      }

      // Quick discrete swipe (e.g., synthetic touchStart -> touchEnd without intermediate moves)
      if (totalDeltaY > QUICK_SWIPE_THRESHOLD_PX) {
        if (gesture.source === 'pointer' || gesture.source === 'surface-pointer') {
          armClickSuppression(gesture.startedOnHandle, true);
        }
        commitModeTransition('expanded', liveHeight);
      } else if (totalDeltaY < -QUICK_SWIPE_THRESHOLD_PX) {
        if (gesture.source === 'pointer' || gesture.source === 'surface-pointer') {
          armClickSuppression(gesture.startedOnHandle, true);
        }
        commitModeTransition('default', liveHeight);
      } else {
        coolLayerAfterTapGrace();
      }
    },
    [armClickSuppression, cancelPendingRaf, commitModeTransition, coolLayerAfterTapGrace]
  );

  // Native non-passive touch listeners (hero surface + window fallback for dragged handles) across all mobile portals
  useEffect(() => {
    const sectionEl = heroSectionRef.current;
    if (!effectiveMobile || !sectionEl) return;

    const onNativeTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="hero-expand-handle"]') ||
        target?.closest('[data-hero-no-swipe="true"]')
      ) {
        return;
      }
      if (activeGestureRef.current?.source === 'pointer') return;
      const touch = e.touches[0];
      if (!touch || !Number.isFinite(touch.clientY)) return;
      warmLayerNow();
      beginSwipeGesture('surface-touch', touch.clientY, touch.clientX, false);
    };

    const onNativeTouchMove = (e: TouchEvent) => {
      const gesture = activeGestureRef.current;
      if (!gesture || gesture.source !== 'surface-touch') return;
      const touch = e.touches[0];
      if (!touch) return;
      const didEngage = updateSwipeGesture(touch.clientY, touch.clientX);
      if (didEngage && e.cancelable) {
        e.preventDefault();
      }
    };

    const onNativeTouchEnd = (e: TouchEvent) => {
      if (activeGestureRef.current?.source !== 'surface-touch') return;
      const endY = e.changedTouches[0]?.clientY ?? null;
      finishSwipeGesture(endY, false);
    };

    const onNativeTouchCancel = () => {
      if (activeGestureRef.current?.source !== 'surface-touch') return;
      finishSwipeGesture(null, true);
    };

    const onWindowTouchMove = (e: TouchEvent) => {
      const gesture = activeGestureRef.current;
      if (!gesture || (gesture.source !== 'touch' && gesture.source !== 'pointer')) return;
      if (e !== lastProcessedNativeEventRef.current && gesture.source === 'touch') {
        const touch = e.touches[0];
        if (touch) {
          updateSwipeGesture(touch.clientY, touch.clientX);
        }
      }
      if (activeGestureRef.current?.engaged && e.cancelable) {
        e.preventDefault();
      }
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      if (e === lastProcessedNativeEventRef.current) return;
      if (activeGestureRef.current?.source !== 'touch') return;
      const endY = e.changedTouches[0]?.clientY ?? null;
      finishSwipeGesture(endY, false);
    };

    const onWindowTouchCancel = (e: TouchEvent) => {
      if (e === lastProcessedNativeEventRef.current) return;
      if (activeGestureRef.current?.source !== 'touch') return;
      finishSwipeGesture(null, true);
    };

    sectionEl.addEventListener('touchstart', onNativeTouchStart, { passive: true });
    sectionEl.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    sectionEl.addEventListener('touchend', onNativeTouchEnd, { passive: true });
    sectionEl.addEventListener('touchcancel', onNativeTouchCancel, { passive: true });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onWindowTouchCancel, { passive: true });

    return () => {
      sectionEl.removeEventListener('touchstart', onNativeTouchStart);
      sectionEl.removeEventListener('touchmove', onNativeTouchMove);
      sectionEl.removeEventListener('touchend', onNativeTouchEnd);
      sectionEl.removeEventListener('touchcancel', onNativeTouchCancel);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchCancel);
    };
  }, [effectiveMobile, beginSwipeGesture, updateSwipeGesture, finishSwipeGesture, warmLayerNow]);

  // Window-level pointer continuity for both hero surface and handle drags leaving button bounds
  useEffect(() => {
    if (!effectiveMobile) return;
    const onWindowPointerMove = (e: PointerEvent) => {
      if (e === lastProcessedNativeEventRef.current) return;
      const gesture = activeGestureRef.current;
      if (!gesture || (gesture.source !== 'surface-pointer' && gesture.source !== 'pointer')) return;
      if (gesture.pointerId !== undefined && e.pointerId !== gesture.pointerId) return;
      updateSwipeGesture(e.clientY, e.clientX);
    };
    const onWindowPointerUp = (e: PointerEvent) => {
      if (e === lastProcessedNativeEventRef.current) return;
      const gesture = activeGestureRef.current;
      if (!gesture || (gesture.source !== 'surface-pointer' && gesture.source !== 'pointer')) return;
      if (gesture.pointerId !== undefined && e.pointerId !== gesture.pointerId) return;
      finishSwipeGesture(e.clientY, false);
    };
    const onWindowPointerCancel = (e: PointerEvent) => {
      if (e === lastProcessedNativeEventRef.current) return;
      const gesture = activeGestureRef.current;
      if (!gesture || (gesture.source !== 'surface-pointer' && gesture.source !== 'pointer')) return;
      if (gesture.pointerId !== undefined && e.pointerId !== gesture.pointerId) return;
      finishSwipeGesture(null, true);
    };
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
    };
  }, [effectiveMobile, updateSwipeGesture, finishSwipeGesture]);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch' || (e.button !== undefined && e.button !== 0)) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('[data-testid="hero-expand-handle"]') ||
      target?.closest('[data-hero-no-swipe="true"]')
    ) {
      return;
    }
    if (!Number.isFinite(e.clientY)) return;
    warmLayerNow();
    beginSwipeGesture(
      'surface-pointer',
      e.clientY,
      e.clientX,
      false,
      e.pointerId,
      e.pointerType
    );
  };

  const handleSurfaceClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (suppressSurfaceClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressSurfaceClickRef.current = false;
    }
  };

  const toggleExpandState = () => {
    if (suppressHandleClickRef.current) {
      suppressHandleClickRef.current = false;
      return;
    }
    commitModeTransition(heroMode === 'expanded' ? 'default' : 'expanded');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      commitModeTransition(heroMode === 'expanded' ? 'default' : 'expanded');
    } else if (e.key === 'ArrowDown' && heroMode !== 'expanded') {
      e.preventDefault();
      commitModeTransition('expanded');
    } else if (e.key === 'ArrowUp' && heroMode === 'expanded') {
      e.preventDefault();
      commitModeTransition('default');
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if ((e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') || !Number.isFinite(e.clientY)) {
      return;
    }
    lastProcessedNativeEventRef.current = e.nativeEvent;
    setIsHandlePressed(true);
    warmLayerNow();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback on synthetic PointerEvents in JSDOM
    }
    beginSwipeGesture('pointer', e.clientY, e.clientX, true, e.pointerId, e.pointerType);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    const gesture = activeGestureRef.current;
    if (!gesture || gesture.source !== 'pointer') return;
    if (gesture.pointerId !== undefined && e.pointerId !== gesture.pointerId) return;
    updateSwipeGesture(e.clientY, e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    const gesture = activeGestureRef.current;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Safe fallback
    }
    if (!gesture || gesture.source !== 'pointer') {
      setIsHandlePressed(false);
      coolLayerAfterTapGrace();
      return;
    }
    finishSwipeGesture(e.clientY, false);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Safe fallback
    }
    if (activeGestureRef.current?.source !== 'pointer') {
      setIsHandlePressed(false);
      coolLayerAfterTapGrace();
      return;
    }
    finishSwipeGesture(null, true);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLButtonElement>) => {
    if (activeGestureRef.current?.source === 'pointer') return;
    const touch = e.touches[0];
    const startY = touch?.clientY;
    if (!Number.isFinite(startY)) return;
    lastProcessedNativeEventRef.current = e.nativeEvent;
    setIsHandlePressed(true);
    warmLayerNow();
    beginSwipeGesture('touch', startY, touch?.clientX ?? 0, true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    if (activeGestureRef.current?.source !== 'touch') return;
    const touch = e.touches[0];
    if (!touch) return;
    updateSwipeGesture(touch.clientY, touch.clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    if (activeGestureRef.current?.source !== 'touch') {
      return;
    }
    const endY = e.changedTouches[0]?.clientY;
    finishSwipeGesture(Number.isFinite(endY) ? endY : null, false);
  };

  const handleTouchCancel = (e: React.TouchEvent<HTMLButtonElement>) => {
    lastProcessedNativeEventRef.current = e.nativeEvent;
    if (activeGestureRef.current?.source !== 'touch') return;
    finishSwipeGesture(null, true);
  };

  const scrollBackToHeroTop = () => {
    setIsScrolledCompact(false);
    const mainContainer =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-nx-scroll-container="main"]')
        : null;
    const currentScrollY =
      typeof window !== 'undefined'
        ? Math.max(
            window.scrollY || 0,
            window.pageYOffset || 0,
            document.documentElement?.scrollTop || 0,
            document.body?.scrollTop || 0,
            mainContainer?.scrollTop || 0
          )
        : 0;

    if (typeof window !== 'undefined') {
      if (returnToTopTimerRef.current !== null) {
        window.clearTimeout(returnToTopTimerRef.current);
        returnToTopTimerRef.current = null;
      }
      if (currentScrollY > 16) {
        isReturningToTopRef.current = true;
        returnToTopTimerRef.current = window.setTimeout(() => {
          isReturningToTopRef.current = false;
          returnToTopTimerRef.current = null;
        }, 700);
      } else {
        isReturningToTopRef.current = false;
      }
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    if (typeof document !== 'undefined') {
      if (document.body && document.body.scrollTop > 0 && typeof document.body.scrollTo === 'function') {
        document.body.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (mainContainer && mainContainer.scrollTop > 0) {
        if (typeof mainContainer.scrollTo === 'function') {
          mainContainer.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          mainContainer.scrollTop = 0;
        }
      }
    }
  };

  const isExpanded = effectiveMobile && heroMode === 'expanded';
  const showDefaultLayer = !isExpanded || heroStage !== 'idle' || isHandlePressed || isLayerWarmed;
  const showExpandedLayer = isExpanded || heroStage !== 'idle' || isHandlePressed || isLayerWarmed;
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

  const renderStatusSubNode = (includeTestId: boolean) => {
    const defaultNode =
      pendingLeavesCount > 0 ? (
        <p
          data-testid={includeTestId ? 'hero-pending-sub' : undefined}
          className="text-[12px] sm:text-[13px] leading-[1.3] font-normal text-[var(--nx-hero-text)]/85 mt-0.5"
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

    if (customStatusSub !== undefined) {
      return customStatusSub ? (
        <div
          data-testid={includeTestId ? 'hero-pending-sub' : undefined}
          className="text-[12px] sm:text-[13px] leading-[1.3] font-normal text-[var(--nx-hero-text)]/85 mt-0.5"
        >
          {customStatusSub}
        </div>
      ) : null;
    }

    return defaultNode;
  };

  const statusSubNodeForDefault = renderStatusSubNode(!isExpanded);
  const statusSubNodeForExpanded = renderStatusSubNode(isExpanded);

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

  const rawHeaderTitle = isAr ? roleTitleAr : roleTitleId;
  const resolvedHeaderTitle =
    rawHeaderTitle === null || rawHeaderTitle === ''
      ? ''
      : rawHeaderTitle ?? 'Tibyan Employee Hub';

  const resolvedPortalTitle = useMemo(() => {
    if (isAr) {
      if (pageTitleAr) return pageTitleAr;
      switch (portalKind) {
        case 'super_admin':
          return 'لوحة تحكم مدير النظام';
        case 'pembina':
          return 'لوحة القيادة الموحدة للمؤسسة';
        case 'hr':
          return 'لوحة قيادة الموارد البشرية';
        case 'payroll':
          return 'لوحة قيادة كشف الرواتب';
        case 'leader':
          return 'لوحة قيادة رئيس القسم / الفرع';
        case 'unit':
          return 'لوحة قيادة رئيس الوحدة';
        case 'recruiter':
          return 'لوحة قيادة التوظيف';
        case 'employee':
          return 'لوحة الخدمة الذاتية للموظف';
        default:
          return roleTitleAr || 'لوحة التحكم';
      }
    } else {
      if (pageTitleId) return pageTitleId;
      switch (portalKind) {
        case 'super_admin':
          return 'Dashboard Administrasi Sistem';
        case 'pembina':
          return 'Dashboard Gabungan Yayasan';
        case 'hr':
          return 'Dashboard Operasional HR';
        case 'payroll':
          return 'Dashboard Payroll & Paycheck';
        case 'leader':
          return 'Dashboard Pimpinan Unit & Divisi';
        case 'unit':
          return 'Dashboard Kepala Unit';
        case 'recruiter':
          return 'Dashboard Rekrutmen & Pelamar';
        case 'employee':
          return 'Portal Mandiri Pegawai';
        default:
          return roleTitleId || 'Dashboard Terpadu';
      }
    }
  }, [isAr, pageTitleAr, pageTitleId, portalKind, roleTitleAr, roleTitleId]);

  const resolvedPortalSubtitle = useMemo(() => {
    const rawSubtitle = isAr ? pageSubtitleAr : pageSubtitleId;
    if (rawSubtitle === null || rawSubtitle === '') return '';
    if (rawSubtitle !== undefined) return rawSubtitle;
    return isAr
      ? 'مؤسسة معهد التبيان الإسلامي — فرع الإخوان والأخوات'
      : 'Yayasan Pondok Pesantren At Tibyan — Indikator Kinerja & Monitoring Terpadu';
  }, [isAr, pageSubtitleAr, pageSubtitleId]);

  const renderHeroMetaItems = (truncateItems = false) => {
    const items: Array<{ key: string; node: React.ReactNode }> = [];
    if (resolvedHeaderTitle) {
      items.push({
        key: 'title',
        node: (
          <span className={cn('font-semibold text-white', truncateItems && 'truncate')}>
            {resolvedHeaderTitle}
          </span>
        ),
      });
    }
    if (resolvedBranch) {
      items.push({
        key: 'branch',
        node: (
          <span className={cn('font-medium text-white/90', truncateItems && 'truncate')}>
            {resolvedBranch}
          </span>
        ),
      });
    }
    items.push({
      key: 'hijri',
      node: (
        <span
          data-testid="hero-hijri-badge"
          className={cn(
            'font-medium text-white/90 nx-tabular',
            truncateItems && 'truncate'
          )}
        >
          {hijriFormatted}
        </span>
      ),
    });
    items.push({
      key: 'name',
      node: (
        <span className={cn('font-medium text-white', truncateItems && 'truncate')}>
          {resolvedName}
        </span>
      ),
    });

    return items.map((item, idx) => (
      <React.Fragment key={item.key}>
        {idx > 0 && (
          <span className="text-white/40 select-none font-normal" aria-hidden="true">
            |
          </span>
        )}
        {item.node}
      </React.Fragment>
    ));
  };

  const StatusIcon = getPortalStatusIcon(portalKind);

  // =========================================================================
  // DESKTOP CARD BANNER (>= 768px): Non-sticky emerald banner, rounded-[32px], NO drag handle
  // =========================================================================
  if (!effectiveMobile) {
    const hasQuickActions = allowedQuickActions.length > 0;

    return (
      <>
        <section
          data-testid="employee-hero-header"
          data-portal-kind={portalKind}
          data-hero-state="default"
          data-prayer-phase={visualTheme.phaseId}
          data-prayer-approaching={String(visualTheme.isApproachingPrayer)}
          data-has-noise-layer="true"
          aria-label={isAr ? 'ملخص الموظف والوصول السريع' : 'Ringkasan pegawai dan akses cepat'}
          style={heroDynamicStyle}
          className={cn(
            'nx-hero rounded-[32px] px-7 py-6 relative select-none',
            className
          )}
        >
          <SidebarOrnamentLayer glowClassName="hidden" />
          <div className="relative z-10 flex flex-col gap-5">
            {/* Top bar row */}
            {isInAdminPortal ? (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-hero-text)] leading-tight">
                    {resolvedPortalTitle}
                  </h1>
                  {resolvedPortalSubtitle && (
                    <p className="text-xs sm:text-[13px] text-[var(--nx-hero-text)]/85 mt-1 leading-normal max-w-3xl">
                      {resolvedPortalSubtitle}
                    </p>
                  )}
                  <div className="flex items-center gap-2 flex-wrap text-xs text-[var(--nx-hero-text)]/90 mt-2.5">
                    {renderHeroMetaItems()}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 flex-wrap">
                  {/* Header Action Button (Pusat Laporan default or custom action) */}
                  {headerAction !== undefined ? (
                    headerAction
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('/reports')}
                      aria-label={isAr ? 'مركز التقارير' : 'Pusat Laporan'}
                      title="Buka Pusat Laporan"
                      className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 bg-transparent text-[var(--nx-hero-text)]/90 hover:text-white transition-[color,transform] active:scale-[0.98] cursor-pointer text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-white shrink-0"
                    >
                      <FileText className="w-4 h-4 text-[var(--nx-gold-2)]" />
                      <span>{isAr ? 'مركز التقارير' : 'Pusat Laporan'}</span>
                    </button>
                  )}

                  {/* Prayer Schedule Text Trigger */}
                  <button
                    type="button"
                    data-testid="hero-prayer-trigger"
                    onClick={() => setIsPrayerModalOpen(true)}
                    aria-label={
                      isAr
                        ? `مواقيت الصلاة والقبلة: ${nextPrayerReadout}`
                        : `Jadwal Sholat dan Kiblat: ${nextPrayerReadout}`
                    }
                    className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 bg-transparent text-[var(--nx-hero-text)]/90 hover:text-white transition-[color,transform] active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white shrink-0"
                  >
                    <KaabaEmblemIcon className="w-4 h-4 text-[var(--nx-prayer-accent)]" />
                    <span className="text-xs font-medium nx-tabular">
                      {nextPrayerReadout} {prayerLocation.timezoneLabel}
                    </span>
                    <span className="text-[11px] text-[var(--nx-hero-text)]/80 hidden xl:inline nx-tabular">
                      • {isAr ? prayerStatus.shortCountdownAr : prayerStatus.shortCountdownId}
                    </span>
                  </button>

                  <Link
                    to="/profile"
                    aria-label={isAr ? 'ملفي الشخصي' : 'Profil saya'}
                    className="inline-flex items-center gap-2.5 rounded-full ps-1.5 pe-3 py-1 bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Avatar name={resolvedName} src={avatarUrl} size="sm" variant="on-hero" />
                    <span className="text-xs font-medium text-[var(--nx-hero-text)] nx-tabular">
                      {completenessValue}% {isAr ? 'ملفي' : 'Profil'}
                    </span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-[var(--nx-hero-text)]/90">
                    {renderHeroMetaItems()}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 flex-wrap">
                  <button
                    type="button"
                    data-testid="hero-prayer-trigger"
                    onClick={() => setIsPrayerModalOpen(true)}
                    aria-label={
                      isAr
                        ? `مواقيت الصلاة والقبلة: ${nextPrayerReadout}`
                        : `Jadwal Sholat dan Kiblat: ${nextPrayerReadout}`
                    }
                    className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 bg-transparent text-[var(--nx-hero-text)]/90 hover:text-white transition-[color,transform] active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white shrink-0"
                  >
                    <KaabaEmblemIcon className="w-4 h-4 text-[var(--nx-prayer-accent)]" />
                    <span className="text-xs font-medium nx-tabular">
                      {nextPrayerReadout} {prayerLocation.timezoneLabel}
                    </span>
                    <span className="text-[11px] text-[var(--nx-hero-text)]/80 hidden xl:inline nx-tabular">
                      • {isAr ? prayerStatus.shortCountdownAr : prayerStatus.shortCountdownId}
                    </span>
                  </button>

                  <Link
                    to="/profile"
                    aria-label={isAr ? 'ملفي الشخصي' : 'Profil saya'}
                    className="inline-flex items-center gap-2.5 rounded-full ps-1.5 pe-3 py-1 bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Avatar name={resolvedName} src={avatarUrl} size="sm" variant="on-hero" />
                    <span className="text-xs font-medium text-[var(--nx-hero-text)] nx-tabular">
                      {completenessValue}% {isAr ? 'ملفي' : 'Profil'}
                    </span>
                  </Link>
                </div>
              </div>
            )}

            {/* Bottom row: Elongated Prayer Banner + Quick Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch pt-2.5 border-t border-[var(--nx-hero-divider)]">
              {/* Elongated Prayer Countdown & Qibla Card Widget (fills space of removed status widget) */}
              <div className={hasQuickActions ? 'lg:col-span-7 xl:col-span-8' : 'lg:col-span-12'}>
                <button
                  type="button"
                  data-testid="hero-prayer-widget"
                  data-prayer-phase={visualTheme.phaseId}
                  onClick={() => setIsPrayerModalOpen(true)}
                  aria-label={
                    isAr
                      ? `مواقيت الصلاة والقبلة: ${nextPrayerReadout}`
                      : `Jadwal Sholat dan Kiblat: ${nextPrayerReadout}`
                  }
                  className="w-full h-full min-h-[76px] flex items-center justify-between gap-4 rounded-2xl nx-prayer-banner border border-[var(--nx-prayer-banner-border)] px-4 py-3 text-start transition-all active:scale-[0.98] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="relative w-12 h-12 rounded-full bg-[var(--nx-prayer-emblem-bg)] text-[var(--nx-prayer-emblem-fg)] flex items-center justify-center shrink-0 shadow-sm">
                      <KaabaEmblemIcon className="w-5 h-5" />
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full bg-[var(--nx-prayer-accent)] border-2 border-[var(--nx-hero-ink-accent)]"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-base lg:text-[17px] font-bold text-[var(--nx-hero-text)] nx-tabular whitespace-nowrap">
                        {nextPrayerReadout} {prayerLocation.timezoneLabel}
                      </div>
                      <PrayerCountdownDisplay
                        hours={prayerStatus.countdownHours}
                        minutes={prayerStatus.countdownMinutes}
                        seconds={prayerStatus.countdownSeconds}
                        isAr={isAr}
                        nextPrayerLabel={nextPrayerLabel}
                        countdownFormatted={prayerStatus.countdownFormatted}
                        remainingPrayerText={remainingPrayerText}
                        testId="hero-prayer-countdown-timer"
                        referenceDate={referenceDate}
                        locationCoords={locationCoords}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-semibold text-[var(--nx-hero-text)] inline-flex items-center gap-1.5">
                      <Compass className="w-4 h-4 text-[var(--nx-prayer-accent)]" />
                      <span>{isAr ? qiblaInfo.directionHintAr : qiblaInfo.directionHintId}</span>
                    </span>
                    <span className="text-xs font-medium text-white/85 hidden xl:inline-flex items-center gap-1">
                      <span>{isAr ? 'عرض الجدول' : 'Buka Jadwal'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              </div>

              {/* Quick Actions Strip */}
              {hasQuickActions && (
                <div
                  ref={quickActionsStaggerRef}
                  data-testid="hero-quick-actions"
                  className="lg:col-span-5 xl:col-span-4 grid items-stretch h-full border-t lg:border-t-0 lg:border-s border-[var(--nx-hero-divider)] pt-3 lg:pt-0 lg:ps-4"
                  style={{
                    gridTemplateColumns: `repeat(${allowedQuickActions.length}, minmax(0, 1fr))`,
                  }}
                >
                  {allowedQuickActions.map((action, idx) => {
                    const Icon = action.icon;
                    return (
                      <div
                        key={action.id}
                        data-nx-motion-item="hero-action"
                        className={cn(
                          'flex items-center justify-center h-full',
                          idx > 0 && 'border-s border-[var(--nx-hero-divider)]'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleActionClick(action.path)}
                          className="group w-full h-full flex flex-col items-center justify-center gap-1.5 min-h-[52px] py-2 px-1 text-center text-[var(--nx-hero-text)] hover:opacity-95 active:scale-[0.98] transition-[transform,opacity] duration-160 ease-nx cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-xl"
                        >
                          <div className="w-10 h-10 rounded-full bg-[var(--nx-prayer-emblem-bg,#ffffff)] text-[var(--nx-prayer-emblem-fg,#0f4c2a)] shadow-sm flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:shadow transition-all duration-160 ease-nx">
                            <Icon className="w-[18px] h-[18px] stroke-[1.85]" />
                          </div>
                          <span className="text-[11px] lg:text-xs font-medium leading-tight line-clamp-2 px-1">
                            {isAr ? action.labelAr : action.labelId}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {isPrayerModalOpen && (
          <Suspense fallback={null}>
            <PrayerScheduleModal
              isOpen={isPrayerModalOpen}
              onClose={() => setIsPrayerModalOpen(false)}
              referenceDate={referenceDate}
              branchLabel={prayerLocation.isCustom ? (isAr ? prayerLocation.displayNameAr : prayerLocation.displayNameId) : modalInstitutionLabel}
            />
          </Suspense>
        )}
      </>
    );
  }

  // =========================================================================
  // MOBILE HERO (< 768px): Compact fixed bar + Default/Expanded full-bleed hero
  // =========================================================================
  const compactStickyBarNode = (
    <div
      data-testid="hero-compact-bar"
      data-prayer-phase={visualTheme.phaseId}
      data-has-noise-layer="true"
      aria-hidden={!isScrolledCompact}
      style={heroDynamicStyle}
      className={cn(
        'fixed top-0 inset-x-0 z-40 nx-hero nx-hero-compact-bar pt-[calc(var(--safe-top)+8px)] pb-3 px-4 rounded-b-[28px]',
        'transition-[transform,opacity] duration-280 ease-nx motion-reduce:transition-none',
        isScrolledCompact
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 -translate-y-full pointer-events-none'
      )}
    >
      <SidebarOrnamentLayer glowClassName="hidden" />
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
              className="absolute -bottom-0.5 -start-0.5 w-2.5 h-2.5 rounded-full bg-[var(--nx-gold-2)] border border-[var(--nx-hero-ink-accent)]"
            />
          </span>
          <span className="min-w-0 flex flex-col leading-tight">
            <span className="text-[13px] font-medium text-[var(--nx-hero-text)] truncate nx-tabular">
              {nextPrayerReadout} • {statusPrimaryNode}
            </span>
            {pendingLeavesCount > 0 ? (
              <span className="text-[11px] text-[var(--nx-hero-text)]/85 truncate">
                {pendingLeavesCount} {isAr ? 'بانتظار الموافقة' : 'menunggu'}
              </span>
            ) : customStatusSub ? (
              <span className="text-[11px] text-[var(--nx-hero-text)]/85 truncate">
                {customStatusSub}
              </span>
            ) : null}
          </span>
        </button>

        {/* Right actions inside compact bar (Prayer Pill + Bell + Avatar) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPrayerModalOpen(true)}
            aria-label={isAr ? 'جدول الصلاة' : 'Jadwal Sholat'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full nx-prayer-banner text-[var(--nx-hero-text)] text-[11px] font-medium nx-tabular cursor-pointer border border-[var(--nx-prayer-banner-border)]"
          >
            <KaabaEmblemIcon className="w-3.5 h-3.5 text-[var(--nx-prayer-accent)]" />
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
  );

  return (
    <>
      {/* 1. Compact Sticky Bar portaled directly to document.body so ancestor CSS containment
          (.nx-route-stage { contain: layout style }) or GPU route transforms can NEVER trap position: fixed */}
      {typeof document !== 'undefined' && document.body
        ? createPortal(compactStickyBarNode, document.body)
        : compactStickyBarNode}

      <div
        data-testid="employee-hero-header"
        data-portal-kind={portalKind}
        data-hero-state={currentState}
        data-hero-dragging={heroStage === 'dragging' ? 'true' : 'false'}
        data-nx-hero-status-bar="true"
        className={cn('relative w-full', className)}
      >
        {/* 2. Main Interactive Hero Surface (Default / Expanded with smooth spring & 1:1 swipe) */}
        <section
          ref={heroSectionRef}
          data-prayer-phase={visualTheme.phaseId}
          data-prayer-approaching={String(visualTheme.isApproachingPrayer)}
          data-has-noise-layer="true"
          aria-label={isAr ? 'ترويسة الخدمات السريعة' : 'Header layanan cepat pegawai'}
          style={heroDynamicStyle}
          onPointerDown={handleSurfacePointerDown}
          onClickCapture={handleSurfaceClickCapture}
          className={cn(
            'nx-hero relative select-none min-h-[270px]',
            isInAdminPortal
              ? 'p-4 sm:p-5 rounded-[24px] sm:rounded-[28px]'
              : 'pt-[calc(var(--safe-top)+12px)] px-5 pb-2'
          )}
        >
          <SidebarOrnamentLayer glowClassName="hidden" />
          <div className="relative z-10 flex flex-col justify-between gap-3.5 sm:gap-4">
            {/* Top Bar: Clean Full-width Hierarchy on Admin, Identity & Actions on Employee */}
            {isInAdminPortal ? (
              <div className="flex flex-col gap-2.5">
                {/* Meta row: Badges on Start, Action button on End */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px] text-[var(--nx-hero-text)]/90">
                    {renderHeroMetaItems()}
                  </div>

                  {headerAction !== null && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {headerAction !== undefined ? (
                        headerAction
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate('/reports')}
                          aria-label={isAr ? 'مركز التقارير' : 'Pusat Laporan'}
                          title="Buka Pusat Laporan"
                          className="inline-flex items-center gap-1.5 px-1 py-0.5 rounded-md bg-transparent text-[var(--nx-hero-text)]/90 hover:text-white text-[11px] font-medium active:scale-[0.98] transition-[color,transform] cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[var(--nx-gold-2)]" />
                          <span>{isAr ? 'التقارير' : 'Pusat Laporan'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Title & Subtitle Row (Full Width - Zero character-wrapping collapse) */}
                <div className="w-full min-w-0">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--nx-hero-text)] leading-snug">
                    {resolvedPortalTitle}
                  </h1>
                  {resolvedPortalSubtitle && (
                    <p className="text-[11px] sm:text-xs text-[var(--nx-hero-text)]/85 mt-0.5 leading-relaxed">
                      {resolvedPortalSubtitle}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 min-h-[44px]">
                <div className="min-w-0 flex-1 flex flex-col leading-tight">
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[var(--nx-hero-text)]/90">
                    {renderHeroMetaItems(true)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
            )}

            {/* Quick Actions Strip (Clean vertical borders, no curved hook artifacts) */}
            {allowedQuickActions.length > 0 && (
              <div
                ref={quickActionsStaggerRef}
                data-testid="hero-quick-actions"
                className="grid items-stretch border-y border-[var(--nx-hero-divider)] py-2.5"
                style={{
                  gridTemplateColumns: `repeat(${allowedQuickActions.length}, minmax(0, 1fr))`,
                }}
              >
                {allowedQuickActions.map((action, idx) => {
                  const Icon = action.icon;
                  return (
                    <div
                      key={action.id}
                      data-nx-motion-item="hero-action"
                      className={cn(
                        'flex items-center justify-center h-full',
                        idx > 0 && 'border-s border-[var(--nx-hero-divider)]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleActionClick(action.path)}
                        className="group w-full flex flex-col items-center justify-center gap-1.5 min-h-[50px] px-1 py-1 text-center text-[var(--nx-hero-text)] active:scale-[0.97] transition-transform duration-160 ease-nx cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded-xl"
                      >
                        <div className="w-10 h-10 rounded-full bg-[var(--nx-prayer-emblem-bg,#ffffff)] text-[var(--nx-prayer-emblem-fg,#0f4c2a)] shadow-sm flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:shadow transition-all duration-160 ease-nx">
                          <Icon className="w-[18px] h-[18px] stroke-[1.85]" />
                        </div>
                        <span className="text-[11px] font-medium leading-tight line-clamp-2 px-1">
                          {isAr ? action.labelAr : action.labelId}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Collapsible Status & ProgressArc Viewport (Smooth downward spring + 1:1 swipe tracking) */}
            <div
              id={collapsibleViewportId}
              ref={collapsibleViewportRef}
              data-testid="hero-collapsible-viewport"
              className="relative overflow-hidden motion-reduce:transition-none"
            >
              {showDefaultLayer && (
                <div
                  ref={defaultLayerRef}
                  aria-hidden={isExpanded}
                  className={cn(
                    'py-1 items-stretch will-change-[transform,opacity]',
                    portalKind === 'employee'
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                      : 'flex flex-col',
                    showExpandedLayer && isExpanded
                      ? 'absolute inset-x-0 top-0 pointer-events-none opacity-0'
                      : 'relative'
                  )}
                >
                  {/* Primary Metric Card (strictly for Employee Portal; omitted on Admin portals to match Desktop) */}
                  {portalKind === 'employee' && (
                    <div
                      data-testid={!isExpanded ? 'hero-default-widget' : undefined}
                      className="flex items-center gap-3 rounded-2xl bg-[var(--nx-hero-glass)] border border-white/20 p-3 min-w-0"
                    >
                      <div className="relative flex items-center justify-center shrink-0">
                        <StatusIcon className="w-5 h-5 text-[var(--nx-hero-text)]" />
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-1 -end-1 w-2 h-2 rounded-full bg-[var(--nx-gold-2)] border border-[var(--nx-hero-ink-accent)]"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-base sm:text-lg font-semibold text-[var(--nx-hero-text)] leading-snug truncate">
                          {statusPrimaryNode}
                        </div>
                        {statusSubNodeForDefault}
                      </div>
                    </div>
                  )}

                  {/* Mobile Prayer & Hijriyah Widget Pill */}
                  <button
                    type="button"
                    data-testid={!isExpanded ? 'hero-prayer-widget' : undefined}
                    data-prayer-phase={visualTheme.phaseId}
                    tabIndex={isExpanded ? -1 : undefined}
                    onClick={() => setIsPrayerModalOpen(true)}
                    className="w-full flex items-center justify-between gap-2 rounded-2xl nx-prayer-banner border border-[var(--nx-prayer-banner-border)] p-3 text-start active:scale-[0.98] transition-all cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative w-10 h-10 rounded-full bg-[var(--nx-prayer-emblem-bg)] text-[var(--nx-prayer-emblem-fg)] flex items-center justify-center shrink-0">
                        <KaabaEmblemIcon className="w-4 h-4" />
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[var(--nx-prayer-accent)] border border-[var(--nx-hero-ink-accent)]"
                        />
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                        <div className="text-[13px] sm:text-sm font-bold text-[var(--nx-hero-text)] whitespace-nowrap nx-tabular leading-tight">
                          {nextPrayerReadout} {prayerLocation.timezoneLabel}
                        </div>
                        <PrayerCountdownDisplay
                          hours={prayerStatus.countdownHours}
                          minutes={prayerStatus.countdownMinutes}
                          seconds={prayerStatus.countdownSeconds}
                          isAr={isAr}
                          nextPrayerLabel={nextPrayerLabel}
                          countdownFormatted={prayerStatus.countdownFormatted}
                          remainingPrayerText={remainingPrayerText}
                          testId={!isExpanded ? 'hero-prayer-countdown-timer' : undefined}
                          compact
                          referenceDate={referenceDate}
                          locationCoords={locationCoords}
                        />
                      </div>
                    </div>
                    <div className="flex flex-col items-end justify-center gap-0.5 shrink-0 text-end">
                      <span
                        data-testid={!isExpanded ? 'hero-prayer-phase-badge' : undefined}
                        className="text-[11px] font-medium text-[var(--nx-prayer-accent)] tracking-wide truncate max-w-[116px] nx-tabular"
                      >
                        • {isAr ? visualTheme.phaseLabelAr : visualTheme.phaseLabelId}
                      </span>
                    </div>
                  </button>
                </div>
              )}

              {showExpandedLayer && (
                <div
                  ref={expandedLayerRef}
                  data-testid={isExpanded ? 'hero-expanded-arc-area' : undefined}
                  aria-hidden={!isExpanded}
                  className={cn(
                    'flex flex-col items-center justify-center pt-1 pb-1 gap-2.5 will-change-[transform,opacity]',
                    showDefaultLayer && !isExpanded
                      ? 'absolute inset-x-0 top-0 pointer-events-none opacity-0'
                      : 'relative'
                  )}
                >
                  {/* Mode Switcher Pills: Status Profil vs Waktu Sholat */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--nx-hero-glass)] border border-white/20">
                    <button
                      type="button"
                      data-testid={isExpanded ? 'hero-arc-mode-status' : undefined}
                      tabIndex={!isExpanded ? -1 : undefined}
                      onClick={() => setArcDisplayMode('status')}
                      className={cn(
                        'px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer',
                        arcDisplayMode === 'status'
                          ? 'bg-white text-[var(--nx-hero-ink-accent)]'
                          : 'text-[var(--nx-hero-text)]/85 hover:text-white'
                      )}
                    >
                      {arcValue !== undefined && isInAdminPortal
                        ? resolvedArcLabel
                        : isAr
                          ? 'حالة الملف'
                          : 'Status Profil'}
                    </button>
                    <button
                      type="button"
                      data-testid={isExpanded ? 'hero-arc-mode-prayer' : undefined}
                      tabIndex={!isExpanded ? -1 : undefined}
                      onClick={() => setArcDisplayMode('prayer')}
                      className={cn(
                        'px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1',
                        arcDisplayMode === 'prayer'
                          ? 'bg-white text-[var(--nx-hero-ink-accent)]'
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
                      label={remainingPrayerText}
                      sublabel={
                        isAr ? `التالية · ${nextPrayerLabel}` : `Berikutnya · ${nextPrayerLabel}`
                      }
                      centerValueText={prayerStatus.nextPrayer.time}
                      centerUnitText={prayerLocation.timezoneLabel}
                      bottomNote={hijriFormatted}
                      ariaLabel={`${nextPrayerReadout} - ${remainingPrayerText}`}
                      variant="on-hero"
                      size={224}
                      strokeWidth={5}
                      topIcon={<KaabaEmblemIcon className="w-3.5 h-3.5" />}
                    />
                  ) : (
                    <ProgressArc
                      value={arcProgressValue}
                      label={resolvedArcLabel}
                      sublabel={resolvedArcSublabel}
                      variant="on-hero"
                      size={224}
                      strokeWidth={5}
                      topIcon={<RiVerifiedBadgeLine className="w-4 h-4" />}
                    />
                  )}

                  <div className="text-center space-y-1.5 pt-0.5">
                    <p className="text-[13px] font-medium text-[var(--nx-hero-text)]/95">
                      {statusPrimaryNode}
                    </p>
                    {statusSubNodeForExpanded}
                    <button
                      type="button"
                      data-testid={isExpanded ? 'hero-open-prayer-modal-btn' : undefined}
                      tabIndex={!isExpanded ? -1 : undefined}
                      onClick={() => setIsPrayerModalOpen(true)}
                      className="mt-0.5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-3.5 py-1.5 rounded-full bg-[var(--nx-hero-glass)] hover:bg-[var(--nx-hero-glass-hover)] border border-white/25 text-[11px] font-medium text-[var(--nx-hero-text)] nx-tabular cursor-pointer active:scale-[0.98] transition-transform"
                    >
                      <Compass className="w-3.5 h-3.5 text-[var(--nx-prayer-accent)] shrink-0" />
                      <span>
                        {arcDisplayMode === 'prayer'
                          ? isAr
                            ? `مواقيت الصلاة والقبلة • ${qiblaInfo.directionHintAr}`
                            : `Jadwal Sholat & Kiblat • ${qiblaInfo.directionHintId}`
                          : `${nextPrayerReadout} ${prayerLocation.timezoneLabel}`}
                      </span>
                      <span className="text-white/35 select-none" aria-hidden="true">|</span>
                      <PrayerCountdownDisplay
                        hours={prayerStatus.countdownHours}
                        minutes={prayerStatus.countdownMinutes}
                        seconds={prayerStatus.countdownSeconds}
                        isAr={isAr}
                        nextPrayerLabel={nextPrayerLabel}
                        countdownFormatted={prayerStatus.countdownFormatted}
                        remainingPrayerText={remainingPrayerText}
                        testId={isExpanded ? 'hero-prayer-countdown-timer' : undefined}
                        inline
                        referenceDate={referenceDate}
                        locationCoords={locationCoords}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Handle Pill (44px+ ergonomic swipe zone, 1:1 pointer & touch drag, spring tap) */}
            <div className="flex justify-center pt-0.5">
              <button
                ref={handleButtonRef}
                type="button"
                data-testid="hero-expand-handle"
                aria-expanded={isExpanded}
                aria-controls={collapsibleViewportId}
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
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchCancel}
                className={cn(
                  'nx-hero-swipe-handle group w-full max-w-[240px] min-w-[44px] min-h-[44px] px-6 inline-flex items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white',
                  'transition-[transform,background-color] duration-200 ease-spring-out will-change-transform motion-reduce:transition-none',
                  heroStage === 'dragging'
                    ? 'cursor-grabbing bg-[var(--nx-hero-glass)] scale-[0.98]'
                    : isHandlePressed
                      ? 'cursor-grabbing bg-[var(--nx-hero-glass)] scale-[0.97] translate-y-[1px]'
                      : 'cursor-grab [@media(hover:hover)]:hover:bg-[var(--nx-hero-glass)] active:scale-[0.97] active:translate-y-[1px]'
                )}
              >
                <span
                  ref={handlePillRef}
                  aria-hidden="true"
                  className={cn(
                    'rounded-full block transition-[transform,opacity,background-color] duration-200 ease-spring-out will-change-transform motion-reduce:transition-none',
                    isHandlePressed || heroStage === 'dragging'
                      ? 'w-14 h-[5px] bg-white/95'
                      : isExpanded
                        ? 'w-12 h-1 bg-white/75 [@media(hover:hover)]:group-hover:scale-x-110 [@media(hover:hover)]:group-hover:bg-white/90'
                        : 'w-10 h-1 bg-white/55 [@media(hover:hover)]:group-hover:scale-x-110 [@media(hover:hover)]:group-hover:bg-white/85'
                  )}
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

      {isPrayerModalOpen && (
        <Suspense fallback={null}>
          <PrayerScheduleModal
            isOpen={isPrayerModalOpen}
            onClose={() => setIsPrayerModalOpen(false)}
            referenceDate={referenceDate}
            branchLabel={prayerLocation.isCustom ? (isAr ? prayerLocation.displayNameAr : prayerLocation.displayNameId) : modalInstitutionLabel}
          />
        </Suspense>
      )}
    </>
  );
});
