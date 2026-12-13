import { useState, useMemo } from 'react';
import {
  ClockAlert,
  Building2,
  School,
  Fingerprint,
  Calendar,
  Clock,
  ShieldCheck,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Check,
  Ban,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  type PermissionRequest,
  type PermissionStatus,
  PERMISSION_TYPES_METADATA,
} from '../../types/permission';
import { permissionService } from '../../services/permissionService';
import { areDivisionsEquivalent } from '../../utils/permissionSyncUtils';
import { PermissionApprovalModal } from '../../components/permission/PermissionApprovalModal';
import { useActorDivisionContext } from '../../hooks/useActorDivisionContext';
import { useSyncedPermissions } from '../../hooks/useSyncedPermissions';
import { PageHeader } from '../../components/common';
import { SectionLoadingState } from '../../components/feedback/LoadingSkeleton';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { staffMasterConfigService } from '../../services/staffMasterConfigService';

export function AdminPermissionsPage() {
  const { roles, activeInstitution } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const isSuper = roles.some((r) => r.role_code === 'super_admin');
  const isAdminHr = roles.some((r) => r.role_code === 'admin_hr');
  const isBranchLeader = roles.some((r) => r.role_code === 'pimpinan_pesantren');
  const hasKadivRole = roles.some((r) => r.role_code === 'kepala_divisi');
  const isBranchScopedMonitor = isBranchLeader && !isSuper && !isAdminHr;
  const isKadivScoped = !isSuper && !isAdminHr && !isBranchScopedMonitor;
  const branchMonitorInstitutionId =
    activeInstitution?.id ||
    roles.find((r) => r.role_code === 'pimpinan_pesantren')?.institution_id ||
    null;

  // Resolve Kadiv division & Struktur Organisasi subordinates reactively
  const {
    kadivDivisionId: userDivisionId,
    kadivDivisionName: userDivisionName,
    canKadivViewPermissionRequest,
  } = useActorDivisionContext();

  const [activeTab, setActiveTab] = useState<'queue' | 'history'>('queue');
  const [selectedDivision, setSelectedDivision] = useState<string>(
    isSuper || isAdminHr || isBranchScopedMonitor ? 'all' : userDivisionId
  );
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { permissions, isLoading, loadData } = useSyncedPermissions();

  const [selectedForApproval, setSelectedForApproval] = useState<PermissionRequest | null>(null);



  // Distinct divisions from data & master staff configuration
  const divisionOptions = useMemo(() => {
    const map = new Map<string, string>();
    const masterDivs = staffMasterConfigService.getDivisions('ikhwan').concat(staffMasterConfigService.getDivisions('akhwat'));
    for (const md of masterDivs) {
      map.set(md.id, md.name);
    }
    for (const p of permissions) {
      if (p.division_id && p.division_name) {
        map.set(p.division_id, p.division_name);
      }
    }
    // Also include user's own division if not present
    if (userDivisionId && userDivisionName) {
      map.set(userDivisionId, userDivisionName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ value: id, label: name }));
  }, [permissions, userDivisionId, userDivisionName]);

  const isStatusPending = (st: PermissionStatus) =>
    st === 'pending' || st === 'pending_hr' || st === 'pending_kadiv';

  const effectiveSelectedType =
    isKadivScoped && (selectedType === 'skip_fingerprint' || selectedType === 'late_fingerprint')
      ? 'all'
      : selectedType;

  // Filtered requests
  const filteredRequests = useMemo(() => {
    return permissions.filter((p) => {
      // 1. Division & hierarchy filtering (Admin HR Struktur Organisasi + no hr_only for Kadiv)
      if (isKadivScoped) {
        if (!canKadivViewPermissionRequest(p)) {
          return false;
        }
      } else {
        if (
          isBranchScopedMonitor &&
          branchMonitorInstitutionId &&
          p.institution_id &&
          p.institution_id !== branchMonitorInstitutionId
        ) {
          return false;
        }
        if (selectedDivision !== 'all') {
          if (!areDivisionsEquivalent(p.division_id, p.division_name, selectedDivision, '')) {
            return false;
          }
        }
      }

      // 2. Type filtering
      if (effectiveSelectedType !== 'all' && p.permission_type !== effectiveSelectedType) {
        return false;
      }

      // 3. Tab filtering (Queue = pending/pending_hr/pending_kadiv, History = approved/rejected/cancelled)
      const isPending = isStatusPending(p.status);
      if (activeTab === 'queue') {
        if (!isPending) return false;
      } else {
        if (isPending) return false;
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.employee_name.toLowerCase().includes(q);
        const matchCode = p.employee_code.toLowerCase().includes(q);
        const matchReason = p.reason.toLowerCase().includes(q);
        return matchName || matchCode || matchReason;
      }

      return true;
    });
  }, [
    permissions,
    isKadivScoped,
    isBranchScopedMonitor,
    branchMonitorInstitutionId,
    canKadivViewPermissionRequest,
    selectedDivision,
    effectiveSelectedType,
    activeTab,
    searchQuery,
  ]);

  const queueCount = useMemo(() => {
    return permissions.filter((p) => {
      if (isKadivScoped && !canKadivViewPermissionRequest(p)) {
        return false;
      }
      if (
        isBranchScopedMonitor &&
        branchMonitorInstitutionId &&
        p.institution_id &&
        p.institution_id !== branchMonitorInstitutionId
      ) {
        return false;
      }
      return isStatusPending(p.status);
    }).length;
  }, [
    permissions,
    isKadivScoped,
    isBranchScopedMonitor,
    branchMonitorInstitutionId,
    canKadivViewPermissionRequest,
  ]);

  const renderStatusBadge = (req: PermissionRequest) => {
    if (req.status === 'pending') {
      if (req.permission_type === 'leave_campus') {
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <Clock className="w-3 h-3 shrink-0" />
            <span>Menunggu Kepala Divisi (Tahap 1/2)</span>
          </span>
        );
      }
      if (req.permission_type === 'leave_office') {
        return (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
            <Clock className="w-3 h-3 shrink-0" />
            <span>Menunggu Kepala Divisi</span>
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Menunggu Admin HR</span>
        </span>
      );
    }

    if (req.status === 'pending_hr') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Kadiv</span>
          <Check className="w-3 h-3 text-[var(--nx-ink)] shrink-0" />
          <span>(Menunggu Admin HR - Tahap 2)</span>
        </span>
      );
    }

    if (req.status === 'pending_kadiv') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Admin HR</span>
          <Check className="w-3 h-3 text-[var(--nx-ink)] shrink-0" />
          <span>(Menunggu Kadiv)</span>
        </span>
      );
    }

    if (req.status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>Disetujui ({req.approver_role || 'Resmi'})</span>
        </span>
      );
    }

    if (req.status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
          <XCircle className="w-3 h-3 shrink-0" />
          <span>Ditolak ({req.approver_role || 'Resmi'})</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
        <Ban className="w-3 h-3 text-[var(--nx-ink)] shrink-0" />
        <span>Dibatalkan</span>
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Page Header */}
      <PageHeader
        title={isAr ? 'اعتماد أذونات موظفي القسم' : 'Persetujuan Izin Pegawai Divisi'}
        description={
          isAr
            ? 'مراجعة واعتماد أذونات مغادرة المكتب والمعهد والتأخر أو عدم تسجيل البصمة'
            : isKadivScoped
            ? 'Kelola persetujuan & riwayat izin bawahan divisi Anda sesuai Struktur Organisasi: Izin kantor (Kadiv) & Izin komplek pesantren (Kadiv & HR)'
            : 'Kelola persetujuan berjenjang: Izin kantor (Kadiv), Izin komplek pesantren (Kadiv & HR), dan Dispensasi Fingerprint (Admin HR)'
        }
        icon={ClockAlert}
      />

      {/* Authority Notice */}
      <div className="p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <ShieldCheck className="w-6 h-6 text-[var(--nx-ink)] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[var(--nx-ink)] flex items-center gap-2 flex-wrap">
              <span>Matriks Otoritas Persetujuan Izin</span>
              <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                •{' '}
                {isSuper
                  ? 'Super Admin'
                  : isAdminHr
                  ? 'Admin HR Hub'
                  : isBranchScopedMonitor
                  ? hasKadivRole
                    ? 'Pimpinan Pesantren & Kepala Divisi'
                    : 'Pimpinan Pesantren (Monitoring Cabang)'
                  : `Kepala Divisi: ${userDivisionName}`}
              </span>
            </div>
            <p className="text-[11px] text-[var(--nx-ink)] mt-0.5 leading-relaxed">
              {isKadivScoped ? (
                <>
                  • <strong>Izin Kantor:</strong> Kepala Divisi saja. • <strong>Izin Pesantren:</strong> Kepala Divisi &amp; Admin HR. • <strong>Izin Fingerprint:</strong> Ditangani khusus Admin HR.
                </>
              ) : (
                <>
                  • <strong>Izin Kantor:</strong> Kepala Divisi saja. • <strong>Izin Pesantren:</strong> Kepala Divisi &amp; Admin HR. • <strong>Izin Fingerprint:</strong> Admin HR saja.
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData({ force: true })}
          className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-end sm:self-auto text-[var(--nx-ink)] transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Segarkan Data</span>
        </button>
      </div>

      {/* Tabs: Queue vs History */}
      <div className="flex items-center gap-1 p-1 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto no-scrollbar w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap focus-visible:outline-none ${
            activeTab === 'queue'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <span>Antrean Menunggu Persetujuan</span>
          {queueCount > 0 && (
            <span
              className={`text-[11px] font-semibold nx-tabular ${
                activeTab === 'queue'
                  ? 'text-white'
                  : 'text-[var(--nx-ink)]'
              }`}
            >
              {queueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap focus-visible:outline-none ${
            activeTab === 'history'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <span>Riwayat Keputusan Izin</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Division Selector (Active for Super Admin / Admin HR / Pimpinan Pesantren) */}
        {(isSuper || isAdminHr || isBranchScopedMonitor) && (
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--nx-ink)] block">Divisi Kerja Pegawai</label>
            <NativeSelect
              aria-label="Divisi Kerja Pegawai"
              value={selectedDivision}
              onValueChange={(val) => setSelectedDivision(val)}
              onChange={(e) => setSelectedDivision(e.target.value)}
              className="w-full"
              options={[
                { value: 'all', label: 'Semua Divisi Pesantren' },
                ...divisionOptions,
              ]}
            />
          </div>
        )}

        {/* Permission Type Selector */}
        <div className="space-y-1">
          <label className="text-xs font-semibold text-[var(--nx-ink)] block">Jenis Izin</label>
          <NativeSelect
            aria-label="Jenis Izin"
            value={effectiveSelectedType}
            onValueChange={(val) => setSelectedType(val)}
            onChange={(e) => setSelectedType(e.target.value)}
            className="w-full"
            options={
              isKadivScoped
                ? [
                    { value: 'all', label: 'Semua Jenis Izin Divisi' },
                    { value: 'leave_office', label: 'Izin Meninggalkan Kantor (Kadiv)' },
                    { value: 'leave_campus', label: 'Izin Meninggalkan Komplek Pesantren (Kadiv & HR)' },
                  ]
                : [
                    { value: 'all', label: 'Semua Jenis Izin' },
                    { value: 'leave_office', label: 'Izin Meninggalkan Kantor (Kadiv)' },
                    { value: 'leave_campus', label: 'Izin Meninggalkan Komplek Pesantren (Kadiv & HR)' },
                    { value: 'skip_fingerprint', label: 'Izin Tidak Presensi Fingerprint (HR)' },
                    { value: 'late_fingerprint', label: 'Izin Terlambat Presensi Fingerprint (HR)' },
                  ]
            }
          />
        </div>

        {/* Search Input */}
        <div className="space-y-1">
          <label className="text-xs font-semibold text-[var(--nx-ink)] block">Pencarian</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama pegawai, NIP, atau alasan..."
              className="w-full ps-8 pe-3 py-2 text-xs rounded-full neuo-search-input"
            />
          </div>
        </div>
      </div>

      {/* Content Table / Card List */}
      <div className="space-y-3">
        {isLoading ? (
          <SectionLoadingState label="Memuat antrean izin divisi..." />
        ) : filteredRequests.length === 0 ? (
          <div className="bg-[var(--nx-surface)] rounded-2xl p-12 text-center space-y-3 border border-[var(--nx-hairline)]">
            <ClockAlert className="w-9 h-9 stroke-1 text-[var(--nx-ink)] mx-auto" />
            <h3 className="text-sm font-semibold text-[var(--nx-ink)]">
              {activeTab === 'queue' ? 'Antrean Kosong' : 'Tidak Ada Riwayat'}
            </h3>
            <p className="text-xs text-[var(--nx-ink)] max-w-sm mx-auto">
              {activeTab === 'queue'
                ? 'Alhamdulillah, tidak ada permohonan izin bawahan divisi yang menunggu evaluasi saat ini.'
                : 'Belum ada data riwayat izin yang sesuai dengan kriteria filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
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
                userDivisionId,
                userDivisionName
              );

              return (
                <div
                  key={req.id}
                  className="p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] space-y-3.5 transition-colors hover:border-[var(--nx-hairline-strong)]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    {/* Employee Profile & Type */}
                    <div className="flex items-start gap-3">
                      <IconComponent className="w-5 h-5 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[var(--nx-ink)]">
                            {req.employee_name}
                          </span>
                          <span className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                            ({req.employee_code} • {req.position_name || 'Pegawai'})
                          </span>
                          <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                            · {req.division_name}
                          </span>
                          {req.also_skip_fingerprint && (
                            <span className="text-[10px] font-semibold text-[var(--nx-ink)] inline-flex items-center gap-1">
                              <Fingerprint className="w-3 h-3" />
                              <span>Bebas Fingerprint P208</span>
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-semibold text-[var(--nx-ink)] mt-1 flex items-center gap-1.5 flex-wrap">
                          <span>{meta.labelId}</span>
                          <span>•</span>
                          <span className="text-[var(--nx-ink)] font-normal">{req.unit_name}</span>
                          <span>•</span>
                          <span className="text-[10px] text-[var(--nx-ink)] font-normal">
                            Wewenang: {meta.approverLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Date and Status Badge */}
                    <div className="flex items-center gap-3 self-start sm:self-auto">
                      <div className="text-end">
                        <div className="text-xs font-semibold nx-tabular text-[var(--nx-ink)] flex items-center gap-1 justify-end">
                          <Calendar className="w-3.5 h-3.5 text-[var(--nx-ink)]" />
                          <span>{req.date}</span>
                        </div>
                        {(req.start_time || req.end_time) && (
                          <div className="text-[11px] nx-tabular text-[var(--nx-ink)] flex items-center gap-1 justify-end mt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>
                              {req.start_time ? `${req.start_time} - ` : 'Tiba '}
                              {req.end_time || '-'}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="self-start sm:self-auto">
                        {renderStatusBadge(req)}
                      </div>
                    </div>
                  </div>

                  {/* Reason Textarea Display */}
                  <div className="text-xs text-[var(--nx-ink)] bg-[var(--nx-field)] p-3 rounded-xl border border-[var(--nx-hairline)] leading-relaxed">
                    <span className="font-semibold text-[var(--nx-ink)] block mb-0.5">Alasan / Keperluan Izin:</span>
                    "{req.reason}"
                  </div>

                  {/* Sequential 2-Step Approval Flow Indicator for leave_campus */}
                  {req.permission_type === 'leave_campus' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                        <div className="font-semibold flex items-center gap-1.5">
                          {req.kadiv_status === 'approved' ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : req.kadiv_status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>Tahap 1: Kepala Divisi</span>
                        </div>
                        <div className="text-[11px] mt-1">
                          {req.kadiv_status === 'approved'
                            ? `Disetujui${req.kadiv_approver_name ? ` (${req.kadiv_approver_name})` : ''}`
                            : req.kadiv_status === 'rejected'
                            ? `Ditolak${req.kadiv_approver_name ? ` (${req.kadiv_approver_name})` : ''}`
                            : 'Menunggu Persetujuan'}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]">
                        <div className="font-semibold flex items-center gap-1.5">
                          {req.hr_status === 'approved' ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : req.hr_status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>Tahap 2: Admin HR</span>
                        </div>
                        <div className="text-[11px] mt-1">
                          {req.hr_status === 'approved'
                            ? `Disetujui${req.hr_approver_name ? ` (${req.hr_approver_name})` : ''}`
                            : req.hr_status === 'rejected'
                            ? `Ditolak${req.hr_approver_name ? ` (${req.hr_approver_name})` : ''}`
                            : req.kadiv_status === 'approved'
                            ? 'Menunggu Persetujuan Admin HR'
                            : 'Menunggu Tahap 1 (Kepala Divisi)'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Notes / Feedback */}
                  {(isApproved || isRejected) && req.approver_name && (
                    <div className="p-3 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[var(--nx-ink)]">
                        <span className="font-semibold text-[var(--nx-ink)]">
                          {isApproved ? 'Catatan Persetujuan' : 'Alasan Penolakan'} oleh {req.approver_name} ({req.approver_role})
                        </span>
                        {req.action_at && (
                          <span className="nx-tabular">{new Date(req.action_at).toLocaleDateString('id-ID')}</span>
                        )}
                      </div>
                      <p className="text-[var(--nx-ink)] italic">"{req.approver_notes || '-'}"</p>
                    </div>
                  )}

                  {/* Evaluation Button for Pending Requests */}
                  {isPending && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--nx-hairline)]">
                      {canActorApproveThis ? (
                        <button
                          type="button"
                          onClick={() => setSelectedForApproval(req)}
                          className="px-4 py-2 rounded-full text-xs font-semibold text-white bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>
                            {req.permission_type === 'leave_campus' && req.kadiv_status === 'approved'
                              ? 'Evaluasi & Approval (Tahap 2 - HR)'
                              : 'Evaluasi & Berikan Approval'}
                          </span>
                        </button>
                      ) : req.permission_type === 'leave_campus' && req.kadiv_status !== 'approved' ? (
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)] opacity-70 flex items-center gap-1.5 cursor-not-allowed"
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Menunggu Persetujuan Kepala Divisi (Tahap 1)</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--nx-ink)] font-medium px-2 py-1">
                          {req.permission_type === 'leave_campus' && req.kadiv_status === 'approved'
                            ? 'Tahap 1 Disetujui Kadiv (Menunggu Admin HR)'
                            : req.permission_type === 'leave_office'
                            ? 'Wewenang: Kepala Divisi Saja'
                            : 'Wewenang Persetujuan Terbatas'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Approval */}
      <PermissionApprovalModal
        isOpen={Boolean(selectedForApproval)}
        request={selectedForApproval}
        onClose={() => setSelectedForApproval(null)}
        onSuccess={() => loadData()}
        actorDivisionId={userDivisionId}
        actorDivisionName={userDivisionName}
      />
    </div>
  );
}
