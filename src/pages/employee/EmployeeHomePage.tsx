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
import type { Employee } from '../../types/employee';
import type { EmployeeDashboardMetrics } from '../../types/dashboard';
import type { DisciplinaryRecord } from '../../types/disciplinary';
import type { EmployeeKpiRecord } from '../../types/kpi';
import type { Announcement } from '../../types/announcement';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { calculateCompleteness } from '../../modules/employees/employeeCompleteness';
import { resolveEmployeeForIdentity } from '../../services/userManagementService';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import { HeroHeader } from '../../components/layout/HeroHeader';
import { Button } from '../../components/ui';
import {
  DashboardSkeleton,
  DashboardErrorState,
  DashboardPartialErrorAlert,
  DashboardMetaHeader,
} from '../../components/dashboard/common/DashboardStateWidgets';

export function EmployeeHomePage() {
  const navigate = useNavigate();
  const { profile, activeInstitution, isDemoSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [storedEmployees, setStoredEmployees] = useState<Employee[]>(() => getStoredEmployees());

  useEffect(() => {
    const handleUpdate = () => {
      setStoredEmployees(getStoredEmployees());
    };
    window.addEventListener('tibyan:employees-updated', handleUpdate);
    // Background cloud sync on page mount
    if (typeof employeeService.syncEmployeesFromRemote === 'function') {
      employeeService.syncEmployeesFromRemote().catch(() => {});
    }
    return () => window.removeEventListener('tibyan:employees-updated', handleUpdate);
  }, []);

  const currentEmployee = useMemo(() => {
    return (
      resolveEmployeeForIdentity(
        {
          employee_id: profile?.employee_id,
          email: profile?.email,
          full_name: profile?.full_name,
        },
        storedEmployees
      ) ||
      storedEmployees.find(
        (e) =>
          (profile?.employee_id && e.id === profile.employee_id) ||
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name.toLowerCase() === profile.full_name.toLowerCase())
      ) ||
      null
    );
  }, [storedEmployees, profile]);

  const completeness = useMemo(() => calculateCompleteness(currentEmployee), [currentEmployee]);

  const [metrics, setMetrics] = useState<EmployeeDashboardMetrics | null>(null);
  const [disciplinaryRecords, setDisciplinaryRecords] = useState<DisciplinaryRecord[]>([]);
  const [myKpi, setMyKpi] = useState<EmployeeKpiRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<Record<string, string>>({});
  const [isRealData, setIsRealData] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const displayScore = completeness.total > 0 ? completeness.percentage : (metrics?.profileCompletenessScore ?? 0);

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

    if (!profile?.employee_id) {
      setMetrics({
        profileCompletenessScore: 40,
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
        profile.employee_id,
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
  }, [profile?.employee_id, isDemoSession, targetEmployeeId, loadDisciplinaryData]);

  useEffect(() => {
    setLoading(true);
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

  if (loading) {
    return <DashboardSkeleton count={2} />;
  }

  if (errorMsg) {
    return <DashboardErrorState message={errorMsg} onRetry={loadData} />;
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
    {
      id: 'documents',
      path: '/documents',
      label: isAr ? 'الوثائق' : 'Dokumen',
      ariaLabel: isAr ? 'الوثائق' : 'Dokumen Kepegawaian',
      icon: FileText,
      badgeDot: false,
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

        {/* 2. White Band with 5 Secondary Square Quick-Access Tiles */}
        <section
          aria-label={isAr ? 'الخدمات المساندة' : 'Layanan Cepat Lainnya'}
          className="bg-[var(--nx-surface)] rounded-b-[32px] px-4 sm:px-5 pt-4 pb-5 border-b border-[var(--nx-hairline)] md:mt-4 md:rounded-[24px] md:border md:border-[var(--nx-hairline)]"
        >
          <div className="grid grid-cols-5 gap-2">
            {secondaryTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => navigate(tile.path)}
                  aria-label={tile.ariaLabel}
                  className="group flex flex-col items-center gap-2 min-w-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] rounded-2xl py-1"
                >
                  <span className="relative aspect-square w-full max-w-[56px] sm:max-w-[64px] rounded-[20px] bg-[var(--nx-field)] group-hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] flex items-center justify-center transition-[background-color,transform] duration-[160ms] ease-[var(--nx-ease)] group-active:scale-[0.97]">
                    <Icon className="w-5 h-5 stroke-[1.75]" />
                    {tile.badgeDot && (
                      <span
                        aria-hidden="true"
                        className="absolute top-2 end-2 w-2 h-2 rounded-full bg-[var(--nx-gold-2)]"
                      />
                    )}
                  </span>
                  <span className="text-[11px] sm:text-xs font-normal text-[var(--nx-text-2)] text-center leading-tight line-clamp-2 w-full">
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
            className="nx-highlight-card p-5 space-y-3.5 cursor-pointer transition-transform duration-[160ms] ease-[var(--nx-ease)] active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)]"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[var(--nx-surface)]/80 text-[var(--nx-gold-ink)] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 stroke-[1.75]" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-ink)] text-[var(--nx-on-ink)]">
                      {activeSpRecord.severity === 'sp_1' ? 'SP 1 Aktif' : 'SP 2 Aktif'}
                    </span>
                    <span className="text-xs font-semibold text-[var(--nx-gold-ink)]">
                      {isAr ? 'فترة التبييض التلقائية (6 أشهر)' : 'Masa Pemutihan Otomatis 6 Bulan'}
                    </span>
                  </div>
                  <h3 className="text-base font-medium text-[var(--nx-text)] leading-snug">
                    {activeSpRecord.title}
                  </h3>
                  <p className="text-xs text-[var(--nx-text-2)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[var(--nx-gold-ink)] shrink-0" />
                    <span>
                      {isAr
                        ? `المتبقي حتى التبييض: ${activeSpPemutihan.countdownTextAr} (${activeSpPemutihan.pemutihanDate})`
                        : `Sisa waktu hingga pemutihan: ${activeSpPemutihan.countdownTextId} (Tanggal: ${activeSpPemutihan.pemutihanDate})`}
                    </span>
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 self-start sm:self-center shrink-0 px-4 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-medium">
                <span>{isAr ? 'عرض التفاصيل' : 'Lihat Detail & Aturan'}</span>
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </span>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between items-center text-[11px] text-[var(--nx-text-2)] nx-tabular">
                <span>{isAr ? 'تاريخ الصدور' : 'Tanggal Terbit'}: {activeSpPemutihan.issueDate}</span>
                <span className="font-semibold text-[var(--nx-text)]">{activeSpPemutihan.progressPercent}% {isAr ? 'مكتمل' : 'Berjalan'}</span>
                <span>{isAr ? 'يوم التبييض' : 'Hari Pemutihan'}: {activeSpPemutihan.pemutihanDate}</span>
              </div>
              <div className="w-full bg-[var(--nx-surface)]/75 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-[var(--nx-gold-2)] h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, activeSpPemutihan.progressPercent))}%` }}
                />
              </div>
            </div>
          </div>
        ) : displayScore < 100 ? (
          <div className="nx-highlight-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0 space-y-2">
              <span className="text-xs font-medium text-[var(--nx-gold-ink)]">
                {isAr ? 'اكتمال بيانات الموظف' : 'Kelengkapan Data Pegawai'}
              </span>
              <h3 className="text-[22px] leading-[1.2] [font-weight:var(--nx-display-weight,300)] text-[var(--nx-text)]">
                {isAr ? 'أكمل ملفك الوظيفي الآن' : 'Lengkapi profil kepegawaian Anda'}
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] nx-tabular">
                <strong className="font-semibold text-[var(--nx-text)]">{displayScore}%</strong>{' '}
                {completeness.total > 0 && `(${completeness.filled} dari ${completeness.total} data profil terisi)`}
              </p>
              <div className="w-full max-w-sm bg-[var(--nx-surface)]/70 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-[var(--nx-brand)] h-1.5 rounded-full transition-all duration-500"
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
          <div className="nx-highlight-card p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--nx-surface)]/80 text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                <FileCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-[var(--nx-gold-ink)] block">
                  {isAr ? 'كشف راتب رسمي' : 'Slip Gaji Resmi Tersedia'}
                </span>
                <p className="text-base font-medium text-[var(--nx-text)] truncate nx-tabular">
                  {metrics.latestPaycheckNumber}
                </p>
                <p className="text-xs text-[var(--nx-text-2)]">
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
              className="text-xs font-medium text-[var(--nx-brand)] hover:underline underline-offset-4 cursor-pointer shrink-0"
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
                onClick={() => navigate('/announcements')}
                style={
                  slide.variant === 'slate'
                    ? { background: 'linear-gradient(165deg, #1E293B 0%, #0F172A 100%)' }
                    : undefined
                }
                className={`snap-start shrink-0 w-[78%] sm:w-[300px] min-h-[290px] rounded-[24px] overflow-hidden relative flex flex-col justify-end text-start text-white cursor-pointer active:scale-[0.985] transition-transform duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nx-focus)] ${
                  slide.variant === 'emerald' ? 'nx-hero !rounded-[24px]' : ''
                }`}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
                />
                <div className="relative z-10 p-5 space-y-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/15 text-white">
                    {slide.category}
                  </span>
                  <h3 className="text-[22px] leading-[1.2] [font-weight:var(--nx-display-weight,300)] text-white line-clamp-2">
                    {slide.title}
                  </h3>
                  <p className="text-[13px] leading-relaxed text-white/85 line-clamp-2">
                    {slide.summary}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* Pagination Dots Indicator */}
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
                    className={`nx-pagination-dot cursor-pointer ${
                      idx === activeSlide ? 'nx-pagination-dot-active' : ''
                    }`}
                  />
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
              className="group rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-[transform,border-color] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-10 h-10 rounded-full bg-[var(--nx-gold-wash)] text-[var(--nx-gold-ink)] flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4 stroke-[1.75]" />
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-text)] rtl:rotate-180" />
              </div>
              <div className="mt-4">
                <div className="text-lg font-medium nx-tabular text-[var(--nx-text)] truncate">
                  {metrics ? `${metrics.remainingLeaveBalance} Hari` : '0 Hari'}
                </div>
                <div className="text-xs text-[var(--nx-text-2)] mt-0.5">
                  {isAr ? 'رصيد الإجازة' : 'Sisa Cuti'}
                </div>
              </div>
            </button>

            {/* Slip Gaji */}
            <button
              type="button"
              onClick={() => navigate('/payroll')}
              aria-label={isAr ? 'قسيمة الراتب' : 'Slip Gaji Pegawai'}
              className="group rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-[transform,border-color] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-10 h-10 rounded-full bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
                  <Banknote className="w-4 h-4 stroke-[1.75]" />
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-text)] rtl:rotate-180" />
              </div>
              <div className="mt-4">
                <div className="text-lg font-medium text-[var(--nx-text)] truncate">
                  {metrics?.latestPaycheckPeriod || 'Belum Ada'}
                </div>
                <div className="text-xs text-[var(--nx-text-2)] mt-0.5">
                  {isAr ? 'آخر قسيمة راتب' : 'Slip Gaji'}
                </div>
              </div>
            </button>

            {/* Dokumen Valid */}
            <button
              type="button"
              onClick={() => navigate('/documents')}
              aria-label={isAr ? 'الوثائق' : 'Dokumen Kepegawaian'}
              className="group rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-[transform,border-color] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-10 h-10 rounded-full bg-[var(--nx-info-bg)] text-[var(--nx-info)] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 stroke-[1.75]" />
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-text)] rtl:rotate-180" />
              </div>
              <div className="mt-4">
                <div className="text-lg font-medium nx-tabular text-[var(--nx-text)] truncate">
                  {metrics ? `${metrics.verifiedDocumentsCount} Berkas` : '0 Berkas'}
                </div>
                <div className="text-xs text-[var(--nx-text-2)] mt-0.5">
                  {isAr ? 'الوثائق المعتمدة' : 'Dokumen Valid'}
                </div>
              </div>
            </button>

            {/* KPI Saya */}
            <button
              type="button"
              onClick={() => navigate('/kpi')}
              aria-label={isAr ? 'مؤشرات الأداء' : 'KPI Pegawai'}
              className="group rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 flex flex-col justify-between text-start cursor-pointer hover:border-[var(--nx-hairline-strong)] active:scale-[0.98] transition-[transform,border-color] duration-[160ms] ease-[var(--nx-ease)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]"
            >
              <div className="flex items-center justify-between w-full">
                <span className="w-10 h-10 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4 stroke-[1.75]" />
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--nx-text-3)] group-hover:text-[var(--nx-text)] rtl:rotate-180" />
              </div>
              <div className="mt-4">
                <div className="text-lg font-medium nx-tabular text-[var(--nx-brand)] truncate">
                  {myKpi ? `${myKpi.total_score}` : 'Target'}
                </div>
                <div className="text-xs text-[var(--nx-text-2)] mt-0.5">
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
