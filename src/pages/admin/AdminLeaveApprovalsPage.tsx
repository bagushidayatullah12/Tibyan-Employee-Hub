import { useState, useEffect, useTransition, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Clock,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Search,
  RefreshCw,
  Plus,
  CheckCircle,
  SlidersHorizontal,
  RotateCcw,
  Check,
  Building2,
  UserCog,
  ArrowRight,
} from 'lucide-react';
import { RiUserSettingsLine } from '@remixicon/react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { isSuperAdmin, canConfigureLeaveQuota } from '../../modules/auth/scopeResolver';
import { leaveService } from '../../modules/leave/leaveService';
import { employeeService } from '../../modules/employees/employeeService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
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
import { useTableSideScroll } from '../../hooks/useTableSideScroll';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeAlert, showNativeConfirm } from '../../stores/useNativeModalStore';

export function AdminLeaveApprovalsPage() {
  const { locale } = useUIStore();
  const { profile, roles, activeInstitution } = useAuthStore();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  // STRICT SECURITY: Selain Admin HR dan Super Admin, tidak ada role-role akun lainnya yang bisa mengonfigurasi kuota cuti tiap unit dan divisi
  const canConfigureQuota = useMemo(() => {
    return (
      isSuperAdmin(roles) ||
      canConfigureLeaveQuota(roles, activeInstitution?.id) ||
      roles.some((r) => r.role_code === 'admin_hr')
    );
  }, [roles, activeInstitution]);

  const [activeTab, setActiveTab] = useState<
    'queue' | 'all' | 'delegations' | 'quota_config' | 'employee_overrides'
  >('queue');

  // Auto-fallback if active tab is quota_config or employee_overrides but user lacks permission
  useEffect(() => {
    if (
      !canConfigureQuota &&
      (activeTab === 'quota_config' || activeTab === 'employee_overrides')
    ) {
      setActiveTab('queue');
    }
  }, [canConfigureQuota, activeTab]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [delegations, setDelegations] = useState<ApproverDelegation[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);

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
  const [overrideSearchQuery, setOverrideSearchQuery] = useState('');
  const [overrideStatusFilter, setOverrideStatusFilter] = useState<'all' | 'override_only' | 'standard_only'>('all');

  // Horizontal Side-Scroll controls for tables (matching Data Pegawai)
  const overrideTableScroll = useTableSideScroll();
  const requestsTableScroll = useTableSideScroll();

  useEffect(() => {
    const handleOverridesUpdated = () => {
      setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
    };
    const handleLeavesUpdated = () => {
      loadData();
    };
    window.addEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
    window.addEventListener('tibyan:leaves-updated', handleLeavesUpdated);
    window.addEventListener('tibyan:notifications-updated', handleLeavesUpdated);
    return () => {
      window.removeEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
      window.removeEventListener('tibyan:leaves-updated', handleLeavesUpdated);
      window.removeEventListener('tibyan:notifications-updated', handleLeavesUpdated);
    };
  }, [selectedBranch]);

  useEffect(() => {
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
      .reduce((sum, o) => sum + (o.used_leave_adjustment || 0), 0);
  }, [employeeOverrides, currentYear]);

  const handleOpenOverrideModal = (emp?: Employee) => {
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
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [reqData, delData, empData] = await Promise.allSettled([
        leaveService.getLeaveRequests({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
        leaveService.getDelegations({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
        employeeService.getEmployees({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
      ]);

      if (!isMountedRef.current) return;

      setRequests(reqData.status === 'fulfilled' ? reqData.value || [] : []);
      setDelegations(delData.status === 'fulfilled' ? delData.value || [] : []);

      if (empData.status === 'fulfilled' && empData.value.length > 0) {
        setEmployees(empData.value);
      } else {
        setEmployees(
          getStoredEmployees().filter(
            (e) => selectedBranch === 'all' || e.institution_id === selectedBranch
          )
        );
      }
    } catch {
      if (isMountedRef.current) {
        setRequests([]);
        setDelegations([]);
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedBranch]);

  const handleOpenApprovalModal = (req: LeaveRequest) => {
    setSelectedActionRequest(req);
    setIsApprovalModalOpen(true);
  };

  // Filter requests based on tab and search
  const filteredRequests = requests.filter((r) => {
    const matchSearch =
      searchQuery === '' ||
      r.employee?.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.employee?.employee_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.reason.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchSearch) return false;

    if (activeTab === 'queue') {
      return r.status === 'submitted' || r.status === 'in_review';
    }
    return true; // 'all'
  });

  const queueCount = requests.filter(
    (r) => r.status === 'submitted' || r.status === 'in_review'
  ).length;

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

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <PageHeader
        title={isAr ? 'إدارة واعتماد الإجازات' : 'Pusat Persetujuan Izin & Cuti'}
        description={
          isAr
            ? 'مراجعة طلبات الإجازات وإدارة تفويض الصلاحيات عبر الفروع'
            : 'Verifikasi pengajuan cuti berjenjang, validasi kuota otomatis, dan pendelegasian wewenang'
        }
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
              onClick={() => loadData()}
              className="p-2 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {activeTab === 'delegations' && (
              <button
                onClick={() => setIsDelegationModalOpen(true)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'تفويض جديد' : 'Delegasi Baru'}</span>
              </button>
            )}

            {activeTab === 'employee_overrides' && canConfigureQuota && (
              <button
                data-testid="btn-add-override-header"
                onClick={() => handleOpenOverrideModal()}
                className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'تخصيص جديد' : 'Atur Override Baru'}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full w-full sm:w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
            activeTab === 'queue'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'في انتظار الموافقة' : 'Antrean Persetujuan'}</span>
          {queueCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
                activeTab === 'queue'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[var(--nx-warning-bg)] text-[var(--nx-warning)]'
              }`}
            >
              {queueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
            activeTab === 'all'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'جميع الطلبات' : 'Rekapitulasi Cabang'}</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
              activeTab === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
            }`}
          >
            {requests.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('delegations')}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
            activeTab === 'delegations'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <UserCheck className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'تفويض الصلاحيات' : 'Delegasi Wewenang'}</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
              activeTab === 'delegations'
                ? 'bg-white/20 text-white'
                : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
            }`}
          >
            {delegations.length}
          </span>
        </button>

        {canConfigureQuota && (
          <button
            type="button"
            onClick={() => setActiveTab('quota_config')}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
              activeTab === 'quota_config'
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'تكوين حصص الوحدات' : 'Konfigurasi Kuota Unit & Divisi'}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
                activeTab === 'quota_config'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
              }`}
            >
              {unitQuotas.length}
            </span>
          </button>
        )}

        {canConfigureQuota && (
          <button
            type="button"
            data-testid="tab-employee-overrides"
            onClick={() => setActiveTab('employee_overrides')}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none ${
              activeTab === 'employee_overrides'
                ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
            }`}
          >
            <UserCog className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'تخصيص رصيد الموظف' : 'Override Jatah Cuti Pegawai'}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
                activeTab === 'employee_overrides'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--nx-field)] text-[var(--nx-text-2)]'
              }`}
            >
              {activeOverridesCount}
            </span>
          </button>
        )}
      </div>

      {activeTab === 'quota_config' ? (
        !canConfigureQuota ? (
          <div className="min-h-[40vh] flex items-center justify-center p-6" data-testid="quota-guard-denied">
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-8 max-w-md w-full text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border border-[var(--nx-hairline)] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Akses Konfigurasi Dibatasi
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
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
                <div className="p-2 rounded-xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[var(--nx-text)]">
                    Konfigurasi Hak Kuota Cuti Tahunan Unit & Divisi
                  </h2>
                  <p className="text-xs text-[var(--nx-text-2)]">
                    Kebijakan Ponpes At Tibyan: Cuti Sakit dan Cuti Mendesak seluruhnya memotong kuota Cuti Tahunan pegawai.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetUnitQuotas}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text)] hover:text-[var(--nx-danger)] flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Reset ke Standar Yayasan"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
              </div>
            </div>

            {quotaSaveSuccess && (
              <div className="p-3 rounded-xl bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] text-[var(--nx-text)] text-xs font-medium flex items-center gap-2 animate-fadeIn">
                <Check className="w-4 h-4 text-[var(--nx-success)]" />
                <span>{quotaSaveSuccess}</span>
              </div>
            )}
          </div>

          {/* Quick Access to Employee Leave Overrides & Past Taken Leave Adjustment */}
          <div
            data-testid="quota-override-shortcut-banner"
            className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] shrink-0">
                <UserCog className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-text)]">
                    {isAr ? 'تخصيص رصيد الموظف الفردي وقيد الإجازات السابقة' : 'Pencatatan Cuti Terpakai & Override Kuota Perorangan'}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-field)] text-text-secondary border border-border-subtle">
                    Solusi Mid-Year
                  </span>
                </div>
                <p className="text-[11px] text-[var(--nx-text-2)] leading-relaxed max-w-2xl">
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
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Lihat Tab Override Pegawai</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                data-testid="btn-open-override-from-quota"
                onClick={() => handleOpenOverrideModal()}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center gap-1.5 cursor-pointer transition-colors"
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
                <div className="p-2 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-text)]">
                    {isAr
                      ? 'تكوين فترة الإجازة السنوية (لمدة عام كامل)'
                      : 'Konfigurasi Rentang Waktu Cuti "Selama Setahun"'}
                  </h3>
                  <p className="text-[11px] text-[var(--nx-text-2)]">
                    {isAr
                      ? 'حدد تاريخ وشهر البداية حتى تاريخ وشهر النهاية لدورة الإجازة السنوية'
                      : 'Atur siklus masa berlaku cuti tahunan mulai dari tanggal & bulan berapa hingga tanggal & bulan berapa'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-testid="active-annual-leave-period-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)] nx-tabular"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                  <span>
                    Periode Aktif:{' '}
                    {unitLeaveQuotaService.formatAnnualLeavePeriod(leavePeriod, isAr ? 'ar' : 'id')}
                  </span>
                </span>
              </div>
            </div>

            {/* Preset Cepat */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[var(--nx-text-2)]">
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
                    : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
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
                    : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)]'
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
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-brand)]">
                    {isAr ? 'يبدأ من (تاريخ وشهر البداية)' : 'Mulai Dari (Tanggal & Bulan)'}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] nx-tabular">
                    {leavePeriod.startDay}{' '}
                    {INDONESIAN_MONTHS.find((m) => m.value === leavePeriod.startMonth)?.labelId}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 relative z-10 overflow-visible">
                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-text-2)]">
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
                    <label className="block text-[10px] font-semibold text-[var(--nx-text-2)]">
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
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-brand)]">
                    {isAr ? 'حتى (تاريخ وشهر النهاية)' : 'Hingga (Tanggal & Bulan)'}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] nx-tabular">
                    {leavePeriod.endDay}{' '}
                    {INDONESIAN_MONTHS.find((m) => m.value === leavePeriod.endMonth)?.labelId}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 relative z-10 overflow-visible">
                  <div className="space-y-1 relative z-10 hover:z-20 focus-within:z-30">
                    <label className="block text-[10px] font-semibold text-[var(--nx-text-2)]">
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
                    <label className="block text-[10px] font-semibold text-[var(--nx-text-2)]">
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
              <p className="text-[11px] text-[var(--nx-text-2)]">
                Rentang waktu berlaku selama setahun penuh:{' '}
                <strong className="text-[var(--nx-text)]">
                  {unitLeaveQuotaService.formatAnnualLeavePeriod(leavePeriod, isAr ? 'ar' : 'id')}
                </strong>
              </p>

              {periodSaved ? (
                <span className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white animate-fadeIn">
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
              <div className="w-14 h-14 rounded-2xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center mx-auto">
                <Building2 className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-base font-bold text-[var(--nx-text)]">
                  {isAr
                    ? 'لم يتم تكوين أي وحدة أو قسم بعد'
                    : 'Belum Ada Unit dalam Struktur Organisasi'}
                </h3>
                <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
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
                  <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
                  <input
                    type="text"
                    value={quotaSearch}
                    onChange={(e) => setQuotaSearch(e.target.value)}
                    placeholder="Cari divisi, nama unit, atau kode unit..."
                    className="w-full ps-10 pe-4 py-2 rounded-full text-xs neuo-search-input"
                  />
                </div>
                {quotaSearch && (
                  <button
                    type="button"
                    onClick={() => setQuotaSearch('')}
                    className="text-xs text-[var(--nx-text-2)] hover:text-[var(--nx-text)] font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Grouped Units by Division */}
              <div className="space-y-4">
                {groupedQuotasByDivision.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-center text-xs text-[var(--nx-text-2)]">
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
                          <Building2 className="w-4 h-4 text-[var(--nx-brand)]" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--nx-text)]">
                            {group.divisionName}
                          </h3>
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--nx-text-2)] nx-tabular">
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
                                  <span className="text-xs font-bold text-[var(--nx-text)]">
                                    {unit.unitName}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                                    {unit.unitCode}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                                    Termasuk Cuti Sakit & Mendesak
                                  </span>
                                </div>
                                {unit.description && (
                                  <p className="text-[11px] text-[var(--nx-text-2)]">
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
                                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm text-[var(--nx-text-2)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer transition-colors"
                                    title="Kurangi 1 hari"
                                  >
                                    -
                                  </button>
                                  <span className="w-10 text-center font-mono font-semibold text-sm text-[var(--nx-brand)] nx-tabular">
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
                                    className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm text-[var(--nx-text-2)] hover:bg-[var(--nx-surface-pressed)] cursor-pointer transition-colors"
                                    title="Tambah 1 hari"
                                  >
                                    +
                                  </button>
                                </div>
                                <span className="text-xs font-semibold text-[var(--nx-text-2)] me-2">Hari</span>

                                {isRecentlySaved ? (
                                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-600 text-white animate-fadeIn">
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
              <div className="w-14 h-14 rounded-2xl bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border border-[var(--nx-hairline)] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Akses Override Dibatasi
                </h2>
                <p className="text-xs text-[var(--nx-text-2)] leading-relaxed">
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
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider block mb-1">
                    Total Pegawai
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                    {employees.length}
                  </div>
                  <span className="text-[11px] text-[var(--nx-text-3)]">Seluruh unit & divisi</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-brand)] shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider block mb-1">
                    Jatah Di-Override
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-success)] nx-tabular">
                    {activeOverridesCount}
                  </div>
                  <span className="text-[11px] text-[var(--nx-text-3)]">Mendapat jatah cuti khusus</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-success)] shrink-0">
                  <RiUserSettingsLine className="w-5 h-5" />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider block mb-1">
                    Cuti Tercatat HR
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-danger)] nx-tabular">
                    {totalAdjustedTakenDays} <span className="text-sm font-medium text-[var(--nx-text-2)]">Hari</span>
                  </div>
                  <span className="text-[11px] text-[var(--nx-text-3)]">Cuti manual sebelum sistem</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-danger)] shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider block mb-1">
                    Standar Kuota Yayasan
                  </span>
                  <div className="text-2xl font-semibold text-[var(--nx-text)] nx-tabular">
                    12 <span className="text-sm font-medium text-[var(--nx-text-2)]">Hari / Thn</span>
                  </div>
                  <span className="text-[11px] text-[var(--nx-text-3)]">Acuan umum cuti tahunan</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-text-2)] shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Banner Informasi & CTA */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] shrink-0">
                  <UserCog className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-text)]">
                    Kebijakan Override Jatah Cuti Perorangan Pegawai & Pencatatan Cuti Terpakai
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--nx-text-2)] leading-relaxed max-w-2xl">
                    Admin HR dapat menyesuaikan hak kuota cuti tahunan perorangan dan mencatat jumlah hari cuti yang telah diambil pegawai secara manual sebelum implementasi sistem (mid-year). Sisa saldo cuti pegawai otomatis terpotong secara transparan dan akurat.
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
                <Search className="w-4 h-4 text-[var(--nx-text-3)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={overrideSearchQuery}
                  onChange={(e) => setOverrideSearchQuery(e.target.value)}
                  placeholder="Cari nama pegawai, NIP, atau unit kerja..."
                  className="w-full ps-9 pe-3 py-2 text-xs rounded-full neuo-search-input focus:outline-none"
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
                <div className="p-8 text-center text-xs text-[var(--nx-text-2)]">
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

                        const empRequests = requests.filter(
                          (r) =>
                            r.employee_id === emp.id ||
                            (r.employee &&
                              (r.employee.id === emp.id || r.employee.employee_code === emp.employee_code))
                        );

                        const isUnifiedLeave = (r: LeaveRequest) => {
                          const code = r.leave_type?.code;
                          const id = r.leave_type_id;
                          if (id === 'lt-1' || id === 'lt-2' || id === 'lt-3' || id === 'lt-sakit-pendek') return true;
                          if (code && ['cuti_tahunan', 'izin_sakit', 'cuti_sakit_jangka_pendek', 'izin_keperluan_mendesak'].includes(code)) return true;
                          if (!code && !id?.startsWith('lt-special')) return true;
                          return false;
                        };

                        const approvedSystemDays = empRequests
                          .filter((r) => r.status === 'approved' && isUnifiedLeave(r))
                          .reduce((acc, r) => acc + (r.duration_days || 0), 0);

                        const pendingSystemDays = empRequests
                          .filter((r) => (r.status === 'submitted' || r.status === 'in_review') && isUnifiedLeave(r))
                          .reduce((acc, r) => acc + (r.duration_days || 0), 0);

                        const usedAdjustment = override?.used_leave_adjustment || 0;
                        const totalUsedDays = usedAdjustment + approvedSystemDays;
                        const remainingDays = Math.max(0, effectiveQuota - totalUsedDays - pendingSystemDays);

                        return (
                          <tr
                            key={emp.id}
                            className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] flex items-center justify-center font-bold text-xs text-[var(--nx-brand)] shrink-0">
                                  {emp.full_name.charAt(0)}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-[var(--nx-text)] truncate">
                                    {emp.full_name}
                                  </div>
                                  <div className="text-[10px] text-[var(--nx-text-3)] font-mono nx-tabular">
                                    {emp.employee_code || '-'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="text-[11px] font-semibold text-[var(--nx-text)]">
                                {unitName || divName || 'Belum Dikonfigurasi'}
                              </div>
                              <div className="text-[10px] text-[var(--nx-text-3)]">{branchName}</div>
                            </td>

                            <td className="py-3 px-4 text-center">
                              {override ? (
                                <div className="inline-flex flex-col items-center">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-600 text-white nx-tabular">
                                    <RiUserSettingsLine className="w-3 h-3" />
                                    <span>{effectiveQuota} Hari</span>
                                  </span>
                                  <span className="text-[9px] font-semibold text-[var(--nx-success)] mt-0.5 nx-tabular">
                                    {diff > 0 ? `+${diff}` : diff} hr vs standar ({standardQuota})
                                  </span>
                                </div>
                              ) : (
                                <div className="inline-flex flex-col items-center">
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)] nx-tabular">
                                    {effectiveQuota} Hari
                                  </span>
                                  <span className="text-[9px] text-[var(--nx-text-3)] mt-0.5">{unitName || divName ? 'Standar Unit' : 'Standar Yayasan'}</span>
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              {totalUsedDays > 0 ? (
                                <div className="inline-flex flex-col items-center">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border border-[var(--nx-hairline)] nx-tabular">
                                    <span>{totalUsedDays} Hari</span>
                                  </span>
                                  {usedAdjustment > 0 && (
                                    <span className="text-[9px] font-medium text-[var(--nx-text-2)] mt-0.5 whitespace-nowrap nx-tabular">
                                      {usedAdjustment} hr tercatat HR {approvedSystemDays > 0 ? `+ ${approvedSystemDays} sistem` : ''}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="font-mono nx-tabular text-[var(--nx-text-3)] text-xs">0 Hari</span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex flex-col items-center">
                                <span
                                  className={`text-xs font-semibold nx-tabular ${
                                    remainingDays > 0
                                      ? 'text-[var(--nx-text)]'
                                      : 'text-[var(--nx-danger)]'
                                  }`}
                                >
                                  {remainingDays} Hari
                                </span>
                                {pendingSystemDays > 0 && (
                                  <span className="text-[9px] text-[var(--nx-warning)] mt-0.5 nx-tabular">
                                    ({pendingSystemDays} hr pending)
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 max-w-xs">
                              {override ? (
                                <div className="space-y-0.5">
                                  <div className="text-[11px] text-[var(--nx-text)] font-medium line-clamp-2">
                                    {override.reason}
                                  </div>
                                  <div className="text-[9px] text-[var(--nx-text-3)]">
                                    Oleh: {override.updated_by || 'Admin HR'}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[10px] text-[var(--nx-text-3)] italic">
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
                                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] hover:text-[var(--nx-brand)] cursor-pointer transition-colors"
                                  title="Atur Override Jatah Cuti & Cuti Terpakai"
                                >
                                  {override ? 'Edit Override' : 'Atur Override'}
                                </button>
                                {override && (
                                  <button
                                    type="button"
                                    data-testid={`btn-reset-override-${emp.id}`}
                                    onClick={() => handleResetEmployeeOverride(emp)}
                                    className="p-1.5 rounded-full text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] cursor-pointer transition-colors"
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
      ) : activeTab === 'delegations' ? (
        /* Delegations Section */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--nx-text)]">
              Daftar Delegasi Wewenang Aktif
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {delegations.map((del) => (
              <div key={del.id} className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold text-[var(--nx-brand)] uppercase">
                        Delegasi Aktif
                      </span>
                      <h3 className="text-xs font-bold text-[var(--nx-text)] flex items-center gap-1 flex-wrap">
                        <span>{del.delegator?.full_name}</span>
                        <ArrowRight className="w-3.5 h-3.5 inline shrink-0 rtl:rotate-180" />
                        <span>{del.delegate?.full_name}</span>
                      </h3>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                    <span>Aktif</span>
                  </span>
                </div>

                <div className="text-xs text-[var(--nx-text-2)] pt-2 border-t border-[var(--nx-hairline)] space-y-1">
                  <div>
                    <span className="font-semibold text-[var(--nx-text)]">Periode: </span>
                    <span className="nx-tabular">
                      {new Date(del.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                      {new Date(del.end_date).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[var(--nx-text)]">Alasan: </span>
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
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                startTransition(() => setSearchQuery(val));
              }}
              placeholder="Cari berdasarkan nama pegawai, NIP, atau alasan permohonan..."
              className="w-full ps-9 pe-3 py-2.5 text-xs rounded-full neuo-search-input"
            />
          </div>

          {isLoading ? (
            <div className="py-16 text-center space-y-2">
              <span className="w-7 h-7 border-2 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin inline-block" />
              <p className="text-xs text-[var(--nx-text-2)]">Memuat data permohonan cuti...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-2xl p-12 text-center space-y-3">
              <CheckCircle className="w-12 h-12 text-[var(--nx-success)] mx-auto stroke-1" />
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                {activeTab === 'queue'
                  ? 'Semua Permohonan Telah Diproses'
                  : 'Tidak Ada Data Permohonan'}
              </h3>
              <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto">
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
                    {filteredRequests.map((req) => {
                      const isPending = req.status === 'submitted' || req.status === 'in_review';
                      const isApproved = req.status === 'approved';
                      const isRejected = req.status === 'rejected';
                      const currentStep = req.approval_instance?.steps?.find(
                        (s) => s.step_number === req.approval_instance?.current_step
                      );

                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-[var(--nx-text)]">
                              {req.employee?.full_name}
                            </div>
                            <div className="text-[10px] text-[var(--nx-text-2)] nx-tabular">
                              {req.employee?.employee_code || '-'}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[9px] font-semibold text-[var(--nx-brand)] uppercase">
                              {req.leave_type?.name}
                            </span>
                            <div className="text-[var(--nx-text)] font-medium truncate max-w-[200px]">
                              {req.reason}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="font-semibold text-[var(--nx-brand)] nx-tabular">{req.duration_days} Hari</span>
                            <div className="text-[10px] text-[var(--nx-text-2)] nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[11px] font-semibold text-[var(--nx-text)]">
                              {currentStep?.step_label || 'Persetujuan'}
                            </span>
                            <div className="text-[10px] text-[var(--nx-text-2)] nx-tabular">
                              Langkah {req.approval_instance?.current_step || 1} dari{' '}
                              {req.approval_instance?.total_steps || 2}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            {isApproved && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                                <span>Disetujui</span>
                              </span>
                            )}
                            {isPending && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text)] border border-[var(--nx-hairline)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                <span>Menunggu</span>
                              </span>
                            )}
                            {isRejected && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
                                <span>Ditolak</span>
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              {isPending && (
                                <button
                                  onClick={() => handleOpenApprovalModal(req)}
                                  className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#064e3b] dark:bg-emerald-600 text-white hover:bg-[#043d2e] dark:hover:bg-emerald-500 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                                >
                                  Proses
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
        onSuccess={() => loadData()}
        request={selectedActionRequest}
      />

      {/* Delegation Modal */}
      <ApproverDelegationModal
        isOpen={isDelegationModalOpen}
        onClose={() => setIsDelegationModalOpen(false)}
        onSuccess={() => loadData()}
        staffList={employees}
      />

      {/* Employee Leave Quota Override Modal */}
      <EmployeeLeaveOverrideModal
        isOpen={isOverrideModalOpen}
        onClose={() => setIsOverrideModalOpen(false)}
        onSuccess={() => {
          setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
          setIsOverrideModalOpen(false);
        }}
        onDeleteSuccess={() => {
          setEmployeeOverrides(unitLeaveQuotaService.getEmployeeLeaveOverrides());
          setIsOverrideModalOpen(false);
        }}
        employee={selectedEmployeeForOverride}
        employees={employees}
        existingOverride={selectedOverrideData}
      />
    </div>
  );
}
