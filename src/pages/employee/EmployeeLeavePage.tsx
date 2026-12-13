import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CalendarDays,
  Plus,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  FileText,
  RotateCcw,
} from 'lucide-react';
import {
  isLeaveRequestReturned,
  normalizeReturnedLeaveFields,
} from '../../utils/leaveAdminViewUtils';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { leaveService, FALLBACK_LEAVE_TYPES } from '../../modules/leave/leaveService';
import { unitLeaveQuotaService } from '../../modules/leave/unitLeaveQuotaService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import type { LeaveRequest, LeaveBalance, LeaveType } from '../../types/leave';
import { LeaveRequestModal } from '../../components/leave/LeaveRequestModal';
import { LeaveTimeline } from '../../components/leave/LeaveTimeline';
import { Button } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';
import { sanitizeUrl } from '../../utils/security';
import { showNativeAlert, showNativePrompt } from '../../stores/useNativeModalStore';

export function EmployeeLeavePage() {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';

  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'returned' | 'rejected'
  >('all');

  // Resolve employee's unit and division for dynamic leave quota
  const currentEmployee = useMemo(() => {
    const list = getStoredEmployees();
    return (
      list.find(
        (e) =>
          (profile?.employee_id && e.id === profile.employee_id) ||
          (profile?.email && e.email?.toLowerCase() === profile.email.toLowerCase()) ||
          (profile?.full_name && e.full_name?.toLowerCase() === profile.full_name.toLowerCase())
      ) || null
    );
  }, [profile]);

  const effectiveEmployeeId = currentEmployee?.id || profile?.employee_id || '';
  const unitName = currentEmployee?.primary_assignment?.unit?.name || '';
  const divisionName = currentEmployee?.primary_assignment?.division?.name || '';

  const fallbackLeaveTypes: LeaveType[] = FALLBACK_LEAVE_TYPES;

  const fallbackBalances: LeaveBalance[] = [
    { id: 'bal-1', employee_id: effectiveEmployeeId || 'emp-001', leave_type_id: 'lt-1', year: 2026, entitlement: 12, used: 0, pending: 0, remaining: 12 },
    { id: 'bal-2', employee_id: effectiveEmployeeId || 'emp-001', leave_type_id: 'lt-sakit-pendek', year: 2026, entitlement: 14, used: 0, pending: 0, remaining: 14 },
    { id: 'bal-3', employee_id: effectiveEmployeeId || 'emp-001', leave_type_id: 'lt-3', year: 2026, entitlement: 3, used: 0, pending: 0, remaining: 3 },
  ];

  const hasLoadedOnceRef = useRef(false);
  const loadSeqRef = useRef(0);
  const leavesDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(
    async (options?: { silent?: boolean }) => {
      const seq = ++loadSeqRef.current;
      const isSilent = Boolean(options?.silent) || hasLoadedOnceRef.current;
      if (!isSilent) {
        setIsLoading(true);
      }
      try {
        const empId = effectiveEmployeeId;
        const [typesData, balancesData, requestsData] = await Promise.allSettled([
          leaveService.getLeaveTypes(),
          empId ? leaveService.getLeaveBalances(empId) : Promise.resolve([]),
          empId ? leaveService.getLeaveRequests({ employeeId: empId }) : leaveService.getLeaveRequests(),
        ]);

        if (seq !== loadSeqRef.current) return;

        if (typesData.status === 'fulfilled' && typesData.value.length > 0) {
          setLeaveTypes(typesData.value);
        } else if (!hasLoadedOnceRef.current) {
          setLeaveTypes(fallbackLeaveTypes);
        }

        if (balancesData.status === 'fulfilled' && balancesData.value.length > 0) {
          setBalances(balancesData.value);
        } else if (!hasLoadedOnceRef.current) {
          setBalances(fallbackBalances);
        }

        if (requestsData.status === 'fulfilled') {
          setRequests(requestsData.value || []);
        } else if (!hasLoadedOnceRef.current) {
          setRequests([]);
        }
        hasLoadedOnceRef.current = true;
      } catch {
        if (seq === loadSeqRef.current && !hasLoadedOnceRef.current) {
          setLeaveTypes(fallbackLeaveTypes);
          setBalances(fallbackBalances);
          setRequests([]);
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [effectiveEmployeeId]
  );

  useEffect(() => {
    const cached = effectiveEmployeeId
      ? leaveService.getCachedLeaveRequests({ employeeId: effectiveEmployeeId })
      : leaveService.getCachedLeaveRequests();
    if (cached.length > 0) {
      setRequests(cached);
      hasLoadedOnceRef.current = true;
      setIsLoading(false);
    }
    loadData({ silent: hasLoadedOnceRef.current });
  }, [loadData, effectiveEmployeeId]);

  useEffect(() => {
    const handleOverridesUpdated = () => {
      if (leavesDebounceRef.current) {
        clearTimeout(leavesDebounceRef.current);
      }
      leavesDebounceRef.current = setTimeout(() => {
        leavesDebounceRef.current = null;
        loadData({ silent: true });
      }, 250);
    };
    window.addEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
    window.addEventListener('tibyan:leaves-updated', handleOverridesUpdated);
    return () => {
      window.removeEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
      window.removeEventListener('tibyan:leaves-updated', handleOverridesUpdated);
      if (leavesDebounceRef.current) {
        clearTimeout(leavesDebounceRef.current);
        leavesDebounceRef.current = null;
      }
    };
  }, [loadData]);

  const handleCancel = async (requestId: string) => {
    const reason = await showNativePrompt(
      isAr ? 'أدخل سبب إلغاء طلب الإجازة:' : 'Masukkan alasan pembatalan permohonan cuti:',
      {
        title: isAr ? 'إلغاء الطلب' : 'Batalkan Permohonan Cuti',
        promptPlaceholder: isAr ? 'اكتب السبب هنا...' : 'Tuliskan alasan pembatalan...',
        confirmText: isAr ? 'تأكيد الإلغاء' : 'Batalkan Permohonan',
      }
    );
    if (!reason) return;
    try {
      await leaveService.cancelLeaveRequest(requestId, reason);
      loadData();
    } catch (err: unknown) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal membatalkan permohonan.', {
        type: 'danger',
        title: isAr ? 'خطأ' : 'Kesalahan',
      });
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedRequestId((prev) => (prev === id ? null : id));
  };

  const employeeOverride = useMemo(() => {
    return effectiveEmployeeId
      ? unitLeaveQuotaService.getEmployeeLeaveOverride(effectiveEmployeeId)
      : null;
  }, [effectiveEmployeeId, balances]);

  // Configured annual leave entitlement based on employee override or unit / division
  const annualLeaveEntitlement = useMemo(() => {
    return unitLeaveQuotaService.getQuotaForEmployee(
      effectiveEmployeeId,
      unitName,
      divisionName
    );
  }, [effectiveEmployeeId, unitName, divisionName]);

  // Unified Leave Pool: Cuti Sakit Jangka Pendek & Cuti Mendesak masuk ke Cuti Tahunan
  const annualBal = balances.find((b) => b.leave_type_id === 'lt-1' || b.leave_type?.code === 'cuti_tahunan');
  const sickBals = balances.filter(
    (b) =>
      b.leave_type_id === 'lt-2' ||
      b.leave_type_id === 'lt-sakit-pendek' ||
      b.leave_type?.code === 'izin_sakit' ||
      b.leave_type?.code === 'cuti_sakit_jangka_pendek'
  );
  const urgentBal = balances.find((b) => b.leave_type_id === 'lt-3' || b.leave_type?.code === 'izin_keperluan_mendesak');

  const regularUsed = annualBal?.used ?? 0;
  const regularPending = annualBal?.pending ?? 0;

  const sickUsed = sickBals.reduce((sum, b) => sum + (b.used ?? 0), 0);
  const sickPending = sickBals.reduce((sum, b) => sum + (b.pending ?? 0), 0);

  const urgentUsed = urgentBal?.used ?? 0;
  const urgentPending = urgentBal?.pending ?? 0;

  // Akumulasi penggunaan kuota cuti tahunan (leaveService.getLeaveBalances sudah menyertakan overrideUsedAdjustment pada annualBal.used)
  const overrideUsedAdjustment = employeeOverride?.used_leave_adjustment ?? 0;
  const isFallbackStaticBalance = !annualBal || annualBal.id === 'bal-1';
  const totalAnnualUsed = Math.max(
    0,
    regularUsed + sickUsed + urgentUsed + (isFallbackStaticBalance ? overrideUsedAdjustment : 0)
  );
  const totalAnnualPending = regularPending + sickPending + urgentPending;
  const totalAnnualAvailable = Math.max(0, annualLeaveEntitlement - totalAnnualUsed - totalAnnualPending);

  // Filtered requests according to segmented pill filter
  const filteredRequests = useMemo(() => {
    return requests.filter((raw) => {
      const req = normalizeReturnedLeaveFields(raw);
      if (statusFilter === 'all') return true;
      if (statusFilter === 'pending') return req.status === 'submitted' || req.status === 'in_review';
      return req.status === statusFilter;
    });
  }, [requests, statusFilter]);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Warm Gold Wash Band */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6 space-y-5">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="nx-eyebrow block text-[var(--nx-ink)] opacity-75">
              {isAr ? 'الرصيد والطلبات' : 'Layanan Cuti • Portal Pegawai Mandiri'}
            </span>
            <h1 className="nx-display-title text-[var(--nx-ink)]">
              {isAr ? 'الإجازات' : 'Pengajuan Izin & Cuti Pegawai'}
            </h1>
            <p className="nx-page-subtitle">
              {isAr
                ? 'تقديم ومتابعة طلبات الإجازات مع الرصيد وسير الموافقات'
                : 'Pantau sisa kuota, ajukan permohonan cuti, dan lacak status persetujuan berjenjang'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadData()}
              className="w-9 h-9 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4 text-[var(--nx-ink)]" />
            </button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsModalOpen(true)}
            >
              <Plus />
              <span>{isAr ? 'طلب إجازة جديد' : 'Ajukan Cuti / Izin'}</span>
            </Button>
          </div>
        </div>

        {/* Policy Notice Strip */}
        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)]/90 border border-[var(--nx-hairline)] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-xs flex-1 min-w-0">
            <div className="font-semibold text-[var(--nx-ink)] flex flex-wrap items-center justify-between gap-2">
              <span>Kebijakan Kuota Cuti Terintegrasi — {unitName || 'Standar Yayasan'}</span>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                  Periode: {unitLeaveQuotaService.formatAnnualLeavePeriod(undefined, isAr ? 'ar' : 'id')}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)]" />
                  <span>Hak Kuota: {annualLeaveEntitlement} Hari / Tahun</span>
                </span>
                {employeeOverride && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                    <span>Override Khusus Admin HR: {employeeOverride.annual_leave_quota} Hari ({employeeOverride.reason})</span>
                  </span>
                )}
                {overrideUsedAdjustment > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                    <span>Cuti Awal Terambil (HR): {overrideUsedAdjustment} Hari</span>
                  </span>
                )}
                {overrideUsedAdjustment < 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                    <span>Pengembalian Cuti (HR): +{Math.abs(overrideUsedAdjustment)} Hari</span>
                  </span>
                )}
              </div>
            </div>
            <p className="text-[var(--nx-ink)] leading-relaxed text-xs">
              Sesuai regulasi yayasan, <strong>Cuti Sakit Jangka Pendek</strong> dan <strong>Cuti Mendesak</strong> dihitung memotong kuota <strong>Cuti Tahunan</strong> Anda. Seluruh cuti khusus (Cuti Menikah, Cuti Haji, Cuti Umrah, Cuti Sakit Berkepanjangan, Cuti Melahirkan, dll.) berada <strong>di luar jatah cuti tahunan</strong>.
            </p>
          </div>
        </div>

        {/* Leave Balances Grid (Unified Cuti Tahunan Pool) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Card 1: Cuti Tahunan (Saldo Utama) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-ink)]">
                Cuti Tahunan
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-2xl leading-none font-semibold text-[var(--nx-ink)] nx-tabular">
                <span>{totalAnnualAvailable}</span>{' '}
                <span className="text-xs font-medium text-[var(--nx-ink)]">Hari</span>
              </h3>
              <StatusBadge variant="success" label="Tersedia" size="sm" />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span
                  className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5"
                  title={unitName ? `Total hak cuti unit ${unitName}` : 'Total hak cuti standar yayasan'}
                >
                  Total Hak
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {annualLeaveEntitlement}
                </span>
              </div>
              <div>
                <span
                  className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5"
                  title="Gabungan cuti tahunan, sakit, dan cuti awal tercatat HR"
                >
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {totalAnnualUsed}
                </span>
                {overrideUsedAdjustment > 0 && (
                  <span className="block text-[11px] text-[var(--nx-ink)] font-normal nx-tabular">
                    ({overrideUsedAdjustment} hr HR)
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {totalAnnualPending}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Izin Sakit (Memotong Cuti Tahunan) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-ink)]">
                Izin Sakit
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-2xl leading-none font-semibold text-[var(--nx-ink)] nx-tabular">
                <span>{sickUsed}</span>{' '}
                <span className="text-xs font-medium text-[var(--nx-ink)]">Hari</span>
              </h3>
              <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                Potong Cuti Tahunan
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {sickUsed}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {sickPending}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Status
                </span>
                <span className="font-medium text-xs text-[var(--nx-ink)]">
                  Wajib Bukti
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Izin Mendesak (Memotong Cuti Tahunan) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-ink)]">
                Izin Mendesak
              </span>
              <span className="text-xs font-medium text-[var(--nx-ink)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-2xl leading-none font-semibold text-[var(--nx-ink)] nx-tabular">
                <span>{urgentUsed}</span>{' '}
                <span className="text-xs font-medium text-[var(--nx-ink)]">Hari</span>
              </h3>
              <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                Potong Cuti Tahunan
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {urgentUsed}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-ink)] nx-tabular">
                  {urgentPending}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-ink)] mb-0.5">
                  Status
                </span>
                <span className="font-medium text-xs text-[var(--nx-ink)]">
                  Keluarga
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Requests History Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="nx-section-title flex items-center gap-2 text-[var(--nx-ink)]">
            <CalendarDays className="w-5 h-5 text-[var(--nx-ink)]" />
            <span>{isAr ? 'سجل طلباتي' : 'Riwayat Pengajuan Cuti Saya'}</span>
          </h2>

          {/* Segmented Pill Filter */}
          <div
            role="tablist"
            aria-label={isAr ? 'تصفية حالة الإجازة' : 'Filter status pengajuan cuti'}
            className="nx-segmented overflow-x-auto max-w-full"
          >
            {(['all', 'pending', 'approved', 'returned', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`nx-segmented-item whitespace-nowrap text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                {st === 'all'
                  ? 'Semua'
                  : st === 'pending'
                  ? 'Menunggu'
                  : st === 'approved'
                  ? 'Disetujui'
                  : st === 'returned'
                  ? 'Dikembalikan'
                  : 'Ditolak'}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="text-[var(--nx-ink)]" />}
            title="Belum Ada Pengajuan"
            description="Anda belum pernah mengajukan permohonan cuti pada kategori ini."
          />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((rawReq) => {
              const req = normalizeReturnedLeaveFields(rawReq);
              const isExpanded = expandedRequestId === req.id;
              const isReturned = isLeaveRequestReturned(req);
              const isPending = !isReturned && (req.status === 'submitted' || req.status === 'in_review');
              const isApproved = !isReturned && req.status === 'approved';
              const isRejected = !isReturned && req.status === 'rejected';
              const isCancelled = !isReturned && req.status === 'cancelled';

              return (
                <div
                  key={req.id}
                  className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-[var(--nx-ink)]">
                          {req.leave_type?.name}
                        </span>
                        {req.is_retroactive && (
                          <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                            • Retroaktif
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-medium text-[var(--nx-ink)] nx-tabular">
                        {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                        {new Date(req.end_date).toLocaleDateString('id-ID')} ({req.duration_days} Hari)
                      </h3>
                      <p className="text-[13px] text-[var(--nx-ink)] leading-relaxed">
                        {req.reason}
                      </p>
                      {isReturned && (
                        <p className="text-xs font-medium text-[var(--nx-ink)] opacity-85 pt-0.5 nx-tabular">
                          Jatah cuti (+{req.returned_days || req.duration_days} Hari) telah dikembalikan oleh{' '}
                          {req.returned_by_name || 'Admin HR'}
                          {req.returned_reason ? ` — ${req.returned_reason}` : ''}.
                        </p>
                      )}
                    </div>

                    {/* Status Badge */}
                    <div className="shrink-0">
                      {isReturned && (
                        <StatusBadge variant="info" icon={RotateCcw} label="Dikembalikan" size="sm" />
                      )}
                      {isApproved && <StatusBadge variant="success" label="Disetujui" size="sm" />}
                      {isPending && <StatusBadge variant="warning" label="Menunggu Approval" size="sm" />}
                      {isRejected && <StatusBadge variant="danger" label="Ditolak" size="sm" />}
                      {isCancelled && <StatusBadge variant="neutral" label="Dibatalkan" size="sm" />}
                    </div>
                  </div>

                  {/* Actions & Timeline Trigger */}
                  <div className="flex items-center justify-between pt-3 border-t border-[var(--nx-hairline)] text-xs">
                    <button
                      type="button"
                      onClick={() => toggleExpand(req.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-ink)] hover:underline underline-offset-4 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Sembunyikan Alur' : 'Lihat Alur Persetujuan'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-[var(--nx-ink)]" /> : <ChevronDown className="w-4 h-4 text-[var(--nx-ink)]" />}
                    </button>

                    <div className="flex items-center gap-2">
                      {sanitizeUrl(req.attachment_url) && (
                        <a
                          href={sanitizeUrl(req.attachment_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-field)] inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>Bukti</span>
                        </a>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => handleCancel(req.id)}
                          className="h-8 px-3 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)] text-[var(--nx-ink)] text-xs font-medium cursor-pointer transition-colors"
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Step Timeline */}
                  {isExpanded && req.approval_instance && (
                    <div className="pt-3 border-t border-[var(--nx-hairline)] animate-fadeIn">
                      <LeaveTimeline
                        steps={req.approval_instance.steps || []}
                        currentStep={req.approval_instance.current_step}
                        overallStatus={req.status}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Submit Request Modal */}
      <LeaveRequestModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => loadData()}
        leaveTypes={leaveTypes}
        balances={balances}
        unitName={unitName}
        annualLeaveEntitlement={annualLeaveEntitlement}
        annualLeaveAvailable={totalAnnualAvailable}
        employeeId={effectiveEmployeeId}
      />
    </div>
  );
}
