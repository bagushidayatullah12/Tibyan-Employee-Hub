import { useState, useEffect } from 'react';
import {
  Calendar,
  Upload,
  Download,
  Lock,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  XCircle,
  RefreshCw,
  Eye,
  Plus,
} from 'lucide-react';
import type { PayrollPeriod, Paycheck } from '../../types/payroll';
import type { Employee } from '../../types/employee';
import { payrollService } from '../../modules/payroll/payrollService';
import { employeeService } from '../../modules/employees/employeeService';
import { generatePayrollTemplateBuffer } from '../../modules/payroll/payrollImporter';
import { PeriodCreateModal } from '../../components/payroll/PeriodCreateModal';
import { PayrollImportModal } from '../../components/payroll/PayrollImportModal';
import { PaycheckDetailModal } from '../../components/payroll/PaycheckDetailModal';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { PageHeader } from '../../components/common';
import { NativeSelect } from '../../components/ui/NativeSelect';
import { showNativeConfirm } from '../../stores/useNativeModalStore';

export function AdminPayrollPage() {
  const { profile, activeInstitution, institutions } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>(
    activeInstitution?.id || '11111111-1111-1111-1111-111111111111'
  );

  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [paychecks, setPaychecks] = useState<Paycheck[]>([]);
  const [branchEmployees, setBranchEmployees] = useState<Employee[]>([]);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Loading & Modals
  const [isLoading, setIsLoading] = useState(true);
  const [isLocking, setIsLocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isCreatePeriodOpen, setIsCreatePeriodOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedPaycheck, setSelectedPaycheck] = useState<Paycheck | null>(null);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      // Load periods for institution
      const pList = await payrollService.getPayrollPeriods(selectedInstitutionId);
      setPeriods(pList);

      let currentPeriod = pList.find((p) => p.id === selectedPeriodId);
      if (!currentPeriod && pList.length > 0) {
        currentPeriod = pList[0];
        setSelectedPeriodId(pList[0].id);
      }

      // Load employees for resolving in import (isolated so employee query issues never block payroll view)
      try {
        const empList = await employeeService.getEmployees({
          institutionId: selectedInstitutionId,
        });
        setBranchEmployees(empList);
      } catch {
        setBranchEmployees([]);
      }

      // Load paychecks if period selected
      if (currentPeriod) {
        const pcList = await payrollService.getPaychecks({
          institutionId: selectedInstitutionId,
          periodId: currentPeriod.id,
        });
        setPaychecks(pcList);
      } else {
        setPaychecks([]);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'message' in err
            ? String((err as { message?: unknown }).message || '')
            : '';
      setErrorMsg(msg || 'Gagal memuat data penggajian.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedInstitutionId]);

  useEffect(() => {
    const handleNotificationsUpdated = () => {
      loadData();
    };

    window.addEventListener('tibyan:notifications-updated', handleNotificationsUpdated);
    return () => {
      window.removeEventListener('tibyan:notifications-updated', handleNotificationsUpdated);
    };
  }, [selectedInstitutionId, selectedPeriodId]);

  useEffect(() => {
    if (selectedPeriodId) {
      payrollService
        .getPaychecks({
          institutionId: selectedInstitutionId,
          periodId: selectedPeriodId,
        })
        .then(setPaychecks)
        .catch((err) =>
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat slip gaji.')
        );
    }
  }, [selectedPeriodId, selectedInstitutionId]);

  const activePeriod = periods.find((p) => p.id === selectedPeriodId);

  const handleLockPeriod = async () => {
    if (!activePeriod) return;
    if (activePeriod.status === 'locked') return;

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin MENGUNCI periode ${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H?\n\n` +
      `Seluruh slip gaji yang telah dipublikasikan akan terkunci secara permanen dan tidak dapat diedit langsung. ` +
      `Koreksi selanjutnya hanya dapat dilakukan melalui prosedur pembatalan (cancel) dan reissue dengan audit.`,
      {
        title: 'Kunci Periode Penggajian',
        type: 'danger',
        confirmText: 'Kunci Periode',
        cancelText: 'Batal',
      }
    );

    if (!confirmed) return;

    try {
      setIsLocking(true);
      setErrorMsg(null);
      await payrollService.lockPayrollPeriod(activePeriod.id, profile?.id);
      await loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunci periode payroll.');
    } finally {
      setIsLocking(false);
    }
  };

  const handleDownloadTemplate = () => {
    try {
      const buffer = generatePayrollTemplateBuffer();
      const blob = new Blob([buffer.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Template_Payroll_AtTibyan.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh format template.');
    }
  };

  // Filtered paychecks
  const filteredPaychecks = paychecks.filter((pc) => {
    const matchesSearch =
      !searchQuery ||
      pc.paycheck_no.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pc.employee?.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pc.employee?.employee_code.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === 'all' || pc.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalGross = filteredPaychecks.reduce((sum, p) => sum + p.gross, 0);
  const totalDeductions = filteredPaychecks.reduce((sum, p) => sum + p.deductions, 0);
  const totalNet = filteredPaychecks.reduce((sum, p) => sum + p.net, 0);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        title={isAr ? 'إدارة الرواتب وقسائم الصرف' : 'Manajemen Payroll & Paycheck'}
        description={
          isAr
            ? 'معالجة الرواتب الشهرية الهجرية، التحقق، الإصدار، والقفل'
            : 'Pemrosesan gaji berbasis bulan Hijriah, impor berkas excel, pemeriksaan kelayakan data, dan penerbitan slip gaji'
        }
        actions={
          <div className="flex items-center flex-wrap gap-2">
            {/* Branch Selector for Multi-Tenant / Super Admin */}
            {institutions.length > 1 && (
              <NativeSelect
                value={selectedInstitutionId}
                onChange={(e) => setSelectedInstitutionId(e.target.value)}
                size="sm"
                className="w-36 sm:w-48"
                aria-label="Pilih Lembaga / Cabang"
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </NativeSelect>
            )}

            <button
              onClick={handleDownloadTemplate}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold text-xs px-3.5 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Unduh format spreadsheet .xlsx resmi"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Format Excel</span>
            </button>

            <button
              onClick={() => setIsCreatePeriodOpen(true)}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold text-xs px-3.5 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buka Periode Hijriah</span>
            </button>

            {activePeriod && activePeriod.status !== 'locked' && (
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs px-4 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Payroll</span>
              </button>
            )}
          </div>
        }
      />

      {errorMsg && (
        <div className="p-3 bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] rounded-2xl flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMsg}</div>
        </div>
      )}

      {/* Period Selection & Status Card */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-[var(--nx-text-2)] uppercase">
              Periode Aktif Terpilih
            </span>
            <div className="flex items-center flex-wrap gap-2 mt-0.5">
              <NativeSelect
                value={selectedPeriodId}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
                size="sm"
                variant="minimal"
                aria-label="Pilih Periode Hijriah"
              >
                {periods.length === 0 ? (
                  <option value="">Belum Ada Periode</option>
                ) : (
                  periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.hijri_month_name} {p.hijri_year} H ({p.period_code})
                    </option>
                  ))
                )}
              </NativeSelect>

              {activePeriod?.status === 'locked' && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[var(--nx-info-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                  <Lock className="w-3 h-3 text-[var(--nx-info)] shrink-0" /> Terkunci (Final)
                </span>
              )}
              {activePeriod?.status === 'published' && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[var(--nx-success-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                  <CheckCircle2 className="w-3 h-3 text-[var(--nx-success)] shrink-0" /> Terbit
                </span>
              )}
              {activePeriod?.status === 'open' && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[var(--nx-warning-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-warning)] shrink-0" />
                  Terbuka (Draft)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Lock Period Button */}
        {activePeriod && (
          <div className="flex items-center gap-2">
            {activePeriod.status !== 'locked' ? (
              <button
                onClick={handleLockPeriod}
                disabled={isLocking || paychecks.length === 0}
                className="rounded-full bg-[var(--nx-info-bg)] hover:bg-[var(--nx-surface-soft)] border border-[var(--nx-hairline-strong)] text-xs font-semibold px-3.5 py-1.5 text-[var(--nx-info)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                title="Kunci seluruh slip gaji periode ini (Snapshot permanen)"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isLocking ? 'Mengunci...' : 'Kunci Periode (Lock)'}</span>
              </button>
            ) : (
              <div className="text-[11px] text-[var(--nx-text-2)] flex items-center gap-1 italic">
                <Lock className="w-3 h-3" />
                <span>Periode telah dikunci permanen</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
          <span className="text-[10px] font-bold text-[var(--nx-text-2)] uppercase">
            Total Slip Gaji
          </span>
          <div className="text-xl font-bold text-[var(--nx-text)] nx-tabular">
            {filteredPaychecks.length} Slip
          </div>
        </div>

        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
          <span className="text-[10px] font-bold text-[var(--nx-text-2)] uppercase">
            Total Bruto
          </span>
          <div className="text-xl font-bold text-[var(--nx-text)] nx-tabular">
            Rp {totalGross.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
          <span className="text-[10px] font-bold text-[var(--nx-text-2)] uppercase">
            Total Potongan
          </span>
          <div className="text-xl font-bold text-[var(--nx-danger)] nx-tabular">
            Rp {totalDeductions.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-brand)] p-4 space-y-1">
          <span className="text-[10px] font-bold text-[var(--nx-brand)] uppercase">
            Total Net (Take Home)
          </span>
          <div className="text-xl font-bold text-[var(--nx-brand)] nx-tabular">
            Rp {totalNet.toLocaleString('id-ID')}
          </div>
        </div>
      </div>

      {/* Paychecks Table Filter & Search */}
      <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--nx-text-3)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari slip, nama pegawai, NIP..."
              className="w-full ps-9 pe-3 py-2 neuo-search-input rounded-full text-xs text-[var(--nx-text)]"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-3.5 h-3.5 text-[var(--nx-text-3)] shrink-0" />
            <NativeSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              size="sm"
              className="w-full sm:w-44"
              aria-label="Filter Status Slip Gaji"
            >
              <option value="all">Semua Status</option>
              <option value="published">Diterbitkan (Published)</option>
              <option value="locked">Terkunci (Locked)</option>
              <option value="reissued">Reissued</option>
              <option value="cancelled">Dibatalkan (Cancelled)</option>
            </NativeSelect>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse min-w-[760px]">
              <thead className="bg-[var(--nx-surface-soft)] text-[10px] uppercase font-bold text-[var(--nx-text-2)] border-b border-[var(--nx-hairline-strong)] whitespace-nowrap">
                <tr>
                  <th className="p-3 min-w-[130px]">No. Slip</th>
                  <th className="p-3 min-w-[180px]">Pegawai</th>
                  <th className="p-3 text-end min-w-[110px]">Bruto</th>
                  <th className="p-3 text-end min-w-[110px]">Potongan</th>
                  <th className="p-3 text-end min-w-[120px]">Bersih (Net)</th>
                  <th className="p-3 text-center min-w-[100px]">Status</th>
                  <th className="p-3 text-center min-w-[120px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-hairline)]">
                {filteredPaychecks.map((pc) => (
                  <tr
                    key={pc.id}
                    className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                  >
                    <td className="p-3 font-mono font-semibold nx-tabular text-[var(--nx-text)]">
                      {pc.paycheck_no}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-[var(--nx-text)]">
                        {pc.employee?.full_name || 'Pegawai Terdaftar'}
                      </div>
                      <div className="text-[10px] text-[var(--nx-text-2)] font-mono nx-tabular font-medium">
                        {pc.employee?.employee_code || '-'}
                      </div>
                    </td>
                    <td className="p-3 text-end font-mono font-medium nx-tabular text-[var(--nx-text)]">
                      Rp {pc.gross.toLocaleString('id-ID')}
                    </td>
                    <td className="p-3 text-end font-mono font-medium nx-tabular text-[var(--nx-danger)]">
                      Rp {pc.deductions.toLocaleString('id-ID')}
                    </td>
                    <td className="p-3 text-end font-mono font-bold nx-tabular text-[var(--nx-brand)]">
                      Rp {pc.net.toLocaleString('id-ID')}
                    </td>
                    <td className="p-3 text-center">
                      {pc.status === 'locked' && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-medium bg-[var(--nx-info-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                          <Lock className="w-2.5 h-2.5 text-[var(--nx-info)] shrink-0" /> Terkunci
                        </span>
                      )}
                      {pc.status === 'published' && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-medium bg-[var(--nx-success-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                          <CheckCircle2 className="w-2.5 h-2.5 text-[var(--nx-success)] shrink-0" /> Terbit
                        </span>
                      )}
                      {pc.status === 'cancelled' && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-medium bg-[var(--nx-danger-bg)] text-[var(--nx-danger)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                          <XCircle className="w-2.5 h-2.5 shrink-0" /> Batal
                        </span>
                      )}
                      {pc.status === 'reissued' && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-medium bg-[var(--nx-warning-bg)] text-[var(--nx-text)] px-2.5 py-0.5 rounded-full border border-[var(--nx-hairline)]">
                          <RefreshCw className="w-2.5 h-2.5 text-[var(--nx-warning)] shrink-0" /> Reissued
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={async () => {
                          const full = await payrollService.getPaycheckById(pc.id);
                          setSelectedPaycheck(full);
                        }}
                        className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-3 py-1 text-xs inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                        aria-label={`Lihat detail slip gaji ${pc.paycheck_no}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detail</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredPaychecks.length === 0 && !isLoading && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[var(--nx-text-2)]">
                      Tidak ada slip gaji yang ditemukan untuk periode ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modals */}
      <PeriodCreateModal
        isOpen={isCreatePeriodOpen}
        onClose={() => setIsCreatePeriodOpen(false)}
        onSuccess={loadData}
        institutionId={selectedInstitutionId}
      />

      <PayrollImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={loadData}
        period={activePeriod || null}
        institutionId={selectedInstitutionId}
        employees={branchEmployees}
      />

      <PaycheckDetailModal
        isOpen={!!selectedPaycheck}
        onClose={() => setSelectedPaycheck(null)}
        onSuccess={loadData}
        paycheck={selectedPaycheck}
        canManage={true}
      />
    </div>
  );
}
