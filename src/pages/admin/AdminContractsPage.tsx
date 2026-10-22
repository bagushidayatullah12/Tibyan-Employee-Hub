import { useState, useEffect, useTransition } from 'react';
import {
  Briefcase,
  AlertTriangle,
  Clock,
  Search,
  Plus,
  RefreshCw,
  ShieldCheck,
  Ban,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { contractService } from '../../modules/contracts/contractService';
import { employeeService } from '../../modules/employees/employeeService';
import type { EmploymentContract } from '../../types/contract';
import type { Employee } from '../../types/employee';
import { formatContractStatus } from '../../utils/contractReminders';
import { ContractFormModal } from '../../components/contracts/ContractFormModal';

export function AdminContractsPage() {
  const { locale } = useUIStore();
  const { profile } = useAuthStore();
  const isAr = locale === 'ar';
  const [, startTransition] = useTransition();

  const [contracts, setContracts] = useState<EmploymentContract[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const fallbackContracts: EmploymentContract[] = [
    {
      id: 'cont-01',
      employee_id: 'emp-01',
      institution_id: '11111111-1111-1111-1111-111111111111',
      contract_no: 'PKWT/TB-IKH/2026/001',
      contract_type: 'pkwt',
      start_date: '2026-01-01',
      end_date: '2026-11-20', // ~29 days left -> 1 month urgent!
      effective_date: '2026-01-01',
      status: 'active',
      salary_rate: 4500000,
      reminder_sent_3mo: true,
      reminder_sent_2mo: true,
      reminder_sent_1mo: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      employee: {
        id: 'emp-01',
        full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
        employee_code: 'ATB-IKH-001',
      },
      approver: {
        id: 'pembina-01',
        full_name: 'KH. Abdullah Syukri (Mudir Utama)',
      },
      expiry_urgency: 'urgent_1mo',
      days_remaining: 29,
    },
    {
      id: 'cont-02',
      employee_id: 'emp-02',
      institution_id: '11111111-1111-1111-1111-111111111111',
      contract_no: 'PKWT/TB-IKH/2026/002',
      contract_type: 'pkwt',
      start_date: '2026-01-01',
      end_date: '2026-12-15', // ~54 days left -> 2 month warning!
      effective_date: '2026-01-01',
      status: 'active',
      salary_rate: 4200000,
      reminder_sent_3mo: true,
      reminder_sent_2mo: false,
      reminder_sent_1mo: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      employee: {
        id: 'emp-02',
        full_name: 'Ustadz Muhammad Ziyad, Lc.',
        employee_code: 'ATB-IKH-002',
      },
      approver: {
        id: 'pembina-01',
        full_name: 'KH. Abdullah Syukri (Mudir Utama)',
      },
      expiry_urgency: 'warning_2mo',
      days_remaining: 54,
    },
    {
      id: 'cont-03',
      employee_id: 'emp-03',
      institution_id: '22222222-2222-2222-2222-222222222222',
      contract_no: 'PKWT/TB-AKH/2026/012',
      contract_type: 'pkwt',
      start_date: '2026-02-01',
      end_date: '2027-01-15', // ~85 days left -> 3 month warning!
      effective_date: '2026-02-01',
      status: 'active',
      salary_rate: 3800000,
      reminder_sent_3mo: false,
      reminder_sent_2mo: false,
      reminder_sent_1mo: false,
      created_at: '2026-02-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
      employee: {
        id: 'emp-03',
        full_name: 'Ustadzah Fatimah Az-Zahra',
        employee_code: 'ATB-AKH-001',
      },
      expiry_urgency: 'warning_3mo',
      days_remaining: 85,
    },
    {
      id: 'cont-04',
      employee_id: 'emp-04',
      institution_id: '11111111-1111-1111-1111-111111111111',
      contract_no: 'PKWTT/TB-IKH/2024/001',
      contract_type: 'pkwtt',
      start_date: '2024-07-01',
      end_date: null, // Tetap
      effective_date: '2024-07-01',
      status: 'active',
      salary_rate: 5500000,
      reminder_sent_3mo: false,
      reminder_sent_2mo: false,
      reminder_sent_1mo: false,
      created_at: '2024-07-01T00:00:00Z',
      updated_at: '2024-07-01T00:00:00Z',
      employee: {
        id: 'emp-04',
        full_name: 'Ustadz H. Ridwan Kamil, Lc., M.A.',
        employee_code: 'ATB-IKH-003',
      },
      approver: {
        id: 'pembina-01',
        full_name: 'KH. Abdullah Syukri (Mudir Utama)',
      },
      expiry_urgency: 'safe',
      days_remaining: null,
    },
  ];

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [contractsData, employeesData] = await Promise.allSettled([
        contractService.getContracts({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
        employeeService.getEmployees({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
      ]);

      if (contractsData.status === 'fulfilled' && contractsData.value.length > 0) {
        setContracts(contractsData.value);
      } else {
        setContracts(fallbackContracts);
      }

      if (employeesData.status === 'fulfilled' && employeesData.value.length > 0) {
        setEmployees(employeesData.value);
      }
    } catch {
      setContracts(fallbackContracts);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedBranch]);

  const handleApproveContract = async (contractId: string) => {
    if (!profile?.id) return;
    try {
      await contractService.approveContract(contractId, profile.id);
      loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyetujui kontrak.');
    }
  };

  const handleTerminateContract = async (contractId: string) => {
    const reason = prompt('Masukkan alasan penghentian kontrak kerja ini:');
    if (!reason) return;
    try {
      await contractService.terminateContract(contractId, reason);
      loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menghentikan kontrak.');
    }
  };

  // Filtered contracts
  const filteredContracts = contracts.filter((c) => {
    const matchStatus = selectedStatus === 'all' || c.status === selectedStatus;
    const matchSearch =
      searchQuery === '' ||
      c.contract_no.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.employee?.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.employee?.employee_code.toLowerCase().includes(searchQuery.toLowerCase());
    return matchStatus && matchSearch;
  });

  // Calculate reminder counts
  const urgent1mo = contracts.filter((c) => c.expiry_urgency === 'urgent_1mo');
  const warning2mo = contracts.filter((c) => c.expiry_urgency === 'warning_2mo');
  const warning3mo = contracts.filter((c) => c.expiry_urgency === 'warning_3mo');

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark">
            {isAr ? 'إدارة عقود العمل' : 'Manajemen Kontrak Kerja'}
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">
            {isAr
              ? 'تتبع صلاحية العقود، التجديد، والتنبيهات المسبقة (3 و 2 وشهر واحد)'
              : 'Pelacak masa berlaku kontrak pegawai, persetujuan legalitas, dan reminder otomatis 3, 2, 1 bulan'}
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

          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="btn-primary text-xs flex items-center gap-1.5 shadow-md shadow-primary/20"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'عقد جديد' : 'Kontrak Baru'}</span>
          </button>
        </div>
      </div>

      {/* 3, 2, 1 Month Reminder Alert Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* 1 Month Critical Reminder */}
        <div className="p-4 rounded-2xl bg-feedback-danger/10 border border-feedback-danger/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-feedback-danger uppercase tracking-wider">
              {isAr ? 'تنبيه شهر واحد' : 'Pengingat 1 Bulan (Kritis)'}
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-feedback-danger animate-ping" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-black text-feedback-danger">{urgent1mo.length}</h3>
            <span className="text-xs text-feedback-danger font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-feedback-danger/80">
            Jatuh tempo dalam $\le$ 30 hari. Perlu evaluasi perpanjangan atau penyelesaian hak.
          </p>
        </div>

        {/* 2 Month Warning */}
        <div className="p-4 rounded-2xl bg-feedback-warning/10 border border-feedback-warning/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-feedback-warning uppercase tracking-wider">
              {isAr ? 'تنبيه شهرين' : 'Pengingat 2 Bulan'}
            </span>
            <Clock className="w-4 h-4 text-feedback-warning" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-black text-feedback-warning">{warning2mo.length}</h3>
            <span className="text-xs text-feedback-warning font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-feedback-warning/80">
            Jatuh tempo dalam 31-60 hari. Siapkan rekapitulasi penilaian kinerja.
          </p>
        </div>

        {/* 3 Month Early Alert */}
        <div className="p-4 rounded-2xl bg-feedback-info/10 border border-feedback-info/30 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-feedback-info uppercase tracking-wider">
              {isAr ? 'تنبيه 3 أشهر' : 'Pengingat 3 Bulan'}
            </span>
            <AlertTriangle className="w-4 h-4 text-feedback-info" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-black text-feedback-info">{warning3mo.length}</h3>
            <span className="text-xs text-feedback-info font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-feedback-info/80">
            Jatuh tempo dalam 61-90 hari. Koordinasikan kebutuhan formasi unit.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-appText-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              startTransition(() => setSearchQuery(val));
            }}
            placeholder="Cari nomor kontrak, nama pegawai, atau NIP..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
          />
        </div>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated text-appText dark:text-appText-dark focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="draft">Draft</option>
          <option value="renewed">Diperpanjang</option>
          <option value="terminated">Dihentikan</option>
        </select>
      </div>

      {/* Contracts Table */}
      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <span className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted">Memuat data kontrak...</p>
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="neu-card p-12 text-center space-y-3">
          <Briefcase className="w-12 h-12 text-appText-muted mx-auto stroke-1" />
          <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
            Tidak Ada Kontrak Kerja Ditemukan
          </h3>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted max-w-sm mx-auto">
            Belum ada data kontrak yang cocok dengan filter atau kata kunci pencarian.
          </p>
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="btn-primary text-xs inline-flex items-center gap-1.5 mt-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Terbitkan Kontrak Baru</span>
          </button>
        </div>
      ) : (
        <div className="neu-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50/80 dark:bg-surface-darkElevated/60 text-appText-muted dark:text-appText-darkMuted uppercase tracking-wider text-[10px] border-b border-gray-200 dark:border-surface-darkElevated">
                <tr>
                  <th className="px-4 py-3">No. Kontrak & Tipe</th>
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Masa Berlaku</th>
                  <th className="px-4 py-3">Status & Pengingat</th>
                  <th className="px-4 py-3">Persetujuan</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                {filteredContracts.map((contract) => {
                  const statusInfo = formatContractStatus(
                    contract.status,
                    contract.expiry_urgency
                  );

                  return (
                    <tr
                      key={contract.id}
                      className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/20 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-appText dark:text-appText-dark flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-primary" />
                          <span>{contract.contract_no}</span>
                        </div>
                        <span className="text-[10px] font-semibold text-primary uppercase">
                          {contract.contract_type.toUpperCase()}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-bold text-appText dark:text-appText-dark">
                          {contract.employee?.full_name || 'Pegawai Terkait'}
                        </div>
                        <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted">
                          {contract.employee?.employee_code || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="text-appText dark:text-appText-dark font-medium">
                          {new Date(contract.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                          {contract.end_date
                            ? new Date(contract.end_date).toLocaleDateString('id-ID')
                            : 'Tetap (PKWTT)'}
                        </div>
                        {contract.days_remaining !== null && contract.days_remaining !== undefined && (
                          <span
                            className={`text-[10px] font-bold ${
                              contract.days_remaining <= 30
                                ? 'text-feedback-danger'
                                : contract.days_remaining <= 60
                                ? 'text-feedback-warning'
                                : 'text-feedback-info'
                            }`}
                          >
                            {contract.days_remaining < 0
                              ? `Kedaluwarsa ${Math.abs(contract.days_remaining)} hari lalu`
                              : `Sisa ${contract.days_remaining} hari`}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.labelId}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {contract.approver ? (
                          <div className="text-[11px] text-appText dark:text-appText-dark flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-feedback-success" />
                            <span className="truncate max-w-[140px]">{contract.approver.full_name}</span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-appText-muted italic">
                            Belum Disetujui
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {contract.status === 'draft' && (
                            <button
                              onClick={() => handleApproveContract(contract.id)}
                              className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-feedback-success text-white hover:bg-feedback-success/90 transition-colors shadow-sm"
                            >
                              Setujui
                            </button>
                          )}

                          {contract.status === 'active' && (
                            <button
                              onClick={() => handleTerminateContract(contract.id)}
                              className="p-1.5 rounded-lg text-appText-muted hover:text-feedback-danger hover:bg-feedback-danger/10 transition-colors"
                              title="Hentikan Kontrak"
                            >
                              <Ban className="w-3.5 h-3.5" />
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

      {/* Contract Creation Modal */}
      <ContractFormModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => loadData()}
        employees={employees}
      />
    </div>
  );
}
