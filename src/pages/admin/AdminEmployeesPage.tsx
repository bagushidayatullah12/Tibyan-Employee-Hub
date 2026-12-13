import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Upload,
  Plus,
  RefreshCw,
  Eye,
  EyeOff,
  X,
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  Edit3,
  FileText,
  Printer,
  Download,
  MapPin,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoveHorizontal,
  Building2,
  CheckCircle2,
  User,
  Users,
  Award,
  GraduationCap,
  Target,
  ArrowLeftRight,
  Phone,
  CreditCard,
  Fingerprint,
  Settings2,
} from 'lucide-react';
import { RiGitMergeLine } from '@remixicon/react';
import { StaffMasterConfigModal } from '../../components/organization/StaffMasterConfigModal';
import { BulkImportModal } from '../../components/employees/BulkImportModal';
import { EmployeeFormModal, type EmployeeFormTab } from '../../components/employees/EmployeeFormModal';
import { ModalPortal } from '../../components/common';
import { TablePaginationFooter } from '../../components/common/TablePaginationFooter';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { isSuperAdmin, hasRole } from '../../modules/auth/scopeResolver';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import type { Employee, EmployeeImportRow } from '../../types/employee';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
  NativeSelect,
} from '../../components/ui';
import { showNativeAlert } from '../../stores/useNativeModalStore';

import {
  getStoredEmployees,
  saveStoredEmployees,
} from '../../modules/employees/initialEmployees';
import { employeeService } from '../../modules/employees/employeeService';
import { organizationService } from '../../modules/organization/organizationService';
import { cloudSyncService } from '../../services/cloudSyncService';
import { isSupabaseConfigured, isTestEnvironment } from '../../lib/supabase';
import {
  calculateCategoryCompleteness,
  calculateCompleteness,
} from '../../modules/employees/employeeCompleteness';
import { useStaffMasterConfig } from '../../hooks/useStaffMasterConfig';
import {
  applyHorizontalWheelScroll,
  useNonPassiveWheel,
} from '../../hooks/useTableSideScroll';

