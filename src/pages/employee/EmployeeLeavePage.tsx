import { useState, useEffect } from 'react';
import {
  CalendarDays,
  Plus,
  Clock,
  ShieldCheck,
  XCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Ban,
  FileText,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { leaveService } from '../../modules/leave/leaveService';
import type { LeaveRequest, LeaveBalance, LeaveType } from '../../types/leave';
import { LeaveRequestModal } from '../../components/leave/LeaveRequestModal';
import { LeaveTimeline } from '../../components/leave/LeaveTimeline';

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

  const fallbackLeaveTypes: LeaveType[] = [
    { id: 'lt-1', code: 'cuti_tahunan', name: 'Cuti Tahunan', default_quota: 12, requires_attachment: false, min_notice_days: 3, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
    { id: 'lt-2', code: 'izin_sakit', name: 'Izin Sakit', default_quota: 14, requires_attachment: true, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 3, is_paid: true, active: true },
    { id: 'lt-3', code: 'izin_keperluan_mendesak', name: 'Izin Mendesak', default_quota: 3, requires_attachment: false, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 2, is_paid: true, active: true },
    { id: 'lt-4', code: 'cuti_ibadah_umrah_haji', name: 'Cuti Umrah / Haji', default_quota: 40, requires_attachment: true, min_notice_days: 30, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  ];

  const fallbackBalances: LeaveBalance[] = [
    { id: 'bal-1', employee_id: profile?.employee_id || 'emp-demo', leave_type_id: 'lt-1', year: 2026, entitlement: 12, used: 3, pending: 2, remaining: 9 },
    { id: 'bal-2', employee_id: profile?.employee_id || 'emp-demo', leave_type_id: 'lt-2', year: 2026, entitlement: 14, used: 1, pending: 0, remaining: 13 },
    { id: 'bal-3', employee_id: profile?.employee_id || 'emp-demo', leave_type_id: 'lt-3', year: 2026, entitlement: 3, used: 0, pending: 0, remaining: 3 },
  ];

  const fallbackRequests: LeaveRequest[] = [
    {
      id: 'req-demo-1',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-1',
      start_date: '2026-11-10',
      end_date: '2026-11-11',
      duration_days: 2,
      reason: 'Menghadiri walimatul ursy kerabat keluarga di Solo',
      status: 'in_review',
      is_retroactive: false,
      created_at: '2026-10-21T09:00:00Z',
      updated_at: '2026-10-21T09:00:00Z',
      leave_type: fallbackLeaveTypes[0],
      approval_instance: {
        id: 'inst-demo-1',
        entity_type: 'leave_request',
        entity_id: 'req-demo-1',
        current_step: 2,
        total_steps: 2,
        status: 'pending',
        steps: [
          {
            id: 'step-1',
            instance_id: 'inst-demo-1',
            step_number: 1,
            step_label: 'Persetujuan Awal Kepala Unit',
            approver_role: 'kepala_unit',
            status: 'approved',
            action_date: '2026-10-21T14:30:00Z',
            notes: 'Disetujui. Badal piket asrama telah dikoordinasikan.',
            assigned_profile: { id: 'prof-ku', full_name: 'Ustadz Ridwan (Kepala Unit Asrama)' },
          },
          {
            id: 'step-2',
            instance_id: 'inst-demo-1',
            step_number: 2,
            step_label: 'Verifikasi & Validasi Kuota Admin HR',
            approver_role: 'admin_hr',
            status: 'pending',
            assigned_profile: { id: 'prof-hr', full_name: 'Admin HR Pusat' },
          },
        ],
      },
    },
    {
      id: 'req-demo-2',
      employee_id: profile?.employee_id || 'emp-demo',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-2',
      start_date: '2026-09-15',
      end_date: '2026-09-15',
      duration_days: 1,
      reason: 'Istirahat medis demam tinggi & radang tenggorokan',
      status: 'approved',
      is_retroactive: true,
      attachment_url: 'https://example.com/surat_dokter.pdf',
      created_at: '2026-09-15T08:00:00Z',
      updated_at: '2026-09-16T11:00:00Z',
      leave_type: fallbackLeaveTypes[1],
      approval_instance: {
        id: 'inst-demo-2',
        entity_type: 'leave_request',
        entity_id: 'req-demo-2',
        current_step: 2,
        total_steps: 2,
        status: 'approved',
        steps: [
          {
            id: 'step-1b',
            instance_id: 'inst-demo-2',
            step_number: 1,
            step_label: 'Persetujuan Awal Kepala Unit',
            approver_role: 'kepala_unit',
            status: 'approved',
            action_date: '2026-09-15T10:00:00Z',
          },
          {
            id: 'step-2b',
            instance_id: 'inst-demo-2',
            step_number: 2,
            step_label: 'Verifikasi & Validasi Kuota Admin HR',
            approver_role: 'admin_hr',
            status: 'approved',
            action_date: '2026-09-16T11:00:00Z',
          },
        ],
      },
    },
  ];

  const loadData = async () => {
    setIsLoading(true);
    try {
      const empId = profile?.employee_id;
      const [typesData, balancesData, requestsData] = await Promise.allSettled([
        leaveService.getLeaveTypes(),
        empId ? leaveService.getLeaveBalances(empId) : Promise.resolve([]),
        empId ? leaveService.getLeaveRequests({ employeeId: empId }) : Promise.resolve([]),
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

      if (requestsData.status === 'fulfilled' && requestsData.value.length > 0) {
        setRequests(requestsData.value);
      } else {
        setRequests(fallbackRequests);
      }
    } catch {
      setLeaveTypes(fallbackLeaveTypes);
      setBalances(fallbackBalances);
      setRequests(fallbackRequests);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [profile?.employee_id]);

  const handleCancel = async (requestId: string) => {
    const reason = prompt('Masukkan alasan pembatalan permohonan cuti:');
    if (!reason) return;
    try {
      await leaveService.cancelLeaveRequest(requestId, reason);
      loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal membatalkan permohonan.');
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedRequestId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-bold text-appText dark:text-appText-dark">
            {isAr ? 'الإجازات والاستئذان' : 'Pengajuan Izin & Cuti Pegawai'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'تقديم ومتابعة طلبات الإجازات مع الرصيد وسير الموافقات'
              : 'Pantau sisa kuota, ajukan permohonan izin/cuti, dan lacak status persetujuan berjenjang'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadData()}
            className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText-muted hover:text-primary transition-colors"
            title="Muat Ulang"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 shadow-md shadow-primary/20"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'طلب إجازة جديد' : 'Ajukan Cuti / Izin'}</span>
          </button>
        </div>
      </div>

      {/* Leave Balances Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {balances.map((bal) => {
          const type = leaveTypes.find((t) => t.id === bal.leave_type_id);
          const available = bal.entitlement - bal.used - bal.pending;

          return (
            <div key={bal.id} className="neu-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
                  {type?.name || 'Cuti'}
                </span>
                <span className="text-xs font-semibold text-appText-muted">Tahun {bal.year}</span>
              </div>

              <div className="flex items-baseline justify-between">
                <h3 className="text-2xl font-black text-appText dark:text-appText-dark">
                  {available} <span className="text-xs font-semibold text-appText-muted">Hari</span>
                </h3>
                <span className="text-xs font-bold text-feedback-success bg-feedback-success/10 px-2 py-0.5 rounded-full">
                  Tersedia
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 pt-2 border-t border-gray-100 dark:border-surface-darkElevated text-[11px] text-appText-muted dark:text-appText-darkMuted">
                <div>
                  <span className="block text-[9px] uppercase font-semibold">Total Hak</span>
                  <span className="font-bold text-appText dark:text-appText-dark">{bal.entitlement}</span>
                </div>
                <div>
                  <span className="block text-[9px] uppercase font-semibold">Terpakai</span>
                  <span className="font-bold text-feedback-danger">{bal.used}</span>
                </div>
                <div>
                  <span className="block text-[9px] uppercase font-semibold">Pending</span>
                  <span className="font-bold text-feedback-warning">{bal.pending}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Requests History List */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-appText dark:text-appText-dark flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-primary" />
          <span>{isAr ? 'سجل طلباتي' : 'Riwayat Pengajuan Cuti Saya'}</span>
        </h2>

        {isLoading ? (
          <div className="py-12 text-center space-y-2">
            <span className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
            <p className="text-xs text-appText-muted">Memuat data pengajuan...</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="neu-card p-10 text-center space-y-2">
            <CalendarDays className="w-10 h-10 text-appText-muted mx-auto stroke-1" />
            <h3 className="text-xs font-bold text-appText dark:text-appText-dark">Belum Ada Pengajuan</h3>
            <p className="text-xs text-appText-muted max-w-sm mx-auto">
              Anda belum pernah mengajukan permohonan izin atau cuti pada periode ini.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const isExpanded = expandedRequestId === req.id;
              const isPending = req.status === 'submitted' || req.status === 'in_review';
              const isApproved = req.status === 'approved';
              const isRejected = req.status === 'rejected';
              const isCancelled = req.status === 'cancelled';

              return (
                <div key={req.id} className="neu-card p-4 space-y-3 transition-all">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
                          {req.leave_type?.name}
                        </span>
                        {req.is_retroactive && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-feedback-info/10 text-feedback-info">
                            Retroaktif (Lampau)
                          </span>
                        )}
                      </div>
                      <h3 className="text-xs md:text-sm font-bold text-appText dark:text-appText-dark">
                        {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                        {new Date(req.end_date).toLocaleDateString('id-ID')} ({req.duration_days} Hari)
                      </h3>
                      <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
                        {req.reason}
                      </p>
                    </div>

                    {/* Status Badge */}
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {isApproved && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-success/10 text-feedback-success">
                          <ShieldCheck className="w-3 h-3" />
                          <span>Disetujui</span>
                        </span>
                      )}
                      {isPending && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-warning/10 text-feedback-warning">
                          <Clock className="w-3 h-3" />
                          <span>Menunggu Approval</span>
                        </span>
                      )}
                      {isRejected && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-danger/10 text-feedback-danger">
                          <XCircle className="w-3 h-3" />
                          <span>Ditolak</span>
                        </span>
                      )}
                      {isCancelled && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                          <Ban className="w-3 h-3" />
                          <span>Dibatalkan</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions & Timeline Trigger */}
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-surface-darkElevated text-xs">
                    <button
                      onClick={() => toggleExpand(req.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                    >
                      <span>{isExpanded ? 'Sembunyikan Alur' : 'Lihat Alur Persetujuan'}</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    <div className="flex items-center gap-2">
                      {req.attachment_url && (
                        <a
                          href={req.attachment_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-appText-muted hover:text-primary font-medium"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Bukti</span>
                        </a>
                      )}
                      {isPending && (
                        <button
                          onClick={() => handleCancel(req.id)}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-semibold border border-feedback-danger/30 text-feedback-danger hover:bg-feedback-danger/10 transition-colors"
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Step Timeline */}
                  {isExpanded && req.approval_instance && (
                    <div className="pt-3 border-t border-gray-100 dark:border-surface-darkElevated animate-fadeIn">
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
      />
    </div>
  );
}
