import { useState, useEffect, useTransition, useMemo, useRef, useCallback } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CalendarCheck2,
  ClipboardCheck,
  History,
  Clock,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Search,
  RefreshCw,
  Plus,
  CheckCircle2,
  SlidersHorizontal,
  RotateCcw,
  Check,
  Building2,
  UserCog,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { RiUserSettingsLine } from '@remixicon/react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  isSuperAdmin,
  canConfigureLeaveQuota,
  isAdminHrLeaveAccordionRole,
  isPimpinanPesantrenRole,
} from '../../modules/auth/scopeResolver';
import {
  formatLocalIsoDate,
  isRequestActiveOnDate,
  computeOnLeaveDayProgress,
  isHistoricalLeaveRequest,
  isRequestInMonthlyPeriod,
  getAvailableHistoryYears,
  isLeaveRequestReturned,
  getEffectiveConsumedLeaveDays,
  normalizeReturnedLeaveFields,
} from '../../utils/leaveAdminViewUtils';
import {
  leaveService,
  doesApproverMatchApplicantOrgScope,
  isRequestVisibleInApproverQueue,
} from '../../modules/leave/leaveService';
import {
  validateSequentialStepTransition,
  doesActorMatchApproverRole,
} from '../../utils/leaveWorkflowEngine';
import { isSameEmployeeIdentifier } from '../../utils/notificationEngine';
import { getDeterministicEmployeeUuid } from '../../utils/uuid';
import { userManagementService } from '../../services/userManagementService';
import { employeeService } from '../../modules/employees/employeeService';
import { getStoredEmployeesReadonly } from '../../modules/employees/initialEmployees';
import {
  unitLeaveQuotaService,
  INDONESIAN_MONTHS,
  getDaysInMonth,
} from '../../modules/leave/unitLeaveQuotaService';
import type {
  LeaveRequest,
  ApproverDelegation,
  UnitLeaveQuota,
  AnnualLeavePeriodConfig,
  EmployeeLeaveOverride,
} from '../../types/leave';
import type { Employee } from '../../types/employee';
import { ApprovalActionModal } from '../../components/leave/ApprovalActionModal';
import { ApproverDelegationModal } from '../../components/leave/ApproverDelegationModal';
import { EmployeeLeaveOverrideModal } from '../../components/leave/EmployeeLeaveOverrideModal';
import { PageHeader, TableSideScrollSlider } from '../../components/common';
import { SectionLoadingState } from '../../components/feedback/LoadingSkeleton';
import { useTableSideScroll } from '../../hooks/useTableSideScroll';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeAlert, showNativeConfirm } from '../../stores/useNativeModalStore';

type AdminLeaveTabId =
  | 'queue'
  | 'on_leave'
  | 'history'
  | 'all'
  | 'delegations'
  | 'quota_config'
  | 'employee_overrides';

