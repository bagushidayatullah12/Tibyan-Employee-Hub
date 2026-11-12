import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CalendarDays,
  Plus,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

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

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const empId = effectiveEmployeeId;
      const [typesData, balancesData, requestsData] = await Promise.allSettled([
        leaveService.getLeaveTypes(),
        empId ? leaveService.getLeaveBalances(empId) : Promise.resolve([]),
        empId ? leaveService.getLeaveRequests({ employeeId: empId }) : leaveService.getLeaveRequests(),
      ]);

      if (typesData.status === 'fulfilled' && typesData.value.length > 0) {
        setLeaveTypes(typesData.value);
      } else {
        setLeaveTypes(fallbackLeaveTypes);
      }

      if (balancesData.status === 'fulfilled' && balancesData.value.length > 0) {
        setBalances(balancesData.value);
      } else {
        setBalances(fallbackBalances);
      }

      if (requestsData.status === 'fulfilled') {
        setRequests(requestsData.value || []);
      } else {
        setRequests([]);
      }
    } catch {
      setLeaveTypes(fallbackLeaveTypes);
      setBalances(fallbackBalances);
      setRequests([]);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveEmployeeId]);

  useEffect(() => {
    loadData();
  }, [loadData, effectiveEmployeeId]);

  useEffect(() => {
    const handleOverridesUpdated = () => {
      loadData();
    };
    window.addEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
    window.addEventListener('tibyan:leaves-updated', handleOverridesUpdated);
    window.addEventListener('tibyan:notifications-updated', handleOverridesUpdated);
    return () => {
      window.removeEventListener('tibyan:leave-overrides-updated', handleOverridesUpdated);
      window.removeEventListener('tibyan:leaves-updated', handleOverridesUpdated);
      window.removeEventListener('tibyan:notifications-updated', handleOverridesUpdated);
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

  // Akumulasi penggunaan kuota cuti tahunan (termasuk cuti terpakai yang dicatat via override HR)
  const overrideUsedAdjustment = employeeOverride?.used_leave_adjustment ?? 0;
  const totalAnnualUsed = regularUsed + sickUsed + urgentUsed + overrideUsedAdjustment;
  const totalAnnualPending = regularPending + sickPending + urgentPending;
  const totalAnnualAvailable = Math.max(0, annualLeaveEntitlement - totalAnnualUsed - totalAnnualPending);

  // Filtered requests according to segmented pill filter
  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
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
          <div className="space-y-1.5 min-w-0">
            <span className="nx-eyebrow block">
              {isAr ? 'الرصيد والطلبات' : 'Layanan Cuti • Portal Pegawai Mandiri'}
            </span>
            <h1 className="nx-display-title">
              {isAr ? 'الإجازات' : 'Pengajuan Izin & Cuti Pegawai'}
            </h1>
            <p className="text-sm text-[var(--nx-text-2)] leading-relaxed">
              {isAr
                ? 'تقديم ومتابعة طلبات الإجازات مع الرصيد وسير الموافقات'
                : 'Pantau sisa kuota, ajukan permohonan cuti, dan lacak status persetujuan berjenjang'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => loadData()}
              className="w-11 h-11 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)] hover:bg-[var(--nx-field)] flex items-center justify-center transition-colors cursor-pointer"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <Button
              type="button"
              onClick={() => setIsModalOpen(true)}
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'طلب إجازة جديد' : 'Ajukan Cuti / Izin'}</span>
            </Button>
          </div>
        </div>

        {/* Policy Notice Strip */}
        <div className="p-4 rounded-[20px] bg-[var(--nx-surface)]/90 border border-[var(--nx-hairline)] flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[var(--nx-success-bg)] text-[var(--nx-success)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 text-xs flex-1 min-w-0">
            <div className="font-semibold text-[var(--nx-text)] flex flex-wrap items-center justify-between gap-2">
              <span>Kebijakan Kuota Cuti Terintegrasi — {unitName || 'Standar Yayasan'}</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                  Periode: {unitLeaveQuotaService.formatAnnualLeavePeriod(undefined, isAr ? 'ar' : 'id')}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-success-bg)] text-[var(--nx-success)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-success)]" />
                  <span>Hak Kuota: {annualLeaveEntitlement} Hari / Tahun</span>
                </span>
                {employeeOverride && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]">
                    <span>Override Khusus Admin HR: {employeeOverride.annual_leave_quota} Hari ({employeeOverride.reason})</span>
                  </span>
                )}
                {overrideUsedAdjustment > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-danger-bg)] text-[var(--nx-danger)]">
                    <span>Cuti Awal Terambil (HR): {overrideUsedAdjustment} Hari</span>
                  </span>
                )}
              </div>
            </div>
            <p className="text-[var(--nx-text-2)] leading-relaxed text-xs">
              Sesuai regulasi yayasan, <strong>Cuti Sakit Jangka Pendek</strong> dan <strong>Cuti Mendesak</strong> dihitung memotong kuota <strong>Cuti Tahunan</strong> Anda. Seluruh cuti khusus (Cuti Menikah, Cuti Haji, Cuti Umrah, Cuti Sakit Berkepanjangan, Cuti Melahirkan, dll.) berada <strong>di luar jatah cuti tahunan</strong>.
            </p>
          </div>
        </div>

        {/* Leave Balances Grid (Unified Cuti Tahunan Pool) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Card 1: Cuti Tahunan (Saldo Utama) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-brand)]">
                Cuti Tahunan
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[28px] sm:text-[32px] leading-none font-medium text-[var(--nx-text)] nx-tabular">
                <span>{totalAnnualAvailable}</span>{' '}
                <span className="text-sm font-normal text-[var(--nx-text-2)]">Hari</span>
              </h3>
              <StatusBadge variant="success" label="Tersedia" size="sm" />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span
                  className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5"
                  title={unitName ? `Total hak cuti unit ${unitName}` : 'Total hak cuti standar yayasan'}
                >
                  Total Hak
                </span>
                <span className="font-semibold text-sm text-[var(--nx-text)] nx-tabular">
                  {annualLeaveEntitlement}
                </span>
              </div>
              <div>
                <span
                  className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5"
                  title="Gabungan cuti tahunan, sakit, dan cuti awal tercatat HR"
                >
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-danger)] nx-tabular">
                  {totalAnnualUsed}
                </span>
                {overrideUsedAdjustment > 0 && (
                  <span className="block text-[10px] text-[var(--nx-text-3)] font-normal nx-tabular">
                    ({overrideUsedAdjustment} hr HR)
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-warning)] nx-tabular">
                  {totalAnnualPending}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Izin Sakit (Memotong Cuti Tahunan) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-brand)]">
                Izin Sakit
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[28px] sm:text-[32px] leading-none font-medium text-[var(--nx-text)] nx-tabular">
                <span>{sickUsed}</span>{' '}
                <span className="text-sm font-normal text-[var(--nx-text-2)]">Hari</span>
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                Potong Cuti Tahunan
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-danger)] nx-tabular">
                  {sickUsed}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-warning)] nx-tabular">
                  {sickPending}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Status
                </span>
                <span className="font-medium text-xs text-[var(--nx-text)]">
                  Wajib Bukti
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Izin Mendesak (Memotong Cuti Tahunan) */}
          <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--nx-brand)]">
                Izin Mendesak
              </span>
              <span className="text-xs font-medium text-[var(--nx-text-3)] nx-tabular">
                Tahun 2026
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[28px] sm:text-[32px] leading-none font-medium text-[var(--nx-text)] nx-tabular">
                <span>{urgentUsed}</span>{' '}
                <span className="text-sm font-normal text-[var(--nx-text-2)]">Hari</span>
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                Potong Cuti Tahunan
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--nx-hairline)] text-xs">
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Terpakai
                </span>
                <span className="font-semibold text-sm text-[var(--nx-danger)] nx-tabular">
                  {urgentUsed}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Pending
                </span>
                <span className="font-semibold text-sm text-[var(--nx-warning)] nx-tabular">
                  {urgentPending}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-normal text-[var(--nx-text-3)] mb-0.5">
                  Status
                </span>
                <span className="font-medium text-xs text-[var(--nx-text)]">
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
          <h2 className="nx-section-title flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[var(--nx-brand)]" />
            <span>{isAr ? 'سجل طلباتي' : 'Riwayat Pengajuan Cuti Saya'}</span>
          </h2>

          {/* Segmented Pill Filter */}
          <div
            role="tablist"
            aria-label={isAr ? 'تصفية حالة الإجازة' : 'Filter status pengajuan cuti'}
            className="nx-segmented overflow-x-auto max-w-full"
          >
            {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className="nx-segmented-item whitespace-nowrap"
              >
                {st === 'all'
                  ? 'Semua'
                  : st === 'pending'
                  ? 'Menunggu'
                  : st === 'approved'
                  ? 'Disetujui'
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
            icon={<CalendarDays />}
            title="Belum Ada Pengajuan"
            description="Anda belum pernah mengajukan permohonan cuti pada kategori ini."
          />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
              const isExpanded = expandedRequestId === req.id;
              const isPending = req.status === 'submitted' || req.status === 'in_review';
              const isApproved = req.status === 'approved';
              const isRejected = req.status === 'rejected';
              const isCancelled = req.status === 'cancelled';

              return (
                <div
                  key={req.id}
                  className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-[var(--nx-brand)]">
                          {req.leave_type?.name}
                        </span>
                        {req.is_retroactive && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)]">
                            Retroaktif
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-medium text-[var(--nx-text)] nx-tabular">
                        {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                        {new Date(req.end_date).toLocaleDateString('id-ID')} ({req.duration_days} Hari)
                      </h3>
                      <p className="text-[13px] text-[var(--nx-text-2)] leading-relaxed">
                        {req.reason}
                      </p>
                    </div>

                    {/* Status Badge */}
                    <div className="shrink-0">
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
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nx-brand)] hover:underline underline-offset-4 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Sembunyikan Alur' : 'Lihat Alur Persetujuan'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    <div className="flex items-center gap-2">
                      {sanitizeUrl(req.attachment_url) && (
                        <a
                          href={sanitizeUrl(req.attachment_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3.5 rounded-full bg-[var(--nx-field)] text-[var(--nx-text)] hover:bg-[var(--nx-surface-pressed)] inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Bukti</span>
                        </a>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => handleCancel(req.id)}
                          className="h-9 px-3.5 rounded-full bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] hover:opacity-90 text-xs font-medium cursor-pointer transition-opacity"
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
