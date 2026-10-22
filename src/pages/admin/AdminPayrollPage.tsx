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
  DollarSign,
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

      // Load employees for resolving in import
      const empList = await employeeService.getEmployees({
        institutionId: selectedInstitutionId,
      });
      setBranchEmployees(empList);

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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data penggajian.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedInstitutionId]);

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

    const confirmMsg =
      `Apakah Anda yakin ingin MENGUNCI periode ${activePeriod.hijri_month_name} ${activePeriod.hijri_year} H?\n\n` +
      `Seluruh slip gaji yang telah dipublikasikan akan terkunci secara permanen dan tidak dapat diedit langsung. ` +
      `Koreksi selanjutnya hanya dapat dilakukan melalui prosedur pembatalan (cancel) dan reissue dengan audit.`;

    if (!window.confirm(confirmMsg)) return;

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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-appText dark:text-appText-dark flex items-center gap-2">
            <DollarSign className="w-6 h-6 text-primary" />
            <span>{isAr ? 'إدارة الرواتب وقسائم الصرف' : 'Manajemen Payroll & Paycheck'}</span>
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
            {isAr
              ? 'معالجة الرواتب الشهرية الهجرية، التحقق، الإصدار، والقفل'
              : 'Pemrosesan gaji berbasis bulan Hijriah, import spreadsheet, validasi dry-run, dan penerbitan slip'}
          </p>
        </div>

        {/* Global Toolbar */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Branch Selector for Multi-Tenant / Super Admin */}
          {institutions.length > 1 && (
            <select
              value={selectedInstitutionId}
              onChange={(e) => setSelectedInstitutionId(e.target.value)}
              className="text-xs px-3 py-2 bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-xl font-medium focus:ring-2 focus:ring-primary/20"
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={handleDownloadTemplate}
            className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5"
            title="Unduh format spreadsheet .xlsx resmi"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Format Excel</span>
          </button>

          <button
            onClick={() => setIsCreatePeriodOpen(true)}
            className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buka Periode Hijriah</span>
          </button>

          {activePeriod && activePeriod.status !== 'locked' && (
            <button
              onClick={() => setIsImportModalOpen(true)}
              className="btn-primary text-xs px-3.5 py-2 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Payroll</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Period Selection & Status Card */}
      <div className="neu-surface p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-gray-200/80 dark:border-surface-darkElevated">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-appText-muted uppercase">
              Periode Aktif Terpilih
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <select
                value={selectedPeriodId}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
                className="font-bold text-sm bg-transparent border-b border-dashed border-gray-400 focus:outline-none cursor-pointer py-0.5"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id} className="text-gray-900">
                    {p.hijri_month_name} {p.hijri_year} H ({p.period_code})
                  </option>
                ))}
              </select>

              {activePeriod?.status === 'locked' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
                  <Lock className="w-3 h-3" /> Terkunci (Final)
                </span>
              )}
              {activePeriod?.status === 'published' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" /> Terbit
                </span>
              )}
              {activePeriod?.status === 'open' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-200">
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
                className="btn-secondary text-xs px-3 py-1.5 text-blue-700 dark:text-blue-300 flex items-center gap-1.5 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                title="Kunci seluruh slip gaji periode ini (Snapshot permanen)"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isLocking ? 'Mengunci...' : 'Kunci Periode (Lock)'}</span>
              </button>
            ) : (
              <div className="text-[11px] text-appText-muted flex items-center gap-1 italic">
                <Lock className="w-3 h-3" />
                <span>Periode telah dikunci permanen</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="neu-surface p-3.5 space-y-1">
          <span className="text-[10px] font-bold text-appText-muted uppercase">
            Total Slip Gaji
          </span>
          <div className="text-xl font-bold text-appText dark:text-appText-dark">
            {filteredPaychecks.length} Slip
          </div>
        </div>

        <div className="neu-surface p-3.5 space-y-1">
          <span className="text-[10px] font-bold text-appText-muted uppercase">
            Total Bruto
          </span>
          <div className="text-xl font-bold text-appText dark:text-appText-dark">
            Rp {totalGross.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="neu-surface p-3.5 space-y-1">
          <span className="text-[10px] font-bold text-appText-muted uppercase">
            Total Potongan
          </span>
          <div className="text-xl font-bold text-feedback-danger">
            Rp {totalDeductions.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="neu-surface p-3.5 space-y-1 border border-primary/20">
          <span className="text-[10px] font-bold text-primary uppercase">
            Total Net (Take Home)
          </span>
          <div className="text-xl font-bold text-primary dark:text-primary-light">
            Rp {totalNet.toLocaleString('id-ID')}
          </div>
        </div>
      </div>

      {/* Paychecks Table Filter & Search */}
      <div className="neu-surface p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-appText-muted absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari slip, nama pegawai, NIP..."
              className="w-full pl-9 pr-3 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-surface-darkElevated rounded-xl text-xs"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-appText-muted" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-surface-darkElevated rounded-xl"
            >
              <option value="all">Semua Status</option>
              <option value="published">Diterbitkan (Published)</option>
              <option value="locked">Terkunci (Locked)</option>
              <option value="reissued">Reissued</option>
              <option value="cancelled">Dibatalkan (Cancelled)</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-gray-50 dark:bg-surface-darkElevated text-[10px] uppercase font-bold text-appText-muted border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="p-3">No. Slip</th>
                <th className="p-3">Pegawai</th>
                <th className="p-3 text-right">Bruto</th>
                <th className="p-3 text-right">Potongan</th>
                <th className="p-3 text-right">Bersih (Net)</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
              {filteredPaychecks.map((pc) => (
                <tr
                  key={pc.id}
                  className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/30 transition-colors"
                >
                  <td className="p-3 font-mono font-semibold text-appText dark:text-appText-dark">
                    {pc.paycheck_no}
                  </td>
                  <td className="p-3">
                    <div className="font-semibold text-appText dark:text-appText-dark">
                      {pc.employee?.full_name || 'Pegawai Terdaftar'}
                    </div>
                    <div className="text-[10px] text-appText-muted font-mono">
                      {pc.employee?.employee_code || '-'}
                    </div>
                  </td>
                  <td className="p-3 text-right font-mono">
                    Rp {pc.gross.toLocaleString('id-ID')}
                  </td>
                  <td className="p-3 text-right font-mono text-feedback-danger">
                    Rp {pc.deductions.toLocaleString('id-ID')}
                  </td>
                  <td className="p-3 text-right font-mono font-bold text-primary dark:text-primary-light">
                    Rp {pc.net.toLocaleString('id-ID')}
                  </td>
                  <td className="p-3 text-center">
                    {pc.status === 'locked' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                        <Lock className="w-2.5 h-2.5" /> Terkunci
                      </span>
                    )}
                    {pc.status === 'published' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-2.5 h-2.5" /> Terbit
                      </span>
                    )}
                    {pc.status === 'cancelled' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">
                        <XCircle className="w-2.5 h-2.5" /> Batal
                      </span>
                    )}
                    {pc.status === 'reissued' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                        <RefreshCw className="w-2.5 h-2.5" /> Reissued
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-center">
                    <button
                      onClick={async () => {
                        const full = await payrollService.getPaycheckById(pc.id);
                        setSelectedPaycheck(full);
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Detail</span>
                    </button>
                  </td>
                </tr>
              ))}

              {filteredPaychecks.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-appText-muted">
                    Tidak ada slip gaji yang ditemukan untuk periode ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
