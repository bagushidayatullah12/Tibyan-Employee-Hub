import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Banknote,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  FileCheck,
  FileText,
  Users,
  AlertTriangle,
  Clock,
  Target,
  BookOpen,
} from 'lucide-react';
import { employeeMetricService } from '../../modules/dashboard/services/employeeMetricService';
import { employeeService } from '../../modules/employees/employeeService';
import { disciplinaryService } from '../../services/disciplinaryService';
import { kpiService } from '../../services/kpiService';
import { announcementService } from '../../services/announcementService';
import { getPemutihanDetails, isSpEligibleForPemutihan } from '../../utils/pemutihanUtils';
import type { EmployeeDashboardMetrics } from '../../types/dashboard';
import type { DisciplinaryRecord } from '../../types/disciplinary';
import type { EmployeeKpiRecord } from '../../types/kpi';
import type { Announcement } from '../../types/announcement';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { useActivePrayerTheme } from '../../hooks/useActivePrayerTheme';
import { useCurrentEmployeeCompleteness } from '../../hooks/useCurrentEmployeeCompleteness';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { HeroHeader } from '../../components/layout/HeroHeader';
import { SidebarOrnamentLayer } from '@/components/layout/SidebarOrnamentLayer';
import { Button } from '../../components/ui';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from '../../components/dashboard/common/DashboardStateWidgets';

