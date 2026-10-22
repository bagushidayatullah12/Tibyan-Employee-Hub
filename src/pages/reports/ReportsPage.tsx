import { useState, useEffect } from 'react';
import {
  FileText,
  Download,
  Printer,
  Search,
  Users,
  FileCheck,
  FileBadge,
  Calendar,
  Banknote,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import type { ReportType, ReportFilterOptions } from '../../types/reports';
import { reportService, ReportResult } from '../../modules/reports/reportService';
import {
  exportToExcel,
  exportToCsv,
  triggerBrowserDownload,
} from '../../modules/reports/reportExporter';
import { isSuperAdmin } from '../../modules/auth/scopeResolver';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

export function ReportsPage() {
  const { profile, activeInstitution, institutions, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [activeReportType, setActiveReportType] = useState<ReportType>('employees');
  const [filter, setFilter] = useState<ReportFilterOptions>({
    institutionId: activeInstitution?.id || '',
    maskSensitiveData: true,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [reportResult, setReportResult] = useState<ReportResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reportTabs: Array<{ id: ReportType; labelId: string; labelAr: string; icon: typeof Users }> = [
    { id: 'employees', labelId: 'Laporan Pegawai', labelAr: 'تقرير الموظفين', icon: Users },
    { id: 'documents', labelId: 'Kepatuhan Dokumen', labelAr: 'تقرير الوثائق', icon: FileCheck },
    { id: 'contracts', labelId: 'Kontrak Kerja', labelAr: 'عقود العمل', icon: FileBadge },
    { id: 'leave', labelId: 'Rekap Izin & Cuti', labelAr: 'سجل الإجازات', icon: Calendar },
    { id: 'payroll', labelId: 'Penggajian & Paycheck', labelAr: 'كشف الرواتب', icon: Banknote },
    { id: 'audit', labelId: 'Audit Trail & Keamanan', labelAr: 'سجل التدقيق', icon: ShieldCheck },
  ];

  const loadReport = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      const combinedFilter: ReportFilterOptions = {
        ...filter,
        search: searchQuery.trim() || undefined,
        status: statusFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      };

      const isPrivileged = isSuperAdmin(roles) || profile?.full_name?.toLowerCase().includes('admin');

      let res: ReportResult;
      switch (activeReportType) {
        case 'employees':
          res = await reportService.generateEmployeeReport(combinedFilter, isPrivileged);
          break;
        case 'documents':
          res = await reportService.generateDocumentReport(combinedFilter);
          break;
        case 'contracts':
          res = await reportService.generateContractReport(combinedFilter);
          break;
        case 'leave':
          res = await reportService.generateLeaveReport(combinedFilter);
          break;
        case 'payroll':
          res = await reportService.generatePayrollReport(combinedFilter, isPrivileged);
          break;
        case 'audit':
          res = await reportService.generateAuditReport(combinedFilter);
          break;
        default:
          res = { title: 'Laporan', headers: [], rows: [], totalCount: 0 };
      }

      setReportResult(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghasilkan laporan.');
      setReportResult(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [activeReportType, filter.institutionId, filter.maskSensitiveData, statusFilter, startDate, endDate]);

  const handleExportExcel = () => {
    if (!reportResult) return;
    try {
      setIsExporting(true);
      const filename = `${reportResult.title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
      const buffer = exportToExcel(reportResult.title, reportResult.headers, reportResult.rows);
      triggerBrowserDownload(
        buffer,
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor berkas Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCsv = () => {
    if (!reportResult) return;
    try {
      setIsExporting(true);
      const filename = `${reportResult.title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
      const csvStr = exportToCsv(reportResult.headers, reportResult.rows);
      triggerBrowserDownload(csvStr, filename, 'text/csv');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor berkas CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-appText dark:text-appText-dark flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            <span>{isAr ? 'التقارير والإحصائيات المؤسسية' : 'Pusat Laporan & Eksekutif Analytics'}</span>
          </h1>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
            {isAr
              ? 'تصدير التقارير بصيغة PDF و Excel و CSV مع دعم إخفاء البيانات الحساسة'
              : 'Ekspor laporan berstandar PDF, Excel, CSV, dan cetak A4 dengan perlindungan masking data sensitif'}
          </p>
        </div>

        {/* Global Export Toolbar */}
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            disabled={isLoading || !reportResult || reportResult.rows.length === 0}
            className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
            title="Cetak Format A4"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak A4</span>
          </button>

          <button
            onClick={handleExportCsv}
            disabled={isLoading || !reportResult || reportResult.rows.length === 0}
            className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
            title="Ekspor CSV UTF-8"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            onClick={handleExportExcel}
            disabled={isLoading || isExporting || !reportResult || reportResult.rows.length === 0}
            className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
            title="Ekspor Spreadsheet Excel"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Mengekspor...' : 'Excel (.xlsx)'}</span>
          </button>
        </div>
      </div>

      {/* Printable Letterhead (Only visible during print) */}
      <div className="hidden print:block border-b-2 border-black pb-3 text-black">
        <div className="text-[10px] font-bold tracking-wider uppercase">
          YAYASAN PONDOK PESANTREN AT TIBYAN
        </div>
        <h1 className="text-lg font-black mt-0.5">
          {reportResult?.title || 'LAPORAN EKSEKUTIF'}
        </h1>
        <div className="text-xs text-gray-600 mt-1 flex justify-between">
          <span>
            Cabang:{' '}
            {institutions.find((i) => i.id === filter.institutionId)?.name || 'Seluruh Yayasan (Konsolidasian)'}
          </span>
          <span>Dicetak pada: {new Date().toLocaleString('id-ID')}</span>
        </div>
      </div>

      {/* Report Types Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 print:hidden border-b border-gray-200 dark:border-surface-darkElevated">
        {reportTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReportType === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveReportType(tab.id);
                setStatusFilter('');
              }}
              className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-t-xl transition-all whitespace-nowrap border-b-2 ${
                isActive
                  ? 'border-primary text-primary bg-primary/5 dark:bg-primary/10'
                  : 'border-transparent text-appText-muted hover:text-appText hover:bg-gray-50 dark:hover:bg-surface-darkElevated'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{isAr ? tab.labelAr : tab.labelId}</span>
            </button>
          );
        })}
      </div>

      {/* Multidimensional Filter Bar */}
      <div className="neu-surface p-4 space-y-3 print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {/* Branch Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Cabang / Scope Tenant
            </label>
            <select
              value={filter.institutionId || ''}
              onChange={(e) => setFilter({ ...filter, institutionId: e.target.value })}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl"
            >
              {institutions.length > 1 && <option value="">Semua Cabang (Konsolidasian)</option>}
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Status Filter
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl"
            >
              <option value="">Semua Status</option>
              {activeReportType === 'employees' && (
                <>
                  <option value="permanent">Pegawai Tetap</option>
                  <option value="contract">Pegawai Kontrak</option>
                  <option value="probation">Masa Percobaan</option>
                  <option value="resigned">Telah Resign</option>
                </>
              )}
              {activeReportType === 'documents' && (
                <>
                  <option value="verified">Terverifikasi</option>
                  <option value="pending_verification">Menunggu Verifikasi</option>
                  <option value="rejected">Ditolak</option>
                  <option value="expired">Kadaluarsa</option>
                </>
              )}
              {activeReportType === 'contracts' && (
                <>
                  <option value="active">Aktif</option>
                  <option value="expiring_soon">Mendekati Kadaluarsa</option>
                  <option value="expired">Kadaluarsa</option>
                  <option value="renewed">Diperbarui</option>
                </>
              )}
              {activeReportType === 'leave' && (
                <>
                  <option value="approved">Disetujui</option>
                  <option value="in_review">Dalam Peninjauan</option>
                  <option value="rejected">Ditolak</option>
                  <option value="cancelled">Dibatalkan</option>
                </>
              )}
              {activeReportType === 'payroll' && (
                <>
                  <option value="published">Diterbitkan</option>
                  <option value="locked">Terkunci (Final)</option>
                  <option value="reissued">Reissued</option>
                  <option value="cancelled">Dibatalkan</option>
                </>
              )}
            </select>
          </div>

          {/* Date Range Start */}
          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>

          {/* Date Range End */}
          <div>
            <label className="block text-[11px] font-semibold text-appText-muted mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Search & Privacy Masking Checkbox */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-100 dark:border-surface-darkElevated text-xs">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-appText-muted absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadReport()}
              placeholder="Cari dalam laporan (nama, NIP, judul, nomor)..."
              className="w-full pl-9 pr-3 py-1.5 bg-gray-50 dark:bg-surface-darkElevated border border-gray-200 dark:border-gray-700 rounded-xl text-xs"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filter.maskSensitiveData !== false}
                onChange={(e) => setFilter({ ...filter, maskSensitiveData: e.target.checked })}
                className="rounded text-primary focus:ring-primary w-4 h-4"
              />
              <span className="text-[11px] font-medium text-appText dark:text-appText-dark">
                Mask Data Sensitif (NIK & Bank)
              </span>
            </label>

            <button
              onClick={loadReport}
              disabled={isLoading}
              className="btn-secondary px-3 py-1.5 text-xs font-semibold"
            >
              Terapkan Filter
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMsg}</div>
        </div>
      )}

      {/* Report Table / Results View */}
      <div className="neu-surface overflow-hidden print:border-none print:shadow-none print:p-0">
        <div className="p-4 border-b border-gray-100 dark:border-surface-darkElevated flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-appText dark:text-appText-dark">
              {reportResult?.title || 'Data Laporan'}
            </span>
            <span className="text-[10px] bg-primary/10 text-primary font-mono font-bold px-2 py-0.5 rounded-full">
              {reportResult?.totalCount || 0} Record
            </span>
          </div>

          {filter.maskSensitiveData && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Privasi Terproteksi (Sensitive Data Masked)</span>
            </span>
          )}
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse print:text-black print:text-[10px]">
            <thead className="bg-gray-50 dark:bg-surface-darkElevated uppercase font-bold text-[10px] text-appText-muted border-b border-gray-200 dark:border-gray-700 print:bg-gray-100">
              <tr>
                {reportResult?.headers.map((h, hIdx) => (
                  <th key={hIdx} className="p-3 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
              {reportResult?.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/30 transition-colors"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`p-3 whitespace-nowrap ${
                        typeof cell === 'number' && cIdx > 5 ? 'font-mono text-right' : ''
                      }`}
                    >
                      {typeof cell === 'number' && cIdx > 5
                        ? `Rp ${cell.toLocaleString('id-ID')}`
                        : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}

              {/* Empty State */}
              {reportResult?.rows.length === 0 && !isLoading && (
                <tr>
                  <td
                    colSpan={reportResult.headers.length || 6}
                    className="p-12 text-center text-appText-muted"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="w-8 h-8 text-appText-muted/50" />
                      <p className="font-semibold text-sm">Tidak Ada Data Ditemukan</p>
                      <p className="text-[11px]">
                        Tidak ada entri yang cocok dengan kriteria filter atau rentang tanggal yang dipilih.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
