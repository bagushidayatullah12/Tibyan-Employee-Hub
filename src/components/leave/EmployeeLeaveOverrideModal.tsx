import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Sliders,
  AlertCircle,
  CheckCircle2,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import type { Employee } from '../../types/employee';
import type {
  EmployeeLeaveOverride,
  LeaveQuotaReturnItem,
  LeaveRequest,
} from '../../types/leave';
import { formatEmployeeNameWithTitles } from '../../utils/employeeNameFormat';
import {
  getEffectiveConsumedLeaveDays,
  isLeaveRequestReturned,
  normalizeReturnedLeaveFields,
} from '../../utils/leaveAdminViewUtils';
import {
  unitLeaveQuotaService,
  type LeaveQuotaRestoreMode,
} from '../../modules/leave/unitLeaveQuotaService';
import { leaveService } from '../../modules/leave/leaveService';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { ModalPortal } from '../common/ModalPortal';
import { showNativeAlert, showNativeConfirm } from '../../stores/useNativeModalStore';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';

interface EmployeeLeaveOverrideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (override: EmployeeLeaveOverride) => void;
  onDeleteSuccess?: (employeeId: string) => void;
  employee: Employee | null;
  employees: Employee[];
  existingOverride?: EmployeeLeaveOverride | null;
  approvedSystemDays?: number;
  pendingSystemDays?: number;
  approvedRequests?: LeaveRequest[];
  focusedRequest?: LeaveRequest | null;
}

interface PendingReturnSelection {
  mode: 'full' | 'half';
  days: number;
  isAnnualPool: boolean;
  appliedUsedDelta: number;
  request: LeaveRequest;
}

const QUICK_REASONS = [
  'Pengembalian penuh (100%) jatah cuti tahunan pegawai oleh Admin HR',
  'Pengembalian 1/2 (50%) jatah cuti tahunan pegawai oleh Admin HR',
  'Pencatatan cuti yang sudah diambil sebelum aplikasi berjalan (migrasi saldo awal)',
  'Penyesuaian rekapitulasi cuti manual semester berjalan oleh Admin HR',
  'Kompensasi dinas luar / kegiatan akbar pesantren',
  'Kebijakan pimpinan yayasan atas masa pengabdian',
  'Koreksi administratif kuota cuti',
];

function isUnifiedAnnualLeaveRequest(req: LeaveRequest): boolean {
  const code = req.leave_type?.code;
  const id = req.leave_type_id;
  if (id === 'lt-1' || id === 'lt-2' || id === 'lt-3' || id === 'lt-sakit-pendek') return true;
  if (
    code &&
    ['cuti_tahunan', 'izin_sakit', 'cuti_sakit_jangka_pendek', 'izin_keperluan_mendesak'].includes(code)
  ) {
    return true;
  }
  return !code && !id?.startsWith('lt-special');
}

