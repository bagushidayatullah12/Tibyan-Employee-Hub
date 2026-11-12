import { useState, useMemo, useEffect, useCallback } from 'react';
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
import { PermissionApprovalModal } from '../../components/permission/PermissionApprovalModal';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import { PageHeader } from '../../components/common';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { staffMasterConfigService } from '../../services/staffMasterConfigService';

export function AdminPermissionsPage() {
  const { profile, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const isSuper = roles.some((r) => r.role_code === 'super_admin');
  const isAdminHr = roles.some((r) => r.role_code === 'admin_hr');

  // Resolve matching employee to find Kadiv's own division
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

  const userDivisionId = currentEmployee?.primary_assignment?.division?.id || 'div-dik';
  const userDivisionName = currentEmployee?.primary_assignment?.division?.name || 'Pendidikan & Pengajaran';

  const [activeTab, setActiveTab] = useState<'queue' | 'history'>('queue');
  const [selectedDivision, setSelectedDivision] = useState<string>(isSuper || isAdminHr ? 'all' : userDivisionId);
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [permissions, setPermissions] = useState<PermissionRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedForApproval, setSelectedForApproval] = useState<PermissionRequest | null>(null);

  const loadData = useCallback(() => {
    setIsLoading(true);
    try {
      const data = permissionService.getPermissions();
      setPermissions(data);
    } catch {
      setPermissions([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handlePermissionsUpdated = () => {
      loadData();
    };
    window.addEventListener('tibyan:permissions-updated', handlePermissionsUpdated);
    window.addEventListener('tibyan:notifications-updated', handlePermissionsUpdated);
    return () => {
      window.removeEventListener('tibyan:permissions-updated', handlePermissionsUpdated);
      window.removeEventListener('tibyan:notifications-updated', handlePermissionsUpdated);
    };
  }, [loadData]);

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

  // Filtered requests
  const filteredRequests = useMemo(() => {
    return permissions.filter((p) => {
      // 1. Division filtering
      if (!isSuper && !isAdminHr) {
        // Kadiv must be scoped to their division
        const matchId = p.division_id === userDivisionId;
        const matchName =
          p.division_name.toLowerCase().includes(userDivisionName.toLowerCase()) ||
          userDivisionName.toLowerCase().includes(p.division_name.toLowerCase());
        if (!matchId && !matchName) return false;
      } else if (selectedDivision !== 'all') {
        if (p.division_id !== selectedDivision) return false;
      }

      // 2. Type filtering
      if (selectedType !== 'all' && p.permission_type !== selectedType) {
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
    isSuper,
    isAdminHr,
    userDivisionId,
    userDivisionName,
    selectedDivision,
    selectedType,
    activeTab,
    searchQuery,
  ]);

  const queueCount = useMemo(() => {
    return permissions.filter((p) => {
      if (!isSuper && !isAdminHr) {
        const matchId = p.division_id === userDivisionId;
        const matchName =
          p.division_name.toLowerCase().includes(userDivisionName.toLowerCase()) ||
          userDivisionName.toLowerCase().includes(p.division_name.toLowerCase());
        if (!matchId && !matchName) return false;
      }
      return isStatusPending(p.status);
    }).length;
  }, [permissions, isSuper, isAdminHr, userDivisionId, userDivisionName]);

  const renderStatusBadge = (req: PermissionRequest) => {
    if (req.status === 'pending') {
      if (req.permission_type === 'leave_campus') {
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] border border-[var(--nx-hairline)]">
            <Clock className="w-3 h-3 shrink-0" />
            <span>Menunggu Kadiv &amp; HR</span>
          </span>
        );
      }
      if (req.permission_type === 'leave_office') {
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-info-bg)] text-[var(--nx-info)] border border-[var(--nx-hairline)]">
            <Clock className="w-3 h-3 shrink-0" />
            <span>Menunggu Kepala Divisi</span>
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] border border-[var(--nx-hairline)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Menunggu Admin HR</span>
        </span>
      );
    }

    if (req.status === 'pending_hr') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-info-bg)] text-[var(--nx-info)] border border-[var(--nx-hairline)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Kadiv</span>
          <Check className="w-3 h-3 text-[var(--nx-success)] shrink-0" />
          <span>(Menunggu Admin HR)</span>
        </span>
      );
    }

    if (req.status === 'pending_kadiv') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-info-bg)] text-[var(--nx-info)] border border-[var(--nx-hairline)]">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Admin HR</span>
          <Check className="w-3 h-3 text-[var(--nx-success)] shrink-0" />
          <span>(Menunggu Kadiv)</span>
        </span>
      );
    }

    if (req.status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-success-bg)] text-[var(--nx-success)] border border-[var(--nx-hairline)]">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>Disetujui ({req.approver_role || 'Resmi'})</span>
        </span>
      );
    }

    if (req.status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] border border-[var(--nx-hairline)]">
          <XCircle className="w-3 h-3 shrink-0" />
          <span>Ditolak ({req.approver_role || 'Resmi'})</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
        <Ban className="w-3 h-3 text-[var(--nx-text-3)] shrink-0" />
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
            : 'Kelola persetujuan berjenjang: Izin kantor (Kadiv), Izin komplek pesantren (Kadiv & HR), dan Dispensasi Fingerprint (Admin HR)'
        }
        icon={ClockAlert}
      />

      {/* Authority Notice */}
      <div className="p-5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-2 flex-wrap">
              <span>Matriks Otoritas Persetujuan Izin</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-brand)]">
                {isSuper ? 'Super Admin' : isAdminHr ? 'Admin HR Hub' : `Kepala Divisi: ${userDivisionName}`}
              </span>
            </div>
            <p className="text-[11px] text-[var(--nx-text-2)] mt-0.5 leading-relaxed">
              • <strong>Izin Kantor:</strong> Kepala Divisi saja. • <strong>Izin Pesantren:</strong> Kepala Divisi &amp; Admin HR. • <strong>Izin Fingerprint:</strong> Admin HR saja.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadData()}
          className="px-3.5 py-2 rounded-full bg-[var(--nx-field)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-end sm:self-auto text-[var(--nx-brand)] transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Segarkan Data</span>
        </button>
      </div>

      {/* Tabs: Queue vs History */}
      <div className="flex items-center gap-1.5 p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto no-scrollbar w-fit max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap focus-visible:outline-none ${
            activeTab === 'queue'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <span>Antrean Menunggu Persetujuan</span>
          {queueCount > 0 && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold nx-tabular ${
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
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap focus-visible:outline-none ${
            activeTab === 'history'
              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
              : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-field)]'
          }`}
        >
          <span>Riwayat Keputusan Izin</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Division Selector (Active for Super Admin / Admin HR) */}
        {(isSuper || isAdminHr) && (
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--nx-text-2)] block">Divisi Kerja Pegawai</label>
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
          <label className="text-xs font-semibold text-[var(--nx-text-2)] block">Jenis Izin</label>
          <NativeSelect
            aria-label="Jenis Izin"
            value={selectedType}
            onValueChange={(val) => setSelectedType(val)}
            onChange={(e) => setSelectedType(e.target.value)}
            className="w-full"
            options={[
              { value: 'all', label: 'Semua Jenis Izin' },
              { value: 'leave_office', label: 'Izin Meninggalkan Kantor (Kadiv)' },
              { value: 'leave_campus', label: 'Izin Meninggalkan Komplek Pesantren (Kadiv & HR)' },
              { value: 'skip_fingerprint', label: 'Izin Tidak Presensi Fingerprint (HR)' },
              { value: 'late_fingerprint', label: 'Izin Terlambat Presensi Fingerprint (HR)' },
            ]}
          />
        </div>

        {/* Search Input */}
        <div className="space-y-1">
          <label className="text-xs font-semibold text-[var(--nx-text-2)] block">Pencarian</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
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
          <div className="py-12 text-center space-y-2">
            <span className="w-6 h-6 border-2 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin inline-block" />
            <p className="text-xs text-[var(--nx-text-2)]">Memuat antrean izin divisi...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="bg-[var(--nx-surface)] rounded-2xl p-12 text-center space-y-3 border border-[var(--nx-hairline)]">
            <div className="w-14 h-14 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center text-[var(--nx-text-2)] mx-auto">
              <ClockAlert className="w-7 h-7 stroke-1" />
            </div>
            <h3 className="text-sm font-semibold text-[var(--nx-text)]">
              {activeTab === 'queue' ? 'Antrean Kosong' : 'Tidak Ada Riwayat'}
            </h3>
            <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto">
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
                      <div className="w-10 h-10 rounded-xl bg-[var(--nx-brand-soft)] text-[var(--nx-brand)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0">
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[var(--nx-text)]">
                            {req.employee_name}
                          </span>
                          <span className="text-[10px] text-[var(--nx-text-2)] font-mono nx-tabular">
                            ({req.employee_code} • {req.position_name || 'Pegawai'})
                          </span>
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full font-medium bg-[var(--nx-field)] text-[var(--nx-text-2)] border border-[var(--nx-hairline)]">
                            {req.division_name}
                          </span>
                          {req.also_skip_fingerprint && (
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full font-medium bg-[var(--nx-warning-bg)] text-[var(--nx-warning)] border border-[var(--nx-hairline)] inline-flex items-center gap-1">
                              <Fingerprint className="w-3 h-3" />
                              <span>Bebas Fingerprint P208</span>
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-semibold text-[var(--nx-brand)] mt-1 flex items-center gap-1.5 flex-wrap">
                          <span>{meta.labelId}</span>
                          <span>•</span>
                          <span className="text-[var(--nx-text-2)] font-normal">{req.unit_name}</span>
                          <span>•</span>
                          <span className="text-[10px] text-[var(--nx-text-3)] font-normal">
                            Wewenang: {meta.approverLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Date and Status Badge */}
                    <div className="flex items-center gap-3 self-start sm:self-auto">
                      <div className="text-end">
                        <div className="text-xs font-semibold nx-tabular text-[var(--nx-text)] flex items-center gap-1 justify-end">
                          <Calendar className="w-3.5 h-3.5 text-[var(--nx-text-2)]" />
                          <span>{req.date}</span>
                        </div>
                        {(req.start_time || req.end_time) && (
                          <div className="text-[11px] nx-tabular text-[var(--nx-text-2)] flex items-center gap-1 justify-end mt-0.5">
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
                  <div className="text-xs text-[var(--nx-text)] bg-[var(--nx-field)] p-3 rounded-xl border border-[var(--nx-hairline)] leading-relaxed">
                    <span className="font-semibold text-[var(--nx-text-2)] block mb-0.5">Alasan / Keperluan Izin:</span>
                    "{req.reason}"
                  </div>

                  {/* Notes / Feedback */}
                  {(isApproved || isRejected) && req.approver_name && (
                    <div className="p-3 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-2)]">
                        <span className="font-semibold text-[var(--nx-text)]">
                          {isApproved ? 'Catatan Persetujuan' : 'Alasan Penolakan'} oleh {req.approver_name} ({req.approver_role})
                        </span>
                        {req.action_at && (
                          <span className="nx-tabular">{new Date(req.action_at).toLocaleDateString('id-ID')}</span>
                        )}
                      </div>
                      <p className="text-[var(--nx-text-2)] italic">"{req.approver_notes || '-'}"</p>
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
                      ) : (
                        <span className="text-[11px] text-[var(--nx-text-3)] font-medium px-2 py-1">
                          {req.permission_type === 'leave_office'
                            ? 'Wewenang: Kepala Divisi Saja'
                            : req.hr_status === 'approved'
                            ? 'Admin HR Sudah Menyetujui (Menunggu Kadiv)'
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
