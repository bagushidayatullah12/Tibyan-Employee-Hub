import { useState, useRef } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import type { PayrollPeriod, PayrollImport, PayrollRow } from '../../types/payroll';
import type { Employee } from '../../types/employee';
import {
  payrollService,
} from '../../modules/payroll/payrollService';
import { generatePayrollTemplateBuffer } from '../../modules/payroll/payrollImporter';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

interface PayrollImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  period: PayrollPeriod | null;
  institutionId: string;
  employees: Employee[];
}

export function PayrollImportModal({
  isOpen,
  onClose,
  onSuccess,
  period,
  institutionId,
  employees,
}: PayrollImportModalProps) {
  const { profile } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isStaging, setIsStaging] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [resolvingRowId, setResolvingRowId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Staged data
  const [stagedImport, setStagedImport] = useState<PayrollImport | null>(null);
  const [stagedRows, setStagedRows] = useState<PayrollRow[]>([]);

  if (!isOpen || !period) return null;

  const handleDownloadTemplate = () => {
    try {
      const buffer = generatePayrollTemplateBuffer();
      const blob = new Blob([buffer.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Template_Payroll_AtTibyan_${period.period_code}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh template spreadsheet.');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validExts = ['.xlsx', '.xls', '.csv'];
    const isExtValid = validExts.some((ext) => file.name.toLowerCase().endsWith(ext));
    if (!isExtValid) {
      setErrorMsg('Format berkas tidak didukung. Harap unggah file .xlsx, .xls, atau .csv');
      return;
    }

    setSelectedFile(file);
    try {
      setIsStaging(true);
      const arrayBuffer = await file.arrayBuffer();
      const staged = await payrollService.stagePayrollFile({
        periodId: period.id,
        institutionId,
        fileName: file.name,
        buffer: arrayBuffer,
        createdBy: profile?.id,
      });

      // Fetch the full staged import with rows
      const fullImport = await payrollService.getPayrollImportById(staged.importId);
      if (fullImport) {
        setStagedImport(fullImport);
        setStagedRows(fullImport.rows || []);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses berkas spreadsheet.');
      setStagedImport(null);
      setStagedRows([]);
    } finally {
      setIsStaging(false);
    }
  };

  const handleManualResolve = async (rowId: string, employeeId: string) => {
    if (!employeeId) return;
    try {
      setResolvingRowId(rowId);
      setErrorMsg(null);
      const updatedRow = await payrollService.resolvePayrollRowEmployee(rowId, employeeId);

      // Update state
      const updatedList = stagedRows.map((r) => (r.id === rowId ? updatedRow : r));
      setStagedRows(updatedList);

      // Recalculate import stats
      if (stagedImport) {
        const errCount = updatedList.filter((r) => r.has_errors).length;
        const validCount = updatedList.length - errCount;
        setStagedImport({
          ...stagedImport,
          error_count: errCount,
          valid_count: validCount,
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelesaikan resolusi pegawai.');
    } finally {
      setResolvingRowId(null);
    }
  };

  const handlePublish = async () => {
    if (!stagedImport) return;

    const blockingRows = stagedRows.filter((r) => r.has_errors);
    if (blockingRows.length > 0) {
      setErrorMsg(
        `Publikasi Ditolak: Masih terdapat ${blockingRows.length} baris dengan kesalahan pemblokir. Semua kesalahan harus diperbaiki.`
      );
      return;
    }

    const confirmMsg =
      `Apakah Anda yakin ingin mempublikasikan slip gaji untuk ${stagedRows.length} pegawai?\n\n` +
      `Total Net: Rp ${stagedImport.total_net.toLocaleString('id-ID')}\n` +
      `Periode: ${period.hijri_month_name} ${period.hijri_year} H (${period.period_code})\n\n` +
      `Setelah diterbitkan, slip gaji akan langsung dapat diakses oleh pegawai.`;

    if (!window.confirm(confirmMsg)) return;

    try {
      setIsPublishing(true);
      setErrorMsg(null);
      await payrollService.publishPayrollImport(stagedImport.id, profile?.id);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mempublikasikan slip gaji.');
    } finally {
      setIsPublishing(false);
    }
  };

  const hasBlockingErrors = stagedRows.some((r) => r.has_errors);
  const activeEmployees = employees.filter(
    (e) => e.employment_status !== 'resigned' && e.employment_status !== 'terminated'
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-surface-darkElevated">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
                {isAr ? 'استيراد جدول الرواتب' : 'Import Penggajian & Validasi Staging'}
              </h2>
              <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                Periode: <span className="font-semibold">{period.hijri_month_name} {period.hijri_year} H</span> ({period.period_code})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadTemplate}
              className="btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1.5"
              title="Unduh format spreadsheet resmi"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template Excel</span>
            </button>
            <button
              onClick={onClose}
              className="p-1 text-appText-muted hover:text-appText rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
          {errorMsg && (
            <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/20 text-feedback-danger rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMsg}</div>
            </div>
          )}

          {/* Upload Area if not staged yet */}
          {!stagedImport && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-primary dark:hover:border-primary rounded-2xl p-8 text-center cursor-pointer transition-colors bg-gray-50/50 dark:bg-surface-darkElevated/30"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-2">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-semibold text-appText dark:text-appText-dark text-sm">
                    {selectedFile ? selectedFile.name : 'Pilih atau Tarik Berkas Payroll ke Sini'}
                  </p>
                  <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                    Mendukung format .XLSX, .XLS, dan .CSV (Gunakan Template Resmi)
                  </p>
                </div>
                {isStaging && (
                  <div className="flex items-center gap-2 text-primary font-medium mt-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Membaca berkas & menjalankan validasi dry-run...</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Staged Results Preview */}
          {stagedImport && (
            <div className="space-y-4">
              {/* Summary Stats Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                <div className="p-3 bg-gray-50 dark:bg-surface-darkElevated rounded-xl border border-gray-200/60 dark:border-gray-700/60">
                  <span className="text-[10px] uppercase font-bold text-appText-muted dark:text-appText-darkMuted">
                    Total Baris
                  </span>
                  <div className="text-base font-bold text-appText dark:text-appText-dark">
                    {stagedRows.length} Baris
                  </div>
                </div>

                <div className="p-3 bg-feedback-success/5 border border-feedback-success/20 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-feedback-success">
                    Baris Valid
                  </span>
                  <div className="text-base font-bold text-feedback-success">
                    {stagedImport.valid_count} Baris
                  </div>
                </div>

                <div className={`p-3 rounded-xl border ${hasBlockingErrors ? 'bg-feedback-danger/10 border-feedback-danger/30 text-feedback-danger' : 'bg-gray-50 dark:bg-surface-darkElevated border-gray-200/60 dark:border-gray-700/60'}`}>
                  <span className="text-[10px] uppercase font-bold">
                    Error Pemblokir
                  </span>
                  <div className="text-base font-bold">
                    {stagedImport.error_count} Baris
                  </div>
                </div>

                <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-primary">
                    Total Gaji Bersih
                  </span>
                  <div className="text-base font-bold text-primary dark:text-primary-light">
                    Rp {stagedImport.total_net.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              {hasBlockingErrors ? (
                <div className="p-3 bg-feedback-danger/10 border border-feedback-danger/30 rounded-xl flex items-start gap-2.5 text-feedback-danger">
                  <ShieldAlert className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold">Publikasi Terblokir</h4>
                    <p className="text-[11px] mt-0.5">
                      Ditemukan {stagedImport.error_count} baris dengan kesalahan pemblokir.
                      Sistem melarang keras mempublikasikan slip gaji sebelum seluruh baris terselesaikan.
                      Gunakan dropdown resolusi di bawah untuk memetakan nama yang tidak cocok.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-feedback-success/10 border border-feedback-success/30 rounded-xl flex items-center gap-2.5 text-feedback-success">
                  <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                  <div>
                    <h4 className="font-bold">Seluruh Baris Valid & Terverifikasi</h4>
                    <p className="text-[11px] mt-0.5">
                      Semua pegawai terdaftar aktif dan nominal telah lolos uji dry-run. Siap dipublikasikan.
                    </p>
                  </div>
                </div>
              )}

              {/* Staged Rows Table */}
              <div className="border border-gray-200 dark:border-surface-darkElevated rounded-xl overflow-hidden">
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-gray-50 dark:bg-surface-darkElevated sticky top-0 text-[10px] uppercase font-bold text-appText-muted dark:text-appText-darkMuted border-b border-gray-200 dark:border-gray-700">
                      <tr>
                        <th className="p-2.5 w-12 text-center">#</th>
                        <th className="p-2.5">Pegawai (File vs DB)</th>
                        <th className="p-2.5 text-right">Bruto</th>
                        <th className="p-2.5 text-right">Potongan</th>
                        <th className="p-2.5 text-right">Bersih</th>
                        <th className="p-2.5 text-center">Status / Resolusi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                      {stagedRows.map((row) => (
                        <tr
                          key={row.row_number}
                          className={`hover:bg-gray-50/50 dark:hover:bg-surface-darkElevated/40 transition-colors ${row.has_errors ? 'bg-feedback-danger/5' : ''}`}
                        >
                          <td className="p-2.5 text-center font-mono font-medium text-appText-muted">
                            {row.row_number}
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-appText dark:text-appText-dark">
                              {row.source_name || '-'}
                            </div>
                            <div className="text-[10px] text-appText-muted dark:text-appText-darkMuted font-mono">
                              Kode File: {row.source_code || 'Tidak ada'}
                            </div>

                            {/* Database Matched Info */}
                            {row.matched_employee ? (
                              <div className="mt-1 flex items-center gap-1 text-[11px] text-primary dark:text-primary-light font-medium">
                                <UserCheck className="w-3 h-3 flex-shrink-0" />
                                <span>
                                  Cocok: {row.matched_employee.full_name} ({row.matched_employee.employee_code})
                                </span>
                              </div>
                            ) : (
                              <div className="mt-1 flex items-center gap-1 text-[11px] text-feedback-danger font-medium">
                                <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                                <span>Belum cocok dengan pegawai manapun</span>
                              </div>
                            )}

                            {/* Error Details */}
                            {row.errors_json.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {row.errors_json.map((err, errIdx) => (
                                  <div
                                    key={errIdx}
                                    className="text-[10px] text-feedback-danger font-semibold bg-feedback-danger/10 px-1.5 py-0.5 rounded"
                                  >
                                    • {err}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            Rp {row.gross.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-right font-mono text-feedback-danger">
                            Rp {row.deductions.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-primary dark:text-primary-light">
                            Rp {row.net.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-center">
                            {row.has_errors ? (
                              <div className="space-y-1">
                                <select
                                  disabled={resolvingRowId === row.id}
                                  onChange={(e) =>
                                    row.id && handleManualResolve(row.id, e.target.value)
                                  }
                                  defaultValue=""
                                  className="w-full text-[11px] p-1 bg-white dark:bg-surface-dark border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-1 focus:ring-primary"
                                >
                                  <option value="" disabled>
                                    Pilih Pegawai...
                                  </option>
                                  {activeEmployees.map((emp) => (
                                    <option key={emp.id} value={emp.id}>
                                      {emp.full_name} ({emp.employee_code})
                                    </option>
                                  ))}
                                </select>
                                {resolvingRowId === row.id && (
                                  <div className="text-[10px] text-primary flex items-center justify-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Memetakan...</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-feedback-success bg-feedback-success/10 px-2 py-0.5 rounded-full">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Valid</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-gray-100 dark:border-surface-darkElevated">
          <div>
            {stagedImport && (
              <button
                type="button"
                onClick={() => {
                  setStagedImport(null);
                  setStagedRows([]);
                  setSelectedFile(null);
                }}
                className="text-xs text-appText-muted hover:text-feedback-danger underline"
              >
                Ganti Berkas Lain
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPublishing}
              className="btn-secondary px-3 py-2 text-xs"
            >
              Batal
            </button>

            {stagedImport && (
              <button
                type="button"
                onClick={handlePublish}
                disabled={isPublishing || hasBlockingErrors}
                className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 ${
                  hasBlockingErrors
                    ? 'bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed'
                    : 'btn-primary shadow-lg shadow-primary/20'
                }`}
                title={
                  hasBlockingErrors
                    ? 'Perbaiki semua error pemblokir sebelum mempublikasikan'
                    : 'Publikasikan seluruh slip gaji'
                }
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menerbitkan Slip Gaji...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Terbitkan {stagedRows.length} Slip Gaji</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
