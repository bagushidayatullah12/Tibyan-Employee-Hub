import { useState, useEffect, useTransition } from 'react';
import {
  CalendarDays,
  Clock,
  ShieldCheck,
  UserCheck,
  Search,
  RefreshCw,
  Plus,
  CheckCircle,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { leaveService } from '../../modules/leave/leaveService';
import { employeeService } from '../../modules/employees/employeeService';
import type { LeaveRequest, ApproverDelegation } from '../../types/leave';
import type { Employee } from '../../types/employee';
import { ApprovalActionModal } from '../../components/leave/ApprovalActionModal';
import { ApproverDelegationModal } from '../../components/leave/ApproverDelegationModal';

export function AdminLeaveApprovalsPage() {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<'queue' | 'all' | 'delegations'>('queue');
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [delegations, setDelegations] = useState<ApproverDelegation[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);

  const [selectedActionRequest, setSelectedActionRequest] = useState<LeaveRequest | null>(null);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isDelegationModalOpen, setIsDelegationModalOpen] = useState(false);

  const fallbackRequests: LeaveRequest[] = [
    {
      id: 'req-adm-1',
      employee_id: 'emp-01',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-1',
      start_date: '2026-11-05',
      end_date: '2026-11-06',
      duration_days: 2,
      reason: 'Keperluan keluarga penting ke luar kota',
      status: 'submitted',
      is_retroactive: false,
      created_at: '2026-10-22T08:00:00Z',
      updated_at: '2026-10-22T08:00:00Z',
      employee: {
        id: 'emp-01',
        full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
        employee_code: 'ATB-IKH-001',
      },
      leave_type: {
        id: 'lt-1',
        code: 'cuti_tahunan',
        name: 'Cuti Tahunan',
        default_quota: 12,
        requires_attachment: false,
        min_notice_days: 3,
        allows_retroactive: false,
        max_retroactive_days: 0,
        is_paid: true,
        active: true,
      },
      approval_instance: {
        id: 'inst-1',
        entity_type: 'leave_request',
        entity_id: 'req-adm-1',
        current_step: 1,
        total_steps: 2,
        status: 'pending',
        steps: [
          {
            id: 'step-1',
            instance_id: 'inst-1',
            step_number: 1,
            step_label: 'Persetujuan Awal Kepala Unit',
            approver_role: 'kepala_unit',
            status: 'pending',
          },
          {
            id: 'step-2',
            instance_id: 'inst-1',
            step_number: 2,
            step_label: 'Verifikasi & Validasi Kuota Admin HR',
            approver_role: 'admin_hr',
            status: 'pending',
          },
        ],
      },
    },
    {
      id: 'req-adm-2',
      employee_id: 'emp-02',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-2',
      start_date: '2026-10-20',
      end_date: '2026-10-21',
      duration_days: 2,
      reason: 'Sakit flu berat (surat dokter terlampir)',
      status: 'in_review',
      is_retroactive: true,
      attachment_url: 'https://example.com/surat_sakit.pdf',
      created_at: '2026-10-20T09:00:00Z',
      updated_at: '2026-10-21T10:00:00Z',
      employee: {
        id: 'emp-02',
        full_name: 'Ustadz Muhammad Ziyad, Lc.',
        employee_code: 'ATB-IKH-002',
      },
      leave_type: {
        id: 'lt-2',
        code: 'izin_sakit',
        name: 'Izin Sakit',
        default_quota: 14,
        requires_attachment: true,
        min_notice_days: 0,
        allows_retroactive: true,
        max_retroactive_days: 3,
        is_paid: true,
        active: true,
      },
      approval_instance: {
        id: 'inst-2',
        entity_type: 'leave_request',
        entity_id: 'req-adm-2',
        current_step: 2,
        total_steps: 2,
        status: 'pending',
        steps: [
          {
            id: 'step-1b',
            instance_id: 'inst-2',
            step_number: 1,
            step_label: 'Persetujuan Awal Kepala Unit',
            approver_role: 'kepala_unit',
            status: 'approved',
            action_date: '2026-10-20T11:00:00Z',
            notes: 'Surat dokter valid.',
          },
          {
            id: 'step-2b',
            instance_id: 'inst-2',
            step_number: 2,
            step_label: 'Verifikasi & Validasi Kuota Admin HR',
            approver_role: 'admin_hr',
            status: 'pending',
          },
        ],
      },
    },
  ];

  const fallbackDelegations: ApproverDelegation[] = [
    {
      id: 'del-1',
      delegator_id: profile?.id || 'prof-01',
      delegate_id: 'prof-02',
      institution_id: '11111111-1111-1111-1111-111111111111',
      start_date: '2026-10-15',
      end_date: '2026-10-28',
      reason: 'Tugas dinas studi banding kepesantrenan di Jawa Timur',
      active: true,
      delegator: { id: 'prof-01', full_name: 'Ustadz H. Ridwan Kamil (Kepala Divisi)' },
      delegate: { id: 'prof-02', full_name: 'Ustadz Muhammad Ziyad, Lc. (Plt. Kepala Divisi)' },
    },
  ];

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

      if (reqData.status === 'fulfilled' && reqData.value.length > 0) {
        setRequests(reqData.value);
      } else {
        setRequests(fallbackRequests);
      }

      if (delData.status === 'fulfilled' && delData.value.length > 0) {
        setDelegations(delData.value);
      } else {
        setDelegations(fallbackDelegations);
      }

      if (empData.status === 'fulfilled' && empData.value.length > 0) {
        setEmployees(empData.value);
      }
    } catch {
      setRequests(fallbackRequests);
      setDelegations(fallbackDelegations);
    } finally {
      setIsLoading(false);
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

  const queueCount = requests.filter((r) => r.status === 'submitted' || r.status === 'in_review').length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark">
            {isAr ? 'إدارة واعتماد الإجازات' : 'Pusat Persetujuan Izin & Cuti'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'مراجعة طلبات الإجازات وإدارة تفويض الصلاحيات عبر الفروع'
              : 'Verifikasi pengajuan cuti berjenjang, validasi kuota otomatis, dan pendelegasian wewenang'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Cabang</option>
            <option value="11111111-1111-1111-1111-111111111111">Cabang Ikhwan</option>
            <option value="22222222-2222-2222-2222-222222222222">Cabang Akhwat</option>
          </select>

          <button
            onClick={() => loadData()}
            className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText-muted hover:text-primary transition-colors"
            title="Muat Ulang"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {activeTab === 'delegations' && (
            <button
              onClick={() => setIsDelegationModalOpen(true)}
              className="btn-primary text-xs flex items-center gap-1.5 shadow-md shadow-primary/20"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'تفويض جديد' : 'Delegasi Baru'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 dark:border-surface-darkElevated gap-2">
        <button
          onClick={() => setActiveTab('queue')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'queue'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{isAr ? 'في انتظار الموافقة' : 'Antrean Persetujuan'}</span>
          {queueCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-warning/20 text-feedback-warning">
              {queueCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('all')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'all'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          <span>{isAr ? 'جميع الطلبات' : 'Rekapitulasi Cabang'}</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-surface-darkElevated text-appText-muted">
            {requests.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('delegations')}
          className={`pb-3 px-3 text-xs font-bold transition-all relative flex items-center gap-2 ${
            activeTab === 'delegations'
              ? 'text-primary border-b-2 border-primary'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>{isAr ? 'تفويض الصلاحيات' : 'Delegasi Wewenang'}</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-surface-darkElevated text-appText-muted">
            {delegations.length}
          </span>
        </button>
      </div>

      {activeTab === 'delegations' ? (
        /* Delegations Section */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
              Daftar Delegasi Wewenang Aktif
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {delegations.map((del) => (
              <div key={del.id} className="neu-card p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-primary uppercase">
                        Delegasi Aktif
                      </span>
                      <h3 className="text-xs font-bold text-appText dark:text-appText-dark">
                        {del.delegator?.full_name} $\rightarrow$ {del.delegate?.full_name}
                      </h3>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-feedback-success/10 text-feedback-success">
                    Aktif
                  </span>
                </div>

                <div className="text-xs text-appText-muted dark:text-appText-darkMuted pt-2 border-t border-gray-100 dark:border-surface-darkElevated space-y-1">
                  <div>
                    <span className="font-semibold text-appText dark:text-appText-dark">Periode: </span>
                    <span>
                      {new Date(del.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                      {new Date(del.end_date).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-appText dark:text-appText-dark">Alasan: </span>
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
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                startTransition(() => setSearchQuery(val));
              }}
              placeholder="Cari berdasarkan nama pegawai, NIP, atau alasan permohonan..."
              className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
            />
          </div>

          {isLoading ? (
            <div className="py-16 text-center space-y-2">
              <span className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
              <p className="text-xs text-appText-muted">Memuat data permohonan cuti...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="neu-card p-12 text-center space-y-3">
              <CheckCircle className="w-12 h-12 text-feedback-success mx-auto stroke-1" />
              <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                {activeTab === 'queue'
                  ? 'Semua Permohonan Telah Diproses'
                  : 'Tidak Ada Data Permohonan'}
              </h3>
              <p className="text-xs text-appText-muted max-w-sm mx-auto">
                {activeTab === 'queue'
                  ? 'Tidak ada permohonan izin atau cuti yang sedang menunggu tindakan persetujuan Anda.'
                  : 'Belum ada permohonan yang sesuai dengan filter cabang.'}
              </p>
            </div>
          ) : (
            <div className="neu-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50/80 dark:bg-surface-darkElevated/60 text-appText-muted dark:text-appText-darkMuted uppercase tracking-wider text-[10px] border-b border-gray-200 dark:border-surface-darkElevated">
                    <tr>
                      <th className="px-4 py-3">Pegawai</th>
                      <th className="px-4 py-3">Jenis & Alasan</th>
                      <th className="px-4 py-3">Durasi & Tanggal</th>
                      <th className="px-4 py-3">Tahap Saat Ini</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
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
                          className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/20 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-appText dark:text-appText-dark">
                              {req.employee?.full_name}
                            </div>
                            <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                              {req.employee?.employee_code || '-'}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[9px] font-bold text-primary uppercase">
                              {req.leave_type?.name}
                            </span>
                            <div className="text-appText dark:text-appText-dark font-medium truncate max-w-[200px]">
                              {req.reason}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="font-bold text-primary">{req.duration_days} Hari</span>
                            <div className="text-[10px] text-appText-muted">
                              {new Date(req.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                              {new Date(req.end_date).toLocaleDateString('id-ID')}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span className="text-[11px] font-semibold text-appText dark:text-appText-dark">
                              {currentStep?.step_label || 'Persetujuan'}
                            </span>
                            <div className="text-[10px] text-appText-muted">
                              Langkah {req.approval_instance?.current_step || 1} dari{' '}
                              {req.approval_instance?.total_steps || 2}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            {isApproved && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-success/10 text-feedback-success">
                                <ShieldCheck className="w-3 h-3" />
                                <span>Disetujui</span>
                              </span>
                            )}
                            {isPending && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-warning/10 text-feedback-warning">
                                <Clock className="w-3 h-3" />
                                <span>Menunggu</span>
                              </span>
                            )}
                            {isRejected && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-feedback-danger/10 text-feedback-danger">
                                <span>Ditolak</span>
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {isPending && (
                                <button
                                  onClick={() => handleOpenApprovalModal(req)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-primary text-white hover:bg-primary/90 transition-colors shadow-sm"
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
    </div>
  );
}
