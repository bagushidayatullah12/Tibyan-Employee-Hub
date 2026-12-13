import { useState, useEffect, useCallback, useRef } from 'react';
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
  Trash2,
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
import { TableRowSkeleton } from '../../components/feedback/LoadingSkeleton';
import { showNativeConfirm } from '../../stores/useNativeModalStore';

function formatGregorianRange(start?: string, end?: string): string {
  if (!start || !end) return '';
  try {
    const fmt = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const s = new Date(`${start}T00:00:00`);
    const e = new Date(`${end}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return `${start} – ${end}`;
    return `${fmt.format(s)} – ${fmt.format(e)}`;
  } catch {
    return `${start} – ${end}`;
  }
}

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
  const [isDeletingPeriod, setIsDeletingPeriod] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isCreatePeriodOpen, setIsCreatePeriodOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedPaycheck, setSelectedPaycheck] = useState<Paycheck | null>(null);

  const hasLoadedOnceRef = useRef(false);
  const selectedPeriodIdRef = useRef(selectedPeriodId);
  selectedPeriodIdRef.current = selectedPeriodId;
  const payrollDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep local branch selection synced with global topbar institution switcher
  useEffect(() => {
    if (activeInstitution?.id && activeInstitution.id !== selectedInstitutionId) {
      setSelectedInstitutionId(activeInstitution.id);
      setSelectedPeriodId('');
    }
  }, [activeInstitution?.id]);

  const loadData = useCallback(
    async (options?: { silent?: boolean; selectPeriodId?: string }) => {
      const isSilent = Boolean(options?.silent) || hasLoadedOnceRef.current;
      try {
        if (!isSilent) {
          setIsLoading(true);
        }
        setErrorMsg(null);

        // Load periods for selected institution
        const pList = await payrollService.getPayrollPeriods(selectedInstitutionId);
        setPeriods(pList);

        const preferredId = options?.selectPeriodId || selectedPeriodIdRef.current;
        let currentPeriod = pList.find((p) => p.id === preferredId);
        if (!currentPeriod && pList.length > 0) {
          currentPeriod = pList[0];
          setSelectedPeriodId(pList[0].id);
        } else if (currentPeriod && options?.selectPeriodId) {
          setSelectedPeriodId(currentPeriod.id);
        } else if (pList.length === 0) {
          setSelectedPeriodId('');
        }

        // Load employees for resolving in import
        try {
          const empList = await employeeService.getEmployees({
            institutionId: selectedInstitutionId,
          });
          setBranchEmployees(empList);
        } catch {
          if (!hasLoadedOnceRef.current) {
            setBranchEmployees([]);
          }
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
        hasLoadedOnceRef.current = true;
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : err && typeof err === 'object' && 'message' in err
              ? String((err as { message?: unknown }).message || '')
              : '';
        if (!hasLoadedOnceRef.current) {
          setErrorMsg(msg || 'Gagal memuat data penggajian.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [selectedInstitutionId]
  );

  useEffect(() => {
    loadData({ silent: hasLoadedOnceRef.current });
  }, [selectedInstitutionId, loadData]);

  useEffect(() => {
    const handleNotificationsUpdated = () => {
      if (payrollDebounceRef.current) {
        clearTimeout(payrollDebounceRef.current);
      }
      payrollDebounceRef.current = setTimeout(() => {
        payrollDebounceRef.current = null;
        loadData({ silent: true });
      }, 300);
    };

    window.addEventListener('tibyan:notifications-updated', handleNotificationsUpdated);
    return () => {
      window.removeEventListener('tibyan:notifications-updated', handleNotificationsUpdated);
      if (payrollDebounceRef.current) {
        clearTimeout(payrollDebounceRef.current);
        payrollDebounceRef.current = null;
      }
    };
  }, [loadData]);

  useEffect(() => {
    if (!selectedPeriodId) {
      setPaychecks([]);
      return;
    }
    payrollService
      .getPaychecks({
        institutionId: selectedInstitutionId,
        periodId: selectedPeriodId,
      })
      .then(setPaychecks)
      .catch((err) =>
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat slip gaji.')
      );
  }, [selectedPeriodId, selectedInstitutionId]);

  const activePeriod = periods.find((p) => p.id === selectedPeriodId) || null;
  const activeInstitutionObj =
    institutions.find((i) => i.id === selectedInstitutionId) || activeInstitution;

  const canDeleteActivePeriod = Boolean(
    activePeriod &&
      activePeriod.status !== 'locked' &&
      activePeriod.status !== 'closed' &&
      paychecks.length === 0
  );

  const handleDeletePeriod = async () => {
    if (!activePeriod) return;
    if (activePeriod.status === 'locked' || activePeriod.status === 'closed') return;
    if (paychecks.length > 0) {
      setErrorMsg(
        `Periode ${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H sudah memiliki ${paychecks.length} slip gaji sehingga tidak dapat dihapus.`
      );
      return;
    }

    const confirmed = await showNativeConfirm(
      `Hapus periode penggajian "${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H (${activePeriod.period_code})"?\n\n` +
        `Periode ini belum memiliki slip gaji sehingga aman untuk dihapus permanen dari cabang ${activeInstitutionObj?.name || 'ini'}.`,
      {
        title: 'Hapus Periode Penggajian',
        type: 'danger',
        confirmText: 'Hapus Periode',
        cancelText: 'Batal',
      }
    );

    if (!confirmed) return;

    try {
      setIsDeletingPeriod(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      const deletedLabel = `${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H (${activePeriod.period_code})`;
      await payrollService.deletePayrollPeriod(activePeriod.id);
      setSelectedPeriodId('');
      await loadData({ silent: true });
      setSuccessMsg(`Periode ${deletedLabel} berhasil dihapus.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus periode payroll.');
    } finally {
      setIsDeletingPeriod(false);
    }
  };

  const handleLockPeriod = async () => {
    if (!activePeriod) return;
    if (activePeriod.status === 'locked') return;

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin MENGUNCI periode ${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H?\n\n` +
        `Seluruh ${paychecks.length} slip gaji yang telah diterbitkan akan terkunci permanen dan tidak dapat diedit langsung. ` +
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
      setSuccessMsg(null);
      await payrollService.lockPayrollPeriod(activePeriod.id, profile?.id);
      await loadData({ silent: true });
      setSuccessMsg(
        `Periode ${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H berhasil dikunci permanen.`
      );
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
    <div className="space-y-5">
      {/* Top Header */}
      <PageHeader
        title={isAr ? 'إدارة الرواتب وقسائم الصرف' : 'Manajemen Payroll & Paycheck'}
        description={
          isAr
            ? 'إدارة فترات الرواتب الهجرية، استيراد ملفات إكسل، وإصدار قسائم الصرف الرسمية'
            : 'Kelola bulan penggajian Hijriah, impor berkas Excel (termasuk Sullam Rawatib Arab), dan terbitkan slip gaji resmi pegawai'
        }
        actions={
          <div className="flex items-center flex-wrap gap-2">
            {/* Branch Selector for Multi-Tenant / Super Admin */}
            {institutions.length > 1 && (
              <NativeSelect
                value={selectedInstitutionId}
                onChange={(e) => {
                  setSelectedInstitutionId(e.target.value);
                  setSelectedPeriodId('');
                  setSuccessMsg(null);
                }}
                size="sm"
                placement="bottom"
                className="w-40 sm:w-48"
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
              type="button"
              onClick={handleDownloadTemplate}
              className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold text-xs sm:text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Unduh format spreadsheet .xlsx resmi"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCreatePeriodOpen(true)}
              className={`h-9 px-3.5 rounded-full font-semibold text-xs sm:text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                periods.length === 0
                  ? 'bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                  : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Periode</span>
            </button>

            {activePeriod && activePeriod.status !== 'locked' && (
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="h-9 px-4 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs sm:text-[13px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Excel Gaji</span>
              </button>
            )}
          </div>
        }
      />

      {errorMsg && (
        <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0 mt-0.5" />
          <div className="flex-1 font-medium text-[var(--nx-ink)]">{errorMsg}</div>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-[var(--nx-ink)]">
            <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-[11px] font-semibold text-[var(--nx-ink)] underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Clean Empty State when NO payroll periods exist for this branch */}
      {!isLoading && periods.length === 0 ? (
        <div className="rounded-[24px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] flex items-center justify-center shrink-0">
              <Calendar className="w-6 h-6 text-[var(--nx-ink)]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[var(--nx-ink)]">
                Belum Ada Bulan Penggajian untuk {activeInstitutionObj?.name || 'Cabang Ini'}
              </h2>
              <p className="text-xs text-[var(--nx-ink)] max-w-2xl leading-relaxed">
                Buat periode bulan Hijriah terlebih dahulu sebagai wadah penyimpanan berkas Excel dan penerbitan slip gaji pegawai.
                Periode yang masih kosong dapat dihapus kembali kapan saja.
              </p>
            </div>
          </div>

          {/* 3-Step Self-Explanatory Workflow Guide */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[var(--nx-ink)]">
                1. Buat Periode Bulan Hijriah
              </div>
              <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                Tentukan bulan Hijriah (mis. Syawwal 1447 H) dan rentang tanggal Masehi untuk mengelompokkan slip gaji bulanan.
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[var(--nx-ink)]">
                2. Import Excel & Terbitkan Slip
              </div>
              <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                Unggah file Excel gaji (mendukung Sullam Rawatib Arab multi-sheet maupun Template Resmi), cek rincian, lalu terbitkan ke pegawai.
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] p-4 space-y-1">
              <div className="text-[11px] font-bold uppercase text-[var(--nx-ink)]">
                3. Kunci Periode (Opsional)
              </div>
              <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                Setelah seluruh slip gaji bulan tersebut final, kunci periode agar nominal keuangan terlindungi secara permanen.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsCreatePeriodOpen(true)}
              className="min-h-[42px] px-5 py-2 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Bulan Gaji Pertama</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="min-h-[42px] px-4 py-2 rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template Excel</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Clear, Self-Explanatory Period Selector & Management Bar */}
          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex items-center justify-center shrink-0 mt-0.5">
                <Calendar className="w-4 h-4 text-[var(--nx-ink)]" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[var(--nx-ink)]">
                    Bulan Penggajian (Periode Hijriah)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[10px] font-semibold text-[var(--nx-ink)] nx-tabular">
                    {periods.length} periode
                  </span>
                </div>
                <p className="text-[11px] text-[var(--nx-ink)]">
                  Pilih bulan gaji untuk melihat daftar slip, mengimpor Excel, atau menghapus periode yang masih kosong.
                </p>

                <div className="flex items-center flex-wrap gap-2.5 pt-0.5">
                  <NativeSelect
                    value={selectedPeriodId}
                    onChange={(e) => {
                      setSelectedPeriodId(e.target.value);
                      setSuccessMsg(null);
                    }}
                    size="sm"
                    placement="bottom"
                    className="min-w-[230px]"
                    aria-label="Pilih Bulan Penggajian Hijriah"
                  >
                    {periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.hijri_month_name} {p.hijri_year} H ({p.period_code})
                      </option>
                    ))}
                  </NativeSelect>

                  {activePeriod && (
                    <span className="text-[11px] text-[var(--nx-ink)] nx-tabular">
                      {formatGregorianRange(activePeriod.gregorian_start, activePeriod.gregorian_end)}
                    </span>
                  )}

                  {activePeriod?.status === 'locked' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[11px] font-semibold text-[var(--nx-ink)]">
                      <Lock className="w-3 h-3 shrink-0" /> Terkunci Permanen
                    </span>
                  )}

                  {activePeriod && activePeriod.status !== 'locked' && paychecks.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[11px] font-semibold text-[var(--nx-ink)] nx-tabular">
                      <CheckCircle2 className="w-3 h-3 shrink-0" /> Terbit ({paychecks.length} Slip)
                    </span>
                  )}

                  {activePeriod && activePeriod.status !== 'locked' && paychecks.length === 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] font-semibold text-[var(--nx-ink)]">
                      <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                      Draft — Belum Ada Slip
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Contextual Period Actions: Delete empty period / Lock period with slips */}
            {activePeriod && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activePeriod.status !== 'locked' && activePeriod.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={handleDeletePeriod}
                    disabled={!canDeleteActivePeriod || isDeletingPeriod}
                    className="min-h-[36px] rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold px-3.5 py-1.5 text-[var(--nx-ink)] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                    title={
                      paychecks.length > 0
                        ? `Tidak dapat dihapus karena sudah terdapat ${paychecks.length} slip gaji pada periode ini`
                        : 'Hapus periode penggajian kosong ini'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingPeriod ? 'Menghapus...' : 'Hapus Periode'}</span>
                  </button>
                )}

                {activePeriod.status !== 'locked' && paychecks.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLockPeriod}
                    disabled={isLocking}
                    className="min-h-[36px] rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-xs font-semibold px-3.5 py-1.5 text-[var(--nx-ink)] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                    title="Kunci seluruh slip gaji periode ini (Snapshot permanen)"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isLocking ? 'Mengunci...' : 'Kunci Periode'}</span>
                  </button>
                )}

                {activePeriod.status === 'locked' && (
                  <div className="text-[11px] text-[var(--nx-ink)] flex items-center gap-1.5 italic">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Terkunci permanen (koreksi via Detail &gt; Reissue)</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
              <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
                Total Slip Gaji
              </span>
              <div className="text-xl font-bold text-[var(--nx-ink)] nx-tabular">
                {filteredPaychecks.length} Slip
              </div>
            </div>

            <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
              <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
                Total Bruto
              </span>
              <div className="text-xl font-bold text-[var(--nx-ink)] nx-tabular">
                Rp {totalGross.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
              <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
                Total Potongan
              </span>
              <div className="text-xl font-bold text-[var(--nx-ink)] nx-tabular">
                Rp {totalDeductions.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-1">
              <span className="text-[10px] font-bold text-[var(--nx-ink)] uppercase">
                Total Net (Take Home)
              </span>
              <div className="text-xl font-bold text-[var(--nx-ink)] nx-tabular">
                Rp {totalNet.toLocaleString('id-ID')}
              </div>
            </div>
          </div>

          {/* Paychecks Table Filter & Search */}
          <div className="rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[var(--nx-ink)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari slip, nama pegawai, NIP..."
                  className="w-full ps-9 pe-3 py-2 neuo-search-input rounded-full text-xs text-[var(--nx-ink)]"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Filter className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
                <NativeSelect
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  size="sm"
                  placement="bottom"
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
                  <thead className="bg-[var(--nx-surface-soft)] text-[10px] uppercase font-bold text-[var(--nx-ink)] border-b border-[var(--nx-hairline-strong)] whitespace-nowrap">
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
                    {isLoading ? (
                      <TableRowSkeleton columns={7} rows={5} label="Memuat data slip gaji..." />
                    ) : (
                      filteredPaychecks.map((pc) => (
                        <tr
                          key={pc.id}
                          className="hover:bg-[var(--nx-surface-soft)] transition-colors"
                        >
                          <td className="p-3 font-mono font-semibold nx-tabular text-[var(--nx-ink)]">
                            {pc.paycheck_no}
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[var(--nx-ink)]">
                              {pc.employee?.full_name || 'Pegawai Terdaftar'}
                            </div>
                            <div className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular font-medium">
                              {pc.employee?.employee_code || '-'}
                            </div>
                          </td>
                          <td className="p-3 text-end font-mono font-medium nx-tabular text-[var(--nx-ink)]">
                            Rp {pc.gross.toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-end font-mono font-medium nx-tabular text-[var(--nx-ink)]">
                            Rp {pc.deductions.toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-end font-mono font-bold nx-tabular text-[var(--nx-ink)]">
                            Rp {pc.net.toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-center">
                            {pc.status === 'locked' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <Lock className="w-3 h-3 shrink-0" /> Terkunci
                              </span>
                            )}
                            {pc.status === 'published' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <CheckCircle2 className="w-3 h-3 shrink-0" /> Terbit
                              </span>
                            )}
                            {pc.status === 'cancelled' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <XCircle className="w-3 h-3 shrink-0" /> Batal
                              </span>
                            )}
                            {pc.status === 'reissued' && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                                <RefreshCw className="w-3 h-3 shrink-0" /> Reissued
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={async () => {
                                const full = await payrollService.getPaycheckById(pc.id);
                                setSelectedPaycheck(full);
                              }}
                              className="rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold px-3 py-1 text-xs inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)]"
                              aria-label={`Lihat detail slip gaji ${pc.paycheck_no}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Detail</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}

                    {filteredPaychecks.length === 0 && !isLoading && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center">
                          <div className="flex flex-col items-center gap-2.5 text-[var(--nx-ink)]">
                            <p className="font-semibold text-xs">
                              {searchQuery || statusFilter !== 'all'
                                ? 'Tidak ada slip gaji yang cocok dengan filter pencarian.'
                                : `Belum ada slip gaji yang diterbitkan pada periode ${activePeriod ? `${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H` : 'ini'}.`}
                            </p>
                            {!searchQuery && statusFilter === 'all' && activePeriod && activePeriod.status !== 'locked' && (
                              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setIsImportModalOpen(true)}
                                  className="min-h-[36px] px-4 py-1.5 rounded-full bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Import Excel Gaji Sekarang</span>
                                </button>
                                <span className="text-[11px] text-[var(--nx-ink)]">
                                  atau klik <strong>Hapus Periode</strong> di atas jika periode ini tidak diperlukan.
                                </span>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modals */}
      <PeriodCreateModal
        isOpen={isCreatePeriodOpen}
        onClose={() => setIsCreatePeriodOpen(false)}
        onSuccess={(createdId) => {
          setSuccessMsg('Periode penggajian Hijriah baru berhasil dibuat.');
          loadData({ silent: true, selectPeriodId: createdId });
        }}
        institutionId={selectedInstitutionId}
        institutionName={activeInstitutionObj?.name}
      />

      <PayrollImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => loadData({ silent: true })}
        period={activePeriod}
        institutionId={selectedInstitutionId}
        employees={branchEmployees}
      />

      <PaycheckDetailModal
        isOpen={!!selectedPaycheck}
        onClose={() => setSelectedPaycheck(null)}
        onSuccess={() => loadData({ silent: true })}
        paycheck={selectedPaycheck}
        canManage={true}
      />
    </div>
  );
}
