import { useState, useMemo } from 'react';
import {
  ClockAlert,
  Plus,
  RefreshCw,
  Search,
  Calendar,
  Building2,
  School,
  Fingerprint,
  ShieldCheck,
  User,
  Clock,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  type PermissionRequest,
  type PermissionStatus,
  PERMISSION_TYPES_METADATA,
} from '../../types/permission';
import { permissionService } from '../../services/permissionService';
import { PermissionRequestModal } from '../../components/permission/PermissionRequestModal';
import { PermissionApprovalModal } from '../../components/permission/PermissionApprovalModal';
import { isSameEmployeeIdentifier } from '../../utils/notificationEngine';
import { useActorDivisionContext } from '../../hooks/useActorDivisionContext';
import { useSyncedPermissions } from '../../hooks/useSyncedPermissions';
import { Button } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/feedback/EmptyState';
import { CardSkeleton } from '../../components/feedback/LoadingSkeleton';
import { showNativeConfirm, showNativeAlert } from '../../stores/useNativeModalStore';

export function EmployeePermissionPage() {
  const { profile, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Identify matching employee & Struktur Organisasi division reactively
  const {
    employee: currentEmployee,
    kadivDivisionId,
    kadivDivisionName,
    canKadivViewPermissionRequest,
  } = useActorDivisionContext();

  const employeeId = profile?.employee_id || currentEmployee?.id || 'emp-current';

  // Check if current user is also a division leader (or admin)
  const isKadiv = roles.some((r) => r.role_code === 'kepala_divisi');
  const isSuperOrHr = roles.some((r) => r.role_code === 'super_admin' || r.role_code === 'admin_hr');
  const canReviewSubordinates = isKadiv || isSuperOrHr;

  const [activeTab, setActiveTab] = useState<'my_permissions' | 'division_approval'>('my_permissions');
  const [statusFilter, setStatusFilter] = useState<'all' | PermissionStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { permissions, isLoading, loadData } = useSyncedPermissions();

  // Modals
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [selectedForApproval, setSelectedForApproval] = useState<PermissionRequest | null>(null);

  // Filter for employee's own requests with multi-identity matching
  const myPermissions = useMemo(() => {
    const targetId = (employeeId || '').toLowerCase();
    const targetCode = (currentEmployee?.employee_code || '').toLowerCase();
    const targetName = (currentEmployee?.full_name || profile?.full_name || '').toLowerCase();

    return permissions.filter((p) => {
      const pEmpId = (p.employee_id || '').toLowerCase();
      const pCode = (p.employee_code || '').toLowerCase();
      const pName = (p.employee_name || '').toLowerCase();

      if (pEmpId && targetId && (pEmpId === targetId || isSameEmployeeIdentifier(p.employee_id, employeeId))) {
        return true;
      }
      if (pCode && targetCode && pCode === targetCode) return true;
      if (pName && targetName && pName === targetName) return true;
      if (currentEmployee && (pEmpId === currentEmployee.id.toLowerCase() || isSameEmployeeIdentifier(p.employee_id, currentEmployee.id))) {
        return true;
      }
      return false;
    });
  }, [permissions, employeeId, currentEmployee, profile]);

  // Filter for division approval queue (subordinates under Kadiv Struktur Organisasi, excluding HR-only)
  const divisionSubordinatePermissions = useMemo(() => {
    if (!canReviewSubordinates) return [];
    if (isSuperOrHr) return permissions;

    return permissions.filter((p) => canKadivViewPermissionRequest(p));
  }, [permissions, canReviewSubordinates, isSuperOrHr, canKadivViewPermissionRequest]);

  const displayedList = useMemo(() => {
    const base = activeTab === 'my_permissions' ? myPermissions : divisionSubordinatePermissions;
    return base.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.employee_name.toLowerCase().includes(q);
        const matchReason = p.reason.toLowerCase().includes(q);
        const matchType = PERMISSION_TYPES_METADATA[p.permission_type].labelId.toLowerCase().includes(q);
        return matchName || matchReason || matchType;
      }
      return true;
    });
  }, [activeTab, myPermissions, divisionSubordinatePermissions, statusFilter, searchQuery]);

  // Counts (pending includes pending, pending_hr, pending_kadiv)
  const isStatusPending = (st: PermissionStatus) =>
    st === 'pending' || st === 'pending_hr' || st === 'pending_kadiv';

  const myPendingCount = myPermissions.filter((p) => isStatusPending(p.status)).length;
  const myApprovedCount = myPermissions.filter((p) => p.status === 'approved').length;
  const myRejectedCount = myPermissions.filter((p) => p.status === 'rejected').length;

  const divisionPendingCount = divisionSubordinatePermissions.filter((p) =>
    isStatusPending(p.status)
  ).length;

  const handleCancelPermission = async (p: PermissionRequest) => {
    const confirmed = await showNativeConfirm(
      'Apakah Anda yakin ingin membatalkan permohonan izin ini?',
      {
        title: 'Batalkan Izin',
        confirmText: 'Ya, Batalkan',
        cancelText: 'Kembali',
      }
    );
    if (!confirmed) return;

    try {
      await permissionService.cancelPermission(p.id, employeeId);
      showNativeAlert('Permohonan izin berhasil dibatalkan.', { type: 'info', title: 'Izin Dibatalkan' });
      loadData();
    } catch (err) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal membatalkan izin.', {
        type: 'danger',
        title: 'Kesalahan',
      });
    }
  };

  const renderStatusBadge = (req: PermissionRequest) => {
    if (req.status === 'pending') {
      if (req.permission_type === 'leave_campus') {
        return <StatusBadge variant="warning" label="Menunggu Kepala Divisi (Tahap 1/2)" size="sm" />;
      }
      if (req.permission_type === 'leave_office') {
        return <StatusBadge variant="info" label="Menunggu Kepala Divisi" size="sm" />;
      }
      return <StatusBadge variant="warning" label="Menunggu Admin HR" size="sm" />;
    }

    if (req.status === 'pending_hr') {
      return <StatusBadge variant="info" label="Kadiv ✓ (Menunggu Admin HR)" size="sm" />;
    }

    if (req.status === 'pending_kadiv') {
      return <StatusBadge variant="info" label="Admin HR ✓ (Menunggu Kadiv)" size="sm" />;
    }

    if (req.status === 'approved') {
      return (
        <StatusBadge
          variant="success"
          label={`Disetujui (${req.approver_role || 'Resmi'})`}
          size="sm"
        />
      );
    }

    if (req.status === 'rejected') {
      return (
        <StatusBadge
          variant="danger"
          label={`Ditolak (${req.approver_role || 'Resmi'})`}
          size="sm"
        />
      );
    }

    return <StatusBadge variant="neutral" label="Dibatalkan" size="sm" />;
  };

  const activeTotalCount =
    activeTab === 'my_permissions' ? myPermissions.length : divisionSubordinatePermissions.length;
  const activePendingCount =
    activeTab === 'my_permissions' ? myPendingCount : divisionPendingCount;
  const activeApprovedCount =
    activeTab === 'my_permissions'
      ? myApprovedCount
      : divisionSubordinatePermissions.filter((p) => p.status === 'approved').length;
  const activeRejectedCount =
    activeTab === 'my_permissions'
      ? myRejectedCount
      : divisionSubordinatePermissions.filter((p) => p.status === 'rejected').length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Warm Gold Wash Band */}
      <div className="nx-wash-gold -mx-5 px-5 pt-4 pb-6 rounded-b-[28px] md:mx-0 md:rounded-[24px] md:p-6 space-y-5">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="nx-eyebrow block text-[var(--nx-ink)] opacity-75">
              {isAr ? 'تصاريح الخروج والاستئذان' : 'Layanan Dispensasi & Izin Keluar'}
            </span>
            <h1 className="nx-display-title text-[var(--nx-ink)]">
              {isAr ? 'إذن الموظف' : 'Pengajuan Izin Kerja Pegawai'}
            </h1>
            <p className="nx-page-subtitle">
              {isAr
                ? 'مغادرة المكتب أو المعهد أو الإعفاء من البصمة مع موافقة رئيس القسم وإدارة الموارد البشرية'
                : 'Layanan izin meninggalkan kantor (Kadiv), meninggalkan pesantren (Kadiv & HR), dan dispensasi fingerprint (Admin HR)'}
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
              onClick={() => setIsRequestModalOpen(true)}
            >
              <Plus />
              <span>{isAr ? 'طلب إذن جديد' : 'Ajukan Izin Baru'}</span>
            </Button>
          </div>
        </div>

        {/* Main Mode Tabs if User is Kadiv */}
        {canReviewSubordinates && (
          <div className="nx-segmented w-full flex" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my_permissions'}
              onClick={() => setActiveTab('my_permissions')}
              className={`nx-segmented-item flex-1 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                activeTab === 'my_permissions'
                  ? 'nx-segmented-item-active bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Izin Saya ({myPermissions.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'division_approval'}
              onClick={() => setActiveTab('division_approval')}
              className={`nx-segmented-item flex-1 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                activeTab === 'division_approval'
                  ? 'nx-segmented-item-active bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Persetujuan Tim Divisi ({divisionSubordinatePermissions.length})</span>
              {divisionPendingCount > 0 && (
                <span
                  className={`text-[11px] font-semibold nx-tabular ${
                    activeTab === 'division_approval' ? 'text-white' : 'text-[var(--nx-ink)]'
                  }`}
                >
                  {divisionPendingCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Stats Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
            <span className="text-[11px] font-medium text-[var(--nx-ink)] block">
              Total Permohonan
            </span>
            <div className="text-2xl font-medium text-[var(--nx-ink)] nx-tabular">
              {activeTotalCount}
            </div>
            <span className="text-[11px] text-[var(--nx-ink)]">Tercatat di sistem</span>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
            <span className="text-[11px] font-medium text-[var(--nx-ink)] block">
              Menunggu Persetujuan
            </span>
            <div className="text-2xl font-medium text-[var(--nx-ink)] nx-tabular">
              {activePendingCount}
            </div>
            <span className="text-[11px] text-[var(--nx-ink)]">Perlu evaluasi</span>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
            <span className="text-[11px] font-medium text-[var(--nx-ink)] block">
              Disetujui
            </span>
            <div className="text-2xl font-medium text-[var(--nx-ink)] nx-tabular">
              {activeApprovedCount}
            </div>
            <span className="text-[11px] text-[var(--nx-ink)]">Tervalidasi resmi</span>
          </div>

          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-1">
            <span className="text-[11px] font-medium text-[var(--nx-ink)] block">
              Ditolak
            </span>
            <div className="text-2xl font-medium text-[var(--nx-ink)] nx-tabular">
              {activeRejectedCount}
            </div>
            <span className="text-[11px] text-[var(--nx-ink)]">Dengan catatan</span>
          </div>
        </div>
      </div>

      {/* Subordinate Notice Banner for Kadiv */}
      {activeTab === 'division_approval' && (
        <div className="p-4 rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-semibold text-[var(--nx-ink)]">
              Otoritas Persetujuan Izin Divisi: {kadivDivisionName}
            </div>
            <div className="text-[var(--nx-ink)] leading-relaxed">
              Sebagai Kepala Divisi, Anda berwenang menyetujui izin meninggalkan kantor bawahan Anda secara penuh, dan memberikan persetujuan tahap pertama untuk izin meninggalkan komplek pesantren sebelum diproses oleh Admin HR. (Izin fingerprint diproses langsung oleh Admin HR).
            </div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="nx-segmented overflow-x-auto max-w-full" role="tablist">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={statusFilter === st}
              onClick={() => setStatusFilter(st)}
              className={`nx-segmented-item whitespace-nowrap text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'nx-segmented-item-active bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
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

        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pegawai atau alasan izin..."
            className="w-full ps-10 pe-4 py-2.5 text-sm neuo-search-input text-[var(--nx-ink)]"
          />
        </div>
      </div>

      {/* Requests List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-3">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : displayedList.length === 0 ? (
          <EmptyState
            icon={<ClockAlert className="w-6 h-6 text-[var(--nx-ink)]" />}
            title="Belum Ada Permohonan Izin"
            description={
              activeTab === 'my_permissions'
                ? 'Anda belum pernah mengajukan permohonan izin meninggalkan kantor, pesantren, atau fingerprint.'
                : 'Tidak ada permohonan izin bawahan divisi yang memerlukan evaluasi saat ini.'
            }
          />
        ) : (
          displayedList.map((req) => {
            const meta = PERMISSION_TYPES_METADATA[req.permission_type];
            const IconComponent =
              req.permission_type === 'leave_office'
                ? Building2
                : req.permission_type === 'leave_campus'
                ? School
                : req.permission_type === 'skip_fingerprint'
                ? Fingerprint
                : ClockAlert;

            const isPending = isStatusPending(req.status);
            const isApproved = req.status === 'approved';
            const isRejected = req.status === 'rejected';

            const canActorApproveThis = permissionService.canActorApprove(
              req,
              roles,
              kadivDivisionId,
              kadivDivisionName
            );

            return (
              <div
                key={req.id}
                className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 sm:p-5 space-y-3.5 transition-colors hover:border-[var(--nx-hairline-strong)]"
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-3">
                    <IconComponent className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-1" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[var(--nx-ink)]">
                          {meta.labelId}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                          • {req.division_name}
                        </span>
                        {/* Dispensasi Fingerprint Badge */}
                        {req.also_skip_fingerprint && (
                          <span className="text-[11px] font-semibold text-[var(--nx-ink)] inline-flex items-center gap-1">
                            <Fingerprint className="w-3 h-3 text-[var(--nx-ink)]" />
                            <span>Bebas Fingerprint P208</span>
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--nx-ink)] flex items-center gap-1.5 mt-1 nx-tabular">
                        <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                        <span>{req.date}</span>
                        {(req.start_time || req.end_time) && (
                          <>
                            <span>•</span>
                            <Clock className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                            <span>
                              {req.start_time ? `${req.start_time} - ` : 'Tiba '}
                              {req.end_time || '-'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div className="self-start sm:self-auto shrink-0">
                    {renderStatusBadge(req)}
                  </div>
                </div>

                {/* Subordinate info if viewing division tab */}
                {activeTab === 'division_approval' && (
                  <div className="p-3 rounded-[16px] bg-[var(--nx-field)] flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <User className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                      <span className="font-semibold text-[var(--nx-ink)] truncate">
                        {req.employee_name}
                      </span>
                      <span className="text-[var(--nx-ink)] nx-tabular">({req.employee_code})</span>
                    </div>
                    <span className="text-[var(--nx-ink)] shrink-0">{req.unit_name}</span>
                  </div>
                )}

                {/* Reason */}
                <div className="text-xs text-[var(--nx-ink)] bg-[var(--nx-field)] p-3 rounded-[16px] leading-relaxed">
                  <span className="font-semibold text-[var(--nx-ink)] block mb-0.5">
                    Keperluan / Alasan:
                  </span>
                  "{req.reason}"
                </div>

                {/* Approval Notes if processed */}
                {(isApproved || isRejected) && req.approver_name && (
                  <div className="p-3 rounded-[16px] bg-[var(--nx-field)] text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--nx-ink)]">
                      <span className="font-semibold text-[var(--nx-ink)]">
                        {isApproved ? 'Catatan Persetujuan' : 'Alasan Penolakan'} oleh{' '}
                        {req.approver_name} ({req.approver_role})
                      </span>
                      {req.action_at && (
                        <span className="nx-tabular shrink-0">
                          {new Date(req.action_at).toLocaleDateString('id-ID')}
                        </span>
                      )}
                    </div>
                    <p className="text-[var(--nx-ink)] italic">"{req.approver_notes || '-'}"</p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--nx-hairline)]">
                  {/* Cancel button for applicant if pending */}
                  {activeTab === 'my_permissions' && isPending && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => handleCancelPermission(req)}
                      className="text-[var(--nx-ink)] hover:bg-[var(--nx-field)]"
                    >
                      Batalkan Permohonan
                    </Button>
                  )}

                  {/* Review button for Kadiv on division tab if pending */}
                  {activeTab === 'division_approval' && isPending && (
                    canActorApproveThis ? (
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => setSelectedForApproval(req)}
                      >
                        <ShieldCheck />
                        <span>Evaluasi & Approval</span>
                      </Button>
                    ) : (
                      <span className="text-[11px] text-[var(--nx-ink)] font-medium px-2 py-1">
                        {req.permission_type === 'skip_fingerprint' ||
                        req.permission_type === 'late_fingerprint'
                          ? 'Wewenang Approval: Admin HR'
                          : req.permission_type === 'leave_campus' && req.kadiv_status !== 'approved'
                          ? 'Menunggu Persetujuan Kepala Divisi (Tahap 1)'
                          : req.permission_type === 'leave_campus' && req.kadiv_status === 'approved'
                          ? 'Kadiv Sudah Menyetujui (Menunggu HR)'
                          : 'Wewenang Persetujuan Terbatas'}
                      </span>
                    )
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modals */}
      <PermissionRequestModal
        isOpen={isRequestModalOpen}
        onClose={() => setIsRequestModalOpen(false)}
        onSuccess={() => loadData()}
      />

      <PermissionApprovalModal
        isOpen={Boolean(selectedForApproval)}
        request={selectedForApproval}
        onClose={() => setSelectedForApproval(null)}
        onSuccess={() => loadData()}
        actorDivisionId={kadivDivisionId}
        actorDivisionName={kadivDivisionName}
      />
    </div>
  );
}