export function AdminLeaveApprovalsPage() {
  const { locale } = useUIStore();
  const { profile, roles, assignedRoles, activeRoleCode, activeInstitution } = useAuthStore();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  // Khusus akun dengan role aktif Admin HR: menu Cuti dipisah via Accordion
  // ("Persetujuan Cuti" di /leave dan "Konfigurasi Cuti Pegawai" di /leave/config),
  // tanpa fitur Delegasi Wewenang & Rekapitulasi Cabang.
  const isAdminHrView = useMemo(
    () => isAdminHrLeaveAccordionRole(roles, activeRoleCode),
    [roles, activeRoleCode]
  );

  // Khusus akun dengan role aktif Pimpinan Pesantren: Rekapitulasi Cabang & Delegasi Wewenang
  // dihapus dan diganti oleh Pegawai Sedang Cuti & Riwayat Cuti (Month Picker), tanpa mengubah role lain.
  const isPimpinanPesantrenView = useMemo(
    () => isPimpinanPesantrenRole(roles, activeRoleCode),
    [roles, activeRoleCode]
  );

  const usesModernLeaveApprovalsTabs = isAdminHrView || isPimpinanPesantrenView;

  const adminHrSection: 'approvals' | 'config' = useMemo(() => {
    if (!isAdminHrView) return 'approvals';
    const isConfigPath =
      location.pathname === '/leave/config' ||
      location.pathname.startsWith('/leave/config/') ||
      searchParams.get('section') === 'config';
    return isConfigPath ? 'config' : 'approvals';
  }, [isAdminHrView, location.pathname, searchParams]);

  const actorRoleCodes = useMemo(() => {
    const lensSource = roles && roles.length > 0 ? roles : assignedRoles || [];
    return Array.from(
      new Set(
        lensSource
          .map((r) => (r?.role_code ? String(r.role_code).toLowerCase() : ''))
          .filter((rc): rc is string => rc.length > 0)
      )
    );
  }, [assignedRoles, roles]);

  const assignedRoleCodes = useMemo(
    () =>
      Array.from(
        new Set(
          [...(assignedRoles || []), ...(roles || [])]
            .map((r) => (r?.role_code ? String(r.role_code).toLowerCase() : ''))
            .filter((rc): rc is string => rc.length > 0)
        )
      ),
    [assignedRoles, roles]
  );

  const [selectedActionDelegated, setSelectedActionDelegated] = useState(false);

  // STRICT SECURITY: Selain Admin HR dan Super Admin, tidak ada role-role akun lainnya yang bisa mengonfigurasi kuota cuti tiap unit dan divisi
  const canConfigureQuota = useMemo(() => {
    return (
      isSuperAdmin(roles) ||
      canConfigureLeaveQuota(roles, activeInstitution?.id) ||
      roles.some((r) => r.role_code === 'admin_hr')
    );
  }, [roles, activeInstitution]);

  const [activeTab, setActiveTab] = useState<AdminLeaveTabId>(() =>
    isAdminHrView && adminHrSection === 'config' ? 'quota_config' : 'queue'
  );

  // Sinkronisasi tab aktif saat beralih sub-menu Accordion Admin HR atau saat peran aktif berubah
  useEffect(() => {
    if (isAdminHrView) {
      if (adminHrSection === 'config') {
        if (activeTab !== 'quota_config' && activeTab !== 'employee_overrides') {
          setActiveTab('quota_config');
        }
      } else if (activeTab !== 'queue' && activeTab !== 'on_leave' && activeTab !== 'history') {
        setActiveTab('queue');
      }
      return;
    }

    if (isPimpinanPesantrenView) {
      if (activeTab !== 'queue' && activeTab !== 'on_leave' && activeTab !== 'history') {
        setActiveTab('queue');
      }
      return;
    }

    if (activeTab === 'on_leave' || activeTab === 'history') {
      setActiveTab('queue');
      return;
    }

    if (
      !canConfigureQuota &&
      (activeTab === 'quota_config' || activeTab === 'employee_overrides')
    ) {
      setActiveTab('queue');
    }
  }, [isAdminHrView, isPimpinanPesantrenView, adminHrSection, canConfigureQuota, activeTab]);

  // Filter Riwayat Cuti Bulanan (Khusus Admin HR — Persetujuan Cuti -> Riwayat Cuti)
  const [historyMonth, setHistoryMonth] = useState<number | 'all'>(() => new Date().getMonth() + 1);
  const [historyYear, setHistoryYear] = useState<number>(() => new Date().getFullYear());
  const [historyStatusFilter, setHistoryStatusFilter] = useState<
    'all' | 'approved' | 'returned' | 'rejected' | 'cancelled'
  >('all');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [requests, setRequests] = useState<LeaveRequest[]>(() =>
    leaveService.getCachedLeaveRequests()
  );
  const [delegations, setDelegations] = useState<ApproverDelegation[]>([]);
  const [employees, setEmployees] = useState<Employee[]>(() => [...getStoredEmployeesReadonly()]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(() => leaveService.getCachedLeaveRequests().length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Unit Leave Quotas configuration state (Admin HR & Super Admin)
  const [unitQuotas, setUnitQuotas] = useState<UnitLeaveQuota[]>(() =>
    unitLeaveQuotaService.getUnitLeaveQuotas()
  );
  const [leavePeriod, setLeavePeriod] = useState<AnnualLeavePeriodConfig>(() =>
    unitLeaveQuotaService.getAnnualLeavePeriod()
  );
  const [periodSaved, setPeriodSaved] = useState(false);
  const [quotaSearch, setQuotaSearch] = useState('');
  const [quotaSaveSuccess, setQuotaSaveSuccess] = useState<string | null>(null);
  const [savedUnitId, setSavedUnitId] = useState<string | null>(null);

  const [selectedActionRequest, setSelectedActionRequest] = useState<LeaveRequest | null>(null);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isDelegationModalOpen, setIsDelegationModalOpen] = useState(false);

  // Employee Leave Overrides state (Admin HR & Super Admin)
  const [employeeOverrides, setEmployeeOverrides] = useState<EmployeeLeaveOverride[]>(() =>
    unitLeaveQuotaService.getEmployeeLeaveOverrides()
  );
  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState(false);
  const [selectedEmployeeForOverride, setSelectedEmployeeForOverride] = useState<Employee | null>(null);
  const [selectedOverrideData, setSelectedOverrideData] = useState<EmployeeLeaveOverride | null>(null);
  const [selectedRequestForOverride, setSelectedRequestForOverride] = useState<LeaveRequest | null>(null);
  const [overrideSearchQuery, setOverrideSearchQuery] = useState('');
  const [overrideStatusFilter, setOverrideStatusFilter] = useState<'all' | 'override_only' | 'standard_only'>('all');

  // Horizontal Side-Scroll controls for tables (matching Data Pegawai)
  const overrideTableScroll = useTableSideScroll();
  const requestsTableScroll = useTableSideScroll();
  const onLeaveTableScroll = useTableSideScroll();
  const historyTableScroll = useTableSideScroll();

  const prevSelectedBranchRef = useRef<string>(selectedBranch);
  useEffect(() => {
    if (prevSelectedBranchRef.current === selectedBranch) return;
    prevSelectedBranchRef.current = selectedBranch;
    setUnitQuotas(unitLeaveQuotaService.getUnitLeaveQuotas(selectedBranch));
  }, [selectedBranch]);

  useEffect(() => {
    const handleSync = () => {
      setUnitQuotas(unitLeaveQuotaService.getUnitLeaveQuotas(selectedBranch));
    };
    window.addEventListener('tibyan:org-divisions-updated', handleSync);
    window.addEventListener('tibyan:unit-quotas-updated', handleSync);
    return () => {
      window.removeEventListener('tibyan:org-divisions-updated', handleSync);
      window.removeEventListener('tibyan:unit-quotas-updated', handleSync);
    };
  }, [selectedBranch]);

  const currentYear = new Date().getFullYear();
  const activeOverridesCount = useMemo(() => {
    return employeeOverrides.filter((o) => o.year === currentYear).length;
  }, [employeeOverrides, currentYear]);

  const totalAdjustedTakenDays = useMemo(() => {
    return employeeOverrides
      .filter((o) => o.year === currentYear)
      .reduce((sum, o) => sum + Math.max(0, o.used_leave_adjustment || 0), 0);
  }, [employeeOverrides, currentYear]);

  const summarizeEmployeeAnnualLeaveUsage = (emp: Employee) => {
    const empRequests = requests.filter(
      (r) =>
        r.employee_id === emp.id ||
        (emp.employee_code && r.employee?.employee_code === emp.employee_code) ||
        (r.employee &&
          (r.employee.id === emp.id ||
            (emp.employee_code && r.employee.employee_code === emp.employee_code)))
    );

    const isUnifiedLeave = (r: LeaveRequest) => {
      const code = r.leave_type?.code;
      const id = r.leave_type_id;
      if (id === 'lt-1' || id === 'lt-2' || id === 'lt-3' || id === 'lt-sakit-pendek') return true;
      if (code && ['cuti_tahunan', 'izin_sakit', 'cuti_sakit_jangka_pendek', 'izin_keperluan_mendesak'].includes(code)) {
        return true;
      }
      if (!code && !id?.startsWith('lt-special')) return true;
      return false;
    };

    const normalizedEmpRequests = empRequests.map((r) => normalizeReturnedLeaveFields(r));
    const approvedSystemDays = normalizedEmpRequests
      .filter((r) => (r.status === 'approved' || r.status === 'returned') && isUnifiedLeave(r))
      .reduce((acc, r) => acc + getEffectiveConsumedLeaveDays(r), 0);

    const returnedSystemDays = normalizedEmpRequests
      .filter((r) => isLeaveRequestReturned(r) && isUnifiedLeave(r))
      .reduce((acc, r) => {
        const dur = Math.max(0, r.duration_days || 0);
        const consumed = getEffectiveConsumedLeaveDays(r);
        return acc + Math.max(0, dur - consumed);
      }, 0);

    const pendingSystemDays = normalizedEmpRequests
      .filter((r) => (r.status === 'submitted' || r.status === 'in_review') && isUnifiedLeave(r))
      .reduce((acc, r) => acc + (r.duration_days || 0), 0);

    return { approvedSystemDays, pendingSystemDays, returnedSystemDays };
  };

  const handleOpenOverrideModal = (emp?: Employee, focusedReq: LeaveRequest | null = null) => {
    setSelectedRequestForOverride(focusedReq);
    if (emp) {
      setSelectedEmployeeForOverride(emp);
      const ov = employeeOverrides.find(
        (o) =>
          (o.employee_id === emp.id ||
            (emp.employee_code && o.employee_id === emp.employee_code) ||
            (emp.full_name && o.employee_id?.toLowerCase() === emp.full_name.toLowerCase())) &&
          o.year === currentYear
      );
      setSelectedOverrideData(ov || null);
    } else {
      setSelectedEmployeeForOverride(null);
      setSelectedOverrideData(null);
    }
    setIsOverrideModalOpen(true);
  };

  const handleResetEmployeeOverride = async (emp: Employee) => {
    if (!canConfigureQuota) {
      showNativeAlert(
        'Akses Ditolak: Hanya Admin HR dan Super Admin yang berhak me-reset kuota cuti pegawai.',
        {
          type: 'danger',
          title: 'Otorisasi Ditolak',
        }
      );
      return;
    }
    const confirmed = await showNativeConfirm(
      `Kembalikan jatah cuti "${emp.full_name}" ke standar unit yayasan? Data override khusus akan dihapus.`,
      {
        title: 'Konfirmasi Reset Jatah Cuti Pegawai',
        confirmText: 'Ya, Kembalikan ke Standar',
        cancelText: 'Batal',
        type: 'danger',
      }
    );
    if (!confirmed) return;

    await leaveService.deleteEmployeeLeaveOverride(emp.id, currentYear, profile || undefined);
    setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
    showNativeAlert(`Jatah cuti ${emp.full_name} berhasil dikembalikan ke standar unit yayasan.`, {
      type: 'success',
      title: 'Override Dihapus',
    });
  };

  const getEmployeeUnitAndDiv = (emp: Employee) => {
    const raw = emp as unknown as {
      unit?: { name?: string };
      unit_name?: string;
      division?: { name?: string } | string;
    };
    const unitName = emp.primary_assignment?.unit?.name || raw.unit?.name || raw.unit_name || '';
    const divName =
      emp.primary_assignment?.division?.name ||
      (typeof raw.division === 'object' ? raw.division?.name : raw.division) ||
      '';
    return { unitName, divName };
  };

  const filteredEmployeesForOverride = useMemo(() => {
    return employees.filter((emp) => {
      const q = overrideSearchQuery.toLowerCase().trim();
      const { unitName, divName } = getEmployeeUnitAndDiv(emp);
      const matchSearch =
        !q ||
        emp.full_name.toLowerCase().includes(q) ||
        emp.employee_code.toLowerCase().includes(q) ||
        unitName.toLowerCase().includes(q) ||
        divName.toLowerCase().includes(q);

      if (!matchSearch) return false;

      const hasOverride = employeeOverrides.some(
        (o) => o.employee_id === emp.id && o.year === currentYear
      );
      if (overrideStatusFilter === 'override_only') return hasOverride;
      if (overrideStatusFilter === 'standard_only') return !hasOverride;
      return true;
    });
  }, [employees, overrideSearchQuery, employeeOverrides, overrideStatusFilter, currentYear]);

  const isMountedRef = useRef(true);
  const hasLoadedOnceRef = useRef(requests.length > 0);
  const loadSeqRef = useRef(0);
  const leavesDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (leavesDebounceTimerRef.current) {
        clearTimeout(leavesDebounceTimerRef.current);
      }
    };
  }, []);

  const loadData = useCallback(
    async (options?: { silent?: boolean }) => {
      const seq = ++loadSeqRef.current;
      const isSilent = Boolean(options?.silent) || hasLoadedOnceRef.current;

      if (isSilent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const institutionId = selectedBranch === 'all' ? undefined : selectedBranch;
        const syncOverrides =
          typeof unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote === 'function'
            ? unitLeaveQuotaService.syncEmployeeLeaveOverridesFromRemote()
            : Promise.resolve(unitLeaveQuotaService.getEmployeeLeaveOverrides());

        const [reqData, delData, empData, overridesData] = await Promise.allSettled([
          leaveService.getLeaveRequests({ institutionId }),
          leaveService.getDelegations({ institutionId }),
          employeeService.getEmployees({ institutionId }),
          syncOverrides,
        ]);

        if (!isMountedRef.current || seq !== loadSeqRef.current) return;

        if (reqData.status === 'fulfilled') {
          const nextRequests = reqData.value || [];
          if (nextRequests.length === 0 && hasLoadedOnceRef.current) {
            const fallbackCached = leaveService.getCachedLeaveRequests({ institutionId });
            setRequests(fallbackCached.length > 0 ? fallbackCached : nextRequests);
          } else {
            setRequests(nextRequests);
          }
        } else if (!hasLoadedOnceRef.current) {
          setRequests([]);
        }

        if (delData.status === 'fulfilled') {
          setDelegations(delData.value || []);
        } else if (!hasLoadedOnceRef.current) {
          setDelegations([]);
        }

        if (overridesData.status === 'fulfilled' && Array.isArray(overridesData.value)) {
          setEmployeeOverrides(overridesData.value);
        }

        if (empData.status === 'fulfilled' && empData.value.length > 0) {
          setEmployees(empData.value);
        } else if (!hasLoadedOnceRef.current) {
          setEmployees(
            getStoredEmployeesReadonly().filter(
              (e) => selectedBranch === 'all' || e.institution_id === selectedBranch
            )
          );
        }

        hasLoadedOnceRef.current = true;
      } catch {
        if (isMountedRef.current && seq === loadSeqRef.current && !hasLoadedOnceRef.current) {
          setRequests([]);
          setDelegations([]);
        }
      } finally {
        if (isMountedRef.current && seq === loadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [selectedBranch]
  );

  useEffect(() => {
    const institutionId = selectedBranch === 'all' ? undefined : selectedBranch;
    const cached = leaveService.getCachedLeaveRequests({ institutionId });
    if (cached.length > 0) {
      setRequests(cached);
      hasLoadedOnceRef.current = true;
      setIsLoading(false);
    }
    loadData({ silent: hasLoadedOnceRef.current });
  }, [selectedBranch, loadData]);

  useEffect(() => {
    const handleOverridesUpdated = () => {
      setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
    };
    const handleLeavesUpdated = () => {
      if (leavesDebounceTimerRef.current) {
        clearTimeout(leavesDebounceTimerRef.current);
      }
      leavesDebounceTimerRef.current = setTimeout(() => {
        leavesDebounceTimerRef.current = null;
        loadData({ silent: true });
      }, 250);
    };
    window.addEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
    window.addEventListener('tibyan:leaves-updated', handleLeavesUpdated);
    return () => {
      window.removeEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
      window.removeEventListener('tibyan:leaves-updated', handleLeavesUpdated);
      if (leavesDebounceTimerRef.current) {
        clearTimeout(leavesDebounceTimerRef.current);
        leavesDebounceTimerRef.current = null;
      }
    };
  }, [loadData]);

  const handleOpenApprovalModal = (req: LeaveRequest, isDelegated = false) => {
    setSelectedActionRequest(req);
    setSelectedActionDelegated(isDelegated);
    setIsApprovalModalOpen(true);
  };

  const getRowApprovalEligibility = useCallback(
    (req: LeaveRequest) => {
      const sortedSteps = [...(req.approval_instance?.steps || [])].sort(
        (a, b) => a.step_number - b.step_number
      );
      const currentStepNum = req.approval_instance?.current_step || 1;
      const totalSteps = Math.max(
        req.approval_instance?.total_steps || 0,
        sortedSteps.length
      );
      const currentStep = sortedSteps.find((s) => s.step_number === currentStepNum);
      const todayIso = new Date().toISOString().split('T')[0];

      let isDelegatedCurrentStep = false;
      if (currentStep && profile?.id && delegations.length > 0) {
        const activeDels = delegations.filter(
          (d) =>
            d.active &&
            d.delegate_id === profile.id &&
            d.start_date <= todayIso &&
            d.end_date >= todayIso
        );
        if (activeDels.length > 0) {
          const accounts = userManagementService.getUserAccounts();
          for (const d of activeDels) {
            const delAcc = accounts.find(
              (a) => a.profile_id === d.delegator_id || a.auth_user_id === d.delegator_id
            );
            const delRoles = [
              delAcc?.role_code || '',
              ...(delAcc?.role_codes || []),
            ].filter(Boolean);
            if (
              delRoles.length === 0 ||
              doesActorMatchApproverRole(currentStep.approver_role, delRoles, {
                allowSuperAdmin: false,
              })
            ) {
              isDelegatedCurrentStep = true;
              break;
            }
          }
        }
      }

      const stepValidation =
        sortedSteps.length > 0
          ? validateSequentialStepTransition(
              sortedSteps,
              currentStepNum,
              actorRoleCodes.length > 0 ? actorRoleCodes : undefined,
              { isDelegatedToActor: isDelegatedCurrentStep }
            )
          : { valid: true };

      const isFinalStep = totalSteps > 0 && currentStepNum >= totalSteps;
      const allPreviousApproved = sortedSteps
        .filter((s) => s.step_number < currentStepNum)
        .every((s) => s.status === 'approved');
      const isAllowedFinalHrSelfRecord =
        currentStep?.approver_role === 'admin_hr' &&
        isFinalStep &&
        allPreviousApproved;

      const profileEmpDet = profile?.employee_id
        ? getDeterministicEmployeeUuid(profile.employee_id)
        : '';
      const reqEmpDet = req.employee_id
        ? getDeterministicEmployeeUuid(req.employee_id)
        : '';
      const isSelfRequest = Boolean(
        profile?.employee_id &&
          req.employee_id &&
          (profile.employee_id === req.employee_id ||
            isSameEmployeeIdentifier(profile.employee_id, req.employee_id) ||
            (profileEmpDet && reqEmpDet && profileEmpDet === reqEmpDet))
      );
      const isBlockedSelfApproval = isSelfRequest && !isAllowedFinalHrSelfRecord;

      const scopeCheck =
        currentStep && typeof doesApproverMatchApplicantOrgScope === 'function'
          ? doesApproverMatchApplicantOrgScope(req, currentStep.approver_role, {
              employeeId: profile?.employee_id || undefined,
              profileId: profile?.id,
              fullName: profile?.full_name,
              email: profile?.email,
              roles: actorRoleCodes,
              activeRoleCode,
              isDelegated: isDelegatedCurrentStep,
            })
          : { allowed: true, reason: undefined as string | undefined };

      const lockReason = isBlockedSelfApproval
        ? 'Tidak diperbolehkan memproses pengajuan cuti milik sendiri sebelum persetujuan atasan selesai.'
        : !stepValidation.valid
          ? stepValidation.error ||
            'Alur persetujuan berjenjang belum sampai pada giliran wewenang Anda.'
          : !scopeCheck.allowed
            ? scopeCheck.reason ||
              'Permohonan cuti ini berasal dari unit atau divisi di luar wewenang Anda.'
            : '';

      return {
        canProcess: !isBlockedSelfApproval && stepValidation.valid && scopeCheck.allowed,
        isDelegatedCurrentStep,
        lockReason,
        currentStepNum,
      };
    },
    [
      actorRoleCodes,
      activeRoleCode,
      delegations,
      profile?.email,
      profile?.employee_id,
      profile?.full_name,
      profile?.id,
    ]
  );

  // Enforce strict Struktur Organisasi Yayasan unit & division scoping per active approver lens
  const scopedRequests = useMemo(() => {
    if (typeof isRequestVisibleInApproverQueue !== 'function') {
      return requests;
    }
    return requests.filter((r) =>
      isRequestVisibleInApproverQueue(r, {
        employeeId: profile?.employee_id || undefined,
        profileId: profile?.id,
        fullName: profile?.full_name,
        email: profile?.email,
        activeRoles: actorRoleCodes,
        assignedRoles: assignedRoleCodes,
        activeRoleCode,
        delegations,
      })
    );
  }, [
    requests,
    profile?.employee_id,
    profile?.id,
    profile?.full_name,
    profile?.email,
    actorRoleCodes,
    assignedRoleCodes,
    activeRoleCode,
    delegations,
  ]);

  // Filter requests based on tab and search
  const filteredRequests = scopedRequests.filter((r) => {
    const matchSearch =
      searchQuery === '' ||
      r.employee?.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.employee?.employee_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.employee?.unit_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.employee?.division_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.reason.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchSearch) return false;

    if (activeTab === 'queue') {
      return r.status === 'submitted' || r.status === 'in_review';
    }
    return true; // 'all'
  });

  const queueCount = scopedRequests.filter(
    (r) => r.status === 'submitted' || r.status === 'in_review'
  ).length;

  // Pegawai Sedang Cuti Hari Ini (Khusus Admin HR)
  const todayIso = formatLocalIsoDate();

  const onLeaveRequests = useMemo(() => {
    return scopedRequests
      .filter((r) => isRequestActiveOnDate(r, todayIso))
      .sort((a, b) => (a.end_date || '').localeCompare(b.end_date || ''));
  }, [scopedRequests, todayIso]);

  const filteredOnLeaveRequests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return onLeaveRequests;
    return onLeaveRequests.filter(
      (r) =>
        (r.employee?.full_name || '').toLowerCase().includes(q) ||
        (r.employee?.employee_code || '').toLowerCase().includes(q) ||
        (r.employee?.unit_name || '').toLowerCase().includes(q) ||
        (r.employee?.division_name || '').toLowerCase().includes(q) ||
        (r.leave_type?.name || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
    );
  }, [onLeaveRequests, searchQuery]);

  const onLeaveSummary = useMemo(() => {
    let ikhwanCount = 0;
    let akhwatCount = 0;
    for (const r of onLeaveRequests) {
      if (r.institution_id === '22222222-2222-2222-2222-222222222222') {
        akhwatCount += 1;
      } else {
        ikhwanCount += 1;
      }
    }
    return { total: onLeaveRequests.length, ikhwanCount, akhwatCount };
  }, [onLeaveRequests]);

  // Riwayat Cuti & Filter Bulanan (Khusus Admin HR)
  const allHistoricalRequests = useMemo(() => {
    return scopedRequests.filter(isHistoricalLeaveRequest);
  }, [scopedRequests]);

  const availableHistoryYears = useMemo(() => {
    const years = getAvailableHistoryYears(allHistoricalRequests, currentYear);
    if (!years.includes(historyYear)) {
      return [...years, historyYear].sort((a, b) => b - a);
    }
    return years;
  }, [allHistoricalRequests, currentYear, historyYear]);

  const monthlyHistoryRequests = useMemo(() => {
    return allHistoricalRequests
      .filter((r) => isRequestInMonthlyPeriod(r, historyYear, historyMonth))
      .sort((a, b) =>
        (b.start_date || b.updated_at || '').localeCompare(a.start_date || a.updated_at || '')
      );
  }, [allHistoricalRequests, historyYear, historyMonth]);

  const filteredHistoryRequests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return monthlyHistoryRequests.filter((raw) => {
      const r = normalizeReturnedLeaveFields(raw);
      if (historyStatusFilter !== 'all' && r.status !== historyStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (r.employee?.full_name || '').toLowerCase().includes(q) ||
        (r.employee?.employee_code || '').toLowerCase().includes(q) ||
        (r.employee?.unit_name || '').toLowerCase().includes(q) ||
        (r.employee?.division_name || '').toLowerCase().includes(q) ||
        (r.leave_type?.name || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
      );
    });
  }, [monthlyHistoryRequests, historyStatusFilter, searchQuery]);

  const monthlyHistorySummary = useMemo(() => {
    let approvedCount = 0;
    let approvedDays = 0;
    let returnedCount = 0;
    let returnedDays = 0;
    let rejectedOrCancelledCount = 0;
    for (const raw of monthlyHistoryRequests) {
      const r = normalizeReturnedLeaveFields(raw);
      if (r.status === 'returned') {
        returnedCount += 1;
        returnedDays += Math.max(0, r.returned_days ?? r.duration_days ?? 0);
      } else if (r.status === 'approved') {
        approvedCount += 1;
        approvedDays += Math.max(0, r.duration_days || 0);
      } else {
        rejectedOrCancelledCount += 1;
      }
    }
    return {
      total: monthlyHistoryRequests.length,
      approvedCount,
      approvedDays,
      returnedCount,
      returnedDays,
      rejectedOrCancelledCount,
    };
  }, [monthlyHistoryRequests]);

  const activeHistoryPeriodLabel = useMemo(() => {
    if (historyMonth === 'all') {
      return isAr ? `كل الأشهر ${historyYear}` : `Semua Bulan ${historyYear}`;
    }
    const foundMonth = INDONESIAN_MONTHS.find((m) => m.value === historyMonth);
    const monthLabel = foundMonth
      ? isAr
        ? foundMonth.labelAr
        : foundMonth.labelId
      : String(historyMonth);
    return `${monthLabel} ${historyYear}`;
  }, [historyMonth, historyYear, isAr]);

  const handleStepHistoryMonth = useCallback(
    (delta: -1 | 1) => {
      if (historyMonth === 'all') {
        const now = new Date();
        setHistoryMonth(now.getMonth() + 1);
        setHistoryYear(now.getFullYear());
        return;
      }
      const next = historyMonth + delta;
      if (next < 1) {
        setHistoryMonth(12);
        setHistoryYear((y) => y - 1);
      } else if (next > 12) {
        setHistoryMonth(1);
        setHistoryYear((y) => y + 1);
      } else {
        setHistoryMonth(next);
      }
    },
    [historyMonth]
  );

  const handleOpenOverrideForLeaveRequest = useCallback(
    (req: LeaveRequest) => {
      const normalizedReq = normalizeReturnedLeaveFields(req);
      // Strict guard: never re-open refund flow for an already-returned leave request
      if (isLeaveRequestReturned(normalizedReq) || normalizedReq.status !== 'approved') {
        return;
      }
      const matched = employees.find(
        (e) =>
          e.id === normalizedReq.employee_id ||
          (normalizedReq.employee?.employee_code && e.employee_code === normalizedReq.employee.employee_code) ||
          (normalizedReq.employee?.id && e.id === normalizedReq.employee.id)
      );
      if (matched) {
        handleOpenOverrideModal(matched, normalizedReq);
        return;
      }
      const fallbackEmployee: Employee = {
        id: normalizedReq.employee_id,
        institution_id: normalizedReq.institution_id,
        employee_code: normalizedReq.employee?.employee_code || '-',
        full_name: normalizedReq.employee?.full_name || 'Pegawai',
        email: '',
        gender: normalizedReq.institution_id === '22222222-2222-2222-2222-222222222222' ? 'P' : 'L',
        employment_status: 'permanent',
        joined_date: '2024-01-01',
        active: true,
        created_at: normalizedReq.created_at,
        updated_at: normalizedReq.updated_at,
        primary_assignment:
          normalizedReq.employee?.unit_name || normalizedReq.employee?.division_name
            ? {
                id: `asg-${normalizedReq.employee_id}`,
                employee_id: normalizedReq.employee_id,
                institution_id: normalizedReq.institution_id,
                unit_id: '',
                position_id: '',
                is_primary: true,
                effective_from: '2024-01-01',
                created_at: normalizedReq.created_at,
                unit: normalizedReq.employee?.unit_name
                  ? { id: '', name: normalizedReq.employee.unit_name }
                  : undefined,
                division: normalizedReq.employee?.division_name
                  ? { id: '', name: normalizedReq.employee.division_name }
                  : undefined,
              }
            : undefined,
      };
      handleOpenOverrideModal(fallbackEmployee, normalizedReq);
    },
    [employees, employeeOverrides, currentYear]
  );

  const handleUpdateUnitQuota = (unitId: string, newQuota: number) => {
    if (!canConfigureQuota) {
      showNativeAlert(
        'Akses Ditolak: Hanya Admin HR dan Super Admin yang memiliki wewenang untuk mengubah kuota cuti unit & divisi.',
        { type: 'danger', title: 'Otorisasi Ditolak' }
      );
      return;
    }
    const updated = unitLeaveQuotaService.updateUnitQuota(
      unitId,
      newQuota,
      profile?.full_name || 'Admin HR'
    );
    setUnitQuotas(updated);
    setSavedUnitId(unitId);
    setQuotaSaveSuccess(
      `Alhamdulillah! Kuota cuti tahunan unit berhasil diperbarui menjadi ${newQuota} hari/tahun.`
    );
    setTimeout(() => {
      setQuotaSaveSuccess(null);
      setSavedUnitId(null);
    }, 4000);
  };

  const handleSaveLeavePeriod = () => {
    if (!canConfigureQuota) {
      showNativeAlert(
        'Akses Ditolak: Hanya Admin HR dan Super Admin yang memiliki wewenang untuk mengubah rentang waktu cuti tahunan.',
        { type: 'danger', title: 'Otorisasi Ditolak' }
      );
      return;
    }
    const updated = unitLeaveQuotaService.saveAnnualLeavePeriod(
      leavePeriod,
      profile?.full_name || 'Admin HR'
    );
    setLeavePeriod(updated);
    setPeriodSaved(true);
    const formatted = unitLeaveQuotaService.formatAnnualLeavePeriod(updated, isAr ? 'ar' : 'id');
    setQuotaSaveSuccess(
      `Alhamdulillah! Rentang waktu cuti selama setahun berhasil diperbarui: ${formatted}.`
    );
    setTimeout(() => {
      setPeriodSaved(false);
      setQuotaSaveSuccess(null);
    }, 4000);
  };

  const handleResetUnitQuotas = () => {
    if (!canConfigureQuota) {
      showNativeAlert(
        'Akses Ditolak: Hanya Admin HR dan Super Admin yang memiliki wewenang untuk me-reset kuota cuti unit & divisi.',
        { type: 'danger', title: 'Otorisasi Ditolak' }
      );
      return;
    }
    const defaults = unitLeaveQuotaService.resetToDefaults();
    setUnitQuotas(defaults);
    setLeavePeriod(unitLeaveQuotaService.getAnnualLeavePeriod());
    showNativeAlert(
      'Seluruh kuota cuti tahunan unit & divisi beserta rentang waktu cuti telah dikembalikan ke standar awal yayasan.',
      {
        type: 'info',
        title: 'Reset Kuota Cuti Berhasil',
      }
    );
  };

  const filteredUnitQuotas = useMemo(() => {
    if (!quotaSearch.trim()) return unitQuotas;
    const q = quotaSearch.toLowerCase();
    return unitQuotas.filter(
      (item) =>
        item.unitName.toLowerCase().includes(q) ||
        item.divisionName.toLowerCase().includes(q) ||
        item.unitCode.toLowerCase().includes(q)
    );
  }, [unitQuotas, quotaSearch]);

  const groupedQuotasByDivision = useMemo(() => {
    const map = new Map<string, { divisionName: string; units: UnitLeaveQuota[] }>();
    for (const item of filteredUnitQuotas) {
      if (!map.has(item.divisionId)) {
        map.set(item.divisionId, { divisionName: item.divisionName, units: [] });
      }
      map.get(item.divisionId)!.units.push(item);
    }
    return Array.from(map.entries());
  }, [filteredUnitQuotas]);

  const leaveTabs = useMemo(() => {
    if (isAdminHrView && adminHrSection === 'config') {
      return [
        {
          id: 'quota_config' as const,
          icon: SlidersHorizontal,
          label: isAr ? 'تكوين حصص الوحدات' : 'Konfigurasi Kuota Unit & Divisi',
          count: unitQuotas.length,
          visible: canConfigureQuota,
          testId: 'tab-quota-config',
        },
        {
          id: 'employee_overrides' as const,
          icon: UserCog,
          label: isAr ? 'تخصيص رصيد الموظف' : 'Override Jatah Cuti Pegawai',
          count: activeOverridesCount,
          visible: canConfigureQuota,
          testId: 'tab-employee-overrides',
        },
      ].filter((tab) => tab.visible);
    }

    if (usesModernLeaveApprovalsTabs) {
      return [
        {
          id: 'queue' as const,
          icon: Clock,
          label: isAr ? 'في انتظار الموافقة' : 'Antrean Persetujuan',
          count: queueCount > 0 ? queueCount : null,
          visible: true,
          testId: 'tab-leave-queue',
        },
        {
          id: 'on_leave' as const,
          icon: CalendarCheck2,
          label: isAr ? 'الموظفون في إجازة' : 'Pegawai Sedang Cuti',
          count: onLeaveRequests.length,
          visible: true,
          testId: 'tab-employees-on-leave',
        },
        {
          id: 'history' as const,
          icon: History,
          label: isAr ? 'سجل الإجازات' : 'Riwayat Cuti',
          count: monthlyHistoryRequests.length,
          visible: true,
          testId: 'tab-leave-history',
        },
      ];
    }

    return [
      {
        id: 'queue' as const,
        icon: Clock,
        label: isAr ? 'في انتظار الموافقة' : 'Antrean Persetujuan',
        count: queueCount > 0 ? queueCount : null,
        visible: true,
        testId: undefined as string | undefined,
      },
      {
        id: 'all' as const,
        icon: CalendarDays,
        label: isAr ? 'جميع الطلبات' : 'Rekapitulasi Cabang',
        count: scopedRequests.length,
        visible: true,
        testId: undefined as string | undefined,
      },
      {
        id: 'delegations' as const,
        icon: UserCheck,
        label: isAr ? 'تفويض الصلاحيات' : 'Delegasi Wewenang',
        count: delegations.length,
        visible: true,
        testId: undefined as string | undefined,
      },
      {
        id: 'quota_config' as const,
        icon: SlidersHorizontal,
        label: isAr ? 'تكوين حصص الوحدات' : 'Konfigurasi Kuota Unit & Divisi',
        count: unitQuotas.length,
        visible: canConfigureQuota,
        testId: undefined as string | undefined,
      },
      {
        id: 'employee_overrides' as const,
        icon: UserCog,
        label: isAr ? 'تخصيص رصيد الموظف' : 'Override Jatah Cuti Pegawai',
        count: activeOverridesCount,
        visible: canConfigureQuota,
        testId: 'tab-employee-overrides',
      },
    ].filter((tab) => tab.visible);
  }, [
    isAdminHrView,
    usesModernLeaveApprovalsTabs,
    adminHrSection,
    isAr,
    queueCount,
    onLeaveRequests.length,
    monthlyHistoryRequests.length,
    delegations.length,
    unitQuotas.length,
    scopedRequests.length,
    activeOverridesCount,
    canConfigureQuota,
  ]);

  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<
    Partial<Record<AdminLeaveTabId, HTMLButtonElement | null>>
  >({});
  const [tabScrollState, setTabScrollState] = useState({ canPrev: false, canNext: false });

  const updateTabScrollState = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setTabScrollState((prev) => (prev.canPrev || prev.canNext ? { canPrev: false, canNext: false } : prev));
      return;
    }
    const absScroll = Math.abs(el.scrollLeft);
    const canPrev = absScroll > 4;
    const canNext = maxScroll - absScroll > 4;
    setTabScrollState((prev) =>
      prev.canPrev === canPrev && prev.canNext === canNext ? prev : { canPrev, canNext }
    );
  }, []);

  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    updateTabScrollState();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTabScrollState) : null;
    observer?.observe(el);
    window.addEventListener('resize', updateTabScrollState);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateTabScrollState);
    };
  }, [updateTabScrollState, leaveTabs.length, isAr]);

  const handleStepTabScroll = useCallback(
    (direction: 'prev' | 'next') => {
      const el = tabsScrollRef.current;
      if (!el) return;
      const stepDistance = Math.max(180, Math.round(el.clientWidth * 0.65));
      const rtlSign = isAr ? -1 : 1;
      const offset = (direction === 'next' ? 1 : -1) * rtlSign * stepDistance;
      if (typeof el.scrollBy === 'function') {
        el.scrollBy({ left: offset, behavior: 'smooth' });
      } else {
        el.scrollLeft += offset;
      }
    },
    [isAr]
  );

  const handleSelectTab = useCallback(
    (tabId: AdminLeaveTabId) => {
      setActiveTab(tabId);
      const targetButton = tabButtonRefs.current[tabId];
      if (targetButton && typeof targetButton.scrollIntoView === 'function') {
        const tabIndex = leaveTabs.findIndex((t) => t.id === tabId);
        const inlineAlignment: ScrollLogicalPosition =
          tabIndex <= 0 ? 'start' : tabIndex === leaveTabs.length - 1 ? 'end' : 'center';
        targetButton.scrollIntoView({
          behavior: 'smooth',
          inline: inlineAlignment,
          block: 'nearest',
        });
      }
    },
    [leaveTabs]
  );

  const pageTitle = isAdminHrView
    ? adminHrSection === 'config'
      ? isAr
        ? 'إعدادات إجازات الموظفين'
        : 'Konfigurasi Cuti Pegawai'
      : isAr
        ? 'اعتماد الإجازات'
        : 'Persetujuan Cuti'
    : isPimpinanPesantrenView
      ? isAr
        ? 'اعتماد الإجازات'
        : 'Persetujuan Cuti'
      : isAr
        ? 'إدارة واعتماد الإجازات'
        : 'Pusat Persetujuan Izin & Cuti';

  const pageDescription = isAdminHrView
    ? adminHrSection === 'config'
      ? isAr
        ? 'تكوين حصص الوحدات والأقسام وتخصيص أو استرداد رصيد إجازات الموظفين'
        : 'Atur kuota cuti unit & divisi, siklus periode cuti tahunan, serta override penambahan atau pengembalian jatah cuti pegawai'
      : isAr
        ? 'مراجعة طلبات الإجازات، متابعة الموظفين في إجازة حالياً، واستعراض السجل الشهري للإجازات'
        : 'Kelola antrean persetujuan cuti, pantau pegawai yang sedang cuti, dan tinjau riwayat cuti bulanan'
    : isPimpinanPesantrenView
      ? isAr
        ? 'مراجعة طلبات الإجازات، متابعة الموظفين في إجازة حالياً، واستعراض السجل الشهري للإجازات'
        : 'Verifikasi antrean persetujuan cuti, pantau pegawai yang sedang cuti, dan tinjau riwayat cuti bulanan'
      : isAr
        ? 'مراجعة طلبات الإجازات وإدارة تفويض الصلاحيات عبر الفروع'
        : 'Verifikasi pengajuan cuti berjenjang, validasi kuota otomatis, dan pendelegasian wewenang';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <PageHeader
        title={pageTitle}
        description={pageDescription}
        actions={
          <div className="flex items-center gap-2">
            <NativeSelect
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              size="sm"
              className="w-36 sm:w-40"
              aria-label="Filter Cabang"
            >
              <option value="all">Semua Cabang</option>
              <option value="11111111-1111-1111-1111-111111111111">Cabang Ikhwan</option>
              <option value="22222222-2222-2222-2222-222222222222">Cabang Akhwat</option>
            </NativeSelect>

            <button
              type="button"
              onClick={() => loadData({ silent: hasLoadedOnceRef.current })}
              aria-busy={isRefreshing}
              className="w-9 h-9 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>

            {!usesModernLeaveApprovalsTabs && activeTab === 'delegations' && (
              <button
                onClick={() => setIsDelegationModalOpen(true)}
                className="h-9 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'تفويض جديد' : 'Delegasi Baru'}</span>
              </button>
            )}

            {activeTab === 'employee_overrides' && canConfigureQuota && (
              <button
                data-testid="btn-add-override-header"
                onClick={() => handleOpenOverrideModal()}
                className="h-9 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'تخصيص جديد' : 'Atur Override Baru'}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Mobile Sub-Menu Switcher (Khusus Admin HR pada layar kecil / Android APK) */}
      {isAdminHrView && (
        <nav
          data-testid="admin-hr-leave-mobile-switcher"
          aria-label={isAr ? 'أقسام الإجازات' : 'Sub-menu Cuti Admin HR'}
          className="md:hidden p-1 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full flex items-center gap-1 w-full"
        >
          <Link
            to="/leave"
            className={`flex-1 h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              adminHrSection === 'approvals'
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isAr ? 'اعتماد الإجازات' : 'Persetujuan Cuti'}</span>
          </Link>
          <Link
            to="/leave/config"
            className={`flex-1 h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              adminHrSection === 'config'
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isAr ? 'إعدادات الإجازات' : 'Konfigurasi Cuti'}</span>
          </Link>
        </nav>
      )}

      {/* Tabs */}
      <div
        data-testid="leave-approval-tabs"
        role="group"
        aria-label={isAr ? 'علامات تبويب الإجازات' : 'Menu Persetujuan & Pengaturan Cuti'}
        className="p-1 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full flex items-center gap-1.5 w-full sm:w-fit max-w-full"
      >
        {tabScrollState.canPrev && (
          <button
            type="button"
            onClick={() => handleStepTabScroll('prev')}
            aria-label={isAr ? 'التبويبات السابقة' : 'Geser daftar tab ke awal'}
            className="w-9 h-9 shrink-0 rounded-full bg-[var(--nx-canvas)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] inline-flex items-center justify-center active:scale-[0.96] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
          >
            {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}

        <div
          ref={tabsScrollRef}
          onScroll={updateTabScrollState}
          className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth scroll-px-1"
        >
          {leaveTabs.map((tab) => {
            const Icon = tab.icon;
            const isTabActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                type="button"
                data-testid={tab.testId}
                aria-pressed={isTabActive}
                onClick={() => handleSelectTab(tab.id)}
                className={`h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
                  isTabActive
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] leading-none font-semibold nx-tabular ${
                      isTabActive
                        ? 'bg-black/15 border border-white/30 text-white'
                        : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {tabScrollState.canNext && (
          <button
            type="button"
            onClick={() => handleStepTabScroll('next')}
            aria-label={isAr ? 'التبويبات التالية' : 'Geser daftar tab ke akhir'}
            className="w-9 h-9 shrink-0 rounded-full bg-[var(--nx-canvas)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] inline-flex items-center justify-center active:scale-[0.96] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
          >
            {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}
      </div>

      {activeTab === 'quota_config' ? (
        !canConfigureQuota ? (
          <div className="min-h-[40vh] flex items-center justify-center p-6" data-testid="quota-guard-denied">
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-8 max-w-md w-full text-center space-y-4">
              <ShieldAlert className="w-9 h-9 text-[var(--nx-ink)] mx-auto" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[var(--nx-ink)]">
                  Akses Konfigurasi Dibatasi
                </h2>
                <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                  Role akun Anda tidak memiliki kewenangan untuk mengonfigurasi kuota cuti unit dan divisi. Hanya Admin HR dan Super Admin yang berhak mengubah hak kuota cuti.
                </p>
              </div>
            </div>
          </div>
        ) : (
        /* Konfigurasi Kuota Cuti per Unit/Divisi */
        <div className="space-y-4 animate-fadeIn">
          {/* Header Card & Notice */}
          <div className="p-4 rounded-2xl border border-[var(--nx-hairline)] bg-[var(--nx-surface)] space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h2 className="text-sm font-bold text-[var(--nx-ink)]">
                    Konfigurasi Hak Kuota Cuti Tahunan Unit & Divisi
                  </h2>
                  <p className="text-xs text-[var(--nx-ink)]">
                    Kebijakan Ponpes At Tibyan: Cuti Sakit dan Cuti Mendesak seluruhnya memotong kuota Cuti Tahunan pegawai.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetUnitQuotas}
                  className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Reset ke Standar Yayasan"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
              </div>
            </div>

            {quotaSaveSuccess && (
              <div className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs font-medium flex items-center gap-2 animate-fadeIn">
                <Check className="w-4 h-4 text-[var(--nx-ink)]" />
                <span>{quotaSaveSuccess}</span>
              </div>
            )}
          </div>

          {/* Quick Access to Employee Leave Overrides & Past Taken Leave Adjustment */}
          <div
            data-testid="quota-override-shortcut-banner"
            className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5 text-[var(--nx-ink)]"
          >
            <div className="flex items-start gap-3">
              <UserCog className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="nx-card-title text-sm font-bold text-[var(--nx-ink)]">
                    {isAr ? 'تخصيص رصيد الموظف الفردي وقيد الإجازات السابقة' : 'Pencatatan Cuti Terpakai & Override Kuota Perorangan'}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-ink)]">
                    <span aria-hidden="true">•</span>
                    <span>Solusi Mid-Year</span>
                  </span>
                </div>
                <p className="text-[11px] text-[var(--nx-ink)] leading-relaxed max-w-2xl">
                  {isAr
                    ? 'هل ترغب في تسجيل أيام الإجازة التي أخذها الموظف مسبقاً قبل إطلاق النظام، أو تخصيص رصيد سنوي محدد لموظف معين؟'
                    : 'Ingin mencatat hari cuti yang sudah diambil pegawai secara manual sebelum aplikasi berjalan, atau mengubah jatah perorangan?'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
              <button
                type="button"
                data-testid="btn-goto-employee-overrides"
                onClick={() => setActiveTab('employee_overrides')}
                className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Lihat Tab Override Pegawai</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                data-testid="btn-open-override-from-quota"
                onClick={() => handleOpenOverrideModal()}
                className="h-8 px-3.5 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Atur Override Baru</span>
              </button>
            </div>
          </div>

          {/* Konfigurasi Rentang Waktu Cuti Selama Setahun */}
          <div
            data-testid="annual-leave-period-config-card"
            className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-4 relative z-20 hover:z-30 focus-within:z-40 overflow-visible [contain:none]"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[var(--nx-hairline)]">
              <div className="flex items-start sm:items-center gap-2.5">
                <CalendarDays className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-ink)]">
                    {isAr
                      ? 'تكوين فترة الإجازة السنوية (لمدة عام كامل)'
                      : 'Konfigurasi Rentang Waktu Cuti "Selama Setahun"'}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    {isAr
                      ? 'حدد تاريخ وشهر البداية حتى تاريخ وشهر النهاية لدورة الإجازة السنوية'
                      : 'Atur siklus masa berlaku cuti tahunan mulai dari tanggal & bulan berapa hingga tanggal & bulan berapa'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-testid="active-annual-leave-period-badge"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                  <span>
                    Periode Aktif:{' '}
                    {unitLeaveQuotaService.formatAnnualLeavePeriod(leavePeriod, isAr ? 'ar' : 'id')}
                  </span>
                </span>
              </div>
            </div>

            {/* Preset Cepat */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                Preset Cepat:
              </span>
              <button
                type="button"
                onClick={() =>
                  setLeavePeriod((prev) => ({
                    ...prev,
                    startDay: 1,
                    startMonth: 1,
                    endDay: 31,
                    endMonth: 12,
                  }))
                }
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  leavePeriod.startDay === 1 &&
                  leavePeriod.startMonth === 1 &&
                    leavePeriod.endDay === 31 &&
                    leavePeriod.endMonth === 12
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                Tahun Kalender (1 Januari – 31 Desember)
              </button>
              <button
                type="button"
                onClick={() =>
                  setLeavePeriod((prev) => ({
                    ...prev,
                    startDay: 1,
                    startMonth: 7,
                    endDay: 30,
                    endMonth: 6,
                  }))
                }
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  leavePeriod.startDay === 1 &&
                  leavePeriod.startMonth === 7 &&
                  leavePeriod.endDay === 30 &&
                  leavePeriod.endMonth === 6
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                Tahun Ajaran Pesantren (1 Juli – 30 Juni)
              </button>
            </div>

            {/* Pemilih Tanggal & Bulan Mulai s.d. Tanggal & Bulan Berakhir */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative z-20 overflow-visible">
              {/* Mulai Dari */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5 relative z-10 hover:z-30 focus-within:z-40 overflow-visible [transform:none]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-ink)]">
                    {isAr ? 'يبدأ من (تاريخ وشهر البداية)' : 'Mulai Dari (Tanggal & Bulan)'}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                    {leavePeriod.startDay}{' '}
                    {INDONESIAN_MONTHS.find((m) => m.value === leavePeriod.startMonth)?.labelId}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 relative z-10 overflow-visible">
                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-ink)]">
                      Tanggal Mulai
                    </label>
                    <NativeSelect
                      aria-label="Tanggal Mulai Cuti"
                      value={String(leavePeriod.startDay)}
                      onChange={(e) =>
                        setLeavePeriod((prev) => ({
                          ...prev,
                          startDay: Number(e.target.value),
                        }))
                      }
                      size="sm"
                      fullWidth
                    >
                      {Array.from(
                        { length: getDaysInMonth(leavePeriod.startMonth) },
                        (_, idx) => idx + 1
                      ).map((day) => (
                        <option key={day} value={String(day)}>
                          Tanggal {day}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-ink)]">
                      Bulan Mulai
                    </label>
                    <NativeSelect
                      aria-label="Bulan Mulai Cuti"
                      value={String(leavePeriod.startMonth)}
                      onChange={(e) => {
                        const newMonth = Number(e.target.value);
                        const maxD = getDaysInMonth(newMonth);
                        setLeavePeriod((prev) => ({
                          ...prev,
                          startMonth: newMonth,
                          startDay: Math.min(prev.startDay, maxD),
                        }));
                      }}
                      size="sm"
                      fullWidth
                    >
                      {INDONESIAN_MONTHS.map((m) => (
                        <option key={m.value} value={String(m.value)}>
                          {isAr ? m.labelAr : m.labelId}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
              </div>

              {/* Hingga */}
              <div className="p-3.5 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5 relative z-10 hover:z-30 focus-within:z-40 overflow-visible [transform:none]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-ink)]">
                    {isAr ? 'حتى (تاريخ وشهر النهاية)' : 'Hingga (Tanggal & Bulan)'}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                    {leavePeriod.endDay}{' '}
                    {INDONESIAN_MONTHS.find((m) => m.value === leavePeriod.endMonth)?.labelId}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 relative z-10 overflow-visible">
                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-ink)]">
                      Tanggal Berakhir
                    </label>
                    <NativeSelect
                      aria-label="Tanggal Berakhir Cuti"
                      value={String(leavePeriod.endDay)}
                      onChange={(e) =>
                        setLeavePeriod((prev) => ({
                          ...prev,
                          endDay: Number(e.target.value),
                        }))
                      }
                      size="sm"
                      fullWidth
                    >
                      {Array.from(
                        { length: getDaysInMonth(leavePeriod.endMonth) },
                        (_, idx) => idx + 1
                      ).map((day) => (
                        <option key={day} value={String(day)}>
                          Tanggal {day}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-ink)]">
                      Bulan Berakhir
                    </label>
                    <NativeSelect
                      aria-label="Bulan Berakhir Cuti"
                      value={String(leavePeriod.endMonth)}
                      onChange={(e) => {
                        const newMonth = Number(e.target.value);
                        const maxD = getDaysInMonth(newMonth);
                        setLeavePeriod((prev) => ({
                          ...prev,
                          endMonth: newMonth,
                          endDay: Math.min(prev.endDay, maxD),
                        }));
                      }}
                      size="sm"
                      fullWidth
                    >
                      {INDONESIAN_MONTHS.map((m) => (
                        <option key={m.value} value={String(m.value)}>
                          {isAr ? m.labelAr : m.labelId}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Simpan Rentang Waktu */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[var(--nx-hairline)] relative z-0">
              <p className="text-[11px] text-[var(--nx-ink)]">
                Rentang waktu berlaku selama setahun penuh:{' '}
                <strong className="text-[var(--nx-ink)]">
                  {unitLeaveQuotaService.formatAnnualLeavePeriod(leavePeriod, isAr ? 'ar' : 'id')}
                </strong>
              </p>

              {periodSaved ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)] animate-fadeIn">
                  <Check className="w-3.5 h-3.5" />
                  <span>Rentang Waktu Tersimpan</span>
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="save-leave-period-btn"
                  onClick={handleSaveLeavePeriod}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center justify-center gap-1.5 cursor-pointer self-end sm:self-auto transition-colors"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ فترة الإجازة' : 'Simpan Rentang Waktu'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Search Filter Bar & Unit List or Empty State */}
          {unitQuotas.length === 0 ? (
            <div
              data-testid="empty-unit-quota-card"
              className="p-8 sm:p-12 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-center space-y-4 animate-fadeIn"
            >
              <Building2 className="w-9 h-9 text-[var(--nx-ink)] mx-auto" />
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-base font-bold text-[var(--nx-ink)]">
                  {isAr
                    ? 'لم يتم تكوين أي وحدة أو قسم بعد'
                    : 'Belum Ada Unit dalam Struktur Organisasi'}
                </h3>
                <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                  {isAr
                    ? 'لا توجد وحدات أو أقسام مضافة بعد في الهيكل التنظيمي للمؤسسة. بمجرد إضافة وحدات العمل عبر قائمة الهيكل التنظيمي، ستظهر حصص الإجازات هنا تلقائياً لتهيئتها.'
                    : 'Struktur organisasi yayasan saat ini belum memiliki unit kerja aktif yang ditambahkan oleh Admin HR maupun Super Admin. Setelah unit kerja ditambahkan pada hierarki divisi di menu Struktur Organisasi, kuota cuti tahunan per unit akan otomatis muncul di sini untuk dikonfigurasi.'}
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to="/organization"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 transition-colors cursor-pointer"
                >
                  <Building2 className="w-4 h-4" />
                  <span>{isAr ? 'الانتقال إلى الهيكل التنظيمي' : 'Ke Menu Struktur Organisasi'}</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Search Filter Bar */}
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                  <input
                    type="text"
                    value={quotaSearch}
                    onChange={(e) => setQuotaSearch(e.target.value)}
                    placeholder="Cari divisi, nama unit, atau kode unit..."
                    className="w-full ps-10 pe-4 py-2 rounded-full text-xs neuo-search-input text-[var(--nx-ink)]"
                  />
                </div>
                {quotaSearch && (
                  <button
                    type="button"
                    onClick={() => setQuotaSearch('')}
                    className="text-xs text-[var(--nx-ink)] font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Grouped Units by Division */}
              <div className="space-y-4">
                {groupedQuotasByDivision.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-center text-xs text-[var(--nx-ink)]">
                    Tidak ada unit atau divisi yang cocok dengan pencarian "{quotaSearch}".
                  </div>
                ) : (
                  groupedQuotasByDivision.map(([divisionId, group]) => (
                    <div
                      key={divisionId}
                      className="rounded-2xl bg-[var(--nx-surface)] overflow-hidden border border-[var(--nx-hairline)]"
                    >
                      {/* Division Header */}
                      <div className="p-4 bg-[var(--nx-field)] border-b border-[var(--nx-hairline)] flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[var(--nx-ink)]" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--nx-ink)]">
                            {group.divisionName}
                          </h3>
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                          {group.units.length} Unit
                        </span>
                      </div>

                      {/* Units List */}
                      <div className="divide-y divide-[var(--nx-hairline)]">
                        {group.units.map((unit) => {
                          const isRecentlySaved = savedUnitId === unit.unitId;

                          return (
                            <div
                              key={unit.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--nx-surface-soft)] transition-colors"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-[var(--nx-ink)]">
                                    {unit.unitName}
                                  </span>
                                  <span className="text-[10px] font-mono font-semibold text-[var(--nx-ink)]">
                                    · {unit.unitCode}
                                  </span>
                                  <span className="text-[10px] font-medium text-[var(--nx-ink)]">
                                    · Termasuk Cuti Sakit & Mendesak
                                  </span>
                                </div>
                                {unit.description && (
                                  <p className="text-[11px] text-[var(--nx-ink)]">
                                    {unit.description}
                                  </p>
                                )}
                              </div>

                              {/* Quota Stepper & Save */}
                              <div className="flex items-center gap-2.5 self-end sm:self-auto shrink-0">
                                <div className="flex items-center bg-[var(--nx-field)] rounded-full p-1 border border-[var(--nx-hairline)]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateUnitQuota(
                                        unit.unitId,
                                        Math.max(1, unit.annualLeaveQuota - 1)
                                      )
                                    }
                                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer transition-colors"
                                    title="Kurangi 1 hari"
                                  >
                                    -
                                  </button>
                                  <span className="w-10 text-center font-mono font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                                    {unit.annualLeaveQuota}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateUnitQuota(
                                        unit.unitId,
                                        Math.min(60, unit.annualLeaveQuota + 1)
                                      )
                                    }
                                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer transition-colors"
                                    title="Tambah 1 hari"
                                  >
                                    +
                                  </button>
                                </div>
                                <span className="text-xs font-semibold text-[var(--nx-ink)] me-2">Hari</span>

                                {isRecentlySaved ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--nx-ink)] animate-fadeIn">
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Tersimpan</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateUnitQuota(unit.unitId, unit.annualLeaveQuota)
                                    }
                                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 cursor-pointer transition-colors"
                                  >
                                    Terapkan
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
        )
      ) : activeTab === 'employee_overrides' ? (
        !canConfigureQuota ? (
          <div className="min-h-[40vh] flex items-center justify-center p-6" data-testid="override-guard-denied">
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-8 max-w-md w-full text-center space-y-4">
              <ShieldAlert className="w-9 h-9 text-[var(--nx-ink)] mx-auto" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[var(--nx-ink)]">
                  Akses Override Dibatasi
                </h2>
                <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                  Role akun Anda tidak memiliki kewenangan untuk meng-override kuota dan jatah cuti pegawai perorangan. Hanya Admin HR dan Super Admin yang berhak.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5 animate-fadeIn" data-testid="employee-overrides-section">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                    Total Pegawai
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    {employees.length}
                  </div>
                  <span className="text-[11px] text-[var(--nx-ink)]">Seluruh unit & divisi</span>
                </div>
                <Building2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                    Jatah Di-Override
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    {activeOverridesCount}
                  </div>
                  <span className="text-[11px] text-[var(--nx-ink)]">Mendapat jatah cuti khusus</span>
                </div>
                <RiUserSettingsLine className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                    Cuti Tercatat HR
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    {totalAdjustedTakenDays} <span className="text-sm font-medium text-[var(--nx-ink)]">Hari</span>
                  </div>
                  <span className="text-[11px] text-[var(--nx-ink)]">Cuti manual sebelum sistem</span>
                </div>
                <Clock className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                    Standar Kuota Yayasan
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                    12 <span className="text-sm font-medium text-[var(--nx-ink)]">Hari / Thn</span>
                  </div>
                  <span className="text-[11px] text-[var(--nx-ink)]">Acuan umum cuti tahunan</span>
                </div>
                <CalendarDays className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              </div>
            </div>

            {/* Banner Informasi & CTA */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <UserCog className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-ink)]">
                    Kebijakan Override Jatah Cuti Perorangan Pegawai & Pengembalian Jatah Cuti
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--nx-ink)] leading-relaxed max-w-2xl">
                    Admin HR dapat menambah atau menyesuaikan hak kuota cuti tahunan perorangan, mencatat cuti manual, serta mengembalikan jatah cuti pegawai yang sebelumnya sudah disetujui pada alur akhir oleh Admin HR. Sisa saldo cuti pegawai otomatis diperbarui secara transparan dan akurat.
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="btn-add-override"
                onClick={() => handleOpenOverrideModal()}
                className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center gap-1.5 shrink-0 self-end md:self-auto cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Atur Override Pegawai</span>
              </button>
            </div>

            {/* Filter Toolbar */}
            <div className="p-3.5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[var(--nx-ink)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={overrideSearchQuery}
                  onChange={(e) => setOverrideSearchQuery(e.target.value)}
                  placeholder="Cari nama pegawai, NIP, atau unit kerja..."
                  className="w-full ps-9 pe-3 py-2 text-xs rounded-full neuo-search-input text-[var(--nx-ink)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <NativeSelect
                  aria-label="Filter Status Override"
                  value={overrideStatusFilter}
                  onChange={(e) =>
                    setOverrideStatusFilter(
                      e.target.value as 'all' | 'override_only' | 'standard_only'
                    )
                  }
                  size="sm"
                  className="w-full sm:w-60"
                >
                  <option value="all">Semua Pegawai ({employees.length})</option>
                  <option value="override_only">Hanya Override Aktif ({activeOverridesCount})</option>
                  <option value="standard_only">Hanya Standar Unit ({employees.length - activeOverridesCount})</option>
                </NativeSelect>
              </div>
            </div>

            {/* Employees Table with Side-Scroll and Dark Emerald Accent Header */}
            <div className="rounded-2xl bg-[var(--nx-surface)] overflow-hidden border border-[var(--nx-hairline)]">
              {filteredEmployeesForOverride.length > 0 && (
                <TableSideScrollSlider
                  position="top"
                  testIdPrefix="leave-override-table-slider"
                  scrollPercent={overrideTableScroll.scrollPercent}
                  canScrollLeft={overrideTableScroll.canScrollLeft}
                  canScrollRight={overrideTableScroll.canScrollRight}
                  onScrollLeft={overrideTableScroll.handleScrollLeft}
                  onScrollRight={overrideTableScroll.handleScrollRight}
                  onScrollToStart={overrideTableScroll.handleScrollToStart}
                  onScrollToEnd={overrideTableScroll.handleScrollToEnd}
                  onSliderChange={overrideTableScroll.handleSliderChange}
                  onWheel={overrideTableScroll.handleSliderBarWheel}
                  startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: No & Nama)'}
                  endLabel={isAr ? 'الطرف الأيسر (الإجراءات)' : 'Ujung Kanan (Status & Aksi Terlihat)'}
                  isAr={isAr}
                />
              )}

              {filteredEmployeesForOverride.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--nx-ink)]">
                  Tidak ada pegawai yang cocok dengan filter atau kata kunci pencarian.
                </div>
              ) : (
                <div
                  ref={overrideTableScroll.containerRef}
                  onScroll={overrideTableScroll.handleContainerScroll}
                  className="overflow-x-auto"
                >
                  <table className="min-w-[1100px] w-full text-start border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#064e3b] dark:bg-[#022c22] border-none whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-white">
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-start min-w-[220px]">
                          Pegawai
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-start min-w-[180px]">
                          Cabang & Unit
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-center min-w-[140px]">
                          Jatah Tahunan
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-center min-w-[160px]">
                          Cuti Sudah Diambil
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-center min-w-[150px]">
                          Sisa Cuti Tersedia
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-start min-w-[220px]">
                          Catatan / Alasan
                        </th>
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white py-3.5 px-4 font-semibold uppercase tracking-wider text-end min-w-[140px]">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nx-hairline)]">
                      {filteredEmployeesForOverride.map((emp) => {
                        const override = employeeOverrides.find(
                          (o) =>
                            (o.employee_id === emp.id ||
                              (emp.employee_code && o.employee_id === emp.employee_code) ||
                              (emp.full_name && o.employee_id?.toLowerCase() === emp.full_name.toLowerCase())) &&
                            o.year === currentYear
                        );
                        const { unitName, divName } = getEmployeeUnitAndDiv(emp);
                        const standardQuota = unitLeaveQuotaService.getQuotaForUnit(
                          unitName,
                          divName
                        );
                        const effectiveQuota = override
                          ? override.annual_leave_quota
                          : standardQuota;
                        const diff = override ? effectiveQuota - standardQuota : 0;
                        const branchName =
                          emp.institution_id === '22222222-2222-2222-2222-222222222222'
                            ? 'Cabang Akhwat'
                            : 'Cabang Ikhwan';

                        const { approvedSystemDays, pendingSystemDays, returnedSystemDays } =
                          summarizeEmployeeAnnualLeaveUsage(emp);

                        const usedAdjustment = override?.used_leave_adjustment || 0;
                        const totalUsedDays = Math.max(0, usedAdjustment + approvedSystemDays);
                        const remainingDays = Math.max(0, effectiveQuota - totalUsedDays - pendingSystemDays);
                        const totalReturnedDisplayDays =
                          returnedSystemDays + (usedAdjustment < 0 ? Math.abs(usedAdjustment) : 0);

                        return (
                          <tr
                            key={emp.id}
                            className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] flex items-center justify-center font-bold text-xs text-[var(--nx-ink)] shrink-0">
                                  {emp.full_name.charAt(0)}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-[var(--nx-ink)] truncate">
                                    {emp.full_name}
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-ink)] font-mono nx-tabular">
                                    {emp.employee_code || '-'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="text-[11px] font-semibold text-[var(--nx-ink)]">
                                {unitName || divName || 'Belum Dikonfigurasi'}
                              </div>
                              <div className="text-[11px] text-[var(--nx-ink)]">{branchName}</div>
                            </td>

                            <td className="py-3 px-4 text-center">
                              {override ? (
                                <div className="inline-flex flex-col items-center">
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--nx-ink)] nx-tabular">
                                    <RiUserSettingsLine className="w-3.5 h-3.5" />
                                    <span>{effectiveQuota} Hari</span>
                                  </span>
                                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] mt-0.5 nx-tabular">
                                    {diff > 0 ? `+${diff}` : diff} hr vs standar ({standardQuota})
                                  </span>
                                </div>
                              ) : (
                                <div className="inline-flex flex-col items-center">
                                  <span className="text-xs font-semibold text-[var(--nx-ink)] nx-tabular">
                                    {effectiveQuota} Hari
                                  </span>
                                  <span className="text-[11px] text-[var(--nx-ink)] mt-0.5">{unitName || divName ? 'Standar Unit' : 'Standar Yayasan'}</span>
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              {totalUsedDays > 0 || totalReturnedDisplayDays > 0 ? (
                                <div className="inline-flex flex-col items-center">
                                  <span className="text-xs font-semibold text-[var(--nx-ink)] nx-tabular">
                                    {totalUsedDays} Hari
                                  </span>
                                  {usedAdjustment > 0 && (
                                    <span className="text-[11px] font-medium text-[var(--nx-ink)] mt-0.5 whitespace-nowrap nx-tabular">
                                      {usedAdjustment} hr tercatat HR {approvedSystemDays > 0 ? `+ ${approvedSystemDays} sistem` : ''}
                                    </span>
                                  )}
                                  {totalReturnedDisplayDays > 0 && (
                                    <span className="text-[11px] font-medium text-[var(--nx-ink)] mt-0.5 whitespace-nowrap nx-tabular">
                                      Dikembalikan HR: +{totalReturnedDisplayDays} hr
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="font-mono nx-tabular text-[var(--nx-ink)] text-xs">0 Hari</span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex flex-col items-center">
                                <span className="text-xs font-semibold nx-tabular text-[var(--nx-ink)]">
                                  {remainingDays} Hari
                                </span>
                                {pendingSystemDays > 0 && (
                                  <span className="text-[11px] text-[var(--nx-ink)] mt-0.5 nx-tabular">
                                    ({pendingSystemDays} hr pending)
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 max-w-xs">
                              {override ? (
                                <div className="space-y-0.5">
                                  <div className="text-[11px] text-[var(--nx-ink)] font-medium line-clamp-2">
                                    {override.reason}
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-ink)]">
                                    Oleh: {override.updated_by || 'Admin HR'}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[var(--nx-ink)] italic">
                                  Mengikuti jatah standar unit
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  data-testid={`btn-override-${emp.id}`}
                                  onClick={() => handleOpenOverrideModal(emp)}
                                  className="h-8 px-3 rounded-full text-xs font-semibold bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center cursor-pointer transition-colors"
                                  title="Atur Override Jatah Cuti & Cuti Terpakai"
                                >
                                  {override ? 'Edit Override' : 'Atur Override'}
                                </button>
                                {override && (
                                  <button
                                    type="button"
                                    data-testid={`btn-reset-override-${emp.id}`}
                                    onClick={() => handleResetEmployeeOverride(emp)}
                                    className="p-1.5 rounded-full bg-transparent text-[var(--nx-ink)] hover:bg-[var(--nx-field)] cursor-pointer transition-colors"
                                    title="Reset ke Standar Unit"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {filteredEmployeesForOverride.length > 5 && (
                <TableSideScrollSlider
                  position="bottom"
                  testIdPrefix="leave-override-table-slider"
                  scrollPercent={overrideTableScroll.scrollPercent}
                  canScrollLeft={overrideTableScroll.canScrollLeft}
                  canScrollRight={overrideTableScroll.canScrollRight}
                  onScrollLeft={overrideTableScroll.handleScrollLeft}
                  onScrollRight={overrideTableScroll.handleScrollRight}
                  onScrollToStart={overrideTableScroll.handleScrollToStart}
                  onScrollToEnd={overrideTableScroll.handleScrollToEnd}
                  onSliderChange={overrideTableScroll.handleSliderChange}
                  onWheel={overrideTableScroll.handleSliderBarWheel}
                  startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: No & Nama)'}
                  endLabel={isAr ? 'الطرف الأيسر (الإجراءات)' : 'Ujung Kanan (Status & Aksi Terlihat)'}
                  isAr={isAr}
                />
              )}
            </div>
          </div>
        )
      ) : activeTab === 'on_leave' && usesModernLeaveApprovalsTabs ? (
        /* Pegawai Sedang Cuti Hari Ini (Admin HR & Pimpinan Pesantren) */
        <div className="space-y-4 animate-fadeIn" data-testid="employees-on-leave-section">
          {/* Ringkasan KPI Pegawai Sedang Cuti */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'في إجازة اليوم' : 'Sedang Cuti Hari Ini'}
                </span>
                <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {onLeaveSummary.total}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  {new Date(`${todayIso}T00:00:00`).toLocaleDateString(isAr ? 'ar-SA' : 'id-ID', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <CalendarCheck2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'فرع الإخوان' : 'Cabang Ikhwan'}
                </span>
                <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {onLeaveSummary.ikhwanCount}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)]">
                  {isAr ? 'موظف في إجازة' : 'Pegawai sedang cuti'}
                </span>
              </div>
              <Building2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'فرع الأخوات' : 'Cabang Akhwat'}
                </span>
                <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {onLeaveSummary.akhwatCount}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)]">
                  {isAr ? 'موظفة في إجازة' : 'Pegawai sedang cuti'}
                </span>
              </div>
              <Building2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                startTransition(() => setSearchQuery(val));
              }}
              placeholder={
                isAr
                  ? 'ابحث بالاسم أو الرقم الوظيفي أو الوحدة...'
                  : 'Cari pegawai sedang cuti berdasarkan nama, NIP, unit, atau alasan...'
              }
              className="w-full ps-9 pe-3 py-2.5 text-xs rounded-full neuo-search-input text-[var(--nx-ink)]"
            />
          </div>

          {isLoading ? (
            <SectionLoadingState label="Memuat data pegawai sedang cuti..." />
          ) : filteredOnLeaveRequests.length === 0 ? (
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-12 text-center space-y-3">
              <CalendarCheck2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                {isAr
                  ? 'لا يوجد موظفون في إجازة اليوم'
                  : 'Tidak Ada Pegawai Sedang Cuti Hari Ini'}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
                {isAr
                  ? 'جميع الموظفين ضمن النطاق المحدد متاحون للعمل اليوم.'
                  : 'Seluruh pegawai sesuai filter cabang dan pencarian tidak sedang menjalani masa cuti hari ini.'}
              </p>
            </div>
          ) : (
            <div className="bg-[var(--nx-surface)] rounded-2xl overflow-hidden border border-[var(--nx-hairline)]">
              <TableSideScrollSlider
                position="top"
                testIdPrefix="leave-on-leave-table-slider"
                scrollPercent={onLeaveTableScroll.scrollPercent}
                canScrollLeft={onLeaveTableScroll.canScrollLeft}
                canScrollRight={onLeaveTableScroll.canScrollRight}
                onScrollLeft={onLeaveTableScroll.handleScrollLeft}
                onScrollRight={onLeaveTableScroll.handleScrollRight}
                onScrollToStart={onLeaveTableScroll.handleScrollToStart}
                onScrollToEnd={onLeaveTableScroll.handleScrollToEnd}
                onSliderChange={onLeaveTableScroll.handleSliderChange}
                onWheel={onLeaveTableScroll.handleSliderBarWheel}
                startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: Pegawai)'}
                endLabel={isAr ? 'الطرف الأيسر (العودة للعمل)' : 'Ujung Kanan (Progres & Kembali Kerja)'}
                isAr={isAr}
              />

              <div
                ref={onLeaveTableScroll.containerRef}
                onScroll={onLeaveTableScroll.handleContainerScroll}
                className="overflow-x-auto"
              >
                <table className="min-w-[960px] w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#064e3b] dark:bg-[#022c22] border-none whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-white">
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[200px]">
                        Pegawai
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[170px]">
                        Cabang & Unit
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[200px]">
                        Jenis & Alasan
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[170px]">
                        Periode Cuti
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[160px]">
                        Progres Cuti
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-end min-w-[140px]">
                        Kembali Bekerja
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-hairline)]">
                    {filteredOnLeaveRequests.map((req) => {
                      const progress = computeOnLeaveDayProgress(req, todayIso);
                      const branchLabel =
                        req.institution_id === '22222222-2222-2222-2222-222222222222'
                          ? 'Cabang Akhwat'
                          : 'Cabang Ikhwan';
                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-[var(--nx-ink)]">
                              {req.employee?.full_name || '-'}
                            </div>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {req.employee?.employee_code || '-'}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="text-[11px] font-semibold text-[var(--nx-ink)]">
                              {[req.employee?.unit_name, req.employee?.division_name]
                                .filter(Boolean)
                                .join(' • ') || 'Unit Kerja'}
                            </div>
                            <div className="text-[10px] text-[var(--nx-ink)] opacity-75">
                              {branchLabel}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[9px] font-semibold text-[var(--nx-ink)] uppercase">
                              {req.leave_type?.name || 'Cuti Tahunan'}
                            </span>
                            <div className="text-[var(--nx-ink)] font-medium truncate max-w-[220px]">
                              {req.reason}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="font-semibold text-[var(--nx-ink)] nx-tabular">
                              {req.duration_days} Hari
                            </span>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                              <span>
                                Hari ke-{progress.dayNumber} dari {progress.totalDays}
                              </span>
                            </span>
                            <div className="text-[10px] text-[var(--nx-ink)] opacity-75 nx-tabular mt-0.5">
                              {progress.isLastDay
                                ? 'Hari terakhir cuti'
                                : `Sisa ${progress.remainingDays} hari lagi`}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-end">
                            <span className="font-semibold text-[var(--nx-ink)] nx-tabular">
                              {new Date(`${progress.returnDateIso}T00:00:00`).toLocaleDateString(
                                isAr ? 'ar-SA' : 'id-ID',
                                { day: '2-digit', month: 'short', year: 'numeric' }
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'history' && usesModernLeaveApprovalsTabs ? (
        /* Riwayat Cuti & Filter Riwayat Bulanan (Month Picker — Admin HR & Pimpinan Pesantren) */
        <div className="space-y-4 animate-fadeIn" data-testid="leave-history-section">
          {/* Toolbar Filter Riwayat Bulanan (Month Picker) */}
          <div
            data-testid="leave-history-monthly-toolbar"
            className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3 relative z-20 overflow-visible"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  data-testid="btn-history-prev-month"
                  onClick={() => handleStepHistoryMonth(-1)}
                  aria-label={isAr ? 'الشهر السابق' : 'Bulan Sebelumnya'}
                  title={isAr ? 'الشهر السابق' : 'Bulan Sebelumnya'}
                  className="w-9 h-9 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>

                <input
                  type="month"
                  data-testid="history-month-picker"
                  aria-label={isAr ? 'اختيار الشهر والسنة' : 'Month Picker Riwayat Bulanan'}
                  title={isAr ? 'اختيار الشهر والسنة' : 'Pilih Bulan & Tahun (Month Picker)'}
                  value={
                    historyMonth === 'all'
                      ? ''
                      : `${historyYear}-${String(historyMonth).padStart(2, '0')}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setHistoryMonth('all');
                      return;
                    }
                    const [yrStr, moStr] = val.split('-');
                    const parsedYear = Number(yrStr);
                    const parsedMonth = Number(moStr);
                    if (
                      !Number.isNaN(parsedYear) &&
                      !Number.isNaN(parsedMonth) &&
                      parsedMonth >= 1 &&
                      parsedMonth <= 12
                    ) {
                      setHistoryYear(parsedYear);
                      setHistoryMonth(parsedMonth);
                    }
                  }}
                  className="h-9 px-3 rounded-full text-xs font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] nx-tabular focus:outline-none focus:ring-2 focus:ring-[var(--nx-focus)] cursor-pointer"
                />

                <NativeSelect
                  data-testid="history-month-select"
                  aria-label={isAr ? 'اختر شهر السجل' : 'Pilih Bulan Riwayat'}
                  value={String(historyMonth)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHistoryMonth(val === 'all' ? 'all' : Number(val));
                  }}
                  size="sm"
                  className="w-36"
                >
                  <option value="all">{isAr ? 'كل الأشهر' : 'Semua Bulan'}</option>
                  {INDONESIAN_MONTHS.map((m) => (
                    <option key={m.value} value={String(m.value)}>
                      {isAr ? m.labelAr : m.labelId}
                    </option>
                  ))}
                </NativeSelect>

                <NativeSelect
                  data-testid="history-year-select"
                  aria-label={isAr ? 'اختر سنة السجل' : 'Pilih Tahun Riwayat'}
                  value={String(historyYear)}
                  onChange={(e) => setHistoryYear(Number(e.target.value) || currentYear)}
                  size="sm"
                  className="w-24"
                >
                  {availableHistoryYears.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr}
                    </option>
                  ))}
                </NativeSelect>

                <button
                  type="button"
                  data-testid="btn-history-next-month"
                  onClick={() => handleStepHistoryMonth(1)}
                  aria-label={isAr ? 'الشهر التالي' : 'Bulan Berikutnya'}
                  title={isAr ? 'الشهر التالي' : 'Bulan Berikutnya'}
                  className="w-9 h-9 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  data-testid="btn-history-current-month"
                  onClick={() => {
                    const now = new Date();
                    setHistoryMonth(now.getMonth() + 1);
                    setHistoryYear(now.getFullYear());
                  }}
                  className="h-9 px-3.5 rounded-full text-xs font-semibold bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] cursor-pointer transition-colors"
                >
                  {isAr ? 'هذا الشهر' : 'Bulan Ini'}
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <NativeSelect
                  data-testid="history-status-select"
                  aria-label={isAr ? 'تصفية حالة السجل' : 'Filter Status Riwayat'}
                  value={historyStatusFilter}
                  onChange={(e) =>
                    setHistoryStatusFilter(
                      e.target.value as 'all' | 'approved' | 'returned' | 'rejected' | 'cancelled'
                    )
                  }
                  size="sm"
                  className="w-40"
                >
                  <option value="all">{isAr ? 'جميع الحالات' : 'Semua Status'}</option>
                  <option value="approved">{isAr ? 'مقبول' : 'Disetujui'}</option>
                  <option value="returned">{isAr ? 'مسترد' : 'Dikembalikan'}</option>
                  <option value="rejected">{isAr ? 'مرفوض' : 'Ditolak'}</option>
                  <option value="cancelled">{isAr ? 'ملغي' : 'Dibatalkan'}</option>
                </NativeSelect>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  startTransition(() => setSearchQuery(val));
                }}
                placeholder={
                  isAr
                    ? 'ابحث في سجل الإجازات بالاسم أو الرقم الوظيفي أو السبب...'
                    : 'Cari riwayat cuti berdasarkan nama pegawai, NIP, unit, atau alasan...'
                }
                className="w-full ps-9 pe-3 py-2 text-xs rounded-full neuo-search-input text-[var(--nx-ink)]"
              />
            </div>
          </div>

          {/* Ringkasan Bulanan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'إجمالي السجل' : 'Total Riwayat'}
                </span>
                <div
                  data-testid="history-summary-total"
                  className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular"
                >
                  {monthlyHistorySummary.total}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)]">{activeHistoryPeriodLabel}</span>
              </div>
              <History className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'الإجازات المعتمدة' : 'Disetujui Final'}
                </span>
                <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {monthlyHistorySummary.approvedCount}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  Total {monthlyHistorySummary.approvedDays} hari cuti
                </span>
              </div>
              <CheckCircle2 className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'الرصيد المسترد' : 'Dikembalikan'}
                </span>
                <div
                  data-testid="history-summary-returned"
                  className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular"
                >
                  {monthlyHistorySummary.returnedCount}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                  +{monthlyHistorySummary.returnedDays} hari dikembalikan HR
                </span>
              </div>
              <RotateCcw className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>

            <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--nx-ink)] uppercase tracking-wider block mb-1">
                  {isAr ? 'مرفوض / ملغي' : 'Ditolak / Dibatalkan'}
                </span>
                <div className="text-2xl font-semibold text-[var(--nx-ink)] nx-tabular">
                  {monthlyHistorySummary.rejectedOrCancelledCount}
                </div>
                <span className="text-[11px] text-[var(--nx-ink)]">
                  {isAr ? 'ضمن الفترة المحددة' : 'Pada periode terpilih'}
                </span>
              </div>
              <CalendarDays className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
            </div>
          </div>

          {isLoading ? (
            <SectionLoadingState label="Memuat riwayat cuti bulanan..." />
          ) : filteredHistoryRequests.length === 0 ? (
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-12 text-center space-y-3">
              <History className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                {isAr
                  ? `لا يوجد سجل إجازات في ${activeHistoryPeriodLabel}`
                  : `Tidak Ada Riwayat Cuti pada ${activeHistoryPeriodLabel}`}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] max-w-md mx-auto">
                {isAr
                  ? 'يمكنك اختيار شهر آخر أو عرض جميع الأشهر لهذا العام.'
                  : 'Pilih bulan lain pada filter di atas atau tampilkan semua bulan untuk melihat riwayat cuti tahun berjalan.'}
              </p>
              {historyMonth !== 'all' && (
                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="btn-history-show-all-months"
                    onClick={() => setHistoryMonth('all')}
                    className="h-9 px-4 rounded-full text-xs font-semibold bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] cursor-pointer transition-colors"
                  >
                    {isAr ? `عرض جميع أشهر ${historyYear}` : `Lihat Semua Bulan ${historyYear}`}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[var(--nx-surface)] rounded-2xl overflow-hidden border border-[var(--nx-hairline)]">
              <TableSideScrollSlider
                position="top"
                testIdPrefix="leave-history-table-slider"
                scrollPercent={historyTableScroll.scrollPercent}
                canScrollLeft={historyTableScroll.canScrollLeft}
                canScrollRight={historyTableScroll.canScrollRight}
                onScrollLeft={historyTableScroll.handleScrollLeft}
                onScrollRight={historyTableScroll.handleScrollRight}
                onScrollToStart={historyTableScroll.handleScrollToStart}
                onScrollToEnd={historyTableScroll.handleScrollToEnd}
                onSliderChange={historyTableScroll.handleSliderChange}
                onWheel={historyTableScroll.handleSliderBarWheel}
                startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: Pegawai)'}
                endLabel={
                  isAr
                    ? canConfigureQuota
                      ? 'الطرف الأيسر (الحالة والإجراء)'
                      : 'الطرف الأيسر (الحالة)'
                    : canConfigureQuota
                      ? 'Ujung Kanan (Status & Aksi)'
                      : 'Ujung Kanan (Keputusan & Status)'
                }
                isAr={isAr}
              />

              <div
                ref={historyTableScroll.containerRef}
                onScroll={historyTableScroll.handleContainerScroll}
                className="overflow-x-auto"
              >
                <table className="min-w-[1020px] w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#064e3b] dark:bg-[#022c22] border-none whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-white">
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[200px]">
                        Pegawai
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[220px]">
                        Jenis & Alasan
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[180px]">
                        Durasi & Tanggal
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[170px]">
                        Keputusan Akhir
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-center min-w-[120px]">
                        Status
                      </th>
                      {canConfigureQuota && (
                        <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-end min-w-[150px]">
                          Tindakan
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-hairline)]">
                    {filteredHistoryRequests.map((rawReq) => {
                      const req = normalizeReturnedLeaveFields(rawReq);
                      const isReturned = isLeaveRequestReturned(req);
                      const isApproved = !isReturned && req.status === 'approved';
                      const isRejected = !isReturned && req.status === 'rejected';
                      const isCancelled = !isReturned && req.status === 'cancelled';
                      const sortedSteps = [...(req.approval_instance?.steps || [])].sort(
                        (a, b) => b.step_number - a.step_number
                      );
                      const finalStep =
                        sortedSteps.find(
                          (s) => s.status === 'approved' || s.status === 'rejected'
                        ) || sortedSteps[0];

                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-[var(--nx-ink)]">
                              {req.employee?.full_name || '-'}
                            </div>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {req.employee?.employee_code || '-'}
                            </div>
                            {(req.employee?.unit_name || req.employee?.division_name) && (
                              <div className="text-[10px] text-[var(--nx-ink)] opacity-75 truncate max-w-[200px]">
                                {[req.employee?.unit_name, req.employee?.division_name]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[9px] font-semibold text-[var(--nx-ink)] uppercase">
                              {req.leave_type?.name || 'Cuti Tahunan'}
                            </span>
                            <div className="text-[var(--nx-ink)] font-medium truncate max-w-[220px]">
                              {req.reason}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="font-semibold text-[var(--nx-ink)] nx-tabular">
                              {req.duration_days} Hari
                            </span>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                              {isReturned
                                ? isAr
                                  ? 'تم استرداد الرصيد بواسطة الموارد البشرية'
                                  : 'Jatah Dikembalikan Admin HR'
                                : finalStep?.step_label ||
                                  (isApproved
                                    ? 'Disetujui Final Admin HR'
                                    : isRejected
                                      ? 'Ditolak Approver'
                                      : 'Dibatalkan')}
                            </span>
                            {(isReturned ? req.returned_by_name : finalStep?.approver_name) && (
                              <div className="text-[10px] text-[var(--nx-ink)] opacity-75 truncate max-w-[180px]">
                                {isReturned ? req.returned_by_name : finalStep?.approver_name}
                              </div>
                            )}
                            <div className="text-[10px] text-[var(--nx-ink)] opacity-70 nx-tabular">
                              {new Date(
                                (isReturned ? req.returned_at : finalStep?.action_date) ||
                                  req.updated_at ||
                                  req.created_at
                              ).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            {isReturned && (
                              <span
                                data-testid={`leave-history-status-returned-${req.id}`}
                                className="inline-flex flex-col items-center gap-0.5 text-[11px] font-semibold text-[var(--nx-ink)]"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>{isAr ? 'مسترد' : 'Dikembalikan'}</span>
                                </span>
                                {typeof req.returned_days === 'number' &&
                                  req.returned_days > 0 &&
                                  req.returned_days < req.duration_days && (
                                    <span className="text-[10px] font-normal opacity-75 nx-tabular">
                                      (+{req.returned_days}/{req.duration_days} Hr)
                                    </span>
                                  )}
                              </span>
                            )}
                            {isApproved && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                                <span>{isAr ? 'مقبول' : 'Disetujui'}</span>
                              </span>
                            )}
                            {isRejected && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                                <span>{isAr ? 'مرفوض' : 'Ditolak'}</span>
                              </span>
                            )}
                            {isCancelled && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                                <span>{isAr ? 'ملغي' : 'Dibatalkan'}</span>
                              </span>
                            )}
                          </td>

                          {canConfigureQuota && (
                            <td className="px-4 py-3 text-end">
                              {isApproved ? (
                                <button
                                  type="button"
                                  data-testid={`btn-restore-from-history-${req.id}`}
                                  onClick={() => handleOpenOverrideForLeaveRequest(req)}
                                  className="h-8 px-3 rounded-full text-[11px] font-semibold bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                                  title="Kembalikan jatah cuti yang sudah disetujui final melalui Override Jatah Cuti Pegawai"
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>{isAr ? 'استرداد الرصيد' : 'Kembalikan Jatah'}</span>
                                </button>
                              ) : isReturned ? (
                                <button
                                  type="button"
                                  disabled
                                  aria-disabled="true"
                                  data-testid={`btn-restore-from-history-disabled-${req.id}`}
                                  className="h-8 px-3 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] opacity-55 inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                                  title="Jatah cuti untuk pengajuan ini sudah dikembalikan dan tidak dapat diproses ulang"
                                >
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>{isAr ? 'تم الاسترداد' : 'Sudah Dikembalikan'}</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-[var(--nx-ink)] opacity-60">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredHistoryRequests.length > 5 && (
                <TableSideScrollSlider
                  position="bottom"
                  testIdPrefix="leave-history-table-slider"
                  scrollPercent={historyTableScroll.scrollPercent}
                  canScrollLeft={historyTableScroll.canScrollLeft}
                  canScrollRight={historyTableScroll.canScrollRight}
                  onScrollLeft={historyTableScroll.handleScrollLeft}
                  onScrollRight={historyTableScroll.handleScrollRight}
                  onScrollToStart={historyTableScroll.handleScrollToStart}
                  onScrollToEnd={historyTableScroll.handleScrollToEnd}
                  onSliderChange={historyTableScroll.handleSliderChange}
                  onWheel={historyTableScroll.handleSliderBarWheel}
                  startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: Pegawai)'}
                  endLabel={
                  isAr
                    ? canConfigureQuota
                      ? 'الطرف الأيسر (الحالة والإجراء)'
                      : 'الطرف الأيسر (الحالة)'
                    : canConfigureQuota
                      ? 'Ujung Kanan (Status & Aksi)'
                      : 'Ujung Kanan (Keputusan & Status)'
                }
                  isAr={isAr}
                />
              )}
            </div>
          )}
        </div>
      ) : activeTab === 'delegations' && !usesModernLeaveApprovalsTabs ? (
        /* Delegations Section */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--nx-ink)]">
              Daftar Delegasi Wewenang Aktif
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {delegations.map((del) => (
              <div key={del.id} className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
                    <div>
                      <span className="text-[10px] font-semibold text-[var(--nx-ink)] uppercase">
                        Delegasi Aktif
                      </span>
                      <h3 className="text-xs font-bold text-[var(--nx-ink)] flex items-center gap-1 flex-wrap">
                        <span>{del.delegator?.full_name}</span>
                        <ArrowRight className="w-3.5 h-3.5 inline shrink-0 rtl:rotate-180" />
                        <span>{del.delegate?.full_name}</span>
                      </h3>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                    <span>Aktif</span>
                  </span>
                </div>

                <div className="text-xs text-[var(--nx-ink)] pt-2 border-t border-[var(--nx-hairline)] space-y-1">
                  <div>
                    <span className="font-semibold text-[var(--nx-ink)]">Periode: </span>
                    <span className="nx-tabular">
                      {new Date(del.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                      {new Date(del.end_date).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[var(--nx-ink)]">Alasan: </span>
                    <span>{del.reason}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Requests Section */
        <div className="space-y-4">
          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                startTransition(() => setSearchQuery(val));
              }}
              placeholder="Cari berdasarkan nama pegawai, NIP, atau alasan permohonan..."
              className="w-full ps-9 pe-3 py-2.5 text-xs rounded-full neuo-search-input text-[var(--nx-ink)]"
            />
          </div>

          {isLoading ? (
            <SectionLoadingState label="Memuat data permohonan cuti..." />
          ) : filteredRequests.length === 0 ? (
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-12 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
              <h3 className="text-sm font-bold text-[var(--nx-ink)]">
                {activeTab === 'queue'
                  ? 'Semua Permohonan Telah Diproses'
                  : 'Tidak Ada Data Permohonan'}
              </h3>
              <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
                {activeTab === 'queue'
                  ? 'Tidak ada permohonan izin atau cuti yang sedang menunggu tindakan persetujuan Anda.'
                  : 'Belum ada permohonan yang sesuai dengan filter cabang.'}
              </p>
            </div>
          ) : (
            <div className="bg-[var(--nx-surface)] rounded-2xl overflow-hidden border border-[var(--nx-hairline)]">
              {filteredRequests.length > 0 && (
                <TableSideScrollSlider
                  position="top"
                  testIdPrefix="leave-requests-table-slider"
                  scrollPercent={requestsTableScroll.scrollPercent}
                  canScrollLeft={requestsTableScroll.canScrollLeft}
                  canScrollRight={requestsTableScroll.canScrollRight}
                  onScrollLeft={requestsTableScroll.handleScrollLeft}
                  onScrollRight={requestsTableScroll.handleScrollRight}
                  onScrollToStart={requestsTableScroll.handleScrollToStart}
                  onScrollToEnd={requestsTableScroll.handleScrollToEnd}
                  onSliderChange={requestsTableScroll.handleSliderChange}
                  onWheel={requestsTableScroll.handleSliderBarWheel}
                  startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: Pegawai)'}
                  endLabel={isAr ? 'الطرف الأيسر (الإجراءات)' : 'Ujung Kanan (Status & Tindakan)'}
                  isAr={isAr}
                />
              )}

              <div
                ref={requestsTableScroll.containerRef}
                onScroll={requestsTableScroll.handleContainerScroll}
                className="overflow-x-auto"
              >
                <table className="min-w-[1000px] w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#064e3b] dark:bg-[#022c22] border-none whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-white">
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[200px]">
                        Pegawai
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[220px]">
                        Jenis & Alasan
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[180px]">
                        Durasi & Tanggal
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-start min-w-[170px]">
                        Tahap Saat Ini
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-center min-w-[130px]">
                        Status
                      </th>
                      <th className="bg-[#064e3b] dark:bg-[#022c22] text-white px-4 py-3.5 font-semibold uppercase tracking-wider text-end min-w-[130px]">
                        Tindakan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-hairline)]">
                    {filteredRequests.map((rawReq) => {
                      const req = normalizeReturnedLeaveFields(rawReq);
                      const isReturned = isLeaveRequestReturned(req);
                      const isPending = !isReturned && (req.status === 'submitted' || req.status === 'in_review');
                      const isApproved = !isReturned && req.status === 'approved';
                      const isRejected = !isReturned && req.status === 'rejected';
                      const isCancelled = !isReturned && req.status === 'cancelled';
                      const currentStep = req.approval_instance?.steps?.find(
                        (s) => s.step_number === req.approval_instance?.current_step
                      );
                      const eligibility = isPending
                        ? getRowApprovalEligibility(req)
                        : { canProcess: false, isDelegatedCurrentStep: false, lockReason: '', currentStepNum: 1 };

                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-[var(--nx-ink)]">
                              {req.employee?.full_name}
                            </div>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {req.employee?.employee_code || '-'}
                            </div>
                            {(req.employee?.unit_name || req.employee?.division_name) && (
                              <div className="text-[10px] text-[var(--nx-ink)] opacity-75 truncate max-w-[200px]">
                                {[req.employee?.unit_name, req.employee?.division_name]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[9px] font-semibold text-[var(--nx-ink)] uppercase">
                              {req.leave_type?.name}
                            </span>
                            <div className="text-[var(--nx-ink)] font-medium truncate max-w-[200px]">
                              {req.reason}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="font-semibold text-[var(--nx-ink)] nx-tabular">{req.duration_days} Hari</span>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                              {currentStep?.step_label || 'Persetujuan'}
                            </span>
                            <div className="text-[10px] text-[var(--nx-ink)] nx-tabular">
                              Langkah {req.approval_instance?.current_step || 1} dari{' '}
                              {req.approval_instance?.total_steps || 2}
                            </div>
                            {currentStep?.approver_name && (
                              <div className="text-[10px] text-[var(--nx-ink)] opacity-75 truncate max-w-[180px]">
                                {currentStep.approver_name}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            {isReturned && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <RotateCcw className="w-3 h-3 shrink-0" />
                                <span>{isAr ? 'مسترد' : 'Dikembalikan'}</span>
                              </span>
                            )}
                            {isApproved && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                                <span>Disetujui</span>
                              </span>
                            )}
                            {isPending && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                                <span>Menunggu</span>
                              </span>
                            )}
                            {isRejected && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                                <span>Ditolak</span>
                              </span>
                            )}
                            {isCancelled && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                                <span>Dibatalkan</span>
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              {isPending &&
                                (eligibility.canProcess ? (
                                  <button
                                    onClick={() =>
                                      handleOpenApprovalModal(
                                        req,
                                        eligibility.isDelegatedCurrentStep
                                      )
                                    }
                                    className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#064e3b] dark:bg-emerald-600 text-white hover:bg-[#043d2e] dark:hover:bg-emerald-500 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                                  >
                                    Proses
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled
                                    data-testid={`btn-locked-step-${req.id}`}
                                    title={eligibility.lockReason}
                                    className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] opacity-65 cursor-not-allowed whitespace-nowrap"
                                  >
                                    {isAr
                                      ? `بانتظار المرحلة ${eligibility.currentStepNum}`
                                      : `Menunggu Tahap ${eligibility.currentStepNum}`}
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredRequests.length > 5 && (
                <TableSideScrollSlider
                  position="bottom"
                  testIdPrefix="leave-requests-table-slider"
                  scrollPercent={requestsTableScroll.scrollPercent}
                  canScrollLeft={requestsTableScroll.canScrollLeft}
                  canScrollRight={requestsTableScroll.canScrollRight}
                  onScrollLeft={requestsTableScroll.handleScrollLeft}
                  onScrollRight={requestsTableScroll.handleScrollRight}
                  onScrollToStart={requestsTableScroll.handleScrollToStart}
                  onScrollToEnd={requestsTableScroll.handleScrollToEnd}
                  onSliderChange={requestsTableScroll.handleSliderChange}
                  onWheel={requestsTableScroll.handleSliderBarWheel}
                  startLabel={isAr ? 'الجانب الأيمن (الاسم)' : 'Sisi Kiri (Awal: Pegawai)'}
                  endLabel={isAr ? 'الطرف الأيسر (الإجراءات)' : 'Ujung Kanan (Status & Tindakan)'}
                  isAr={isAr}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Approval Processing Modal */}
      <ApprovalActionModal
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        onSuccess={() => loadData({ silent: true })}
        request={selectedActionRequest}
        isDelegatedCurrentStep={selectedActionDelegated}
      />

      {/* Delegation Modal (Roles outside Admin HR & Pimpinan Pesantren only) */}
      {!usesModernLeaveApprovalsTabs && (
        <ApproverDelegationModal
          isOpen={isDelegationModalOpen}
          onClose={() => setIsDelegationModalOpen(false)}
          onSuccess={() => loadData({ silent: true })}
          staffList={employees}
        />
      )}

      {/* Employee Leave Quota Override Modal */}
      <EmployeeLeaveOverrideModal
        isOpen={isOverrideModalOpen}
        onClose={() => {
          setIsOverrideModalOpen(false);
          setSelectedRequestForOverride(null);
        }}
        onSuccess={(savedOverride) => {
          setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
          const returnedIds = new Set(savedOverride.returned_request_ids || []);
          const latestCached = leaveService.getCachedLeaveRequests();
          if (latestCached.length > 0 || returnedIds.size > 0) {
            setRequests((prev) => {
              const cachedById = new Map(latestCached.map((r) => [r.id, normalizeReturnedLeaveFields(r)]));
              const updatedPrev = prev.map((item) => {
                const fromCache = cachedById.get(item.id);
                if (fromCache) return fromCache;
                if (returnedIds.has(item.id)) {
                  return {
                    ...item,
                    status: 'returned' as const,
                    returned_at: savedOverride.updated_at || new Date().toISOString(),
                    returned_reason: savedOverride.reason,
                    returned_days: item.duration_days,
                    returned_by_name: savedOverride.updated_by || 'Admin HR',
                  };
                }
                return item;
              });
              return updatedPrev;
            });
          }
          setIsOverrideModalOpen(false);
          setSelectedRequestForOverride(null);
          void loadData({ silent: true });
        }}
        onDeleteSuccess={() => {
          setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
          setIsOverrideModalOpen(false);
          setSelectedRequestForOverride(null);
        }}
        employee={selectedEmployeeForOverride}
        employees={employees}
        existingOverride={selectedOverrideData}
        approvedRequests={requests}
        focusedRequest={selectedRequestForOverride}
        {...(selectedEmployeeForOverride
          ? summarizeEmployeeAnnualLeaveUsage(selectedEmployeeForOverride)
          : {})}
      />
    </div>
  );
}
