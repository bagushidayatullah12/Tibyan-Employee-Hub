import { useState, useEffect, useTransition } from 'react';
import {
  Briefcase,
  AlertTriangle,
  Clock,
  Search,
  Plus,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Ban,
} from 'lucide-react';
import { useUIStore } from '../../stores/useUIStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { contractService, getStoredContracts } from '../../modules/contracts/contractService';
import { employeeService } from '../../modules/employees/employeeService';
import { getStoredEmployees } from '../../modules/employees/initialEmployees';
import type { EmploymentContract } from '../../types/contract';
import type { Employee } from '../../types/employee';
import { formatContractStatus } from '../../utils/contractReminders';
import { ContractFormModal } from '../../components/contracts/ContractFormModal';
import { PageHeader } from '../../components/common';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeAlert, showNativePrompt } from '../../stores/useNativeModalStore';
import { useStaffMasterConfig } from '../../hooks/useStaffMasterConfig';

function buildRealEmployeeContracts(branchFilter: string): EmploymentContract[] {
  return getStoredContracts().filter(
    (contract) => branchFilter === 'all' || contract.institution_id === branchFilter
  );
}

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
  const [selectedUnit, setSelectedUnit] = useState<string>('all');
  const staffConfig = useStaffMasterConfig(
    selectedBranch === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan',
    isAr ? 'ar' : 'id'
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<EmploymentContract | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    const realContracts = buildRealEmployeeContracts(selectedBranch);
    try {
      const [contractsData, employeesData] = await Promise.allSettled([
        contractService.getContracts({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
        employeeService.getEmployees({
          institutionId: selectedBranch === 'all' ? undefined : selectedBranch,
        }),
      ]);

      if (contractsData.status === 'fulfilled') {
        setContracts(contractsData.value);
      } else {
        setContracts(realContracts);
      }

      if (employeesData.status === 'fulfilled' && employeesData.value.length > 0) {
        setEmployees(employeesData.value);
      } else {
        setEmployees(
          getStoredEmployees().filter(
            (e) => selectedBranch === 'all' || e.institution_id === selectedBranch
          )
        );
      }
    } catch {
      setContracts(realContracts);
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
      showNativeAlert(err instanceof Error ? err.message : 'Gagal menyetujui kontrak.', {
        type: 'danger',
        title: 'Kesalahan',
      });
    }
  };

  const handleTerminateContract = async (contractId: string) => {
    const reason = await showNativePrompt('Masukkan alasan penghentian kontrak kerja ini:', {
      title: 'Penghentian Kontrak',
      promptPlaceholder: 'Tuliskan alasan penghentian...',
      confirmText: 'Hentikan Kontrak',
    });
    if (!reason) return;
    try {
      await contractService.terminateContract(contractId, reason);
      loadData();
    } catch (err: unknown) {
      showNativeAlert(err instanceof Error ? err.message : 'Gagal menghentikan kontrak.', {
        type: 'danger',
        title: 'Kesalahan',
      });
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
    const matchedEmp = employees.find((e) => e.id === c.employee_id);
    const matchUnit =
      selectedUnit === 'all' ||
      matchedEmp?.primary_assignment?.unit?.id === selectedUnit ||
      (matchedEmp?.primary_assignment?.unit?.name || '').toLowerCase().includes(selectedUnit.toLowerCase());
    return matchStatus && matchSearch && matchUnit;
  });

  // Calculate reminder counts
  const urgent1mo = contracts.filter((c) => c.expiry_urgency === 'urgent_1mo');
  const warning2mo = contracts.filter((c) => c.expiry_urgency === 'warning_2mo');
  const warning3mo = contracts.filter((c) => c.expiry_urgency === 'warning_3mo');

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        title={isAr ? 'إدارة عقود العمل' : 'Manajemen Kontrak Kerja'}
        description={
          isAr
            ? 'تتبع صلاحية العقود، التجديد، والتنبيهات المسبقة (3 و 2 وشهر واحد)'
            : 'Pelacak masa berlaku kontrak pegawai, persetujuan legalitas, dan reminder otomatis 3, 2, 1 bulan'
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
              className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
              title="Muat Ulang"
              aria-label="Muat Ulang"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                setEditingContract(null);
                setIsCreateModalOpen(true);
              }}
              className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 h-9 px-4 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'عقد جديد' : 'Kontrak Baru'}</span>
            </button>
          </div>
        }
      />

      {/* 3, 2, 1 Month Reminder Alert Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* 1 Month Critical Reminder */}
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider">
              {isAr ? 'تنبيه شهر واحد' : 'Pengingat 1 Bulan (Kritis)'}
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--nx-danger)] shrink-0" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-bold text-[var(--nx-danger)] nx-tabular">{urgent1mo.length}</h3>
            <span className="text-xs text-[var(--nx-text-3)] font-medium">Pegawai</span>
          </div>
          <p className="text-[11px] text-[var(--nx-text-2)]">
            Jatuh tempo dalam ≤ 30 hari. Perlu evaluasi perpanjangan atau penyelesaian hak.
          </p>
        </div>

        {/* 2 Month Warning */}
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider">
              {isAr ? 'تنبيه شهرين' : 'Pengingat 2 Bulan'}
            </span>
            <Clock className="w-4 h-4 text-[var(--nx-warning)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-bold text-[var(--nx-warning)] nx-tabular">{warning2mo.length}</h3>
            <span className="text-xs text-[var(--nx-text-3)] font-medium">Pegawai</span>
          </div>
          <p className="text-[11px] text-[var(--nx-text-2)]">
            Jatuh tempo dalam 31-60 hari. Siapkan rekapitulasi penilaian kinerja.
          </p>
        </div>

        {/* 3 Month Early Alert */}
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--nx-text-2)] uppercase tracking-wider">
              {isAr ? 'تنبيه 3 أشهر' : 'Pengingat 3 Bulan'}
            </span>
            <AlertTriangle className="w-4 h-4 text-[var(--nx-info)]" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-bold text-[var(--nx-info)] nx-tabular">{warning3mo.length}</h3>
            <span className="text-xs text-[var(--nx-text-3)] font-medium">Pegawai</span>
          </div>
          <p className="text-[11px] text-[var(--nx-text-2)]">
            Jatuh tempo dalam 61-90 hari. Koordinasikan kebutuhan formasi unit.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-3)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              startTransition(() => setSearchQuery(val));
            }}
            placeholder="Cari nomor kontrak, nama pegawai, atau NIP..."
            className="w-full ps-9 pe-3 py-2 text-xs rounded-full neuo-search-input"
          />
        </div>

        <NativeSelect
          value={selectedUnit}
          onChange={(e) => setSelectedUnit(e.target.value)}
          size="sm"
          className="w-40 sm:w-48"
        >
          <option value="all">Semua Unit Kerja</option>
          {staffConfig.unitOptions.map((u) => (
            <option key={u.value} value={u.label}>
              {u.label}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          size="sm"
          className="w-36 sm:w-40"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="draft">Draft</option>
          <option value="renewed">Diperpanjang</option>
          <option value="terminated">Dihentikan</option>
        </NativeSelect>
      </div>

      {/* Contracts Table */}
      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <span className="w-7 h-7 border-2 border-[var(--nx-brand)] border-t-transparent rounded-full animate-spin inline-block" />
          <p className="text-xs text-[var(--nx-text-2)]">Memuat data kontrak...</p>
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-12 text-center space-y-3">
          <Briefcase className="w-12 h-12 text-[var(--nx-text-3)] mx-auto stroke-1" />
          <h3 className="text-sm font-bold text-[var(--nx-text)]">
            Tidak Ada Kontrak Kerja Ditemukan
          </h3>
          <p className="text-xs text-[var(--nx-text-2)] max-w-sm mx-auto">
            Belum ada data kontrak yang cocok dengan filter atau kata kunci pencarian.
          </p>
          <button
            onClick={() => {
              setEditingContract(null);
              setIsCreateModalOpen(true);
            }}
            className="rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] hover:opacity-90 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 mt-2 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Terbitkan Kontrak Baru</span>
          </button>
        </div>
      ) : (
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs min-w-[760px]">
              <thead className="bg-[var(--nx-field)] text-[var(--nx-text-2)] uppercase tracking-wider text-[10px] border-b border-[var(--nx-hairline)] whitespace-nowrap">
                <tr>
                  <th className="px-4 py-3 min-w-[150px]">No. Kontrak & Tipe</th>
                  <th className="px-4 py-3 min-w-[170px]">Pegawai</th>
                  <th className="px-4 py-3 min-w-[150px]">Masa Berlaku</th>
                  <th className="px-4 py-3 min-w-[150px]">Status & Pengingat</th>
                  <th className="px-4 py-3 min-w-[110px]">Persetujuan</th>
                  <th className="px-4 py-3 text-end min-w-[120px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {filteredContracts.map((contract) => {
                  const statusInfo = formatContractStatus(
                    contract.status,
                    contract.expiry_urgency
                  );

                  return (
                    <tr
                      key={contract.id}
                      className="hover:bg-[var(--nx-field)] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-[var(--nx-text)] flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-[var(--nx-brand)] shrink-0" />
                          <span className="nx-tabular">{contract.contract_no}</span>
                        </div>
                        <span className="text-[10px] font-semibold text-[var(--nx-brand)] uppercase">
                          {contract.contract_type.toUpperCase()}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-bold text-[var(--nx-text)]">
                          {contract.employee?.full_name || 'Pegawai Terkait'}
                        </div>
                        <div className="text-[10px] text-[var(--nx-text-2)] nx-tabular font-medium">
                          {contract.employee?.employee_code || '-'}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="text-[var(--nx-text)] font-medium nx-tabular">
                          {new Date(contract.start_date).toLocaleDateString('id-ID')} s.d.{' '}
                          {contract.end_date
                            ? new Date(contract.end_date).toLocaleDateString('id-ID')
                            : 'Tetap (PKWTT)'}
                        </div>
                        {contract.days_remaining !== null && contract.days_remaining !== undefined && (
                          <span
                            className={`text-[10px] font-bold nx-tabular ${
                              contract.days_remaining <= 30
                                ? 'text-[var(--nx-danger)]'
                                : contract.days_remaining <= 60
                                ? 'text-[var(--nx-warning)]'
                                : 'text-[var(--nx-info)]'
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
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.labelId}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {contract.approver ? (
                          <div className="text-[11px] text-[var(--nx-text)] flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-success)] shrink-0" />
                            <span className="truncate max-w-[140px]">{contract.approver.full_name}</span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-[var(--nx-text-3)] italic">
                            Belum Disetujui
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditingContract(contract);
                              setIsCreateModalOpen(true);
                            }}
                            data-testid={`edit-contract-btn-${contract.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                            title={isAr ? 'تعديل العقد' : 'Edit Kontrak Kerja'}
                            aria-label={isAr ? 'تعديل العقد' : 'Edit Kontrak Kerja'}
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>{isAr ? 'تعديل' : 'Edit'}</span>
                          </button>

                          {contract.status === 'draft' && (
                            <button
                              onClick={() => handleApproveContract(contract.id)}
                              className="px-3 py-1 rounded-full text-[10px] font-semibold bg-[var(--nx-success)] text-white hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                            >
                              Setujui
                            </button>
                          )}

                          {contract.status === 'active' && (
                            <button
                              onClick={() => handleTerminateContract(contract.id)}
                              className="p-1.5 rounded-full text-[var(--nx-text-2)] hover:text-[var(--nx-danger)] hover:bg-[var(--nx-danger-bg)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                              title="Hentikan Kontrak"
                              aria-label="Hentikan Kontrak"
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

      {/* Contract Creation / Edit Modal */}
      <ContractFormModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingContract(null);
        }}
        onSuccess={() => loadData()}
        employees={employees}
        initialContract={editingContract}
      />
    </div>
  );
}