export const EmployeeLeaveOverrideModal: React.FC<EmployeeLeaveOverrideModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onDeleteSuccess,
  employee,
  employees,
  existingOverride,
  approvedSystemDays: approvedSystemDaysProp,
  pendingSystemDays: pendingSystemDaysProp,
  approvedRequests: approvedRequestsProp,
  focusedRequest,
}) => {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [quota, setQuota] = useState<number>(14);
  const [adjustUsed, setAdjustUsed] = useState<boolean>(false);
  const [usedDays, setUsedDays] = useState<number>(0);
  const [pendingReturns, setPendingReturns] = useState<Record<string, PendingReturnSelection>>({});
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [reason, setReason] = useState<string>('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogCardRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility({
    isOpen,
    onClose,
    containerRef: dialogCardRef,
  });

  // Determine active target employee
  const activeEmployee = useMemo(() => {
    if (employee) return employee;
    if (selectedEmployeeId) {
      return employees.find((e) => e.id === selectedEmployeeId) || null;
    }
    return null;
  }, [employee, selectedEmployeeId, employees]);

  // Unit and division info
  const unitName = activeEmployee?.primary_assignment?.unit?.name || '';
  const divisionName = activeEmployee?.primary_assignment?.division?.name || '';

  // Standard unit quota
  const standardUnitQuota = useMemo(() => {
    return unitLeaveQuotaService.getQuotaForUnit(unitName, divisionName);
  }, [unitName, divisionName]);

  const halfStandardQuota = Math.max(1, Math.round((standardUnitQuota || 12) / 2));

  // Final-approved & already-returned leave requests for the selected employee & year
  const { approvedAnnualRequests, returnableRequests, alreadyReturnedRequests } = useMemo(() => {
    if (!activeEmployee) {
      return {
        approvedAnnualRequests: [] as LeaveRequest[],
        returnableRequests: [] as LeaveRequest[],
        alreadyReturnedRequests: [] as LeaveRequest[],
      };
    }

    const baseSource: LeaveRequest[] =
      approvedRequestsProp && approvedRequestsProp.length > 0
        ? approvedRequestsProp.filter(
            (r) =>
              r.employee_id === activeEmployee.id ||
              (activeEmployee.employee_code &&
                r.employee?.employee_code === activeEmployee.employee_code) ||
              r.employee?.id === activeEmployee.id
          )
        : typeof leaveService?.getCachedLeaveRequests === 'function'
          ? leaveService.getCachedLeaveRequests({ employeeId: activeEmployee.id })
          : [];

    const byId = new Map<string, LeaveRequest>();
    for (const rawReq of baseSource) {
      const norm = normalizeReturnedLeaveFields(rawReq);
      byId.set(norm.id, norm);
    }

    // Always include focusedRequest (when opened directly from "Kembalikan Jatah" in Riwayat Cuti)
    if (
      focusedRequest &&
      (focusedRequest.employee_id === activeEmployee.id ||
        (activeEmployee.employee_code &&
          focusedRequest.employee?.employee_code === activeEmployee.employee_code) ||
        focusedRequest.employee?.id === activeEmployee.id)
    ) {
      const normFocus = normalizeReturnedLeaveFields(focusedRequest);
      byId.set(normFocus.id, normFocus);
    }

    const yearScoped = Array.from(byId.values())
      .filter((r) => {
        if (focusedRequest && r.id === focusedRequest.id) return true;
        const startYr = r.start_date ? new Date(r.start_date).getFullYear() : year;
        return (Number.isNaN(startYr) ? year : startYr) === Number(year);
      })
      .sort((a, b) => {
        if (focusedRequest) {
          if (a.id === focusedRequest.id) return -1;
          if (b.id === focusedRequest.id) return 1;
        }
        return (b.start_date || '').localeCompare(a.start_date || '');
      });

    const approvedAnnual = yearScoped.filter(
      (r) => r.status === 'approved' && !isLeaveRequestReturned(r) && isUnifiedAnnualLeaveRequest(r)
    );

    const returnable = yearScoped.filter(
      (r) =>
        r.status === 'approved' &&
        !isLeaveRequestReturned(r) &&
        (isUnifiedAnnualLeaveRequest(r) || (focusedRequest && r.id === focusedRequest.id))
    );

    const returned = yearScoped.filter(
      (r) =>
        isLeaveRequestReturned(r) &&
        (isUnifiedAnnualLeaveRequest(r) || (focusedRequest && r.id === focusedRequest.id))
    );

    return {
      approvedAnnualRequests: approvedAnnual,
      returnableRequests: returnable,
      alreadyReturnedRequests: returned,
    };
  }, [activeEmployee, approvedRequestsProp, focusedRequest, year]);

  // System leave usage for active employee in selected year
  const { effectiveApprovedSystemDays, effectivePendingSystemDays } = useMemo(() => {
    if (
      approvedSystemDaysProp !== undefined &&
      (!employee || activeEmployee?.id === employee.id)
    ) {
      return {
        effectiveApprovedSystemDays: Math.max(0, approvedSystemDaysProp),
        effectivePendingSystemDays: Math.max(0, pendingSystemDaysProp || 0),
      };
    }
    if (!activeEmployee || typeof leaveService?.getCachedLeaveRequests !== 'function') {
      return { effectiveApprovedSystemDays: 0, effectivePendingSystemDays: 0 };
    }
    const cached = leaveService
      .getCachedLeaveRequests({ employeeId: activeEmployee.id })
      .map((r) => normalizeReturnedLeaveFields(r));
    const yearMatches = cached.filter((r) => {
      const startYr = r.start_date ? new Date(r.start_date).getFullYear() : year;
      return (Number.isNaN(startYr) ? year : startYr) === Number(year) && isUnifiedAnnualLeaveRequest(r);
    });
    const approved = yearMatches.reduce((sum, r) => sum + getEffectiveConsumedLeaveDays(r), 0);
    const pending = yearMatches
      .filter((r) => r.status === 'submitted' || r.status === 'in_review')
      .reduce((sum, r) => sum + (r.duration_days || 0), 0);
    return {
      effectiveApprovedSystemDays: approved,
      effectivePendingSystemDays: pending,
    };
  }, [activeEmployee, employee, year, approvedSystemDaysProp, pendingSystemDaysProp]);

  // Active override for active employee
  const activeOverride = useMemo(() => {
    if (existingOverride && (!activeEmployee || existingOverride.employee_id === activeEmployee.id)) {
      return existingOverride;
    }
    if (activeEmployee) {
      return unitLeaveQuotaService.getEmployeeLeaveOverride(activeEmployee.id, year);
    }
    return null;
  }, [existingOverride, activeEmployee, year]);

  // Initialize form state
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setRestoreFeedback(null);
      setPendingReturns({});
      if (employee) {
        setSelectedEmployeeId(employee.id);
      } else {
        setSelectedEmployeeId('');
      }

      const ovr = activeOverride;
      const effectiveUsedFromState = Math.max(
        0,
        effectiveApprovedSystemDays + (ovr?.used_leave_adjustment ?? 0)
      );

      const initialYear =
        focusedRequest?.start_date && !Number.isNaN(new Date(focusedRequest.start_date).getFullYear())
          ? new Date(focusedRequest.start_date).getFullYear()
          : ovr?.year || new Date().getFullYear();

      if (ovr) {
        setQuota(ovr.annual_leave_quota);
        setReason(ovr.reason);
        setYear(initialYear);
        if (ovr.used_leave_adjustment !== undefined || effectiveApprovedSystemDays > 0) {
          setAdjustUsed(ovr.used_leave_adjustment !== undefined);
          setUsedDays(effectiveUsedFromState);
        } else {
          setAdjustUsed(false);
          setUsedDays(0);
        }
      } else {
        const std = standardUnitQuota > 0 ? standardUnitQuota : 12;
        setQuota(std);
        setReason('');
        setYear(initialYear);
        setAdjustUsed(false);
        setUsedDays(effectiveApprovedSystemDays);
      }
    }
  }, [isOpen, employee, activeOverride, standardUnitQuota, effectiveApprovedSystemDays, focusedRequest]);

  // Filtered employees for selector dropdown
  const filteredEmployees = useMemo(() => {
    if (!employeeSearch.trim()) return employees.slice(0, 30);
    const q = employeeSearch.toLowerCase();
    return employees
      .filter(
        (e) =>
          e.full_name?.toLowerCase().includes(q) ||
          formatEmployeeNameWithTitles(e).toLowerCase().includes(q) ||
          e.employee_code?.toLowerCase().includes(q) ||
          e.nip?.toLowerCase().includes(q) ||
          e.primary_assignment?.unit?.name?.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [employees, employeeSearch]);

  if (!isOpen) return null;

  const handleApplyQuickQuota = (newVal: number) => {
    setRestoreFeedback(null);
    setQuota(Math.max(1, Math.min(90, newVal)));
  };

  const handleApplyOffset = (offset: number) => {
    setRestoreFeedback(null);
    setQuota((prev) => Math.max(1, Math.min(90, prev + offset)));
  };

  const handleApplyUsedOffset = (offset: number) => {
    setRestoreFeedback(null);
    setAdjustUsed(true);
    setUsedDays((prev) => Math.max(0, Math.min(quota, prev + offset)));
  };

  const handleRestoreQuota = (mode: LeaveQuotaRestoreMode) => {
    const plan = unitLeaveQuotaService.calculateLeaveQuotaRestoration({
      currentQuota: quota,
      standardUnitQuota,
      currentEffectiveUsedDays: usedDays,
      approvedSystemDays: effectiveApprovedSystemDays,
      mode,
    });

    setQuota(plan.nextQuota);
    setUsedDays(plan.nextEffectiveUsedDays);
    setAdjustUsed(true);

    // Track exact approved requests whose status must transition to 'returned' ("Dikembalikan")
    const nextPendingMap: Record<string, PendingReturnSelection> = { ...pendingReturns };
    const focusNorm =
      focusedRequest && !isLeaveRequestReturned(focusedRequest) && focusedRequest.status === 'approved'
        ? normalizeReturnedLeaveFields(focusedRequest)
        : null;

    if (mode === 'full') {
      const targets = focusNorm
        ? [focusNorm, ...approvedAnnualRequests.filter((r) => r.id !== focusNorm.id)]
        : approvedAnnualRequests;
      for (const req of targets) {
        const duration = Math.max(1, Math.round(req.duration_days || 1));
        nextPendingMap[req.id] = {
          mode: 'full',
          days: duration,
          isAnnualPool: isUnifiedAnnualLeaveRequest(req),
          appliedUsedDelta: isUnifiedAnnualLeaveRequest(req) ? duration : 0,
          request: req,
        };
      }
      setPendingReturns(nextPendingMap);
    } else if (mode === 'half_used') {
      const singleTarget =
        focusNorm || (approvedAnnualRequests.length === 1 ? approvedAnnualRequests[0] : null);
      if (singleTarget) {
        const duration = Math.max(1, Math.round(singleTarget.duration_days || 1));
        const halfDays = Math.max(1, Math.ceil(duration / 2));
        nextPendingMap[singleTarget.id] = {
          mode: 'half',
          days: halfDays,
          isAnnualPool: isUnifiedAnnualLeaveRequest(singleTarget),
          appliedUsedDelta: isUnifiedAnnualLeaveRequest(singleTarget) ? halfDays : 0,
          request: singleTarget,
        };
        setPendingReturns(nextPendingMap);
      }
    }

    const trimmedReason = reason.trim();
    if (!trimmedReason || QUICK_REASONS.includes(trimmedReason)) {
      setReason(plan.suggestedReason);
    }

    const markedCount = Object.keys(nextPendingMap).length;
    const modeLabel =
      mode === 'full'
        ? 'Pengembalian penuh (100%) diterapkan'
        : mode === 'half_used'
          ? 'Pengembalian 1/2 jatah cuti (50%) diterapkan'
          : `Pengembalian 1/2 kuota standar (+${halfStandardQuota} hari) diterapkan`;
    const statusSuffix =
      markedCount > 0
        ? ` ${markedCount} pengajuan cuti akan otomatis berstatus Dikembalikan saat disimpan.`
        : '';
    setRestoreFeedback(
      `${modeLabel}: Hak kuota ${plan.nextQuota} hari, cuti terpakai ${plan.nextEffectiveUsedDays} hari.${statusSuffix}`
    );
  };

  const handleRestoreApprovedRequest = (req: LeaveRequest, mode: 'full' | 'half') => {
    if (isLeaveRequestReturned(req) || req.status !== 'approved') return;

    const duration = Math.max(1, Math.round(req.duration_days || 1));
    const targetRefund = mode === 'full' ? duration : Math.max(1, Math.ceil(duration / 2));
    const isAnnualPool = isUnifiedAnnualLeaveRequest(req);

    // Reverse any previous pending selection on the same request to keep toggling 100% idempotent
    const prevSelection = pendingReturns[req.id];
    const baseUsedBeforeThisReq = isAnnualPool
      ? Math.min(quota, usedDays + (prevSelection?.appliedUsedDelta || 0))
      : usedDays;

    const actualUsedDecrement = isAnnualPool
      ? Math.min(baseUsedBeforeThisReq, targetRefund)
      : 0;
    const nextUsed = isAnnualPool
      ? Math.max(0, baseUsedBeforeThisReq - actualUsedDecrement)
      : usedDays;

    if (isAnnualPool) {
      setUsedDays(nextUsed);
      setAdjustUsed(true);
    }

    setPendingReturns((prev) => ({
      ...prev,
      [req.id]: {
        mode,
        days: targetRefund,
        isAnnualPool,
        appliedUsedDelta: actualUsedDecrement,
        request: req,
      },
    }));

    const startText = req.start_date
      ? new Date(req.start_date).toLocaleDateString('id-ID')
      : '-';
    const endText = req.end_date
      ? new Date(req.end_date).toLocaleDateString('id-ID')
      : '-';
    const leaveName = req.leave_type?.name || 'Cuti Tahunan';
    const refundSummary =
      mode === 'full'
        ? `Pengembalian ${targetRefund} hari jatah ${leaveName} (${startText} s.d. ${endText}) yang sebelumnya disetujui pada alur akhir oleh Admin HR`
        : `Pengembalian sebagian (${targetRefund} dari ${duration} hari) jatah ${leaveName} (${startText} s.d. ${endText}) yang sebelumnya disetujui pada alur akhir oleh Admin HR`;

    setReason(refundSummary);
    setRestoreFeedback(
      `Pengembalian +${targetRefund} hari dari cuti disetujui final (${startText} s.d. ${endText}) dipilih. Status pengajuan akan berubah menjadi Dikembalikan saat disimpan.${
        isAnnualPool ? ` Cuti terpakai menjadi ${nextUsed} hari.` : ''
      }`
    );
  };

  const handleUnselectPendingReturn = (requestId: string) => {
    const existingSel = pendingReturns[requestId];
    if (!existingSel) return;
    if (existingSel.isAnnualPool && existingSel.appliedUsedDelta > 0) {
      setUsedDays((prev) => Math.min(quota, prev + existingSel.appliedUsedDelta));
    }
    setPendingReturns((prev) => {
      const next = { ...prev };
      delete next[requestId];
      return next;
    });
    setRestoreFeedback(null);
  };

  const pendingReturnList = Object.values(pendingReturns);
  const pendingAnnualReturnedDays = pendingReturnList
    .filter((item) => item.isAnnualPool)
    .reduce((sum, item) => sum + item.days, 0);
  const effectiveSystemConsumedAfterReturn = Math.max(
    0,
    effectiveApprovedSystemDays - pendingAnnualReturnedDays
  );
  const computedUsedAdjustment = usedDays - effectiveSystemConsumedAfterReturn;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee) {
      setErrorMsg('Silakan pilih pegawai terlebih dahulu.');
      return;
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setErrorMsg('Alasan override jatah cuti wajib diisi untuk kepatuhan dan audit.');
      return;
    }

    // Build list of approved leave requests transitioning to 'returned'.
    // Also covers the case where Admin HR opened from a specific row ("Kembalikan Jatah")
    // and reduced "Hari Cuti Terpakai" manually (-1 Hr / Reset 0 Hari) without clicking the preset pill.
    let effectivePendingReturns = pendingReturnList;
    if (
      effectivePendingReturns.length === 0 &&
      focusedRequest &&
      !isLeaveRequestReturned(focusedRequest) &&
      focusedRequest.status === 'approved'
    ) {
      const initialEffectiveUsed = Math.max(
        0,
        effectiveApprovedSystemDays + (activeOverride?.used_leave_adjustment ?? 0)
      );
      const reducedDays = initialEffectiveUsed - usedDays;
      const isReturnReason = /kembal|pulih|refund|restor/i.test(cleanReason);
      if (reducedDays > 0 || (isReturnReason && usedDays === 0)) {
        const duration = Math.max(1, Math.round(focusedRequest.duration_days || 1));
        const inferredDays =
          reducedDays > 0 ? Math.min(duration, Math.max(1, reducedDays)) : duration;
        effectivePendingReturns = [
          {
            mode: inferredDays < duration ? 'half' : 'full',
            days: inferredDays,
            isAnnualPool: isUnifiedAnnualLeaveRequest(focusedRequest),
            appliedUsedDelta: isUnifiedAnnualLeaveRequest(focusedRequest) ? inferredDays : 0,
            request: focusedRequest,
          },
        ];
      }
    }

    const effectiveAnnualReturnedDays = effectivePendingReturns
      .filter((item) => item.isAnnualPool)
      .reduce((sum, item) => sum + item.days, 0);
    const effectiveConsumedAfterSubmit = Math.max(
      0,
      effectiveApprovedSystemDays - effectiveAnnualReturnedDays
    );
    const finalUsedAdjustment = usedDays - effectiveConsumedAfterSubmit;

    const returnedRequestsPayload: LeaveQuotaReturnItem[] = effectivePendingReturns.map((item) => ({
      request_id: item.request.id,
      returned_days: item.days,
      mode: item.mode,
      reason: cleanReason,
      request_snapshot: item.request,
    }));

    const shouldPersistUsedAdjustment =
      adjustUsed ||
      activeOverride?.used_leave_adjustment !== undefined ||
      finalUsedAdjustment !== 0 ||
      returnedRequestsPayload.length > 0;

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      const savedOverride = await leaveService.overrideEmployeeLeave(
        {
          employee_id: activeEmployee.id,
          employee_name: formatEmployeeNameWithTitles(activeEmployee),
          employee_code: activeEmployee.employee_code || activeEmployee.nip || undefined,
          institution_id: activeEmployee.institution_id || null,
          unit_name: unitName,
          division_name: divisionName,
          annual_leave_quota: quota,
          used_leave_adjustment: shouldPersistUsedAdjustment ? finalUsedAdjustment : undefined,
          returned_request_ids: returnedRequestsPayload.map((r) => r.request_id),
          returned_requests: returnedRequestsPayload,
          year,
          reason: cleanReason,
        },
        profile
          ? {
              id: profile.id,
              full_name: profile.full_name,
            }
          : undefined
      );

      const remainingAfter = Math.max(0, quota - usedDays - effectivePendingSystemDays);
      const returnedCount = returnedRequestsPayload.length;
      const returnedDaysTotal = returnedRequestsPayload.reduce((sum, r) => sum + r.returned_days, 0);
      const usedNote =
        returnedCount > 0
          ? ` ${returnedCount} pengajuan cuti (+${returnedDaysTotal} hari) kini berstatus Dikembalikan (sisa tersedia: ${remainingAfter} hari).`
          : finalUsedAdjustment < 0
            ? ` Pengembalian jatah cuti +${Math.abs(finalUsedAdjustment)} hari (sisa tersedia: ${remainingAfter} hari).`
            : usedDays > 0
              ? ` Cuti terpakai tercatat ${usedDays} hari (sisa tersedia: ${remainingAfter} hari).`
              : ` Sisa tersedia penuh ${remainingAfter} hari.`;
      showNativeAlert(
        `Alhamdulillah! Jatah cuti tahunan ${formatEmployeeNameWithTitles(activeEmployee)} berhasil diperbarui menjadi ${quota} hari/tahun.${usedNote}`,
        { type: 'success', title: 'Override Jatah Cuti Berhasil' }
      );

      onSuccess(savedOverride);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan override cuti.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOverride = async () => {
    if (!activeEmployee || !activeOverride) return;

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin menghapus override jatah cuti untuk ${formatEmployeeNameWithTitles(activeEmployee)}? Kuota akan dikembalikan ke standar unit (${standardUnitQuota} hari/tahun).`,
      {
        title: 'Hapus Override Cuti',
        type: 'danger',
        confirmText: 'Ya, Kembalikan ke Standar',
        cancelText: 'Batal',
      }
    );

    if (!confirmed) return;

    try {
      setIsSubmitting(true);
      await leaveService.deleteEmployeeLeaveOverride(
        activeEmployee.id,
        year,
        profile ? { id: profile.id, full_name: profile.full_name } : undefined
      );

      showNativeAlert(
        `Override jatah cuti ${formatEmployeeNameWithTitles(activeEmployee)} telah dihapus. Kuota kembali mengikuti standar unit (${standardUnitQuota} hari).`,
        { type: 'info', title: 'Reset Kuota Berhasil' }
      );

      if (onDeleteSuccess) {
        onDeleteSuccess(activeEmployee.id);
      }
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus override.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const deltaFromStandard = quota - standardUnitQuota;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6 bg-black/45 overflow-y-auto"
        onClick={onClose}
      >
        <div
          ref={dialogCardRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
          className="relative w-full max-w-xl max-h-[92dvh] overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-t-[32px] md:rounded-[28px] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] flex flex-col my-auto animate-in fade-in zoom-in-95 duration-200 focus:outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile Sheet Handle Pill */}
          <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--nx-hairline-strong)] md:hidden shrink-0" aria-hidden="true" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[var(--nx-hairline)] px-6 py-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <Sliders className="w-5 h-5 text-[var(--nx-ink)] shrink-0" />
              <div className="min-w-0">
                <h2
                  id="override-modal-title"
                  className="text-base sm:text-lg font-bold text-[var(--nx-ink)] tracking-tight truncate"
                >
                  {isAr ? 'تجاوز رصيد إجازة الموظف' : 'Override Jatah Cuti Pegawai'}
                </h2>
                <p className="text-xs text-[var(--nx-ink)] mt-0.5 truncate">
                  {isAr
                    ? 'تخصيص رصيد الإجازة السنوية لموظف محدد مع تدقيق رسمي'
                    : 'Penyesuaian kuota cuti tahunan perorangan khusus Admin HR & Super Admin'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--nx-field)] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
            {/* Employee Selection */}
            {!employee && (
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--nx-ink)] block">
                  Pilih Pegawai Target <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                    placeholder="Ketik nama, NIP, atau unit untuk mencari..."
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)]"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1 border border-[var(--nx-hairline)] rounded-[16px] p-1.5 bg-[var(--nx-field)]">
                    {filteredEmployees.length === 0 ? (
                      <p className="p-2 text-center text-[var(--nx-ink)] text-[11px]">
                        Tidak ada pegawai yang cocok.
                      </p>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const isSelected = selectedEmployeeId === emp.id;
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => setSelectedEmployeeId(emp.id)}
                            className={`w-full text-start p-2 rounded-[12px] transition-all flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold'
                                : 'hover:bg-[var(--nx-surface)] text-[var(--nx-ink)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-xs">{formatEmployeeNameWithTitles(emp)}</p>
                              <p
                                className={`text-[11px] truncate ${
                                  isSelected ? 'text-[var(--nx-on-ink)] opacity-85' : 'text-[var(--nx-ink)]'
                                }`}
                              >
                                {emp.employee_code || emp.nip} •{' '}
                                {emp.primary_assignment?.unit?.name || 'Belum Dikonfigurasi'}
                              </p>
                            </div>
                            {isSelected && <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--nx-on-ink)]" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Selected Employee Identity Card */}
            {activeEmployee && (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-[var(--nx-ink)] truncate">
                      {formatEmployeeNameWithTitles(activeEmployee)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--nx-ink)]">
                      <span aria-hidden="true">·</span>
                      <span>{activeEmployee.employee_code || activeEmployee.nip || '-'}</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    {unitName || divisionName ? `${unitName || '-'} • ${divisionName || '-'}` : 'Belum Ada Penempatan Unit (Standar Yayasan)'}
                  </p>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Cabang:{' '}
                    {activeEmployee.institution_id === '22222222-2222-2222-2222-222222222222'
                      ? 'Ponpes At Tibyan Akhwat (Putri)'
                      : 'Ponpes At Tibyan Ikhwan (Putra)'}
                  </p>
                </div>

                <div className="text-end shrink-0">
                  <span className="text-[11px] text-[var(--nx-ink)] block">Standar Unit</span>
                  <span className="text-xs font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                    {standardUnitQuota} Hari/Thn
                  </span>
                  {activeOverride ? (
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--nx-ink)]">
                      Override Aktif
                    </span>
                  ) : (
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--nx-ink)]">
                      Standar
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Year & Quota Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[var(--nx-ink)] block mb-1">
                  Tahun Periode Cuti
                </label>
                <input
                  type="number"
                  min="2020"
                  max="2040"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
                  className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none font-mono nx-tabular"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-[var(--nx-ink)] block mb-1">
                  Jatah Cuti Baru (Hari/Tahun) <span className="text-[var(--nx-ink)]">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyOffset(-1)}
                    className="h-9 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] font-semibold text-xs inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Kurangi 1 Hari"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={quota}
                    onChange={(e) => setQuota(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                    className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none text-center font-bold font-mono nx-tabular"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyOffset(1)}
                    className="h-9 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] font-semibold text-xs inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Tambah 1 Hari"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Preset Buttons */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-[var(--nx-ink)] font-medium block">
                Preset Cepat Tambah / Kurangi / Set Kuota:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleApplyOffset(-3)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  -3 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(-2)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  -2 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(-1)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  -1 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(1)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  +1 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(2)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  +2 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(3)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  +3 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyOffset(5)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  +5 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(halfStandardQuota)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  1/2 Standar ({halfStandardQuota} Hari)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(14)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  14 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(16)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  16 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(18)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  18 Hari
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickQuota(standardUnitQuota)}
                  className="h-7 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  Standar ({standardUnitQuota} Hari)
                </button>
              </div>
            </div>

            {/* Fitur Pengembalian Jatah Cuti (Kembali Penuh / 1/2 Jatah Cuti) */}
            <div
              data-testid="leave-quota-restoration-panel"
              className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                    <span className="font-semibold text-[var(--nx-ink)] text-xs">
                      Pengembalian Jatah Cuti Pegawai
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--nx-ink)] leading-relaxed">
                    Pulihkan jatah cuti yang sudah terpotong — termasuk cuti yang sebelumnya telah disetujui pada alur akhir oleh Admin HR — secara penuh (100%), setengah (50%), atau per pengajuan.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  data-testid="btn-restore-full-quota"
                  onClick={() => handleRestoreQuota('full')}
                  className="h-8 px-3.5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>Kembalikan Penuh (100%)</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-restore-half-quota"
                  onClick={() => handleRestoreQuota('half_used')}
                  className="h-8 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <span>Kembalikan 1/2 Jatah Cuti (50%)</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-restore-half-standard"
                  onClick={() => handleRestoreQuota('half_quota')}
                  className="h-8 px-3 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] active:scale-[0.98] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                >
                  +{halfStandardQuota} Hr (1/2 Kuota Standar)
                </button>
              </div>

              {(returnableRequests.length > 0 || alreadyReturnedRequests.length > 0) && (
                <div
                  data-testid="approved-leaves-restore-list"
                  className="pt-2.5 border-t border-[var(--nx-hairline)] space-y-2"
                >
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] block">
                    {isAr
                      ? `الإجازات المعتمدة نهائياً (${year}) — استرداد حسب الطلب:`
                      : `Cuti Disetujui Final oleh Admin HR (${year}) — Kembalikan Per Pengajuan:`}
                  </span>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {returnableRequests.map((req) => {
                      const duration = Math.max(1, Math.round(req.duration_days || 1));
                      const halfRefund = Math.max(1, Math.ceil(duration / 2));
                      const selectedReturn = pendingReturns[req.id];
                      const isFocused = Boolean(focusedRequest && focusedRequest.id === req.id);
                      const finalStep = [...(req.approval_instance?.steps || [])]
                        .sort((a, b) => b.step_number - a.step_number)
                        .find((s) => s.status === 'approved');
                      return (
                        <div
                          key={req.id}
                          className={`p-2.5 rounded-[12px] bg-[var(--nx-surface)] border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            selectedReturn || isFocused
                              ? 'border-[var(--nx-ink)]'
                              : 'border-[var(--nx-hairline)]'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                                {req.leave_type?.name || 'Cuti Tahunan'}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                                · {duration} Hari
                              </span>
                              {isFocused && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)]">
                                  Pengajuan Dipilih
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--nx-ink)] opacity-75 nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                              {finalStep?.approver_name
                                ? ` • Disetujui ${finalStep.approver_name}`
                                : ''}
                            </div>
                            {req.reason && (
                              <p className="text-[11px] text-[var(--nx-ink)] opacity-70 truncate max-w-[260px]">
                                {req.reason}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto flex-wrap">
                            {selectedReturn ? (
                              <>
                                <span
                                  data-testid={`badge-pending-return-${req.id}`}
                                  className="h-7 px-2.5 rounded-full bg-[#064e3b] dark:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>Akan Dikembalikan (+{selectedReturn.days} Hr)</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUnselectPendingReturn(req.id)}
                                  className="h-7 px-2.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <>
                                {duration >= 2 && (
                                  <button
                                    type="button"
                                    data-testid={`btn-restore-approved-req-half-${req.id}`}
                                    onClick={() => handleRestoreApprovedRequest(req, 'half')}
                                    className="h-7 px-2.5 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center justify-center cursor-pointer transition"
                                  >
                                    +{halfRefund} Hr (1/2)
                                  </button>
                                )}
                                <button
                                  type="button"
                                  data-testid={`btn-restore-approved-req-${req.id}`}
                                  onClick={() => handleRestoreApprovedRequest(req, 'full')}
                                  className="h-7 px-3 rounded-full bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer transition"
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>Kembalikan +{duration} Hr</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {alreadyReturnedRequests.map((req) => {
                      const duration = Math.max(1, Math.round(req.duration_days || 1));
                      const refunded = Math.max(1, Math.round(req.returned_days || duration));
                      return (
                        <div
                          key={req.id}
                          data-testid={`returned-req-locked-item-${req.id}`}
                          className="p-2.5 rounded-[12px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 opacity-75"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                                {req.leave_type?.name || 'Cuti Tahunan'}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                                · {duration} Hari (+{refunded} Hr Dikembalikan)
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--nx-ink)] opacity-75 nx-tabular">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            data-testid={`btn-restore-approved-req-locked-${req.id}`}
                            className="h-7 px-3 rounded-full bg-[var(--nx-surface)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] inline-flex items-center gap-1 opacity-60 cursor-not-allowed shrink-0 self-end sm:self-auto"
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Sudah Dikembalikan</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {restoreFeedback && (
                <p
                  data-testid="restore-feedback-note"
                  className="text-[11px] font-semibold text-[var(--nx-ink)] pt-1 border-t border-[var(--nx-hairline)]"
                >
                  {restoreFeedback}
                </p>
              )}
            </div>

            {/* Jumlah Cuti yang Sudah Diambil Pegawai (Sebelum / Di Luar Aplikasi / Sistem) */}
            <div className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="font-semibold text-[var(--nx-ink)] block text-xs">
                    Jumlah Cuti yang Sudah Diambil (Hari Terpakai)
                  </label>
                  <p className="text-[11px] text-[var(--nx-ink)]">
                    Catat hari cuti terpakai atau kurangi/kembalikan hari cuti pegawai (otomatis memperbarui sisa cuti).
                  </p>
                  {effectiveApprovedSystemDays > 0 && (
                    <p className="text-[11px] font-medium text-[var(--nx-ink)] mt-0.5 nx-tabular">
                      Tercatat dari pengajuan disetujui di sistem: {effectiveApprovedSystemDays} Hari.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApplyUsedOffset(-1)}
                    className="h-8 px-3 rounded-full bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Kurangi / Kembalikan 1 Hari"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    max={quota}
                    value={usedDays}
                    onChange={(e) => {
                      setRestoreFeedback(null);
                      setAdjustUsed(true);
                      setUsedDays(Math.max(0, Math.min(quota, Number(e.target.value) || 0)));
                    }}
                    className="w-16 h-8 px-2 text-xs rounded-[12px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] focus:border-[var(--nx-focus)] focus:outline-none text-center font-bold font-mono nx-tabular"
                    aria-label="Hari Cuti Terpakai"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyUsedOffset(1)}
                    className="h-8 px-3 rounded-full bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] hover:bg-[var(--nx-surface-pressed)] font-semibold text-xs inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Tambah 1 Hari Terpakai"
                  >
                    +
                  </button>
                  <span className="text-[11px] font-semibold text-[var(--nx-ink)] ps-1">Hari</span>
                </div>
              </div>

              {/* Quick Preset Buttons for Used Days (Tambah & Kembalikan) */}
              <div className="pt-2 border-t border-[var(--nx-hairline)] space-y-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                    Tambah Cepat Cuti Terpakai:
                  </span>
                  <button
                    type="button"
                    data-testid="preset-used-1"
                    onClick={() => handleApplyUsedOffset(1)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer transition"
                  >
                    +1 Hr Terpakai
                  </button>
                  <button
                    type="button"
                    data-testid="preset-used-2"
                    onClick={() => handleApplyUsedOffset(2)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer transition"
                  >
                    +2 Hr Terpakai
                  </button>
                  <button
                    type="button"
                    data-testid="preset-used-3"
                    onClick={() => handleApplyUsedOffset(3)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer transition"
                  >
                    +3 Hr Terpakai
                  </button>
                  <button
                    type="button"
                    data-testid="preset-used-5"
                    onClick={() => handleApplyUsedOffset(5)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer transition"
                  >
                    +5 Hr Terpakai
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-[var(--nx-ink)] font-medium">
                    Kembalikan Cuti Terpakai:
                  </span>
                  <button
                    type="button"
                    data-testid="preset-return-used-1"
                    disabled={usedDays <= 0}
                    onClick={() => handleApplyUsedOffset(-1)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 transition"
                  >
                    -1 Hr Terpakai
                  </button>
                  <button
                    type="button"
                    data-testid="preset-return-used-2"
                    disabled={usedDays <= 0}
                    onClick={() => handleApplyUsedOffset(-2)}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 transition"
                  >
                    -2 Hr Terpakai
                  </button>
                  <button
                    type="button"
                    data-testid="preset-return-used-half"
                    disabled={usedDays <= 0}
                    onClick={() => handleRestoreQuota('half_used')}
                    className="h-7 px-2.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-pressed)] text-[11px] font-semibold text-[var(--nx-ink)] border border-[var(--nx-hairline)] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 transition"
                  >
                    Kembalikan 1/2 Terpakai
                  </button>
                  {usedDays > 0 && (
                    <button
                      type="button"
                      data-testid="preset-return-used-full"
                      onClick={() => {
                        setRestoreFeedback(null);
                        setAdjustUsed(true);
                        setUsedDays(0);
                      }}
                      className="h-7 px-2.5 rounded-full text-[11px] font-semibold bg-transparent text-[var(--nx-ink)] hover:underline inline-flex items-center justify-center cursor-pointer transition"
                    >
                      Reset (0 Hari)
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Reason / Justification (Mandatory) */}
            <div className="space-y-1.5">
              <label className="font-semibold text-[var(--nx-ink)] block">
                Alasan & Catatan Override <span className="text-[var(--nx-ink)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tuliskan alasan penyesuaian kuota (wajib untuk keperluan audit & kepatuhan)..."
                className="w-full px-3.5 py-2.5 text-xs rounded-[14px] bg-[var(--nx-field)] text-[var(--nx-ink)] border border-transparent focus:border-[var(--nx-focus)] focus:outline-none placeholder:text-[var(--nx-text-3)] resize-none"
              />

              {/* Quick Reason Suggestions */}
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {QUICK_REASONS.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setReason(qr)}
                    className="h-7 px-3 rounded-full text-[11px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] inline-flex items-center justify-center transition cursor-pointer"
                  >
                    + {qr}
                  </button>
                ))}
              </div>
            </div>

            {/* Realtime Impact Summary */}
            <div className="p-3.5 rounded-[16px] bg-surface-2 border border-[var(--nx-hairline)] space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--nx-ink)]">
                <span>Kalkulasi Saldo Efektif:</span>
                <span className="font-mono text-[var(--nx-ink)] font-bold nx-tabular">
                  Jatah {quota} Hari{' '}
                  {deltaFromStandard !== 0 && (
                    <span className="text-[11px] text-[var(--nx-ink)] font-normal">
                      ({deltaFromStandard > 0 ? `+${deltaFromStandard}` : deltaFromStandard} dari standar)
                    </span>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--nx-hairline)] text-[11px]">
                <div className="flex items-center justify-between bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-2.5 py-1.5 rounded-[10px]">
                  <span className="text-[var(--nx-ink)]">Cuti Sudah Diambil:</span>
                  <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                    {usedDays} Hari
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[var(--nx-surface)] border border-[var(--nx-hairline)] px-2.5 py-1.5 rounded-[10px]">
                  <span className="text-[var(--nx-ink)]">Sisa Tersedia:</span>
                  <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                    {Math.max(0, quota - usedDays - effectivePendingSystemDays)} Hari
                  </span>
                </div>
              </div>
              {pendingReturnList.length > 0 && (
                <p className="text-[11px] font-medium text-[var(--nx-ink)] pt-1 nx-tabular">
                  Pengembalian Cuti HR: {pendingReturnList.length} pengajuan (+
                  {pendingReturnList.reduce((sum, item) => sum + item.days, 0)} Hari) akan berstatus Dikembalikan.
                </p>
              )}
              {pendingReturnList.length === 0 && computedUsedAdjustment < 0 && (
                <p className="text-[11px] font-medium text-[var(--nx-ink)] pt-1 nx-tabular">
                  Kredit Pengembalian Cuti HR: +{Math.abs(computedUsedAdjustment)} Hari dikembalikan dari cuti disetujui sistem.
                </p>
              )}
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3.5 rounded-[14px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--nx-hairline)]">
              <div>
                {activeOverride && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeleteOverride}
                    className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-field)] text-[var(--nx-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                    title="Hapus override dan kembalikan ke kuota standar unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset ke Standar</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="h-10 px-4 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] text-[13px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-45"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="btn-submit-override"
                  disabled={isSubmitting || !activeEmployee}
                  className="h-10 px-5 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 active:scale-[0.98] text-[13px] font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-45 transition-all"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Override Jatah Cuti'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
};
