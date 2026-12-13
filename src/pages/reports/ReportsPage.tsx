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
  Clock,
  Award,
  UserPlus,
} from 'lucide-react';
import type { ReportType, ReportFilterOptions } from '../../types/reports';
import { reportService, ReportResult } from '../../modules/reports/reportService';
import {
  exportToExcel,
  exportToCsv,
  exportToPdf,
  triggerBrowserDownload,
} from '../../modules/reports/reportExporter';
import { isSuperAdmin } from '../../modules/auth/scopeResolver';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { PageHeader } from '../../components/common';
import { NativeSelect } from '../../components/ui';
import { TableRowSkeleton } from '../../components/feedback/LoadingSkeleton';
import { useStaffMasterConfig } from '../../hooks/useStaffMasterConfig';

export function ReportsPage() {
  const { profile, activeInstitution, institutions, roles } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const [activeReportType, setActiveReportType] = useState<ReportType>('employees');
  const [filter, setFilter] = useState<ReportFilterOptions>({
    institutionId: activeInstitution?.id || '',
    maskSensitiveData: true,
  });

  const branchKey = filter.institutionId?.includes('22222222') ? 'akhwat' : 'ikhwan';
  const staffConfig = useStaffMasterConfig(branchKey, isAr ? 'ar' : 'id');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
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
    { id: 'attendance', labelId: 'Presensi Harian', labelAr: 'تقرير الحضور', icon: Clock },
    { id: 'performance', labelId: 'Penilaian Kinerja', labelAr: 'تقييم الأداء', icon: Award },
    { id: 'recruitment', labelId: 'Rekrutmen Pelamar', labelAr: 'تقرير التوظيف', icon: UserPlus },
    { id: 'audit', labelId: 'Audit Trail & Keamanan', labelAr: 'سجل التدقيق', icon: ShieldCheck },
  ];

  const loadReport = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      const combinedFilter: ReportFilterOptions = {
        ...filter,
        unitId: unitFilter || undefined,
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
        case 'attendance':
          res = await reportService.generateAttendanceReport(combinedFilter);
          break;
        case 'performance':
          res = await reportService.generatePerformanceReport(combinedFilter);
          break;
        case 'recruitment':
          res = await reportService.generateRecruitmentReport(combinedFilter);
          break;
        case 'audit':
          res = await reportService.generateAuditReport(combinedFilter);
          break;
        default:
          res = { title: 'Laporan', headers: [], rows: [], totalCount: 0 };
      }

      setReportResult(res);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Gagal menghasilkan laporan.';
      setErrorMsg(msg);
      setReportResult(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [activeReportType, filter.institutionId, filter.maskSensitiveData, statusFilter, unitFilter, startDate, endDate]);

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

  const handleExportPdf = () => {
    if (!reportResult) return;
    try {
      setIsExporting(true);
      const filename = `${reportResult.title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
      const branchName =
        institutions.find((i) => i.id === filter.institutionId)?.name ||
        'Seluruh Yayasan (Konsolidasian)';
      const pdfBytes = exportToPdf(
        reportResult.title,
        reportResult.headers,
        reportResult.rows,
        `Cabang: ${branchName}`
      );
      triggerBrowserDownload(pdfBytes, filename, 'application/pdf');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghasilkan berkas PDF.');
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
      <div className="print:hidden">
        <PageHeader
          title={isAr ? 'التقارير والإحصائيات المؤسسية' : 'Pusat Laporan & Eksekutif Analytics'}
          description={
            isAr
              ? 'تصدير التقارير بصيغة PDF و Excel و CSV مع دعم إخفاء البيانات الحساسة'
              : 'Ekspor laporan berstandar PDF, Excel, CSV, dan cetak A4 dengan perlindungan masking data sensitif'
          }
          icon={FileText}
          actions={
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handlePrint}
                disabled={isLoading || !reportResult || reportResult.rows.length === 0}
                className="h-9 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold bg-[var(--nx-surface-raised)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-sunken)] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Cetak Format A4"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak A4</span>
              </button>

              <button
                onClick={handleExportCsv}
                disabled={isLoading || !reportResult || reportResult.rows.length === 0}
                className="h-9 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold bg-[var(--nx-surface-raised)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-sunken)] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Ekspor CSV UTF-8"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>

              <button
                onClick={handleExportPdf}
                disabled={isLoading || isExporting || !reportResult || reportResult.rows.length === 0}
                className="h-9 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold bg-[var(--nx-surface-raised)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-sunken)] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Unduh Laporan PDF Asli (Multi-halaman A4)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF (.pdf)</span>
              </button>

              <button
                onClick={handleExportExcel}
                disabled={isLoading || isExporting || !reportResult || reportResult.rows.length === 0}
                className="h-9 px-4 rounded-full text-xs sm:text-[13px] font-semibold bg-[var(--nx-brand)] text-white hover:opacity-95 transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                title="Ekspor Spreadsheet Excel"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? 'Mengekspor...' : 'Excel (.xlsx)'}</span>
              </button>
            </div>
          }
        />
      </div>

      {/* Printable Letterhead (Only visible during print) */}
      <div className="hidden print:block border-b-2 border-black pb-3 text-black">
        <div className="text-[10px] font-bold tracking-wider uppercase">
          YAYASAN PONDOK PESANTREN AT TIBYAN
        </div>
        <h1 className="text-lg font-bold mt-0.5">
          {reportResult?.title || 'LAPORAN EKSEKUTIF'}
        </h1>
        <div className="text-xs text-black mt-1 flex justify-between">
          <span>
            Cabang:{' '}
            {institutions.find((i) => i.id === filter.institutionId)?.name || 'Seluruh Yayasan (Konsolidasian)'}
          </span>
          <span>Dicetak pada: {new Date().toLocaleString('id-ID')}</span>
        </div>
      </div>

      {/* Report Types Navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto no-scrollbar w-fit max-w-full print:hidden">
        {reportTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReportType === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveReportType(tab.id);
                setStatusFilter('');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-full transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                isActive
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{isAr ? tab.labelAr : tab.labelId}</span>
            </button>
          );
        })}
      </div>

      {/* Multidimensional Filter Bar */}
      <div className="p-4 space-y-3 print:hidden bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          {/* Branch Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-ink)] mb-1">
              Cabang Yayasan
            </label>
            <NativeSelect
              value={filter.institutionId || ''}
              onValueChange={(val) => setFilter((prev) => ({ ...prev, institutionId: val }))}
              onChange={(e) => setFilter((prev) => ({ ...prev, institutionId: e.target.value }))}
              className="w-full"
            >
              {institutions.length > 1 && <option value="">Semua Cabang (Konsolidasian)</option>}
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          {/* Unit Kerja Filter from Master Config */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-ink)] mb-1">
              Unit Kerja
            </label>
            <NativeSelect
              value={unitFilter}
              onValueChange={(val) => setUnitFilter(val)}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="w-full"
            >
              <option value="">Semua Unit Kerja</option>
              {staffConfig.unitOptions.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </NativeSelect>
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-ink)] mb-1">
              Status Filter
            </label>
            <NativeSelect
              value={statusFilter}
              onValueChange={(val) => setStatusFilter(val)}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full"
            >
              <option value="">Semua Status</option>
              {activeReportType === 'employees' && (
                <>
                  {staffConfig.employmentStatusOptions.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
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
              {activeReportType === 'attendance' && (
                <>
                  <option value="present">Hadir Tepat Waktu</option>
                  <option value="late">Terlambat</option>
                  <option value="early_leave">Pulang Awal</option>
                  <option value="absent">Alpa / Tidak Hadir</option>
                  <option value="leave">Cuti</option>
                  <option value="permit">Izin Resmi</option>
                </>
              )}
              {activeReportType === 'performance' && (
                <>
                  <option value="released">Dirilis ke Pegawai</option>
                  <option value="approved">Disetujui</option>
                  <option value="submitted">Menunggu Persetujuan</option>
                  <option value="draft">Draf</option>
                </>
              )}
              {activeReportType === 'recruitment' && (
                <>
                  <option value="applied">Pelamar Baru</option>
                  <option value="shortlist">Shortlist</option>
                  <option value="interview">Wawancara</option>
                  <option value="practical_test">Tes Praktik</option>
                  <option value="hired">Diterima</option>
                  <option value="converted">Dikonversi ke Pegawai</option>
                  <option value="rejected">Ditolak</option>
                </>
              )}
            </NativeSelect>
          </div>

          {/* Date Range Start */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-ink)] mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-full text-xs bg-[var(--nx-surface-sunken)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-ink)]"
            />
          </div>

          {/* Date Range End */}
          <div>
            <label className="block text-[11px] font-semibold text-[var(--nx-ink)] mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-full text-xs bg-[var(--nx-surface-sunken)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-ink)]"
            />
          </div>
        </div>

        {/* Search & Privacy Masking Checkbox */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--nx-hairline)] text-xs">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--nx-ink)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadReport()}
              placeholder="Cari dalam laporan (nama, NIP, judul, nomor)..."
              className="w-full ps-9 pe-3 py-2 neuo-search-input rounded-full text-xs text-[var(--nx-ink)]"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filter.maskSensitiveData !== false}
                onChange={(e) => setFilter({ ...filter, maskSensitiveData: e.target.checked })}
                className="rounded text-[var(--nx-ink)] accent-[var(--nx-ink)] focus:ring-[var(--nx-focus)] w-4 h-4"
              />
              <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                Mask Data Sensitif (NIK & Bank)
              </span>
            </label>

            <button
              onClick={loadReport}
              disabled={isLoading}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[var(--nx-surface-raised)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-sunken)] transition-colors disabled:opacity-50"
            >
              Terapkan Filter
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-xl flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span className="font-medium">{errorMsg}</span>
          </div>
          <button
            onClick={() => loadReport()}
            className="px-2.5 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)] text-[var(--nx-ink)] font-semibold text-[11px] transition-colors cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Report Table / Results View */}
      <div className="bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl overflow-hidden print:border-none print:shadow-none print:p-0">
        <div className="p-4 border-b border-[var(--nx-hairline)] flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-[var(--nx-ink)]">
              {reportResult?.title || 'Data Laporan'}
            </span>
            <span className="text-xs text-[var(--nx-ink)] font-semibold nx-tabular">
              • {reportResult?.totalCount || 0} Record
            </span>
          </div>

          {filter.maskSensitiveData && (
            <span className="text-[11px] text-[var(--nx-ink)] flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Privasi Terproteksi (Sensitive Data Masked)</span>
            </span>
          )}
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs border-collapse print:text-black print:text-[10px]">
            <thead className="bg-[var(--nx-surface-sunken)] uppercase font-semibold text-[11px] text-[var(--nx-ink)] border-b border-[var(--nx-hairline)] print:bg-gray-100">
              <tr>
                {reportResult?.headers.map((h, hIdx) => (
                  <th key={hIdx} className="p-3 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-hairline)]">
              {isLoading ? (
                <TableRowSkeleton
                  columns={reportResult?.headers.length || 6}
                  rows={5}
                  label="Memuat data laporan..."
                />
              ) : (
                reportResult?.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-[var(--nx-surface-raised)] transition-colors"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`p-3 whitespace-nowrap text-[var(--nx-ink)] ${
                        typeof cell === 'number' && cIdx > 5 ? 'font-semibold nx-tabular text-end' : ''
                      }`}
                    >
                      {typeof cell === 'number' && cIdx > 5
                        ? `Rp ${cell.toLocaleString('id-ID')}`
                        : String(cell)}
                    </td>
                  ))}
                </tr>
                ))
              )}

              {/* Empty State */}
              {reportResult?.rows.length === 0 && !isLoading && (
                <tr>
                  <td
                    colSpan={reportResult.headers.length || 6}
                    className="p-12 text-center text-[var(--nx-ink)]"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="w-8 h-8 text-[var(--nx-ink)]" />
                      <p className="font-semibold text-sm text-[var(--nx-ink)]">Tidak Ada Data Ditemukan</p>
                      <p className="text-[11px] text-[var(--nx-ink)]">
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
