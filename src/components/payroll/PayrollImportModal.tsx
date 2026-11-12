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
import { NativeSelect } from '../ui/NativeSelect';
import { showNativeConfirm } from '../../stores/useNativeModalStore';
import { ModalPortal } from '../common/ModalPortal';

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

    const confirmed = await showNativeConfirm(
      `Apakah Anda yakin ingin mempublikasikan slip gaji untuk ${stagedRows.length} pegawai?\n\n` +
      `Total Net: Rp ${stagedImport.total_net.toLocaleString('id-ID')}\n` +
      `Periode: ${period.hijri_month_name} ${period.hijri_year} H (${period.period_code})\n\n` +
      `Setelah diterbitkan, slip gaji akan langsung dapat diakses oleh pegawai.`,
      {
        title: 'Publikasi Slip Gaji',
        type: 'confirm',
        confirmText: 'Publikasikan Sekarang',
        cancelText: 'Batal',
      }
    );

    if (!confirmed) return;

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
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
      <div className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-4xl max-h-[92vh] flex flex-col animate-scaleIn overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--nx-text)]">
                {isAr ? 'استيراد جدول الرواتب' : 'Import Penggajian & Validasi Staging'}
              </h2>
              <p className="text-[11px] text-[var(--nx-text-2)]">
                Periode: <span className="font-semibold text-[var(--nx-text)]">{period.hijri_month_name} {period.hijri_year} H</span> (<span className="nx-tabular">{period.period_code}</span>)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadTemplate}
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-3 py-1.5 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Unduh format spreadsheet resmi"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template Excel</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-[var(--nx-text-2)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-soft)] rounded-full transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {errorMsg && (
            <div className="p-3 bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] text-[var(--nx-danger)] rounded-2xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMsg}</div>
            </div>
          )}

          {/* Upload Area if not staged yet */}
          {!stagedImport && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-[var(--nx-hairline-strong)] hover:border-[var(--nx-brand)] rounded-2xl p-8 text-center cursor-pointer transition-colors bg-[var(--nx-field)]"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-2">
                <div className="w-12 h-12 rounded-2xl bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-semibold text-[var(--nx-text)] text-sm">
                    {selectedFile ? selectedFile.name : 'Pilih atau Tarik Berkas Payroll ke Sini'}
                  </p>
                  <p className="text-[11px] text-[var(--nx-text-2)]">
                    Mendukung format .XLSX, .XLS, dan .CSV (Gunakan Template Resmi)
                  </p>
                </div>
                {isStaging && (
                  <div className="flex items-center gap-2 text-[var(--nx-brand)] font-medium mt-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Membaca berkas & memeriksa kelayakan data...</span>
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
                <div className="p-3.5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)]">
                  <span className="text-[10px] uppercase font-bold text-[var(--nx-text-2)]">
                    Total Baris
                  </span>
                  <div className="text-base font-bold text-[var(--nx-text)] nx-tabular">
                    {stagedRows.length} Baris
                  </div>
                </div>

                <div className="p-3.5 bg-[var(--nx-success-bg)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                  <span className="text-[10px] uppercase font-bold text-[var(--nx-success)]">
                    Baris Valid
                  </span>
                  <div className="text-base font-bold text-[var(--nx-success)] nx-tabular">
                    {stagedImport.valid_count} Baris
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border border-[var(--nx-hairline-strong)] ${
                    hasBlockingErrors
                      ? 'bg-[var(--nx-danger-bg)] text-[var(--nx-danger)]'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-text)]'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold">
                    Error Pemblokir
                  </span>
                  <div className="text-base font-bold nx-tabular">
                    {stagedImport.error_count} Baris
                  </div>
                </div>

                <div className="p-3.5 bg-[var(--nx-brand-soft)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                  <span className="text-[10px] uppercase font-bold text-[var(--nx-brand)]">
                    Total Gaji Bersih
                  </span>
                  <div className="text-base font-bold text-[var(--nx-brand)] nx-tabular">
                    Rp {stagedImport.total_net.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              {hasBlockingErrors ? (
                <div className="p-3.5 bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline-strong)] rounded-2xl flex items-start gap-2.5 text-[var(--nx-danger)]">
                  <ShieldAlert className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold">Publikasi Terblokir</h4>
                    <p className="text-[11px] mt-0.5 nx-tabular">
                      Ditemukan {stagedImport.error_count} baris dengan kesalahan pemblokir.
                      Sistem melarang keras mempublikasikan slip gaji sebelum seluruh baris terselesaikan.
                      Gunakan dropdown resolusi di bawah untuk memetakan nama yang tidak cocok.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-[var(--nx-success-bg)] border border-[var(--nx-hairline-strong)] rounded-2xl flex items-center gap-2.5 text-[var(--nx-success)]">
                  <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                  <div>
                    <h4 className="font-bold">Seluruh Baris Valid & Terverifikasi</h4>
                    <p className="text-[11px] mt-0.5">
                      Semua pegawai terdaftar aktif dan nominal telah lolos pemeriksaan data. Siap dipublikasikan.
                    </p>
                  </div>
                </div>
              )}

              {/* Staged Rows Table */}
              <div className="border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] rounded-2xl overflow-hidden">
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-start border-collapse">
                    <thead className="bg-[var(--nx-surface-soft)] sticky top-0 text-[10px] uppercase font-bold text-[var(--nx-text-2)] border-b border-[var(--nx-hairline-strong)]">
                      <tr>
                        <th className="p-2.5 w-12 text-center">#</th>
                        <th className="p-2.5">Pegawai (File vs DB)</th>
                        <th className="p-2.5 text-end">Bruto</th>
                        <th className="p-2.5 text-end">Potongan</th>
                        <th className="p-2.5 text-end">Bersih</th>
                        <th className="p-2.5 text-center">Status / Resolusi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nx-hairline)]">
                      {stagedRows.map((row) => (
                        <tr
                          key={row.row_number}
                          className={`hover:bg-[var(--nx-surface-soft)] transition-colors ${row.has_errors ? 'bg-[var(--nx-danger-bg)]' : ''}`}
                        >
                          <td className="p-2.5 text-center font-mono font-semibold nx-tabular text-[var(--nx-text-2)]">
                            {row.row_number}
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-[var(--nx-text)]">
                              {row.source_name || '-'}
                            </div>
                            <div className="text-[10px] text-[var(--nx-text-2)] font-mono nx-tabular">
                              Kode File: {row.source_code || 'Tidak ada'}
                            </div>

                            {/* Database Matched Info */}
                            {row.matched_employee ? (
                              <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--nx-brand)] font-medium">
                                <UserCheck className="w-3 h-3 flex-shrink-0" />
                                <span>
                                  Cocok: {row.matched_employee.full_name} ({row.matched_employee.employee_code})
                                </span>
                              </div>
                            ) : (
                              <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--nx-danger)] font-medium">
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
                                    className="text-[10px] text-[var(--nx-danger)] font-semibold bg-[var(--nx-danger-bg)] px-2 py-0.5 rounded-lg"
                                  >
                                    • {err}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-end font-mono font-medium nx-tabular text-[var(--nx-text)]">
                            Rp {row.gross.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-end font-mono font-medium nx-tabular text-[var(--nx-danger)]">
                            Rp {row.deductions.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold nx-tabular text-[var(--nx-brand)]">
                            Rp {row.net.toLocaleString('id-ID')}
                          </td>
                          <td className="p-2.5 text-center">
                            {row.has_errors ? (
                              <div className="space-y-1">
                                <NativeSelect
                                  disabled={resolvingRowId === row.id}
                                  onChange={(e) =>
                                    row.id && handleManualResolve(row.id, e.target.value)
                                  }
                                  defaultValue=""
                                  size="sm"
                                  fullWidth
                                  placeholder="Pilih Pegawai..."
                                >
                                  <option value="" disabled>
                                    Pilih Pegawai...
                                  </option>
                                  {activeEmployees.map((emp) => (
                                    <option key={emp.id} value={emp.id}>
                                      {emp.full_name} ({emp.employee_code})
                                    </option>
                                  ))}
                                </NativeSelect>
                                {resolvingRowId === row.id && (
                                  <div className="text-[10px] text-[var(--nx-brand)] flex items-center justify-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Memetakan...</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-success)] bg-[var(--nx-success-bg)] px-2.5 py-0.5 rounded-full">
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
        <div className="flex items-center justify-between p-4 sm:p-5 border-t border-[var(--nx-hairline)]">
          <div>
            {stagedImport && (
              <button
                type="button"
                onClick={() => {
                  setStagedImport(null);
                  setStagedRows([]);
                  setSelectedFile(null);
                }}
                className="text-xs text-[var(--nx-text-2)] hover:text-[var(--nx-danger)] underline cursor-pointer"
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
              className="rounded-full bg-[var(--nx-surface-soft)] hover:bg-[var(--nx-surface-pressed)] border border-[var(--nx-hairline)] text-[var(--nx-text)] font-semibold px-4 py-2 text-xs transition-colors cursor-pointer"
            >
              Batal
            </button>

            {stagedImport && (
              <button
                type="button"
                onClick={handlePublish}
                disabled={isPublishing || hasBlockingErrors}
                className={`px-4 py-2 text-xs font-semibold rounded-full transition-colors flex items-center gap-1.5 ${
                  hasBlockingErrors
                    ? 'bg-[var(--nx-disabled-bg)] text-[var(--nx-disabled-text)] cursor-not-allowed'
                    : 'bg-[#064e3b] hover:bg-[#053f30] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white cursor-pointer'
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
                    <span className="nx-tabular">Terbitkan {stagedRows.length} Slip Gaji</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