export function EmployeeHomePage() {
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const activeInstitution = useAuthStore((s) => s.activeInstitution);
  const isDemoSession = useAuthStore((s) => s.isDemoSession);
  const locale = useUIStore((s) => s.locale);
  const isAr = locale === 'ar';
  const { visualTheme, heroRingColor } = useActivePrayerTheme({
    intervalMs: 60_000,
  });

  const { employee: currentEmployee, completeness } = useCurrentEmployeeCompleteness();

  useEffect(() => {
    // Background cloud sync deferred until idle so initial Hero LCP renders uncontested
    if (typeof employeeService.syncEmployeesFromRemote !== 'function') return;

    const isTest =
      (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
      import.meta.env.MODE === 'test';
    if (isTest || typeof window === 'undefined') {
      employeeService.syncEmployeesFromRemote().catch(() => {});
      return;
    }

    let cancelled = false;
    const triggerSync = () => {
      if (!cancelled) {
        employeeService.syncEmployeesFromRemote().catch(() => {});
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(triggerSync, { timeout: 2200 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(triggerSync, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, []);

  const [metrics, setMetrics] = useState<EmployeeDashboardMetrics | null>(null);
  const [disciplinaryRecords, setDisciplinaryRecords] = useState<DisciplinaryRecord[]>([]);
  const [myKpi, setMyKpi] = useState<EmployeeKpiRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const displayScore = currentEmployee
    ? completeness.percentage
    : (metrics?.profileCompletenessScore ?? 0);

  const targetEmployeeId = profile?.employee_id || currentEmployee?.id;

  const loadDisciplinaryData = useCallback(async (empId?: string) => {
    try {
      if (empId) {
        const records = await disciplinaryService.getDisciplinaryRecords({ employeeId: empId });
        setDisciplinaryRecords(records);
      } else {
        const allRecords = await disciplinaryService.getDisciplinaryRecords();
        const myRecords = allRecords.filter(
          (r) =>
            (profile?.email && r.employee_name.toLowerCase().includes(profile.email.toLowerCase())) ||
            (profile?.full_name && r.employee_name.toLowerCase() === profile.full_name.toLowerCase())
        );
        setDisciplinaryRecords(myRecords);
      }
    } catch (err) {
      console.error('Failed to load employee disciplinary metrics:', err);
    }
  }, [profile?.email, profile?.full_name]);

  const loadData = useCallback(async () => {
    // Load disciplinary records & KPI in parallel
    loadDisciplinaryData(targetEmployeeId);
    kpiService
      .getMyKpiRecords({
        employeeId: targetEmployeeId,
        fullName: profile?.full_name,
        email: profile?.email,
      })
      .then((kpis) => {
        if (kpis.length > 0) setMyKpi(kpis[0]);
      })
      .catch(() => {});

    if (!targetEmployeeId) {
      setMetrics({
        profileCompletenessScore: 0,
        pendingLeavesCount: 0,
        remainingLeaveBalance: 0,
        verifiedDocumentsCount: 0,
        latestPaycheckNumber: null,
        latestPaycheckNet: null,
        latestPaycheckPeriod: null,
      });
      setLoading(false);
      return;
    }

    setErrorMsg(null);
    try {
      const envelope = await employeeMetricService.getMetrics(
        targetEmployeeId,
        isDemoSession
      );
      setMetrics(envelope.data);
      setIsRealData(envelope.isRealData);
      setLastUpdated(envelope.lastUpdated);
      setPartialErrors(envelope.partialErrors || {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data portal pegawai.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isDemoSession, targetEmployeeId, profile?.email, profile?.full_name, loadDisciplinaryData]);

  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (hasLoadedOnceRef.current) {
      setLoading(true);
    }
    hasLoadedOnceRef.current = true;
    loadData();
  }, [loadData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([
      loadData(),
      loadDisciplinaryData(targetEmployeeId),
      employeeService.syncEmployeesFromRemote(),
    ]);
    setRefreshing(false);
  };

  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  // Sanksi SP Aktif (SP 1 atau SP 2) yang masih dalam masa pemutihan 6 bulan
  const activeSpRecord = useMemo(() => {
    return disciplinaryRecords.find((r) => {
      if (!isSpEligibleForPemutihan(r.severity)) return false;
      const details = getPemutihanDetails(r);
      return !details.isExpunged;
    });
  }, [disciplinaryRecords]);

  const activeSpPemutihan = useMemo(() => {
    return activeSpRecord ? getPemutihanDetails(activeSpRecord) : null;
  }, [activeSpRecord]);

  const activeSpCount = useMemo(() => {
    return disciplinaryRecords.filter((r) => {
      if (r.status === 'resolved' || r.status === 'cancelled') return false;
      if (isSpEligibleForPemutihan(r.severity)) {
        return !getPemutihanDetails(r).isExpunged;
      }
      return true;
    }).length;
  }, [disciplinaryRecords]);

  const resolvedDisplayName =
    formatEmployeeNameWithTitles(currentEmployee) !== '-'
      ? formatEmployeeNameWithTitles(currentEmployee)
      : profile?.full_name || (isAr ? 'موظف التبيان' : 'Pegawai Ponpes');

  const resolvedBranchLabel = useMemo(() => {
    if (activeInstitution?.name) return activeInstitution.name;
    if (currentEmployee?.institution_id === '22222222-2222-2222-2222-222222222222') {
      return 'Ponpes At Tibyan Akhwat';
    }
    return 'Ponpes At Tibyan';
  }, [activeInstitution?.name, currentEmployee?.institution_id]);

  // Synchronous announcement slides from cache + official static Tibyan fallbacks (zero new backend query)
  const carouselSlides = useMemo(() => {
    let cached: Announcement[];
    try {
      cached = announcementService.getCachedAnnouncements(
        {
          userContext: {
            userId: profile?.id || 'user-current',
            institutionId: currentEmployee?.institution_id || activeInstitution?.id || null,
            divisionId: currentEmployee?.primary_assignment?.division?.id || null,
            unitId: currentEmployee?.primary_assignment?.unit?.id || null,
            positionId: currentEmployee?.primary_assignment?.position?.id || null,
          },
        },
        profile?.id || 'user-current'
      );
    } catch {
      cached = [];
    }

    const mapped = cached.slice(0, 4).map((ann, idx) => ({
      id: ann.id,
      category:
        ann.priority === 'urgent'
          ? isAr
            ? 'عاجل'
            : 'Prioritas'
          : ann.target_label || (isAr ? 'إعلانات المعهد' : 'Pengumuman Ponpes'),
      title: ann.title,
      summary: ann.body,
      variant: idx % 2 === 0 ? ('emerald' as const) : ('slate' as const),
    }));

    const fallbacks = [
      {
        id: 'tibyan-static-1',
        category: isAr ? 'إعلانات المعهد' : 'Yayasan Ponpes At Tibyan',
        title: isAr ? 'مركز الإعلانات والمعلومات' : 'Pusat Pengumuman & Informasi Pegawai',
        summary: isAr
          ? 'انقر هنا لعرض التعميمات الرسمية وجدول الأعمال والبيانات الرسمية للمؤسسة.'
          : 'Klik di sini untuk melihat maklumat pondok pesantren, agenda kepegawaian, dan informasi resmi yayasan.',
        variant: 'emerald' as const,
      },
      {
        id: 'tibyan-static-2',
        category: isAr ? 'الالتزام الوظيفي' : 'Agenda Yayasan',
        title: isAr ? 'تحديث الملفات والحضور الدوري' : 'Tertib Presensi & Kelengkapan Dokumen',
        summary: isAr
          ? 'تابع مواعيد التقييم، سجل الحضور الشهري، واللوائح التنظيمية للعمل بيسر.'
          : 'Pantau rekap presensi biometrik, jadwal tasmi, dan dokumen resmi pegawai secara terstruktur.',
        variant: 'slate' as const,
      },
    ];

    if (mapped.length >= 2) return mapped;
    return [...mapped, ...fallbacks.slice(0, 2 - mapped.length)];
  }, [
    profile?.id,
    currentEmployee?.institution_id,
    currentEmployee?.primary_assignment?.division?.id,
    currentEmployee?.primary_assignment?.unit?.id,
    currentEmployee?.primary_assignment?.position?.id,
    activeInstitution?.id,
    isAr,
  ]);

  const employeeHeroNode = (
    <div>
      <HeroHeader
        metrics={metrics}
        profileCompleteness={displayScore}
        branchLabel={resolvedBranchLabel}
        displayName={resolvedDisplayName}
        avatarUrl={profile?.avatar_url}
      />
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-6" data-testid="employee-dashboard">
        {employeeHeroNode}
        <DashboardSkeleton count={2} />
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="space-y-6" data-testid="employee-dashboard">
        {employeeHeroNode}
        <DashboardErrorState message={errorMsg} onRetry={loadData} />
      </div>
    );
  }

  const secondaryTiles = [
    {
      id: 'employees',
      path: '/employees',
      label: isAr ? 'بيانات الموظف' : 'Data Pegawai',
      ariaLabel: isAr ? 'بيانات الموظف' : 'Data Pegawai',
      icon: Users,
      badgeDot: false,
    },
    {
      id: 'kpi',
      path: '/kpi',
      label: isAr ? 'مؤشراتي' : 'KPI Saya',
      ariaLabel: isAr ? 'مؤشرات الأداء' : 'KPI Pegawai',
      icon: Target,
      badgeDot: false,
    },
    {
      id: 'sop',
      path: '/sop',
      label: isAr ? 'إجراءات العمل' : 'SOP Kerja',
      ariaLabel: isAr ? 'إجراءات العمل' : 'SOP Kerja Seluruh Pegawai',
      icon: BookOpen,
      badgeDot: false,
    },
    {
      id: 'disciplinary',
      path: '/disciplinary',
      label: isAr ? 'سجل المخالفات' : 'Data Pelanggaran',
      ariaLabel: isAr ? 'سجل المخالفات والتأديب' : 'Data Pelanggaran dan Sisa Pemutihan SP',
      icon: activeSpCount > 0 ? AlertTriangle : ShieldCheck,
      badgeDot: activeSpCount > 0,
    },
  ];

  const handleSlideTo = (idx: number) => {
    setActiveSlide(idx);
    const track = carouselRef.current;
    if (track && typeof track.scrollTo === 'function') {
      const slideWidth = track.firstElementChild
        ? (track.firstElementChild as HTMLElement).offsetWidth + 12
        : 280;
      const offset = isAr ? -(idx * slideWidth) : idx * slideWidth;
      track.scrollTo({ left: offset, behavior: 'smooth' });
    }
  };

  const handleTrackScroll = () => {
    const track = carouselRef.current;
    if (!track) return;
    const firstCard = track.firstElementChild as HTMLElement | null;
    const step = (firstCard?.offsetWidth || 280) + 12;
    const nextIdx = Math.min(
      carouselSlides.length - 1,
      Math.max(0, Math.round(Math.abs(track.scrollLeft) / step))
    );
    if (nextIdx !== activeSlide) {
      setActiveSlide(nextIdx);
    }
  };

  return (
    <div className="space-y-6" data-testid="employee-dashboard">
      {/* 1. Hero Header + Top Quick Services Strip */}
      <div>
        <HeroHeader
          metrics={metrics}
          profileCompleteness={displayScore}
          branchLabel={resolvedBranchLabel}
          displayName={resolvedDisplayName}
          avatarUrl={profile?.avatar_url}
        />

        {/* 2. Mobile-only 4 Secondary Quick-Access Thin Circle Ring Tiles (hidden on desktop where sidebar holds them) */}
        <section
          aria-label={isAr ? 'الخدمات المساندة' : 'Layanan Cepat Lainnya'}
          className="md:hidden bg-[var(--nx-surface)] rounded-b-[32px] px-3 sm:px-5 pt-4 pb-5 border-b border-[var(--nx-hairline)] shadow-none"
        >
          <div className="grid grid-cols-4 gap-2 sm:gap-3 w-full">
            {secondaryTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => navigate(tile.path)}
                  aria-label={tile.ariaLabel}
                  className="group flex flex-col items-center gap-2 min-w-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] rounded-2xl py-1 shadow-none"
                >
                  <span
                    data-testid={`secondary-tile-icon-${tile.id}`}
                    data-prayer-phase={visualTheme.phaseId}
                    style={{ borderColor: heroRingColor }}
                    className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-transparent border text-[var(--nx-ink)] shadow-none flex items-center justify-center transition-[border-color,transform] duration-160 ease-nx group-active:scale-[0.97]"
                  >
                    <Icon className="w-5 h-5 stroke-[1.5]" />
                    {tile.badgeDot && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[var(--nx-ink)] border-2 border-[var(--nx-surface)]"
                      />
                    )}
                  </span>
                  <span className="text-[11px] sm:text-xs font-medium text-[var(--nx-ink)] text-center leading-tight tracking-[-0.015em] sm:tracking-normal line-clamp-2 w-full">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Main Content Stack Below Hero Band */}
      <div className="px-4 sm:px-5 md:px-0 space-y-6">
        <DashboardPartialErrorAlert partialErrors={partialErrors} onRetry={loadData} />

        {/* 3. Single Contextual Highlight Card (.nx-highlight-card — Strictly MAX 1 visible) */}
        {activeSpRecord && activeSpPemutihan ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => navigate('/disciplinary')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/disciplinary');
              }
            }}
            aria-label="Peringatan Surat Peringatan Aktif dan Masa Pemutihan"
            className="nx-highlight-card p-5 sm:p-6 space-y-3.5 cursor-pointer transition-transform duration-160 ease-nx active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 stroke-[1.75] text-[var(--nx-ink)] shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-ink)]">
                      {activeSpRecord.severity === 'sp_1' ? 'SP 1 Aktif' : 'SP 2 Aktif'}
                    </span>
                    <span className="text-[var(--nx-ink)]">•</span>
                    <span className="text-xs font-semibold text-[var(--nx-ink)]">
                      {isAr ? 'فترة التبييض التلقائية (6 أشهر)' : 'Masa Pemutihan Otomatis 6 Bulan'}
                    </span>
                  </div>
                  <h3 className="text-base font-medium text-[var(--nx-ink)] leading-snug">
                    {activeSpRecord.title}
                  </h3>
                  <p className="text-xs text-[var(--nx-ink)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                    <span>
                      {isAr
                        ? `المتبقي حتى التبييض: ${activeSpPemutihan.countdownTextAr} (${activeSpPemutihan.pemutihanDate})`
                        : `Sisa waktu hingga pemutihan: ${activeSpPemutihan.countdownTextId} (Tanggal: ${activeSpPemutihan.pemutihanDate})`}
                    </span>
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 self-start sm:self-center shrink-0 h-8 px-3.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-medium">
                <span>{isAr ? 'عرض التفاصيل' : 'Lihat Detail & Aturan'}</span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </span>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between items-center text-[11px] text-[var(--nx-ink)] nx-tabular">
                <span>{isAr ? 'تاريخ الصدور' : 'Tanggal Terbit'}: {activeSpPemutihan.issueDate}</span>
                <span className="font-semibold text-[var(--nx-ink)]">{activeSpPemutihan.progressPercent}% {isAr ? 'مكتمل' : 'Berjalan'}</span>
                <span>{isAr ? 'يوم التبييض' : 'Hari Pemutihan'}: {activeSpPemutihan.pemutihanDate}</span>
              </div>
              <div className="w-full bg-[var(--nx-surface)]/75 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-[var(--nx-ink)] h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, activeSpPemutihan.progressPercent))}%` }}
                />
              </div>
            </div>
          </div>
        ) : displayScore < 100 ? (
          <div className="nx-highlight-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0 space-y-2">
              <span className="text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--nx-ink)] opacity-70">
                {isAr ? 'اكتمال بيانات الموظف' : 'Kelengkapan Data Pegawai'}
              </span>
              <h3 className="text-lg sm:text-xl leading-snug [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)]">
                {isAr ? 'أكمل ملفك الوظيفي الآن' : 'Lengkapi profil kepegawaian Anda'}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] opacity-80 nx-tabular">
                <strong className="font-semibold text-[var(--nx-ink)]">{displayScore}%</strong>{' '}
                {completeness.total > 0 && `(${completeness.filled} dari ${completeness.total} data profil terisi)`}
              </p>
              <div className="w-full max-w-sm bg-[var(--nx-surface)]/80 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-[var(--nx-ink)] h-1.5 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, displayScore))}%` }}
                />
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => navigate('/employees')}
              className="self-start sm:self-center shrink-0"
            >
              <span>{isAr ? 'إكمال الملف' : 'Lengkapi Profil'}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </Button>
          </div>
        ) : metrics?.latestPaycheckNumber ? (
          <div className="nx-highlight-card p-5 sm:p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-full bg-[var(--nx-surface)]/85 border border-[var(--nx-hairline)] inline-flex items-center justify-center shrink-0">
                <FileCheck className="w-5 h-5 stroke-[1.6] text-[var(--nx-ink)] shrink-0" />
              </span>
              <div className="min-w-0">
                <span className="text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--nx-ink)] opacity-70 block">
                  {isAr ? 'كشف راتب رسمي' : 'Slip Gaji Resmi Tersedia'}
                </span>
                <p className="text-base font-semibold text-[var(--nx-ink)] truncate nx-tabular mt-0.5">
                  {metrics.latestPaycheckNumber}
                </p>
                <p className="text-xs text-[var(--nx-ink)] opacity-75">
                  {metrics.latestPaycheckPeriod || 'Unduh Format A4'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => navigate('/payroll')}
              className="shrink-0"
            >
              <span>{isAr ? 'عرض' : 'Buka'}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </Button>
          </div>
        ) : null}

        {/* 4. Announcement Portrait Carousel (~3:4, Snap Track, Pagination Dots) */}
        <section aria-label={isAr ? 'إعلانات المعهد' : 'Pengumuman Ponpes'} className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="nx-section-title">
              {isAr ? 'إعلانات المعهد' : 'Pengumuman Ponpes'}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/announcements')}
              className="text-xs font-medium text-[var(--nx-ink)] hover:underline underline-offset-4 cursor-pointer shrink-0"
            >
              {isAr ? 'عرض الكل' : 'Buka Semua'}
            </button>
          </div>

          <div
            ref={carouselRef}
            onScroll={handleTrackScroll}
            className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 no-scrollbar"
          >
            {carouselSlides.map((slide) => (
              <button
                key={slide.id}
                type="button"
                data-has-noise-layer={slide.variant === 'emerald' ? 'true' : undefined}
                onClick={() => navigate('/announcements')}
                style={
                  slide.variant === 'slate'
                    ? { background: 'linear-gradient(165deg, #1E293B 0%, #0F172A 100%)' }
                    : undefined
                }
                className={`snap-start shrink-0 w-[78%] sm:w-[300px] min-h-[290px] rounded-[24px] overflow-hidden relative flex flex-col justify-end text-start text-white cursor-pointer active:scale-[0.985] transition-transform duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] ${
                  slide.variant === 'emerald' ? 'nx-hero !rounded-[24px]' : ''
                }`}
              >
                <SidebarOrnamentLayer glowClassName="hidden" />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
                />
                <div className="relative z-10 p-5 flex flex-col justify-between h-full w-full min-h-[290px]">
                  <div className="flex items-center justify-end">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-black/35 border border-white/15 text-[11px] font-semibold tracking-wide text-white/95">
                      {slide.category}
                    </span>
                  </div>
                  <div className="space-y-2 pt-8">
                    <h3 className="text-lg sm:text-xl leading-snug [font-weight:var(--nx-display-weight,700)] text-white line-clamp-2">
                      {slide.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-white/85 line-clamp-2">
                      {slide.summary}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Pagination Dots Indicator — [Prinsip: 56. Fitts's Law] area sentuh 44x44px membungkus indikator titik presisi */}
          {carouselSlides.length > 1 && (
            <div className="flex justify-center pt-1">
              <div
                className="nx-pagination-dots"
                role="tablist"
                aria-label={isAr ? 'شرائح الإعلانات' : 'Slide pengumuman'}
              >
                {carouselSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeSlide}
                    aria-label={isAr ? `الشريحة ${idx + 1}` : `Slide ${idx + 1} dari ${carouselSlides.length}`}
                    onClick={() => handleSlideTo(idx)}
                    className="min-w-[44px] min-h-[44px] -my-3 inline-flex items-center justify-center cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
                  >
                    <span
                      aria-hidden="true"
                      className={`nx-pagination-dot ${
                        idx === activeSlide ? 'nx-pagination-dot-active' : ''
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 5. Ringkasan Layanan Grid (Flat White Cards, Medium Tabular Numerics) */}
        <section aria-label={isAr ? 'ملخص الخدمة' : 'Ringkasan Layanan'} className="space-y-3">
          <h2 className="nx-section-title">
            {isAr ? 'ملخص الخدمات' : 'Ringkasan Kepegawaian'}
          </h2>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Sisa Cuti */}
            <button
              type="button"
              onClick={() => navigate('/leave')}
              aria-label={isAr ? 'رصيد الإجازة' : 'Sisa Cuti Pegawai'}
              className="group rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-all duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] shadow-none text-[var(--nx-ink)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-9 h-9 rounded-full bg-[var(--nx-field)] inline-flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] shrink-0" />
                </span>
                <span className="w-7 h-7 rounded-full bg-[var(--nx-field)] group-hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-70 rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="mt-4">
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] truncate">
                  {metrics ? `${metrics.remainingLeaveBalance} Hari` : '0 Hari'}
                </div>
                <div className="text-xs text-[var(--nx-ink)] opacity-70 mt-1">
                  {isAr ? 'رصيد الإجازة' : 'Sisa Cuti'}
                </div>
              </div>
            </button>

            {/* Slip Gaji */}
            <button
              type="button"
              onClick={() => navigate('/payroll')}
              aria-label={isAr ? 'قسيمة الراتب' : 'Slip Gaji Pegawai'}
              className="group rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-all duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] shadow-none text-[var(--nx-ink)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-9 h-9 rounded-full bg-[var(--nx-field)] inline-flex items-center justify-center shrink-0">
                  <Banknote className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] shrink-0" />
                </span>
                <span className="w-7 h-7 rounded-full bg-[var(--nx-field)] group-hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-70 rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="mt-4">
                <div className="text-xl sm:text-2xl font-bold text-[var(--nx-ink)] truncate">
                  {metrics?.latestPaycheckPeriod || 'Belum Ada'}
                </div>
                <div className="text-xs text-[var(--nx-ink)] opacity-70 mt-1">
                  {isAr ? 'آخر قسيمة راتب' : 'Slip Gaji'}
                </div>
              </div>
            </button>

            {/* Dokumen Valid */}
            <button
              type="button"
              onClick={() => navigate('/documents')}
              aria-label={isAr ? 'الوثائق' : 'Dokumen Kepegawaian'}
              className="group rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-all duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] shadow-none text-[var(--nx-ink)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-9 h-9 rounded-full bg-[var(--nx-field)] inline-flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] shrink-0" />
                </span>
                <span className="w-7 h-7 rounded-full bg-[var(--nx-field)] group-hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-70 rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="mt-4">
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] truncate">
                  {metrics ? `${metrics.verifiedDocumentsCount} Berkas` : '0 Berkas'}
                </div>
                <div className="text-xs text-[var(--nx-ink)] opacity-70 mt-1">
                  {isAr ? 'الوثائق المعتمدة' : 'Dokumen Valid'}
                </div>
              </div>
            </button>

            {/* KPI Saya */}
            <button
              type="button"
              onClick={() => navigate('/kpi')}
              aria-label={isAr ? 'مؤشرات الأداء' : 'KPI Pegawai'}
              className="group rounded-[22px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-all duration-160 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] shadow-none text-[var(--nx-ink)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-9 h-9 rounded-full bg-[var(--nx-field)] inline-flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4 stroke-[1.6] text-[var(--nx-ink)] shrink-0" />
                </span>
                <span className="w-7 h-7 rounded-full bg-[var(--nx-field)] group-hover:bg-[var(--nx-surface-pressed)] inline-flex items-center justify-center transition-colors shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-ink)] opacity-70 rtl:rotate-180 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="mt-4">
                <div className="text-xl sm:text-2xl font-bold nx-tabular text-[var(--nx-ink)] truncate">
                  {myKpi ? `${myKpi.total_score}` : 'Target'}
                </div>
                <div className="text-xs text-[var(--nx-ink)] opacity-70 mt-1">
                  {isAr ? 'مؤشراتي' : 'KPI Saya'}
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Sync Meta Bar */}
        <DashboardMetaHeader
          lastUpdated={lastUpdated}
          isRealData={isRealData}
          onRefresh={handleRefresh}
          isRefreshing={refreshing}
        />
      </div>
    </div>
  );
}