export function AdminEmployeesPage() {
  const { roles, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // STRICT ACCESS CONTROL:
  // Hanya Admin HR dan Super Admin yang memiliki kewenangan melihat data pegawai secara keseluruhan.
  const isSuper = isSuperAdmin(roles);
  const isHr =
    hasRole(roles, 'admin_hr', activeInstitution?.id) ||
    roles.some((r) => r.role_code === 'admin_hr');
  const isAuthorized = isSuper || isHr;

  // Master employees list initialized from excel database (135 records)
  const [employees, setEmployees] = useState<Employee[]>(() => getStoredEmployees());
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  // Skip redundant localStorage write on initial hydration of already-stored records
  const isInternalSaveRef = useRef(true);

  const refreshEmployeesState = useCallback((nextList?: Employee[]) => {
    const resolvedList = nextList || getStoredEmployees();
    isInternalSaveRef.current = true;
    setEmployees(resolvedList);
    setSelectedEmployee((prev) =>
      prev ? resolvedList.find((e) => e.id === prev.id) || prev : null
    );
  }, []);

  useEffect(() => {
    if (isInternalSaveRef.current) {
      isInternalSaveRef.current = false;
      return;
    }
    saveStoredEmployees(employees);
  }, [employees]);

  useEffect(() => {
    let cancelled = false;
    const syncFromOrgIfConfigured = (persistRemote = false) => {
      if (
        typeof organizationService?.hasConfiguredOrgStorage === 'function' &&
        (organizationService.hasConfiguredOrgStorage('ikhwan') ||
          organizationService.hasConfiguredOrgStorage('akhwat'))
      ) {
        organizationService.syncOrganizationToEmployees(undefined, {
          persistRemote: persistRemote && !isTestEnvironment() && isSupabaseConfigured(),
          overwriteHeadPosition: true,
        });
      }
    };

    const handleUpdate = () => {
      if (!cancelled) {
        refreshEmployeesState();
      }
    };
    const handleOrgUpdate = () => {
      if (!cancelled) {
        syncFromOrgIfConfigured(false);
        refreshEmployeesState();
      }
    };
    window.addEventListener('tibyan:employees-updated', handleUpdate);
    window.addEventListener('tibyan:cloud-sync', handleOrgUpdate);
    window.addEventListener('tibyan:org-divisions-updated', handleOrgUpdate);

    // Pull authoritative cloud org configs FIRST, then reconcile employees & org placement
    const runInitialCloudSync = async () => {
      try {
        if (
          !isTestEnvironment() &&
          isSupabaseConfigured() &&
          typeof cloudSyncService?.pullAllCloudConfigs === 'function'
        ) {
          await cloudSyncService.pullAllCloudConfigs(true);
          if (cancelled) return;
          syncFromOrgIfConfigured(true);
          refreshEmployeesState();
        }
      } catch {
        // non-blocking
      }

      if (cancelled) return;
      if (typeof employeeService.syncEmployeesFromRemote === 'function') {
        try {
          const res = await employeeService.syncEmployeesFromRemote();
          if (!cancelled && res?.success && res.updatedCount > 0) {
            syncFromOrgIfConfigured(true);
            refreshEmployeesState();
          }
        } catch {
          // non-blocking
        }
      }
    };

    const startReconciliation = () => {
      if (cancelled) return;
      syncFromOrgIfConfigured(true);
      refreshEmployeesState();
      void runInitialCloudSync();
    };

    let deferTimerId: number | null = null;
    if (isTestEnvironment() || typeof window === 'undefined') {
      startReconciliation();
    } else {
      // Defer heavy org/cloud reconciliation past the 240ms GPU route transition so navigation stays 60fps
      deferTimerId = window.setTimeout(startReconciliation, 200);
    }

    return () => {
      cancelled = true;
      if (deferTimerId !== null) {
        window.clearTimeout(deferTimerId);
      }
      window.removeEventListener('tibyan:employees-updated', handleUpdate);
      window.removeEventListener('tibyan:cloud-sync', handleOrgUpdate);
      window.removeEventListener('tibyan:org-divisions-updated', handleOrgUpdate);
    };
  }, [refreshEmployeesState]);

  const handleSyncSupabase = async () => {
    setIsSyncing(true);
    try {
      if (
        !isTestEnvironment() &&
        isSupabaseConfigured() &&
        typeof cloudSyncService?.pullAllCloudConfigs === 'function'
      ) {
        await cloudSyncService.pullAllCloudConfigs(true);
      }
      const res = await employeeService.syncEmployeesFromRemote({ force: true });
      if (
        typeof organizationService?.hasConfiguredOrgStorage === 'function' &&
        (organizationService.hasConfiguredOrgStorage('ikhwan') ||
          organizationService.hasConfiguredOrgStorage('akhwat'))
      ) {
        organizationService.syncOrganizationToEmployees(undefined, {
          persistRemote: !isTestEnvironment() && isSupabaseConfigured(),
          overwriteHeadPosition: true,
        });
      }
      if (res.success) {
        refreshEmployeesState();
        showNativeAlert(
          `Alhamdulillah, penyelarasan data pegawai berhasil!\n\nSebanyak ${res.remoteCount} data pegawai telah diperbarui.`,
          { title: 'Sinkronisasi Data Berhasil', type: 'success' }
        );
      } else {
        refreshEmployeesState();
        showNativeAlert(
          `Pemberitahuan sinkronisasi: ${res.error || 'Tidak ada data baru dari cloud.'}`,
          { title: 'Status Sinkronisasi', type: 'info' }
        );
      }
    } catch (err) {
      showNativeAlert(
        `Gagal sinkronisasi data dari cloud: ${err instanceof Error ? err.message : 'Kesalahan jaringan'}`,
        { title: 'Gagal Sinkronisasi', type: 'danger' }
      );
    } finally {
      setIsSyncing(false);
    }
  };

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const staffConfig = useStaffMasterConfig(
    branchFilter === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan',
    isAr ? 'ar' : 'id'
  );
  const [positionFilter, setPositionFilter] = useState('all');
  const [unitFilter, setUnitFilter] = useState('all');
  const [employmentStatusFilter, setEmploymentStatusFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [revealedNiks, setRevealedNiks] = useState<Record<string, boolean>>({});

  const activeFilterCount =
    (branchFilter !== 'all' ? 1 : 0) +
    (unitFilter !== 'all' ? 1 : 0) +
    (positionFilter !== 'all' ? 1 : 0) +
    (employmentStatusFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);
  const isWilayahActive = searchTerm.toLowerCase().includes('deli serdang');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Selected Employee Detail View (null = table view, Employee = rich detail view)
  const [activeTab, setActiveTab] = useState<'ringkasan' | EmployeeFormTab>('ringkasan');
  const [modalInitialTab, setModalInitialTab] = useState<EmployeeFormTab>('identitas');

  // Modals
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isStaffConfigModalOpen, setIsStaffConfigModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [isSuratModalOpen, setIsSuratModalOpen] = useState(false);

  const openEditEmployeeModal = (emp: Employee, tab: EmployeeFormTab = 'identitas') => {
    setEditingEmployee(emp);
    setModalInitialTab(tab);
    setIsCreateModalOpen(true);
  };

  // Reset pagination when filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, branchFilter, positionFilter, unitFilter, employmentStatusFilter, statusFilter, pageSize]);

  // Filtered employees list
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      // Only restrict non-HR/non-Super roles by home branch; Admin HR & Super Admin have cross-branch Yayasan access
      if (!isSuper && !isHr && activeInstitution?.id && emp.institution_id !== activeInstitution.id) {
        return false;
      }

      // Branch filter (all, ikhwan, akhwat)
      if (branchFilter !== 'all' && emp.institution_id !== branchFilter) {
        return false;
      }

      // Status filter (all, active, inactive)
      if (statusFilter === 'active' && !emp.active) return false;
      if (statusFilter === 'inactive' && emp.active) return false;

      // Unit filter from master config
      if (unitFilter !== 'all') {
        const uId = emp.primary_assignment?.unit?.id;
        const uName = (emp.primary_assignment?.unit?.name || '').toLowerCase();
        const target = unitFilter.toLowerCase();
        if (uId !== unitFilter && !uName.includes(target)) {
          return false;
        }
      }

      // Employment status filter from master config
      if (employmentStatusFilter !== 'all') {
        if (emp.employment_status !== employmentStatusFilter) {
          return false;
        }
      }

      // Position category or master position name filter
      if (positionFilter !== 'all') {
        const pos = (emp.primary_assignment?.position?.name || '').toLowerCase();
        const pers = (emp.personnel_status || '').toLowerCase();
        const target = positionFilter.toLowerCase();
        if (target === 'guru') {
          if (!pos.includes('guru') && !pos.includes('tahfizh') && !pos.includes('pengajar') && !pers.includes('guru')) {
            return false;
          }
        } else if (target === 'pimpinan') {
          if (!pos.includes('pimpinan') && !pos.includes('kepala') && !pos.includes('wakil')) {
            return false;
          }
        } else if (target === 'administrasi') {
          if (!pos.includes('administrasi') && !pos.includes('arsip') && !pos.includes('bendahara') && !pos.includes('tata usaha')) {
            return false;
          }
        } else if (target === 'sarpras') {
          if (!pos.includes('sarana') && !pos.includes('keamanan') && !pos.includes('sarpras') && !pos.includes('kebersihan')) {
            return false;
          }
        } else {
          // Direct match with master position name
          if (!pos.includes(target)) {
            return false;
          }
        }
      }

      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const formattedEmpName = formatEmployeeNameWithTitles(emp).toLowerCase();
        const nameMatch = emp.full_name.toLowerCase().includes(term) || formattedEmpName.includes(term);
        const codeMatch = emp.employee_code.toLowerCase().includes(term);
        const nikMatch = emp.nik ? emp.nik.includes(term) : false;
        const nipMatch = emp.nip ? emp.nip.toLowerCase().includes(term) : false;
        const placeMatch = emp.birth_place ? emp.birth_place.toLowerCase().includes(term) : false;
        const addressMatch = emp.address ? emp.address.toLowerCase().includes(term) : false;
        const posMatch = emp.primary_assignment?.position?.name
          ? emp.primary_assignment.position.name.toLowerCase().includes(term)
          : false;

        return (
          nameMatch ||
          codeMatch ||
          nikMatch ||
          nipMatch ||
          placeMatch ||
          addressMatch ||
          posMatch
        );
      }

      return true;
    });
  }, [employees, branchFilter, statusFilter, positionFilter, unitFilter, employmentStatusFilter, searchTerm]);

  // Paginated records
  const totalPages = Math.ceil(filteredEmployees.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);
  const paginatedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  // Mask NIK unless revealed
  const formatNik = (nik: string, id: string) => {
    if (revealedNiks[id]) return nik;
    if (nik.length < 8) return '••••••••••••';
    return nik.substring(0, 6) + '******' + nik.substring(nik.length - 4);
  };

  const toggleNikReveal = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRevealedNiks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // =========================================================================
  // SYNCHRONIZED TOP & BOTTOM HORIZONTAL TABLE SCROLL SLIDER (60FPS SMOOTH)
  // =========================================================================
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const scrollSyncLockRef = useRef<'table' | 'top' | 'slider' | 'anim' | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollAnimFrameRef = useRef<number | null>(null);
  const [scrollPercent, setScrollPercent] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [tableMetrics, setTableMetrics] = useState({ scrollWidth: 1250, clientWidth: 1000 });

  const stopScrollAnimation = useCallback(() => {
    if (scrollAnimFrameRef.current !== null) {
      cancelAnimationFrame(scrollAnimFrameRef.current);
      scrollAnimFrameRef.current = null;
    }
    if (scrollSyncLockRef.current === 'anim') {
      scrollSyncLockRef.current = null;
    }
  }, []);

  const syncScrollStateFromPosition = useCallback((currentScroll: number, maxScroll: number) => {
    const rawPercent = maxScroll > 0 ? (currentScroll / maxScroll) * 100 : 0;
    const clampedPercent = Math.min(100, Math.max(0, Number(rawPercent.toFixed(1))));
    setScrollPercent(clampedPercent);
    setCanScrollLeft(currentScroll > 2);
    setCanScrollRight(maxScroll > 2 && currentScroll < maxScroll - 2);
  }, []);

  const updateScrollMetrics = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    const scrollWidth = el.scrollWidth;
    const clientWidth = el.clientWidth;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const currentScroll = el.scrollLeft;

    setTableMetrics({ scrollWidth, clientWidth });
    syncScrollStateFromPosition(currentScroll, maxScroll);
  }, [syncScrollStateFromPosition]);

  useEffect(() => {
    updateScrollMetrics();
    const el = tableContainerRef.current;
    if (!el) return;

    const handleResize = () => {
      updateScrollMetrics();
    };

    window.addEventListener('resize', handleResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(el);

    return () => {
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
      stopScrollAnimation();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, [updateScrollMetrics, stopScrollAnimation, paginatedEmployees.length, currentPage]);

  const handleTableContainerScroll = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;

    // Ignore scroll events triggered by direct slider drag or smooth button animation
    if (scrollSyncLockRef.current === 'slider' || scrollSyncLockRef.current === 'anim') {
      return;
    }

    if (scrollSyncLockRef.current === 'top') {
      scrollSyncLockRef.current = null;
      return;
    }

    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const currentEl = tableContainerRef.current;
      if (!currentEl) return;
      const maxScroll = Math.max(0, currentEl.scrollWidth - currentEl.clientWidth);
      syncScrollStateFromPosition(currentEl.scrollLeft, maxScroll);

      if (topScrollRef.current && Math.abs(topScrollRef.current.scrollLeft - currentEl.scrollLeft) > 1) {
        scrollSyncLockRef.current = 'table';
        topScrollRef.current.scrollLeft = currentEl.scrollLeft;
      }
    });
  }, [syncScrollStateFromPosition]);

  const handleTopNativeScroll = useCallback(() => {
    const topEl = topScrollRef.current;
    const tableEl = tableContainerRef.current;
    if (!topEl || !tableEl) return;

    if (
      scrollSyncLockRef.current === 'table' ||
      scrollSyncLockRef.current === 'slider' ||
      scrollSyncLockRef.current === 'anim'
    ) {
      if (scrollSyncLockRef.current === 'table') {
        scrollSyncLockRef.current = null;
      }
      return;
    }

    if (Math.abs(tableEl.scrollLeft - topEl.scrollLeft) > 1) {
      scrollSyncLockRef.current = 'top';
      tableEl.scrollLeft = topEl.scrollLeft;
      const maxScroll = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
      syncScrollStateFromPosition(topEl.scrollLeft, maxScroll);
    }
  }, [syncScrollStateFromPosition]);

  const lockSliderSync = useCallback(() => {
    scrollSyncLockRef.current = 'slider';
  }, []);

  const scheduleUnlockSliderSync = useCallback(() => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      if (scrollSyncLockRef.current === 'slider') {
        scrollSyncLockRef.current = null;
      }
    });
  }, []);

  const handleSliderChange = useCallback(
    (val: number) => {
      const el = tableContainerRef.current;
      if (!el) return;
      stopScrollAnimation();

      const clampedVal = Math.min(100, Math.max(0, Number(val.toFixed(1))));
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetScroll = (clampedVal / 100) * maxScroll;

      lockSliderSync();
      el.scrollLeft = targetScroll;
      if (topScrollRef.current) {
        topScrollRef.current.scrollLeft = targetScroll;
      }

      setScrollPercent(clampedVal);
      setCanScrollLeft(targetScroll > 2);
      setCanScrollRight(maxScroll > 2 && targetScroll < maxScroll - 2);

      scheduleUnlockSliderSync();
    },
    [stopScrollAnimation, lockSliderSync, scheduleUnlockSliderSync]
  );

  const animateTableScrollTo = useCallback(
    (targetLeft: number, durationMs = 240) => {
      const el = tableContainerRef.current;
      if (!el) return;
      stopScrollAnimation();

      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const clampedTarget = Math.min(maxScroll, Math.max(0, targetLeft));
      const startLeft = el.scrollLeft;
      const delta = clampedTarget - startLeft;

      if (Math.abs(delta) < 1 || maxScroll === 0 || typeof requestAnimationFrame === 'undefined') {
        el.scrollLeft = clampedTarget;
        if (topScrollRef.current) topScrollRef.current.scrollLeft = clampedTarget;
        syncScrollStateFromPosition(clampedTarget, maxScroll);
        return;
      }

      const startTime = performance.now();
      scrollSyncLockRef.current = 'anim';

      const stepFrame = (now: number) => {
        const currentEl = tableContainerRef.current;
        if (!currentEl) {
          scrollSyncLockRef.current = null;
          scrollAnimFrameRef.current = null;
          return;
        }

        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Cubic ease-out for silky smooth deceleration
        const eased = 1 - Math.pow(1 - progress, 3);
        const nextLeft = startLeft + delta * eased;

        currentEl.scrollLeft = nextLeft;
        if (topScrollRef.current) {
          topScrollRef.current.scrollLeft = nextLeft;
        }
        syncScrollStateFromPosition(nextLeft, maxScroll);

        if (progress < 1) {
          scrollAnimFrameRef.current = requestAnimationFrame(stepFrame);
        } else {
          currentEl.scrollLeft = clampedTarget;
          if (topScrollRef.current) {
            topScrollRef.current.scrollLeft = clampedTarget;
          }
          syncScrollStateFromPosition(clampedTarget, maxScroll);
          scrollSyncLockRef.current = null;
          scrollAnimFrameRef.current = null;
        }
      };

      scrollAnimFrameRef.current = requestAnimationFrame(stepFrame);
    },
    [stopScrollAnimation, syncScrollStateFromPosition]
  );

  const handleScrollLeft = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    animateTableScrollTo(el.scrollLeft - 300, 220);
  }, [animateTableScrollTo]);

  const handleScrollRight = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    animateTableScrollTo(el.scrollLeft + 300, 220);
  }, [animateTableScrollTo]);

  const handleScrollToStart = useCallback(() => {
    animateTableScrollTo(0, 280);
  }, [animateTableScrollTo]);

  const handleScrollToEnd = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    animateTableScrollTo(el.scrollWidth, 280);
  }, [animateTableScrollTo]);

  const handleSliderBarWheel = useCallback(
    (e: WheelEvent) => {
      applyHorizontalWheelScroll({
        event: e,
        container: tableContainerRef.current,
        secondaryContainer: topScrollRef.current,
        stopScrollAnimation,
        lockSliderSync,
        scheduleUnlockSliderSync,
        syncScrollStateFromPosition,
      });
    },
    [stopScrollAnimation, lockSliderSync, scheduleUnlockSliderSync, syncScrollStateFromPosition]
  );

  // Separate non-passive wheel refs keep top and bottom slider bars independent.
  const topSliderWheelRef = useNonPassiveWheel<HTMLDivElement>(handleSliderBarWheel);
  const bottomSliderWheelRef = useNonPassiveWheel<HTMLDivElement>(handleSliderBarWheel);

  const renderTableSlider = (position: 'top' | 'bottom') => {
    const displayPercent = Math.round(scrollPercent);
    return (
      <div
        ref={position === 'top' ? topSliderWheelRef : bottomSliderWheelRef}
        data-testid={`employee-table-slider-bar-${position}`}
        className={`px-3 sm:px-4 py-2.5 bg-[var(--nx-field)] border-[var(--nx-hairline)] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-xs select-none ${
          position === 'top' ? 'border-b rounded-t-[22px]' : 'border-t'
        }`}
      >
        {/* Label & Status Pill */}
        <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-1.5 font-bold text-[var(--nx-ink)]">
            <MoveHorizontal className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
            <span className="text-[11px] uppercase tracking-wider font-bold text-[var(--nx-ink)]">
              {position === 'top' ? 'Side-Scroll Atas' : 'Side-Scroll Bawah'}:
            </span>
          </div>

          <span className="text-[11px] font-medium font-mono text-[var(--nx-ink)] transition-colors nx-tabular">
            {displayPercent <= 2 ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>Sisi Kiri (Awal: No & Nama)</span>
              </span>
            ) : displayPercent >= 98 ? (
              <span className="inline-flex items-center gap-1">
                <Target className="w-3 h-3 shrink-0" />
                <span>Ujung Kanan (Status & Aksi Terlihat)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                <span>Tergeser {displayPercent}%</span>
              </span>
            )}
          </span>
        </div>

        {/* Controls: Prev, Range Slider, Next, Jump to End */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-1 max-w-lg min-w-0 w-full sm:w-auto">
          {/* Jump to start */}
          <button
            type="button"
            onClick={handleScrollToStart}
            disabled={!canScrollLeft}
            className="p-1.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer transition-colors"
            title="Geser ke Awal (Paling Kiri)"
            aria-label="Geser ke Awal"
          >
            <ChevronsLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>

          {/* Step left */}
          <button
            type="button"
            onClick={handleScrollLeft}
            disabled={!canScrollLeft}
            className="px-2.5 py-1 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer flex items-center gap-1 text-[11px] font-bold transition-colors"
            title="Geser Kiri (-300px)"
            aria-label="Geser Kiri"
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span className="hidden sm:inline">Kiri</span>
          </button>

          {/* Range Slider Track (1:1 Instant Sub-Pixel Tracking) */}
          <div className="flex-1 flex items-center gap-2 px-1.5 py-1">
            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={scrollPercent}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, #064e3b 0%, #064e3b ${scrollPercent}%, rgba(148, 163, 184, 0.35) ${scrollPercent}%, rgba(148, 163, 184, 0.35) 100%)`,
              }}
              className="employee-table-range-slider w-full rounded-full"
              title={`Geser kolom tabel: ${displayPercent}%`}
              aria-label={`Slider posisi kolom tabel ${position}`}
            />
          </div>

          {/* Step right */}
          <button
            type="button"
            onClick={handleScrollRight}
            disabled={!canScrollRight}
            className="px-2.5 py-1 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--nx-ink)] cursor-pointer flex items-center gap-1 text-[11px] font-bold transition-colors"
            title="Geser Kanan (+300px)"
            aria-label="Geser Kanan"
          >
            <span className="hidden sm:inline">Kanan</span>
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>

          {/* Jump to end (Status & Aksi) */}
          <button
            type="button"
            onClick={handleScrollToEnd}
            disabled={!canScrollRight}
            className="px-3 py-1 rounded-xl text-[11px] font-bold bg-[#064e3b] hover:bg-[#065f46] text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            title="Geser ke Ujung Kanan (Lihat Status & Aksi)"
            aria-label="Geser ke Ujung Kanan"
          >
            <span>Ujung Kanan</span>
            <ChevronsRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>
      </div>
    );
  };

  // Handle employee creation / edit save
  const handleSaveEmployeeSuccess = (emp: Employee) => {
    setEmployees((prev) => {
      const idx = prev.findIndex((e) => e.id === emp.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = emp;
        return copy;
      }
      return [emp, ...prev];
    });

    if (selectedEmployee && selectedEmployee.id === emp.id) {
      setSelectedEmployee(emp);
    }

    setIsCreateModalOpen(false);
    setEditingEmployee(null);

    showNativeAlert(
      `Data pegawai ${formatEmployeeNameWithTitles(emp)} (${emp.employee_code}) berhasil disimpan ke database!`,
      {
        title: 'Data Tersimpan',
        type: 'success',
      }
    );
  };

  // Toggle employee active / nonactive
  const handleToggleEmployeeStatus = (emp: Employee) => {
    const newStatus = !emp.active;
    const updated: Employee = {
      ...emp,
      active: newStatus,
      updated_at: new Date().toISOString(),
    };

    setEmployees((prev) => prev.map((e) => (e.id === emp.id ? updated : e)));
    setSelectedEmployee(updated);

    showNativeAlert(
      `Status pegawai ${formatEmployeeNameWithTitles(emp)} berhasil diubah menjadi ${newStatus ? 'Aktif' : 'Nonaktif'}.`,
      {
        title: 'Status Diperbarui',
        type: 'success',
      }
    );
  };

  // Deduplication check
  const handleDeduplicate = () => {
    const seenNiks = new Set<string>();
    const seenCodes = new Set<string>();
    let fixedCount = 0;

    const cleaned = employees.map((emp, idx) => {
      let changed = false;
      let newNik = emp.nik;
      let newCode = emp.employee_code;

      if (newNik) {
        if (seenNiks.has(newNik)) {
          newNik = `${newNik.slice(0, 12)}${String(idx + 1).padStart(4, '0')}`;
          changed = true;
        }
        seenNiks.add(newNik);
      }

      if (seenCodes.has(newCode.toLowerCase())) {
        newCode = `${newCode}-${idx + 1}`;
        changed = true;
      }
      seenCodes.add(newCode.toLowerCase());

      if (changed) {
        fixedCount++;
        return { ...emp, nik: newNik, employee_code: newCode };
      }
      return emp;
    });

    if (fixedCount > 0) {
      setEmployees(cleaned);
      showNativeAlert(
        `Berhasil memindai dan memperbaiki ${fixedCount} data NIK/Kode yang tumpang tindih. Semua 135 pegawai kini unik dan bersih!`,
        { title: 'Perbaikan Duplikat Selesai', type: 'success' }
      );
    } else {
      showNativeAlert(
        `Semua ${employees.length} data pegawai telah diverifikasi: 100% unik, bersih, dan bebas duplikasi!`,
        { title: 'Verifikasi Bersih', type: 'success' }
      );
    }
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSearchTerm('');
    setBranchFilter('all');
    setPositionFilter('all');
    setUnitFilter('all');
    setEmploymentStatusFilter('all');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  const handleImportSuccess = (count: number, importedRows?: EmployeeImportRow[]) => {
    showNativeAlert(
      `Berhasil mengimpor dan memverifikasi ${count} data pegawai resmi Ponpes At Tibyan ke dalam direktori!`,
      {
        title: 'Impor & Sinkronisasi Sukses',
        type: 'success',
      }
    );

    if (importedRows && importedRows.length > 0) {
      const mappedEmployees: Employee[] = importedRows.map((row, idx) => ({
        id: `emp-imp-${Date.now()}-${idx}`,
        institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
        employee_code: row.employee_code,
        nik: row.nik,
        nip: row.nip || null,
        full_name: row.full_name,
        gender: row.gender,
        birth_place: row.birth_place || 'Deli Serdang',
        birth_date: row.birth_date || '1990-01-01',
        marital_status: row.marital_status || 'married',
        religion: 'Islam',
        phone: row.phone || '08',
        email: row.email || `${row.employee_code.toLowerCase().replace(/[^a-z0-9]/g, '.')}@tibyan.sch.id`,
        address: row.address || 'Komplek Ponpes At Tibyan, Jl. Pesantren No. 01',
        employment_status: row.employment_status || 'permanent',
        joined_date: row.joined_date || '2020-01-01',
        device_user_id: row.device_user_id || String(idx + 1),
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        primary_assignment: (row.division_name || row.unit_name || row.position_name)
          ? {
              id: `asg-imp-${Date.now()}-${idx}`,
              employee_id: `emp-imp-${Date.now()}-${idx}`,
              institution_id: activeInstitution?.id || '11111111-1111-1111-1111-111111111111',
              unit_id: `u-${idx}`,
              position_id: `p-${idx}`,
              is_primary: true,
              effective_from: row.joined_date || '2020-01-01',
              created_at: new Date().toISOString(),
              division: row.division_name ? { id: `div-${idx}`, name: row.division_name } : undefined,
              unit: row.unit_name ? { id: `unit-${idx}`, name: row.unit_name } : undefined,
              position: row.position_name ? { id: `pos-${idx}`, name: row.position_name, code: 'STAFF' } : undefined,
            }
          : undefined,
      }));

      setEmployees((prev) => {
        const existingCodes = new Set(prev.map((e) => e.employee_code.toLowerCase()));
        const newOnes = mappedEmployees.filter((e) => !existingCodes.has(e.employee_code.toLowerCase()));
        return [...newOnes, ...prev];
      });
    }
  };

  // STRICT ACCESS BARRIER:
  // Jika pengguna bukan Super Admin dan bukan Admin HR, tolak akses ke data pegawai secara keseluruhan
  if (!isAuthorized) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-6" data-testid="scope-guard-denied">
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[24px] p-8 max-w-md w-full text-center space-y-4">
          <ShieldAlert className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--nx-ink)]">
              Akses Dibatasi
            </h2>
            <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
              Role akun Anda tidak memiliki kewenangan untuk mengakses Data Master Pegawai. Hanya Admin HR dan Super Admin yang berhak melihat data pegawai secara keseluruhan.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: DEDICATED EMPLOYEE DETAIL VIEW (MATCHING ATTACHED IMAGE 2)
  // =========================================================================
  if (selectedEmployee) {
    const completeness = calculateCompleteness(selectedEmployee);
    const categoryStats = calculateCategoryCompleteness(selectedEmployee);
    const isFemale = selectedEmployee.gender === 'P';
    const eduText = selectedEmployee.education || selectedEmployee.education_history || '';
    const highestEdu =
      selectedEmployee.education_records?.find((r) => r.is_highest) ||
      selectedEmployee.education_records?.[0];
    const detectedEduLevel =
      highestEdu?.level ||
      (eduText
        ? eduText.includes('S3')
          ? 'S3'
          : eduText.includes('S2')
          ? 'S2'
          : eduText.includes('D3')
          ? 'D3'
          : eduText.includes('D4')
          ? 'D4'
          : eduText.includes("Ma'had") || eduText.includes('Mahad')
          ? "Ma'had Aly"
          : eduText.includes('Pesantren') || eduText.includes('Pondok')
          ? 'Pondok Pesantren'
          : eduText.includes('SMA') || eduText.includes('MA') || eduText.includes('SMK')
          ? 'SMA/MA/SMK'
          : eduText.includes('SMP') || eduText.includes('MTs')
          ? 'SMP/MTs'
          : eduText.includes('SD') || eduText.includes('MI')
          ? 'SD/MI'
          : 'S1'
        : '-');
    const employmentStatusLabel = staffConfig.getEmploymentStatusLabel(
      selectedEmployee.employment_status,
      isAr ? 'ar' : 'id'
    );
    const maritalStatusLabel =
      selectedEmployee.marital_status === 'married'
        ? 'Menikah'
        : selectedEmployee.marital_status === 'widowed'
        ? 'Duda / Janda'
        : 'Belum Menikah';
    const displayFullNameWithTitles = formatEmployeeNameWithTitles(selectedEmployee);

    return (
      <div className="space-y-6 animate-fade-in pb-12">
        {/* Top Navigation & Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            onClick={() => setSelectedEmployee(null)}
            className="flex items-center gap-2 text-xs font-bold text-[var(--nx-ink)] hover:border-[var(--nx-ink)] transition-colors cursor-pointer bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-4 py-2.5 rounded-[14px] self-start"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--nx-ink)] rtl:rotate-180" />
            <span>{isAr ? '← العودة إلى قائمة الموظفين' : '← Kembali ke Daftar Pegawai'}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* Ubah Status */}
            <button
              onClick={() => handleToggleEmployeeStatus(selectedEmployee)}
              className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-ink)] rounded-[14px] text-xs font-semibold px-3.5 py-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
              <span>{isAr ? 'تغيير الحالة' : 'Ubah Status'}</span>
            </button>

            {/* Edit Formulir */}
            <button
              onClick={() =>
                openEditEmployeeModal(
                  selectedEmployee,
                  activeTab === 'ringkasan' ? 'identitas' : activeTab
                )
              }
              className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-ink)] rounded-[14px] text-xs font-semibold px-3.5 py-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
              <span>{isAr ? 'تعديل البيانات' : 'Edit Formulir'}</span>
            </button>

            {/* Buat Surat */}
            <button
              onClick={() => setIsSuratModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-[14px] text-xs font-semibold bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
              <span>{isAr ? 'إنشاء خطاب' : 'Buat Surat'}</span>
            </button>

            {/* Ekspor PDF Resmi */}
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير PDF' : 'Ekspor PDF Resmi'}</span>
            </button>

            {/* Cetak */}
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-[14px] text-xs font-semibold bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
              <span>{isAr ? 'طباعة' : 'Cetak'}</span>
            </button>
          </div>
        </div>

        {/* Institution Kop Surat Card */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 rounded-[24px] space-y-4 border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-start">
            <div className="w-16 h-16 rounded-2xl bg-[var(--nx-ink)] text-[var(--nx-on-ink)] flex items-center justify-center font-bold text-xl tracking-tight shrink-0">
              AT
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-wide text-[var(--nx-ink)] uppercase">
                YAYASAN PONDOK PESANTREN AT-TIBYAN
              </h2>
              <p className="text-xs font-bold text-[var(--nx-ink)] uppercase tracking-wider">
                MADRASAH TSANAWIYAH & MADRASAH ALIYAH — HR HUB
              </p>
              <p className="text-[11px] text-[var(--nx-ink)] mt-1">
                Jl. Pesantren No. 01, Kompleks Ponpes At-Tibyan, Deli Serdang, Sumatera Utara • Telp: (021) 8790-XXXX / 0812-XXXX-XXXX
              </p>
              <p className="text-[10px] text-[var(--nx-ink)] font-mono mt-0.5">
                NSM MTs: 121232010001 | NSM MA: 131232010002 | NPSN: 20270001
              </p>
            </div>
          </div>
          <div className="h-[2px] bg-[var(--nx-ink)] rounded-full w-full" />
        </div>

        {/* Profile Header Card */}
        <div className="bg-[var(--nx-surface)] p-5 sm:p-6 rounded-[24px] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
            {/* Pas Foto Frame */}
            <div className="w-28 h-36 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex flex-col items-center justify-center text-[var(--nx-ink)] p-2 shrink-0">
              <User className="w-12 h-12 stroke-[1.25] text-[var(--nx-ink)]" />
              <span className="text-[11px] font-bold uppercase tracking-wider mt-2 text-[var(--nx-ink)]">
                PAS FOTO
              </span>
            </div>

            {/* Profile Info */}
            <div className="flex-1 text-center sm:text-start space-y-2 min-w-0">
              <h1 className="nx-display-title text-[var(--nx-ink)]">
                {displayFullNameWithTitles}
              </h1>

              {/* Identification details */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs font-mono text-[var(--nx-ink)]">
                <span>
                  <strong className="text-[var(--nx-ink)]">NIP:</strong>{' '}
                  {selectedEmployee.nip || '-'}
                </span>
                <span>
                  <strong className="text-[var(--nx-ink)]">KODE:</strong>{' '}
                  {selectedEmployee.employee_code}
                </span>
                <span>
                  <strong className="text-[var(--nx-ink)]">NIK:</strong>{' '}
                  {selectedEmployee.nik}
                </span>
              </div>

              {/* Status and Unit Badges */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1">
                {selectedEmployee.primary_assignment?.unit?.name || selectedEmployee.primary_assignment?.position?.name ? (
                  <span className="text-xs font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.primary_assignment?.unit?.name && selectedEmployee.primary_assignment?.position?.name
                      ? `${selectedEmployee.primary_assignment.unit.name} — ${selectedEmployee.primary_assignment.position.name}`
                      : selectedEmployee.primary_assignment?.unit?.name || selectedEmployee.primary_assignment?.position?.name}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[var(--nx-ink)]">
                    Belum Ada Unit & Jabatan
                  </span>
                )}

                <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                  • {isFemale ? 'Putri (Akhwat)' : 'Putra (Ikhwan)'}
                </span>

                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-ink)]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      selectedEmployee.active ? 'bg-[var(--nx-ink)]' : 'border border-[var(--nx-ink)] bg-transparent'
                    }`}
                  />
                  <span>Status: {selectedEmployee.active ? 'Aktif' : 'Nonaktif'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs (100% Sesuai dengan Tab Modal Edit Data Pegawai) */}
        <div
          role="tablist"
          aria-label="Kategori Data Pegawai"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] w-full sm:w-fit max-w-full"
        >
          {[
            { id: 'ringkasan', label: 'Ringkasan', icon: Building2 },
            { id: 'identitas', label: '1. Identitas Pokok', icon: User },
            { id: 'kepegawaian', label: '2. Kepegawaian & SK', icon: Award },
            { id: 'kontak', label: '3. Kontak & Domisili', icon: Phone },
            { id: 'keluarga_bank', label: '4. Keluarga & Bank', icon: Users },
            { id: 'pendidikan', label: '5. Riwayat Pendidikan', icon: GraduationCap },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`min-h-[36px] min-w-0 w-full sm:w-auto flex items-center justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 rounded-[14px] text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 0: Ringkasan */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-6">
            {/* 4 Metric Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              {/* Status */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 rounded-[20px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)] tracking-wider">
                  STATUS PEGAWAI
                </span>
                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        selectedEmployee.active ? 'bg-[var(--nx-ink)]' : 'border border-[var(--nx-ink)] bg-transparent'
                      }`}
                    />
                    <span>{selectedEmployee.active ? 'Aktif' : 'Nonaktif'}</span>
                  </span>
                  <button
                    onClick={() => handleToggleEmployeeStatus(selectedEmployee)}
                    className="text-xs text-[var(--nx-ink)] font-bold hover:underline cursor-pointer"
                  >
                    Ubah
                  </button>
                </div>
              </div>

              {/* Jabatan & Unit */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 rounded-[20px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)] tracking-wider">
                  JABATAN & UNIT
                </span>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--nx-ink)] truncate pt-1">
                  <GraduationCap className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                  <span className={selectedEmployee.primary_assignment?.position?.name ? '' : 'text-[var(--nx-ink)] font-normal'}>
                    {selectedEmployee.primary_assignment?.position?.name || 'Belum Dikonfigurasi'}
                  </span>
                </div>
              </div>

              {/* Kualitas Data */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 rounded-[20px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)] tracking-wider">
                  KUALITAS DATA
                </span>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--nx-ink)] pt-1">
                  <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Valid (Terverifikasi)</span>
                </div>
              </div>

              {/* Kelengkapan Profil */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 rounded-[20px] space-y-1 text-[var(--nx-ink)]">
                <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)] tracking-wider">
                  KELENGKAPAN PROFIL
                </span>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-lg font-bold text-[var(--nx-ink)] nx-tabular">
                    {completeness.percentage}%
                  </span>
                  <span className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                    {completeness.filled}/{completeness.total} field
                  </span>
                </div>
              </div>
            </div>

            {/* Indikator Kelengkapan per Kategori (Sesuai 5 Tab Modal Edit Data Pegawai) */}
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)]" />
                    <span>INDIKATOR KELENGKAPAN PER KATEGORI</span>
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                    Klik kategori untuk melihat atau melengkapi data sesuai kolom formulir pegawai
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {categoryStats.map((cat) => (
                  <button
                    key={cat.tab}
                    onClick={() => setActiveTab(cat.tab)}
                    className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl text-start space-y-2 hover:border-[var(--nx-ink)] transition-colors cursor-pointer group text-[var(--nx-ink)]"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--nx-ink)]">
                      <span>{cat.title}</span>
                      <span className="text-[var(--nx-ink)] font-mono nx-tabular">
                        {cat.pct}%
                      </span>
                    </div>
                    <div className="w-full bg-[var(--nx-hairline)] h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-[var(--nx-ink)] h-full rounded-full transition-all duration-500"
                        style={{ width: `${cat.pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--nx-ink)]">
                      <span>{cat.count}</span>
                      <span className="text-[var(--nx-ink)] inline-block group-hover:translate-x-0.5 rtl:rotate-180 transition-transform">→</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Key Data 2-Column Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left: Data Identitas Kunci */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 rounded-[24px] space-y-3 text-[var(--nx-ink)]">
                <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2 border-b border-[var(--nx-hairline)] pb-2.5">
                  <User className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Data Identitas Kunci</span>
                </h3>

                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">NIP / NIPTY</span>
                    <span className="font-mono font-bold text-[var(--nx-ink)]">
                      {selectedEmployee.nip || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Nomor Induk Kependudukan (NIK)</span>
                    <span className="font-mono font-bold text-[var(--nx-ink)]">
                      {selectedEmployee.nik || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Jenis Kelamin</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {selectedEmployee.gender === 'P'
                        ? 'Perempuan (Akhwat / Putri)'
                        : 'Laki-laki (Ikhwan / Putra)'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Tempat, Tanggal Lahir</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {selectedEmployee.birth_place || '-'}, {selectedEmployee.birth_date || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Agama & Golongan Darah</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {selectedEmployee.religion || 'Islam'} (Golongan Darah:{' '}
                      {selectedEmployee.blood_type || '-'})
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Riwayat Pendidikan</span>
                    <span className="font-bold text-[var(--nx-ink)] text-end max-w-[220px]">
                      {eduText || 'Belum Tercatat'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Status Pernikahan</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {maritalStatusLabel}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-[var(--nx-ink)]">Masa Kerja</span>
                    <span className="font-semibold text-[var(--nx-ink)]">
                      {selectedEmployee.tenure_text || 'Aktif Sejak ' + selectedEmployee.joined_date}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Domisili & Kontak Utama */}
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 sm:p-6 rounded-[24px] space-y-3 text-[var(--nx-ink)]">
                <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2 border-b border-[var(--nx-hairline)] pb-2.5">
                  <MapPin className="w-4 h-4 text-[var(--nx-ink)]" />
                  <span>Domisili, Kontak & Rekening Utama</span>
                </h3>

                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Nomor WhatsApp / Handphone</span>
                    <span className="font-mono font-bold text-[var(--nx-ink)]">
                      {selectedEmployee.phone ? (
                        <a
                          href={`https://wa.me/${selectedEmployee.phone.replace(/[^0-9]/g, '').replace(/^0/, '62')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                          <span>{selectedEmployee.phone}</span>
                        </a>
                      ) : (
                        <span className="text-[var(--nx-ink)] italic">Belum diisi</span>
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Alamat Email Resmi / Internal</span>
                    <span className="font-mono text-[var(--nx-ink)]">
                      {selectedEmployee.email || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Alamat Domisili Lengkap Saat Ini</span>
                    <span className="font-semibold text-[var(--nx-ink)] text-end max-w-[220px]">
                      {selectedEmployee.address || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Kontak Darurat</span>
                    <span className="font-semibold text-[var(--nx-ink)] text-end">
                      {selectedEmployee.emergency_contact?.name
                        ? `${selectedEmployee.emergency_contact.name} (${selectedEmployee.emergency_contact.phone || '-'})`
                        : 'Belum diisi'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--nx-hairline)]">
                    <span className="text-[var(--nx-ink)]">Rekening Bank Penggajian</span>
                    <span className="font-mono font-semibold text-[var(--nx-ink)] text-end">
                      {selectedEmployee.bank_account?.account_number
                        ? `${selectedEmployee.bank_account.bank_name || 'Bank'} • ${selectedEmployee.bank_account.account_number}`
                        : 'Belum diisi'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-[var(--nx-ink)]">Nomor SK Pengangkatan</span>
                    <span className="font-mono font-semibold text-[var(--nx-ink)] text-end">
                      {selectedEmployee.sk_number || 'Belum diisi'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1: 1. Identitas Pokok (Sesuai Tab 1 Modal Edit Data Pegawai) */}
        {activeTab === 'identitas' && (
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>1. Identitas Pokok Pegawai</span>
              </h3>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployee, 'identitas')}
                className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Identitas Pokok</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Gelar Depan</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.title_prefix || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Nama Lengkap (Sesuai KTP / Ijazah)
                </span>
                <div className="font-bold text-[var(--nx-ink)] text-sm">
                  {selectedEmployee.full_name}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Gelar Belakang</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.title_suffix || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">NIK (16 Digit)</span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.nik || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">NIP / NIPTY</span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.nip || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Kode Pegawai</span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.employee_code || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Jenis Kelamin</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.gender === 'P'
                    ? 'Perempuan (Akhwat / Putri)'
                    : 'Laki-laki (Ikhwan / Putra)'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Status Pernikahan</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {maritalStatusLabel}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Golongan Darah</span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.blood_type ? `Golongan ${selectedEmployee.blood_type}` : 'Belum Tercatat'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Tempat Lahir</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.birth_place || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Tanggal Lahir</span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.birth_date || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Agama</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.religion || 'Islam'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: 2. Kepegawaian & SK (Sesuai Tab 2 Modal Edit Data Pegawai) */}
        {activeTab === 'kepegawaian' && (
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>2. Kepegawaian & SK Pengangkatan</span>
              </h3>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployee, 'kepegawaian')}
                className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Kepegawaian & SK</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Divisi Induk</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.primary_assignment?.division?.name || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">Unit Kerja</span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.primary_assignment?.unit?.name || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Jabatan Utama (Jabatan 1)
                </span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.primary_assignment?.position?.name || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Status Personel (Excel)
                </span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {staffConfig.getPersonnelStatusLabel(selectedEmployee.personnel_status)}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Status Kepegawaian
                </span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {employmentStatusLabel}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold flex items-center gap-1">
                  <Fingerprint className="w-3 h-3 text-[var(--nx-ink)]" />
                  <span>PIN Fingerprint Solution P208</span>
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.device_user_id
                    ? `PIN: ${selectedEmployee.device_user_id}`
                    : 'Belum Terpetakan'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Tanggal Mulai Kerja
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.joined_date || '-'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Lama Kerja / Masa Kerja
                </span>
                <div className="font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.tenure_text || 'Aktif'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Tanggal SK Pengangkatan
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.sk_date || 'Belum Diisi'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-3.5 rounded-2xl space-y-1 sm:col-span-2 lg:col-span-3">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Nomor SK Pengangkatan Pegawai Terbaru
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)]">
                  {selectedEmployee.sk_number || 'Belum Diisi'}
                </div>
              </div>
            </div>

            <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 rounded-2xl space-y-2">
              <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                Tugas Tambahan / Jabatan Sekunder (Jabatan 2, 3, 4)
              </span>
              {selectedEmployee.secondary_positions && selectedEmployee.secondary_positions.length > 0 ? (
                <ul className="list-disc list-inside space-y-1 text-xs text-[var(--nx-ink)] font-semibold">
                  {selectedEmployee.secondary_positions.map((pos, i) => (
                    <li key={i}>{pos}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-[var(--nx-ink)] italic">
                  Tidak ada tugas tambahan / jabatan sekunder tercatat
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: 3. Kontak & Domisili (Sesuai Tab 3 Modal Edit Data Pegawai) */}
        {activeTab === 'kontak' && (
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                <Phone className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>3. Kontak & Domisili</span>
              </h3>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployee, 'kontak')}
                className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Kontak & Domisili</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Nomor WhatsApp / Handphone
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)] text-sm">
                  {selectedEmployee.phone || 'Belum Diisi'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 rounded-2xl space-y-1">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Alamat Email Resmi / Internal
                </span>
                <div className="font-mono font-bold text-[var(--nx-ink)] text-sm">
                  {selectedEmployee.email || 'Belum Diisi'}
                </div>
              </div>
              <div className="bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 rounded-2xl space-y-1 sm:col-span-2">
                <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold">
                  Alamat Domisili Lengkap Saat Ini
                </span>
                <div className="font-bold text-[var(--nx-ink)] text-sm">
                  {selectedEmployee.address || 'Belum Diisi'}
                </div>
              </div>
            </div>

            {/* Kontak Darurat (Emergency Contact) */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
              <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                <Phone className="w-3.5 h-3.5" />
                <span>Kontak Darurat (Emergency Contact)</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Nama Kontak Darurat
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.emergency_contact?.name || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Hubungan Keluarga
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.emergency_contact?.relationship || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    No. Telepon Darurat
                  </span>
                  <span className="font-mono font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.emergency_contact?.phone || 'Belum Diisi'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: 4. Keluarga & Bank (Sesuai Tab 4 Modal Edit Data Pegawai) */}
        {activeTab === 'keluarga_bank' && (
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>4. Keluarga & Bank</span>
              </h3>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployee, 'keluarga_bank')}
                className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Keluarga & Bank</span>
              </button>
            </div>

            {/* Susunan Anggota Keluarga */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
              <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                <Users className="w-3.5 h-3.5" />
                <span>Susunan Anggota Keluarga</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Status Pernikahan
                  </span>
                  <span className="font-bold text-[var(--nx-ink)] text-sm">
                    {maritalStatusLabel}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Nama Pasangan (Suami / Istri)
                  </span>
                  <span className="font-bold text-[var(--nx-ink)] text-sm">
                    {selectedEmployee.family_members?.spouse || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Jml. Tanggungan Anak
                  </span>
                  <span className="font-bold text-[var(--nx-ink)] text-sm">
                    {selectedEmployee.family_members?.children_count !== undefined
                      ? `${selectedEmployee.family_members.children_count} Anak`
                      : '0 Anak'}
                  </span>
                </div>
              </div>
            </div>

            {/* Rekening Bank Penggajian (Payroll) */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2">
              <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                <CreditCard className="w-3.5 h-3.5" />
                <span>Rekening Bank Penggajian (Payroll)</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Nama Bank
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.bank_account?.bank_name || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Nomor Rekening
                  </span>
                  <span className="font-mono font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.bank_account?.account_number || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Atas Nama Rekening
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {selectedEmployee.bank_account?.account_holder || 'Belum Diisi'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 5: 5. Riwayat Pendidikan (Sesuai Tab 5 Modal Edit Data Pegawai) */}
        {activeTab === 'pendidikan' && (
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-6 rounded-[24px] space-y-4 text-[var(--nx-ink)]">
            <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
              <h3 className="text-sm font-bold text-[var(--nx-ink)] uppercase tracking-wider flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>5. Riwayat Pendidikan & Kualifikasi Akademik</span>
              </h3>
              <button
                type="button"
                onClick={() => openEditEmployeeModal(selectedEmployee, 'pendidikan')}
                className="bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Riwayat Pendidikan</span>
              </button>
            </div>

            {/* Kualifikasi Pendidikan Formal / Pesantren Terakhir */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3">
              <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Kualifikasi Pendidikan Formal / Pesantren Terakhir</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Jenjang Pendidikan Terakhir
                  </span>
                  <span className="font-bold text-[var(--nx-ink)] text-sm">
                    {detectedEduLevel}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Nama Sekolah / Kampus / Ma&apos;had
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {highestEdu?.institution_name || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Jurusan / Program Studi / Peminatan
                  </span>
                  <span className="font-bold text-[var(--nx-ink)]">
                    {highestEdu?.major || 'Belum Diisi'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--nx-ink)] uppercase font-bold block">
                    Tahun Kelulusan
                  </span>
                  <span className="font-mono font-bold text-[var(--nx-ink)]">
                    {highestEdu?.graduation_year || 'Belum Diisi'}
                  </span>
                </div>
              </div>
            </div>

            {/* Riwayat Pendidikan Per-Jenjang (Lengkap) */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--nx-hairline)] pb-1.5">
                <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Riwayat Pendidikan Per-Jenjang (Lengkap)</span>
                </span>
                {selectedEmployee.education_records && selectedEmployee.education_records.length > 0 && (
                  <span className="text-[10px] text-[var(--nx-ink)] font-bold">
                    {selectedEmployee.education_records.length} Jenjang Tercatat
                  </span>
                )}
              </div>

              {selectedEmployee.education_records && selectedEmployee.education_records.length > 0 ? (
                <div className="space-y-2 pt-1">
                  {selectedEmployee.education_records.map((rec, idx) => (
                    <div
                      key={rec.id || idx}
                      className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--nx-ink)]"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[var(--nx-ink)] font-semibold text-[11px]">
                            Jenjang {rec.level} •
                          </span>
                          {rec.is_highest && (
                            <span className="text-[var(--nx-ink)] text-[11px] font-semibold">
                              Pendidikan Terakhir •
                            </span>
                          )}
                          <span className="font-bold text-[var(--nx-ink)]">
                            {rec.institution_name || '-'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--nx-ink)] flex items-center gap-2 flex-wrap">
                          {rec.major && <span>Jurusan / Peminatan: {rec.major}</span>}
                          {rec.notes && <span className="italic">({rec.notes})</span>}
                        </div>
                      </div>
                      {rec.graduation_year && (
                        <span className="font-mono text-[11px] font-semibold text-[var(--nx-ink)] shrink-0 nx-tabular">
                          Tahun Lulus: {rec.graduation_year}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--nx-ink)] italic">
                  Belum ada rincian riwayat pendidikan per-jenjang yang ditambahkan.
                </div>
              )}
            </div>

            {/* Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan */}
            <div className="p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1.5">
              <span className="font-bold text-[var(--nx-ink)] flex items-center gap-1.5 text-xs">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Sanad Keilmuan & Rincian Ringkas Riwayat Pendidikan</span>
              </span>
              <div className="font-bold text-[var(--nx-ink)] text-sm">
                {eduText || 'Belum Diisi'}
              </div>
            </div>
          </div>
        )}

        {/* Watermark Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between text-[11px] text-[var(--nx-ink)] pt-4 border-t border-[var(--nx-hairline)]">
          <span>PWA Database Pegawai Ponpes At-Tibyan — Sumber Tunggal Master Data</span>
          <span className="font-mono">Dokumen ID: {selectedEmployee.id}</span>
        </div>

        {/* Edit Employee Modal */}
        {isCreateModalOpen && (
          <EmployeeFormModal
            isOpen={isCreateModalOpen}
            onClose={() => {
              setIsCreateModalOpen(false);
              setEditingEmployee(null);
            }}
            onSuccess={handleSaveEmployeeSuccess}
            existingCount={employees.length}
            initialEmployee={editingEmployee}
            initialTab={modalInitialTab}
          />
        )}

        {/* Surat Modal */}
        {isSuratModalOpen && (
          <ModalPortal>
            <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-y-auto animate-fade-in">
              <div
                role="dialog"
                aria-modal="true"
                className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] p-5 sm:p-6 space-y-4"
              >
                <div className="w-10 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto mb-1 md:hidden" aria-hidden="true" />
                <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3">
                  <h3 className="font-bold text-sm text-[var(--nx-ink)] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--nx-ink)]" />
                    <span>Penerbitan Surat Resmi Pegawai</span>
                  </h3>
                  <button
                    onClick={() => setIsSuratModalOpen(false)}
                    className="p-2 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <p className="text-[var(--nx-ink)]">
                    Pilih jenis surat yang ingin diterbitkan untuk <strong className="text-[var(--nx-ink)]">{selectedEmployee.full_name}</strong>:
                  </p>
                  <div className="space-y-2">
                    <button
                      onClick={() => {
                        setIsSuratModalOpen(false);
                        window.print();
                      }}
                      className="w-full text-start p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
                    >
                      <div className="font-bold text-[var(--nx-ink)]">
                        1. Surat Keputusan (SK) Pengangkatan / Penugasan
                      </div>
                      <div className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                        Format resmi yayasan untuk SK jabatan {selectedEmployee.primary_assignment?.position?.name ? selectedEmployee.primary_assignment.position.name : 'Penugasan Pegawai'}
                      </div>
                    </button>

                    <button
                      onClick={() => {
                        setIsSuratModalOpen(false);
                        window.print();
                      }}
                      className="w-full text-start p-3 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] hover:border-[var(--nx-ink)] transition-colors cursor-pointer"
                    >
                      <div className="font-bold text-[var(--nx-ink)]">
                        2. Surat Keterangan Aktif Bekerja
                      </div>
                      <div className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                        Untuk keperluan perbankan, visa, atau administrasi eksternal
                      </div>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={() => setIsSuratModalOpen(false)}
                    className="bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] px-4 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </ModalPortal>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: DATA MASTER PEGAWAI TABLE VIEW (MATCHING ATTACHED IMAGE 1)
  // =========================================================================
  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* Top Header Section */}
      <div
        className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3.5 sm:gap-4"
        data-testid="employees-header"
      >
        <div className="min-w-0 2xl:flex-1">
          <h1 className="nx-display-title [font-weight:var(--nx-display-weight,700)] text-[var(--nx-ink)] leading-tight">
            Data Master Pegawai
          </h1>
          <p className="nx-page-subtitle mt-0.5 text-xs sm:text-sm leading-relaxed">
            Database terpusat dengan pencarian nama & unit/posisi terindeks ({filteredEmployees.length} total pegawai)
          </p>
        </div>

        {/* Action Buttons (Symmetric 2-col + full-width primary CTA on mobile; clean inline row on tablet/desktop) */}
        <div
          className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full 2xl:w-auto shrink-0"
          data-testid="employees-header-actions"
        >
          {/* Segarkan Data */}
          <button
            type="button"
            onClick={handleSyncSupabase}
            disabled={isSyncing}
            className="h-9 px-3 sm:px-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs sm:text-[13px] font-semibold rounded-full flex items-center justify-center gap-1.5 text-[var(--nx-ink)] hover:border-[var(--nx-ink)] whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
            title="Segarkan dan selaraskan data pegawai terbaru"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Menyinkronkan...' : 'Segarkan Data'}</span>
          </button>

          {/* Import Excel */}
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="h-9 px-3 sm:px-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs sm:text-[13px] font-semibold rounded-full flex items-center justify-center gap-1.5 text-[var(--nx-ink)] hover:border-[var(--nx-ink)] whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span>Import Excel</span>
          </button>

          {/* Perbaiki Duplikat */}
          <button
            type="button"
            onClick={handleDeduplicate}
            className="h-9 px-3 sm:px-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-ink)] rounded-full text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
          >
            <RiGitMergeLine className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span>Perbaiki Duplikat</span>
          </button>

          {/* Master 5 Kolom Kepegawaian */}
          <button
            type="button"
            onClick={() => setIsStaffConfigModalOpen(true)}
            className="h-9 px-3 sm:px-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-xs sm:text-[13px] font-semibold rounded-full flex items-center justify-center gap-1.5 text-[var(--nx-ink)] hover:border-[var(--nx-ink)] whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
            title="Konfigurasi isi 5 kolom: Divisi, Unit, Jabatan Utama, Status Personel, Status Kepegawaian"
          >
            <Settings2 className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
            <span>Master 5 Kolom</span>
          </button>

          {/* Tambah Pegawai */}
          <button
            type="button"
            onClick={() => {
              setEditingEmployee(null);
              setIsCreateModalOpen(true);
            }}
            className="col-span-2 sm:col-span-1 h-9 px-4 text-xs sm:text-[13px] font-semibold rounded-full flex items-center justify-center gap-1.5 bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 whitespace-nowrap transition-all cursor-pointer active:scale-[0.98]"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Tambah Pegawai</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Sub-Filter Panel */}
      <div className="space-y-3 min-w-0">
        <div className="relative w-full">
          <Search className="w-4 h-4 absolute start-4 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama pegawai, NIK, NIP, atau wilayah..."
            className="neuo-search-input w-full ps-11 pe-9 py-2.5 text-xs sm:text-sm h-11 placeholder:text-[var(--nx-ink)] placeholder:opacity-50 font-medium"
            aria-label="Cari data pegawai"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute end-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] hover:opacity-80 text-xs cursor-pointer p-0.5 rounded"
              title="Hapus pencarian"
              aria-label="Hapus pencarian"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sub-Filter Panel (Structured 2-col grid on mobile, symmetric 5-col toolbar on laptop/desktop, single inline row on 2xl+) */}
        <div
          className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-2.5 sm:p-3.5 2xl:p-0 2xl:bg-transparent 2xl:border-0 2xl:rounded-none flex flex-col md:grid md:grid-cols-[1fr_auto] md:items-center 2xl:flex 2xl:flex-row 2xl:items-center 2xl:justify-between gap-2.5 md:gap-x-3 md:gap-y-2.5 text-xs min-w-0"
          data-testid="employee-filters-panel"
        >
          <div
            className="flex items-center justify-between md:justify-start gap-2 shrink-0 px-0.5 md:px-0 md:col-start-1 md:row-start-1"
            data-testid="employee-filters-header"
          >
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[var(--nx-ink)] 2xl:me-1">
              FILTER:
            </span>
            {activeFilterCount > 0 && (
              <span className="2xl:hidden inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-[10px] font-semibold nx-tabular">
                {activeFilterCount} Aktif
              </span>
            )}
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-5 2xl:flex 2xl:items-center gap-2 w-full md:col-span-2 md:row-start-2 2xl:w-auto 2xl:flex-1 min-w-0"
            data-testid="employee-filters-grid"
          >
            {/* Cabang Selector */}
            <NativeSelect
              aria-label="Filter Cabang"
              value={branchFilter}
              onValueChange={setBranchFilter}
              options={[
                { value: 'all', label: 'Semua Cabang' },
                { value: '11111111-1111-1111-1111-111111111111', label: 'Ponpes At Tibyan Ikhwan' },
                { value: '22222222-2222-2222-2222-222222222222', label: 'Ponpes At Tibyan Akhwat' },
              ]}
              size="sm"
              fullWidth
              labelClassName="text-[11px] sm:text-xs"
              className="col-span-2 sm:col-span-2 lg:col-span-1 2xl:w-40 2xl:shrink-0 min-w-0"
            />

            {/* Unit Kerja Selector from Master Config */}
            <NativeSelect
              aria-label="Filter Unit Kerja"
              value={unitFilter}
              onValueChange={setUnitFilter}
              options={[
                { value: 'all', label: 'Semua Unit Kerja' },
                ...staffConfig.unitOptions.map((u) => ({
                  value: u.label,
                  label: u.label,
                })),
              ]}
              size="sm"
              fullWidth
              searchable
              searchPlaceholder="Cari unit kerja..."
              triggerClassName="px-2 sm:px-2.5 gap-1 sm:gap-1.5 [&_svg]:ms-0.5 sm:[&_svg]:ms-1.5"
              labelClassName="text-[10.5px] sm:text-xs"
              className="sm:col-span-2 lg:col-span-1 2xl:w-44 2xl:shrink-0 min-w-0"
            />

            {/* Jabatan Selector from Master Config */}
            <NativeSelect
              aria-label="Filter Jabatan"
              value={positionFilter}
              onValueChange={setPositionFilter}
              options={[
                { value: 'all', label: 'Semua Jabatan' },
                ...staffConfig.positionOptions.map((p) => ({
                  value: p.value,
                  label: p.label,
                })),
              ]}
              size="sm"
              fullWidth
              searchable
              searchPlaceholder="Cari jabatan..."
              triggerClassName="px-2 sm:px-2.5 gap-1 sm:gap-1.5 [&_svg]:ms-0.5 sm:[&_svg]:ms-1.5"
              labelClassName="text-[10.5px] sm:text-xs"
              className="sm:col-span-2 lg:col-span-1 2xl:w-44 2xl:shrink-0 min-w-0"
            />

            {/* Status Kepegawaian Selector from Master Config */}
            <NativeSelect
              aria-label="Filter Status Kerja"
              value={employmentStatusFilter}
              onValueChange={setEmploymentStatusFilter}
              options={[
                { value: 'all', label: 'Semua Status Kerja' },
                ...staffConfig.employmentStatusOptions,
              ]}
              size="sm"
              fullWidth
              triggerClassName="px-2 sm:px-2.5 gap-1 sm:gap-1.5 [&_svg]:ms-0.5 sm:[&_svg]:ms-1.5"
              labelClassName="text-[10.5px] sm:text-xs"
              className="sm:col-span-3 lg:col-span-1 2xl:w-40 2xl:shrink-0 min-w-0"
            />

            {/* Status Aktif Selector */}
            <NativeSelect
              aria-label="Filter Status Aktif"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { value: 'all', label: 'Semua Status' },
                { value: 'active', label: 'Aktif' },
                { value: 'inactive', label: 'Nonaktif' },
              ]}
              size="sm"
              fullWidth
              triggerClassName="px-2 sm:px-2.5 gap-1 sm:gap-1.5 [&_svg]:ms-0.5 sm:[&_svg]:ms-1.5"
              labelClassName="text-[10.5px] sm:text-xs"
              className="sm:col-span-3 lg:col-span-1 2xl:w-32 2xl:shrink-0 min-w-0"
            />
          </div>

          <div
            className="grid grid-cols-2 md:flex md:items-center md:col-start-2 md:row-start-1 md:justify-self-end md:border-t-0 md:pt-0 2xl:order-last gap-2 pt-2 border-t border-[var(--nx-hairline)] shrink-0"
            data-testid="employee-filters-actions"
          >
            {/* Wilayah Button */}
            <button
              type="button"
              onClick={() => {
                if (isWilayahActive) {
                  setSearchTerm('');
                } else {
                  setSearchTerm('Deli Serdang');
                }
              }}
              aria-pressed={isWilayahActive}
              className={`h-9 md:h-8 px-3 rounded-full md:rounded-[12px] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap border transition-colors cursor-pointer active:scale-[0.98] ${
                isWilayahActive
                  ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] border-[var(--nx-ink)]'
                  : 'bg-[var(--nx-field)] md:bg-[var(--nx-surface)] border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:border-[var(--nx-ink)]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Wilayah</span>
            </button>

            {/* Reset Button */}
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 md:h-8 bg-[var(--nx-field)] md:bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-3 rounded-full md:rounded-[12px] text-xs font-bold flex items-center justify-center gap-1.5 text-[var(--nx-ink)] hover:border-[var(--nx-ink)] whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98]"
              title="Reset Filter"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Table with Synchronized Dual Horizontal Sliders */}
      <div className="bg-[var(--nx-surface)] rounded-[22px] overflow-hidden border border-[var(--nx-hairline)]">
        {/* TOP SLIDER / SIDE-SCROLL */}
        {renderTableSlider('top')}

        {/* Top native synchronized scrollbar track (hidden visually to prevent duplicate clipped scrollbar) */}
        <div
          ref={topScrollRef}
          onScroll={handleTopNativeScroll}
          className="w-full overflow-x-auto no-scrollbar h-0 overflow-y-hidden"
          aria-hidden="true"
        >
          <div style={{ width: `${Math.max(tableMetrics.scrollWidth, 1240)}px`, height: '1px' }} />
        </div>

        {/* Table element with containerRef */}
        <Table
          containerRef={tableContainerRef}
          onContainerScroll={handleTableContainerScroll}
          className="min-w-[1240px] w-full text-xs border-collapse"
        >
          {/* Dark Green High-Contrast Header Row */}
          <TableHeader className="bg-[#064e3b] dark:bg-[#022c22]">
            <TableRow className="bg-[#064e3b] dark:bg-[#022c22] border-none whitespace-nowrap hover:bg-[#064e3b]">
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-3.5 text-center text-xs font-bold uppercase tracking-wider w-14">
                NO
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 text-start text-xs font-bold uppercase tracking-wider min-w-[260px]">
                NAMA PEGAWAI
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 text-start text-xs font-bold uppercase tracking-wider min-w-[220px]">
                JABATAN & UNIT
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-3 text-center text-xs font-bold uppercase tracking-wider w-24">
                GENDER
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 text-start text-xs font-bold uppercase tracking-wider min-w-[200px]">
                NIP / NIK
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 text-start text-xs font-bold uppercase tracking-wider min-w-[180px]">
                KELENGKAPAN
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-3.5 text-center text-xs font-bold uppercase tracking-wider min-w-[120px]">
                STATUS
              </TableHead>
              <TableHead className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 text-center text-xs font-bold uppercase tracking-wider min-w-[130px]">
                AKSI
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-[var(--nx-hairline)]">
            {paginatedEmployees.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-[var(--nx-ink)] font-bold">
                  Tidak ada pegawai yang sesuai dengan filter pencarian.
                </TableCell>
              </TableRow>
            ) : (
              paginatedEmployees.map((emp, idx) => {
                const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                const completeness = calculateCompleteness(emp);
                const isFemale = emp.gender === 'P';

                // Kelengkapan monochrome bar
                const barColor = 'bg-[var(--nx-ink)]';

                return (
                  <TableRow
                    key={emp.id}
                    onClick={() => setSelectedEmployee(emp)}
                    className="hover:bg-[var(--nx-field)] transition-colors cursor-pointer group"
                  >
                    {/* NO */}
                    <TableCell className="py-3.5 px-3.5 text-center font-mono text-xs font-bold text-[var(--nx-ink)] nx-tabular">
                      {rowNumber}
                    </TableCell>

                    {/* NAMA PEGAWAI */}
                    <TableCell className="py-3.5 px-4">
                      <div className="font-bold text-[var(--nx-ink)] text-sm transition-colors">
                        {formatEmployeeNameWithTitles(emp)}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--nx-ink)] font-medium mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                        <span className="truncate max-w-[220px]">
                          {emp.birth_place || emp.address}
                        </span>
                      </div>
                    </TableCell>

                    {/* JABATAN & UNIT */}
                    <TableCell className="py-3.5 px-4">
                      {emp.personnel_status || emp.primary_assignment?.position?.name || emp.primary_assignment?.unit?.name ? (
                        <>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {emp.personnel_status && (
                              <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                                {emp.personnel_status} •
                              </span>
                            )}
                            {emp.primary_assignment?.position?.name && (
                              <span className="font-bold text-[var(--nx-ink)] text-xs truncate max-w-[160px]">
                                {emp.primary_assignment.position.name}
                              </span>
                            )}
                          </div>
                          {emp.primary_assignment?.unit?.name && (
                            <div className="text-[11px] font-medium text-[var(--nx-ink)] mt-1 truncate max-w-[220px]">
                              {emp.primary_assignment.unit.name}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-xs text-[var(--nx-ink)] italic">
                          Belum Dikonfigurasi
                        </div>
                      )}
                      {emp.education && (
                        <div className="text-[10px] font-medium text-[var(--nx-ink)] mt-0.5 truncate max-w-[220px] flex items-center gap-1">
                          <GraduationCap className="w-3 h-3 shrink-0" />
                          <span>{emp.education}</span>
                        </div>
                      )}
                    </TableCell>

                    {/* GENDER */}
                    <TableCell className="py-3.5 px-3 text-center">
                      <span className="text-xs font-medium text-[var(--nx-ink)]">
                        {isFemale ? 'Putri' : 'Putra'}
                      </span>
                    </TableCell>

                    {/* NIP / NIK */}
                    <TableCell className="py-3.5 px-4 font-mono text-xs nx-tabular">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)]">
                          NIP:
                        </span>
                        <span className="font-mono font-bold text-[var(--nx-ink)]">
                          {emp.nip || '-'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)]">
                          NIK:
                        </span>
                        <span className="font-mono font-bold text-[var(--nx-ink)]">
                          {formatNik(emp.nik || '', emp.id)}
                        </span>
                        <button
                          onClick={(e) => toggleNikReveal(emp.id, e)}
                          className="p-1 rounded hover:bg-[var(--nx-surface-pressed)] text-[var(--nx-ink)] cursor-pointer"
                          title="Buka / Tutup NIK"
                        >
                          {revealedNiks[emp.id] ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </TableCell>

                    {/* KELENGKAPAN */}
                    <TableCell className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-24 bg-[var(--nx-hairline)] h-2.5 rounded-full overflow-hidden">
                          <div
                            className={`${barColor} h-full rounded-full transition-all duration-300`}
                            style={{ width: `${completeness.percentage}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold text-xs text-[var(--nx-ink)] min-w-[36px] nx-tabular">
                          {completeness.percentage}%
                        </span>
                      </div>
                      <div className="text-[10px] font-medium text-[var(--nx-ink)] mt-0.5 nx-tabular">
                        {completeness.filled} dari {completeness.total} data terisi
                      </div>
                    </TableCell>

                    {/* STATUS */}
                    <TableCell className="py-3.5 px-3.5 text-center">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-ink)]">
                        <span className={`w-1.5 h-1.5 rounded-full ${emp.active ? 'bg-[var(--nx-ink)]' : 'border border-[var(--nx-ink)] bg-transparent'}`} />
                        <span>{emp.active ? 'Aktif' : 'Nonaktif'}</span>
                      </span>
                    </TableCell>

                    {/* AKSI */}
                    <TableCell className="py-3.5 px-4 text-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEmployee(emp);
                        }}
                        className="inline-flex items-center justify-center gap-1 h-8 px-3.5 rounded-full text-xs font-bold text-white bg-[#064e3b] hover:bg-[#065f46] transition-colors cursor-pointer"
                        title={`Buka detail data ${formatEmployeeNameWithTitles(emp)}`}
                      >
                        <span>Detail</span>
                        <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* BOTTOM SLIDER / SIDE-SCROLL */}
        {renderTableSlider('bottom')}

        {/* Table Footer matching Image 1 (auto-scrolls back to top on pagination changes) */}
        <TablePaginationFooter
          totalItems={filteredEmployees.length}
          currentPage={currentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabelId="total pegawai"
          itemLabelAr="موظف"
          isAr={isAr}
          testIdPrefix="employees-pagination"
        />
      </div>

      {/* Bulk Import Modal */}
      {isImportModalOpen && (
        <BulkImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportSuccess={handleImportSuccess}
        />
      )}

      {/* Staff Master 5 Columns Config Modal */}
      {isStaffConfigModalOpen && (
        <StaffMasterConfigModal
          isOpen={isStaffConfigModalOpen}
          onClose={() => setIsStaffConfigModalOpen(false)}
        />
      )}

      {/* Create / Edit Employee Modal */}
      {isCreateModalOpen && (
        <EmployeeFormModal
          isOpen={isCreateModalOpen}
          onClose={() => {
            setIsCreateModalOpen(false);
            setEditingEmployee(null);
          }}
          onSuccess={handleSaveEmployeeSuccess}
          existingCount={employees.length}
          initialEmployee={editingEmployee}
        />
      )}
    </div>
  );
}
