// [Prinsip: 20. Journey Map] & [Prinsip: 54. Cognitive Load] - Alur impor payroll bertahap dengan dukungan multi-sheet, transliterasi Arab, rincian komponen, dan aksesibilitas dialog.
import { useState, useRef, useEffect, Fragment } from 'react';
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
  ChevronDown,
  ChevronUp,
  Pencil,
  Trash2,
  Layers,
  Search,
} from 'lucide-react';
import type { PayrollPeriod, PayrollImport, PayrollRow } from '../../types/payroll';
import type { Employee } from '../../types/employee';
import { payrollService } from '../../modules/payroll/payrollService';
import {
  generatePayrollTemplateBuffer,
  type PayrollSheetSummary,
  type PayrollSheetFormat,
} from '../../modules/payroll/payrollImporter';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { NativeSelect } from '../ui/NativeSelect';
import { showNativeConfirm } from '../../stores/useNativeModalStore';
import { ModalPortal } from '../common/ModalPortal';
import { useDialogAccessibility } from '../../hooks/useDialogAccessibility';
import { uxTelemetryService } from '../../services/uxTelemetryService';
import { StepperTimeline, triggerPostActionSurvey } from '../ux';

interface PayrollImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  period: PayrollPeriod | null;
  institutionId: string;
  employees: Employee[];
}

function getFormatBadgeLabel(format: PayrollSheetFormat): string {
  switch (format) {
    case 'arabic_sullam':
      return 'Format Sullam Rawatib (Arab)';
    case 'custom_table':
      return 'Format Excel Kustom';
    case 'standard_template':
      return 'Template Resmi At Tibyan';
    default:
      return 'Spreadsheet Excel';
  }
}

function computeImportCountersFromRows(rows: PayrollRow[]): {
  total_rows: number;
  valid_count: number;
  error_count: number;
  total_gross: number;
  total_net: number;
} {
  let validCount = 0;
  let errorCount = 0;
  let totalGross = 0;
  let totalNet = 0;

  for (const r of rows) {
    if (r.has_errors) {
      errorCount += 1;
    } else {
      validCount += 1;
      totalGross += r.gross;
      totalNet += r.net;
    }
  }

  return {
    total_rows: rows.length,
    valid_count: validCount,
    error_count: errorCount,
    total_gross: totalGross,
    total_net: totalNet,
  };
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
  const dialogContainerRef = useRef<HTMLDivElement>(null);
  const uploadedBufferRef = useRef<ArrayBuffer | null>(null);
  const uploadedFileNameRef = useRef<string>('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isStaging, setIsStaging] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [resolvingRowId, setResolvingRowId] = useState<string | null>(null);
  const [excludingRowId, setExcludingRowId] = useState<string | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [expandedRowNumbers, setExpandedRowNumbers] = useState<Set<number>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rowFilter, setRowFilter] = useState<'all' | 'errors_only' | 'warnings_only'>('all');
  const [rowSearch, setRowSearch] = useState('');

  // Workbook / multi-sheet metadata
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [availableSheets, setAvailableSheets] = useState<PayrollSheetSummary[]>([]);
  const [detectedFormat, setDetectedFormat] = useState<PayrollSheetFormat>('standard_template');
  const [detectedTitle, setDetectedTitle] = useState<string | null>(null);

  // Staged data
  const [stagedImport, setStagedImport] = useState<PayrollImport | null>(null);
  const [stagedRows, setStagedRows] = useState<PayrollRow[]>([]);

  useDialogAccessibility({
    isOpen: isOpen && Boolean(period),
    onClose,
    containerRef: dialogContainerRef,
  });

  useEffect(() => {
    if (!isOpen || !period) {
      setStagedImport(null);
      setStagedRows([]);
      setSelectedFile(null);
      setErrorMsg(null);
      setRowFilter('all');
      setEditingRowId(null);
      setExpandedRowNumbers(new Set());
      setActiveSheetName('');
      setAvailableSheets([]);
      setDetectedFormat('standard_template');
      setDetectedTitle(null);
      uploadedBufferRef.current = null;
      uploadedFileNameRef.current = '';
      return;
    }
    uxTelemetryService.startTaskTimer('payroll_import_flow');
    uxTelemetryService.recordFunnelStep('payroll_import_flow', 'template_upload', 0);
  }, [isOpen, period]);

  useEffect(() => {
    setStagedImport(null);
    setStagedRows([]);
    setSelectedFile(null);
    setErrorMsg(null);
    setRowFilter('all');
    setRowSearch('');
    setEditingRowId(null);
    setExpandedRowNumbers(new Set());
    setActiveSheetName('');
    setAvailableSheets([]);
    setDetectedFormat('standard_template');
    setDetectedTitle(null);
    uploadedBufferRef.current = null;
    uploadedFileNameRef.current = '';
  }, [institutionId, period?.id]);

  if (!isOpen || !period) return null;

  const resetStagingState = () => {
    setStagedImport(null);
    setStagedRows([]);
    setSelectedFile(null);
    setErrorMsg(null);
    setRowFilter('all');
    setRowSearch('');
    setEditingRowId(null);
    setExpandedRowNumbers(new Set());
    setActiveSheetName('');
    setAvailableSheets([]);
    setDetectedFormat('standard_template');
    setDetectedTitle(null);
    uploadedBufferRef.current = null;
    uploadedFileNameRef.current = '';
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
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
      a.download = `Template_Payroll_AtTibyan_${period.period_code}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh template spreadsheet.');
    }
  };

  const runStagingFromBuffer = async (
    buffer: ArrayBuffer,
    fileName: string,
    targetSheetName?: string
  ) => {
    try {
      setIsStaging(true);
      setErrorMsg(null);
      setEditingRowId(null);
      setExpandedRowNumbers(new Set());

      const staged = await payrollService.stagePayrollFile({
        periodId: period.id,
        institutionId,
        fileName,
        buffer,
        createdBy: profile?.id,
        sheetName: targetSheetName,
        employeesOverride: employees.map((emp) => ({
          id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          employment_status: emp.employment_status,
        })),
      });

      setActiveSheetName(staged.parsedSheet.sheetName);
      setAvailableSheets(staged.parsedSheet.availableSheets);
      setDetectedFormat(staged.parsedSheet.detectedFormat);
      setDetectedTitle(staged.parsedSheet.detectedTitle || null);

      const fullImport = await payrollService.getPayrollImportById(staged.importId);
      if (fullImport) {
        setStagedImport(fullImport);
        setStagedRows(fullImport.rows || []);
        setRowFilter('all');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses berkas spreadsheet.');
      setStagedImport(null);
      setStagedRows([]);
    } finally {
      setIsStaging(false);
    }
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    const validExts = ['.xlsx', '.xls', '.csv'];
    const isExtValid = validExts.some((ext) => file.name.toLowerCase().endsWith(ext));
    if (!isExtValid) {
      setErrorMsg('Format berkas tidak didukung. Harap unggah file .xlsx, .xls, atau .csv');
      return;
    }

    setSelectedFile(file);
    try {
      const arrayBuffer = await file.arrayBuffer();
      uploadedBufferRef.current = arrayBuffer;
      uploadedFileNameRef.current = file.name;
      await runStagingFromBuffer(arrayBuffer, file.name);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca berkas spreadsheet.');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  const handleSwitchSheet = async (sheetName: string) => {
    if (isStaging || sheetName === activeSheetName) return;
    if (!uploadedBufferRef.current || !uploadedFileNameRef.current) return;
    await runStagingFromBuffer(uploadedBufferRef.current, uploadedFileNameRef.current, sheetName);
  };

  const handleManualResolve = async (rowId: string, employeeId: string) => {
    if (!employeeId) return;
    try {
      setResolvingRowId(rowId);
      setErrorMsg(null);
      const hintEmp = employees.find((e) => e.id === employeeId);
      const updatedRow = await payrollService.resolvePayrollRowEmployee(rowId, employeeId, {
        employeeHint: hintEmp
          ? {
              id: hintEmp.id,
              full_name: hintEmp.full_name,
              employee_code: hintEmp.employee_code,
              employment_status: hintEmp.employment_status,
            }
          : undefined,
      });

      const updatedList = stagedRows.map((r) => (r.id === rowId ? updatedRow : r));
      setStagedRows(updatedList);
      setEditingRowId(null);

      if (stagedImport) {
        const recalc = computeImportCountersFromRows(updatedList);
        setStagedImport({
          ...stagedImport,
          ...recalc,
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelesaikan resolusi pegawai.');
    } finally {
      setResolvingRowId(null);
    }
  };

  const handleExcludeRow = async (row: PayrollRow) => {
    if (!stagedImport || !row.id) return;
    const confirmed = await showNativeConfirm(
      `Kecualikan baris #${row.row_number} (${row.source_name || 'Tanpa Nama'}) dari daftar terbit periode ini?\n\n` +
        `Gaji Bersih: Rp ${row.net.toLocaleString('id-ID')}\n` +
        `Baris ini tidak akan diterbitkan menjadi slip gaji.`,
      {
        title: 'Kecualikan Baris Payroll',
        type: 'danger',
        confirmText: 'Kecualikan Baris',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) return;

    try {
      setExcludingRowId(row.id);
      setErrorMsg(null);
      const recalc = await payrollService.excludePayrollRow(stagedImport.id, row.id);
      const updatedList = stagedRows.filter((r) => r.id !== row.id);
      setStagedRows(updatedList);
      setStagedImport({
        ...stagedImport,
        total_rows: recalc.total_rows,
        valid_count: recalc.valid_count,
        error_count: recalc.error_count,
        total_gross: recalc.total_gross,
        total_net: recalc.total_net,
        summary_stats: recalc.summary_stats,
      });
      if (editingRowId === row.id) setEditingRowId(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengecualikan baris payroll.');
    } finally {
      setExcludingRowId(null);
    }
  };

  const toggleExpandRow = (rowNumber: number) => {
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const handlePublish = async () => {
    if (!stagedImport) return;

    if (stagedRows.length === 0) {
      setErrorMsg('Tidak ada baris gaji tersisa untuk diterbitkan.');
      return;
    }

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
      uxTelemetryService.completeTaskTimer('payroll_import_flow', 'published');
      triggerPostActionSurvey('payroll_import');
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mempublikasikan slip gaji.');
    } finally {
      setIsPublishing(false);
    }
  };

  const hasBlockingErrors = stagedRows.some((r) => r.has_errors);
  const warningRowsCount = stagedRows.filter(
    (r) => !r.has_errors && r.warnings_json && r.warnings_json.length > 0
  ).length;

  const baseFilteredRows =
    rowFilter === 'errors_only'
      ? stagedRows.filter((r) => r.has_errors)
      : rowFilter === 'warnings_only'
        ? stagedRows.filter((r) => !r.has_errors && r.warnings_json.length > 0)
        : stagedRows;

  const trimmedRowSearch = rowSearch.trim().toLowerCase();
  const displayedRows = trimmedRowSearch
    ? baseFilteredRows.filter(
        (r) =>
          (r.source_name || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.arabic_name || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.transliterated_name || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.department_name || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.source_code || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.matched_employee?.full_name || '').toLowerCase().includes(trimmedRowSearch) ||
          (r.matched_employee?.employee_code || '').toLowerCase().includes(trimmedRowSearch)
      )
    : baseFilteredRows;

  const formulaDiffCount = stagedRows.filter((r) =>
    (r.warnings_json || []).some((w) => w.includes('Selisih perhitungan'))
  ).length;

  const payrollJourneyStep = !stagedImport ? 0 : hasBlockingErrors ? 1 : 2;
  const activeEmployees = employees.filter(
    (e) => e.employment_status !== 'resigned' && e.employment_status !== 'terminated'
  );

  const getOrderedEmployeeOptions = (row: PayrollRow) => {
    const suggestedIds = row.suggested_employee_ids || [];
    const suggestedSet = new Set(suggestedIds);
    const matchedElsewhere = new Set(
      stagedRows
        .filter((r) => r.id !== row.id && r.matched_employee_id)
        .map((r) => r.matched_employee_id as string)
    );

    const suggested = suggestedIds
      .map((id) => activeEmployees.find((e) => e.id === id))
      .filter((e): e is Employee => Boolean(e));

    const others = activeEmployees.filter((e) => !suggestedSet.has(e.id));

    return [
      ...suggested.map((emp) => ({
        emp,
        isSuggested: true,
        isUsed: matchedElsewhere.has(emp.id),
      })),
      ...others.map((emp) => ({
        emp,
        isSuggested: false,
        isUsed: matchedElsewhere.has(emp.id),
      })),
    ];
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'استيراد جدول الرواتب' : 'Import Penggajian & Validasi Staging'}
        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 overflow-y-auto animate-fadeIn"
      >
        <div
          ref={dialogContainerRef}
          className="rounded-t-[28px] sm:rounded-[24px] bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline-strong)] [box-shadow:var(--nx-shadow-menu)] w-full max-w-5xl max-h-[92dvh] flex flex-col animate-scaleIn overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--nx-hairline)]">
            <div className="flex items-center gap-2.5">
              <Upload className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-[var(--nx-ink)]">
                  {isAr ? 'استيراد جدول الرواتب' : 'Import Penggajian & Validasi Staging'}
                </h2>
                <p className="text-[11px] text-[var(--nx-ink)]">
                  Periode:{' '}
                  <span className="font-semibold text-[var(--nx-ink)]">
                    {period.hijri_month_name} {period.hijri_year} H
                  </span>{' '}
                  (<span className="nx-tabular">{period.period_code}</span>)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="min-h-[44px] sm:min-h-[38px] rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold px-3.5 py-1.5 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Unduh format spreadsheet resmi"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Template Excel</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] text-[var(--nx-ink)] hover:bg-[var(--nx-surface-soft)] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            <StepperTimeline
              currentStepIndex={payrollJourneyStep}
              steps={[
                { id: 'upload', label: isAr ? 'القالب والرفع' : 'Template & Unggah' },
                { id: 'validate', label: isAr ? 'التحقق والمطابقة' : 'Validasi & Resolusi' },
                { id: 'publish', label: isAr ? 'جاهز للنشر' : 'Siap Terbitkan' },
              ]}
            />

            {errorMsg && (
              <div className="p-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] rounded-2xl flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                <div className="flex-1 font-medium">{errorMsg}</div>
              </div>
            )}

            {/* Upload Area if not staged yet */}
            {!stagedImport && (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors bg-[var(--nx-field)] ${
                  isDragging
                    ? 'border-[var(--nx-ink)]'
                    : 'border-[var(--nx-hairline-strong)] hover:border-[var(--nx-ink)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-2">
                  <FileSpreadsheet className="w-7 h-7 text-[var(--nx-ink)]" />
                  <div>
                    <p className="font-semibold text-[var(--nx-ink)] text-sm">
                      {selectedFile ? selectedFile.name : 'Pilih atau Tarik Berkas Payroll ke Sini'}
                    </p>
                    <p className="text-[11px] text-[var(--nx-ink)] mt-0.5">
                      Mendukung Template Resmi, Excel Kustom Indonesia, serta File Sullam Rawatib Arab / Bilingual (Multi-Sheet IKHWAN/AKHWAT, Cashbon, Transportasi & Donasi) berformat .XLSX, .XLS, dan .CSV
                    </p>
                  </div>
                  {isStaging && (
                    <div className="flex items-center gap-2 text-[var(--nx-ink)] font-medium mt-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Membaca struktur sheet, transliterasi & memeriksa kelayakan data...</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Staged Results Preview */}
            {stagedImport && (
              <div className="space-y-4">
                {/* Workbook Info & Multi-Sheet Switcher Bar */}
                <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Layers className="w-4 h-4 text-[var(--nx-ink)] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[var(--nx-ink)] truncate">
                            {stagedImport.file_name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[10px] font-semibold text-[var(--nx-ink)]">
                            {getFormatBadgeLabel(detectedFormat)}
                          </span>
                          {activeSheetName && (
                            <span className="px-2 py-0.5 rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[10px] font-semibold text-[var(--nx-ink)]">
                              Sheet: {activeSheetName}
                            </span>
                          )}
                          {formulaDiffCount === 0 && stagedRows.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full border border-[var(--nx-hairline)] bg-[var(--nx-field)] text-[10px] font-semibold text-[var(--nx-ink)]">
                              Rumus Excel Cocok 100%
                            </span>
                          )}
                        </div>
                        {detectedTitle && (
                          <p
                            dir="auto"
                            className="text-[11px] text-[var(--nx-ink)] mt-0.5 truncate"
                          >
                            {detectedTitle}
                          </p>
                        )}
                      </div>
                    </div>

                    {isStaging && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-ink)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Memuat sheet...</span>
                      </div>
                    )}
                  </div>

                  {availableSheets.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--nx-hairline)]">
                      <span className="text-[11px] font-semibold text-[var(--nx-ink)]">
                        Pilih Sheet Cabang:
                      </span>
                      <div
                        className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-[18px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]"
                        role="tablist"
                        aria-label="Pilih Sheet Excel"
                      >
                        {availableSheets.map((sheet) => {
                          const isActive = sheet.sheetName === activeSheetName;
                          return (
                            <button
                              key={sheet.sheetName}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              disabled={isStaging || !sheet.isReadable}
                              onClick={() => handleSwitchSheet(sheet.sheetName)}
                              className={`min-h-[34px] px-3 py-1 rounded-[13px] text-xs font-semibold transition-colors nx-tabular ${
                                isActive
                                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white cursor-pointer'
                                  : sheet.isReadable
                                    ? 'text-[var(--nx-ink)] hover:bg-[var(--nx-surface)] cursor-pointer'
                                    : 'text-[var(--nx-disabled-text)] cursor-not-allowed'
                              }`}
                            >
                              {sheet.sheetName} ({sheet.estimatedEmployeeRows})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Summary Stats Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                  <div className="p-3.5 bg-[var(--nx-surface)] rounded-2xl border border-[var(--nx-hairline-strong)]">
                    <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)]">
                      Total Baris
                    </span>
                    <div className="text-base font-bold text-[var(--nx-ink)] nx-tabular">
                      {stagedRows.length} Baris
                    </div>
                  </div>

                  <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                    <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)]">
                      Baris Valid
                    </span>
                    <div className="text-base font-bold text-[var(--nx-ink)] nx-tabular">
                      {stagedImport.valid_count} Baris
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] text-[var(--nx-ink)]">
                    <span className="text-[10px] uppercase font-bold">Error Pemblokir</span>
                    <div className="text-base font-bold nx-tabular">
                      {stagedImport.error_count} Baris
                    </div>
                  </div>

                  <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                    <span className="text-[10px] uppercase font-bold text-[var(--nx-ink)]">
                      Total Gaji Bersih
                    </span>
                    <div className="text-base font-bold text-[var(--nx-ink)] nx-tabular">
                      Rp {stagedImport.total_net.toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>

                {/* Status Banner */}
                {hasBlockingErrors ? (
                  <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl flex items-start gap-2.5 text-[var(--nx-ink)]">
                    <ShieldAlert className="w-5 h-5 flex-shrink-0 mt-0.5 text-[var(--nx-ink)]" />
                    <div>
                      <h4 className="font-bold">Publikasi Terblokir — Perlu Resolusi Pegawai</h4>
                      <p className="text-[11px] mt-0.5 nx-tabular">
                        Ditemukan {stagedImport.error_count} baris yang belum terpetakan atau memiliki kesalahan.
                        Gunakan pencarian pegawai di kolom resolusi (pemetaan akan disimpan otomatis untuk bulan Hijriah berikutnya), atau kecualikan baris bila bukan pegawai cabang ini.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl flex items-center gap-2.5 text-[var(--nx-ink)]">
                    <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-[var(--nx-ink)]" />
                    <div>
                      <h4 className="font-bold">Seluruh Baris Valid & Terverifikasi</h4>
                      <p className="text-[11px] mt-0.5">
                        {warningRowsCount > 0
                          ? `Semua ${stagedRows.length} baris valid (${warningRowsCount} baris dicocokkan otomatis dari nama Arab — silakan cek kembali bila perlu sebelum terbitkan).`
                          : 'Semua pegawai terdaftar aktif dan nominal telah lolos pemeriksaan data. Siap dipublikasikan.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Quick Filter Tabs & Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  {(hasBlockingErrors || warningRowsCount > 0) ? (
                    <div
                      className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] max-w-full"
                      role="tablist"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={rowFilter === 'all'}
                        onClick={() => setRowFilter('all')}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-[14px] text-xs font-semibold cursor-pointer transition-colors ${
                          rowFilter === 'all'
                            ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                            : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                        }`}
                      >
                        Semua Baris ({stagedRows.length})
                      </button>
                      {hasBlockingErrors && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={rowFilter === 'errors_only'}
                          onClick={() => setRowFilter('errors_only')}
                          className={`min-h-[36px] px-3.5 py-1.5 rounded-[14px] text-xs font-semibold cursor-pointer transition-colors ${
                            rowFilter === 'errors_only'
                              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                          }`}
                        >
                          Perlu Resolusi ({stagedImport.error_count})
                        </button>
                      )}
                      {warningRowsCount > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={rowFilter === 'warnings_only'}
                          onClick={() => setRowFilter('warnings_only')}
                          className={`min-h-[36px] px-3.5 py-1.5 rounded-[14px] text-xs font-semibold cursor-pointer transition-colors ${
                            rowFilter === 'warnings_only'
                              ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                              : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                          }`}
                        >
                          Perlu Verifikasi ({warningRowsCount})
                        </button>
                      )}
                    </div>
                  ) : (
                    <div />
                  )}

                  {stagedRows.length > 5 && (
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-[var(--nx-ink)] pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={rowSearch}
                        onChange={(e) => setRowSearch(e.target.value)}
                        placeholder="Cari nama, Arab, bagian, NIP..."
                        className="w-full ps-8 pe-3 py-1.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs text-[var(--nx-ink)] focus:outline-none focus:border-[var(--nx-focus)]"
                        aria-label="Cari baris payroll"
                      />
                    </div>
                  )}
                </div>

                {/* Staged Rows Table */}
                <div className="border border-[var(--nx-hairline-strong)] bg-[var(--nx-surface)] rounded-2xl overflow-hidden">
                  <div className="max-h-96 overflow-y-auto">
                    <table className="w-full text-start border-collapse">
                      <thead className="bg-[var(--nx-surface-soft)] sticky top-0 z-10 text-[10px] uppercase font-bold text-[var(--nx-ink)] border-b border-[var(--nx-hairline-strong)]">
                        <tr>
                          <th className="p-2.5 w-11 text-center">#</th>
                          <th className="p-2.5">Pegawai (File vs DB)</th>
                          <th className="p-2.5 text-end">Bruto</th>
                          <th className="p-2.5 text-end">Potongan</th>
                          <th className="p-2.5 text-end">Bersih</th>
                          <th className="p-2.5 text-center w-56">Status / Resolusi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nx-hairline)]">
                        {displayedRows.map((row) => {
                          const isExpanded = expandedRowNumbers.has(row.row_number);
                          const isEditing = Boolean(row.id && editingRowId === row.id);
                          const showResolutionControls = row.has_errors || isEditing;
                          const componentCount =
                            row.earnings_json.length + row.deductions_json.length;
                          const orderedOptions = showResolutionControls
                            ? getOrderedEmployeeOptions(row)
                            : [];

                          return (
                            <Fragment key={row.id || row.row_number}>
                              <tr
                                className={`hover:bg-[var(--nx-surface-soft)] transition-colors ${
                                  row.has_errors ? 'border-s-2 border-[var(--nx-ink)]' : ''
                                }`}
                              >
                                <td className="p-2.5 text-center font-mono font-semibold nx-tabular text-[var(--nx-ink)] align-top">
                                  {row.row_number}
                                </td>
                                <td className="p-2.5 align-top">
                                  <div
                                    dir="auto"
                                    className="font-semibold text-[var(--nx-ink)] text-start"
                                  >
                                    {row.source_name || '-'}
                                  </div>

                                  {(row.arabic_name || row.transliterated_name || row.department_name) && (
                                    <div className="text-[10px] text-[var(--nx-ink)] mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                                      {row.arabic_name && (
                                        <span dir="auto">Arab: {row.arabic_name}</span>
                                      )}
                                      {row.transliterated_name && (
                                        <span>Transliterasi: {row.transliterated_name}</span>
                                      )}
                                      {row.department_name && (
                                        <span dir="auto">Bagian: {row.department_name}</span>
                                      )}
                                    </div>
                                  )}

                                  {row.source_code && (
                                    <div className="text-[10px] text-[var(--nx-ink)] font-mono nx-tabular">
                                      Kode File: {row.source_code}
                                    </div>
                                  )}

                                  {/* Database Matched Info */}
                                  {row.matched_employee ? (
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--nx-ink)] font-medium">
                                      <UserCheck className="w-3 h-3 flex-shrink-0 text-[var(--nx-ink)]" />
                                      <span>
                                        Cocok: {row.matched_employee.full_name} (
                                        {row.matched_employee.employee_code})
                                      </span>
                                      {row.match_method === 'alias' && (
                                        <span className="px-1.5 py-0.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[9px] font-semibold">
                                          Memori Alias
                                        </span>
                                      )}
                                      {row.match_method === 'arabic_transliteration' && (
                                        <span className="px-1.5 py-0.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[9px] font-semibold">
                                          Otomatis Arab
                                        </span>
                                      )}
                                      {row.match_method === 'latin_fuzzy' && (
                                        <span className="px-1.5 py-0.5 rounded-full border border-[var(--nx-hairline-strong)] bg-[var(--nx-field)] text-[9px] font-semibold">
                                          Otomatis Kemiripan
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--nx-ink)] font-medium">
                                      <AlertTriangle className="w-3 h-3 flex-shrink-0 text-[var(--nx-ink)]" />
                                      <span>Belum cocok dengan pegawai manapun</span>
                                    </div>
                                  )}

                                  {/* Non-blocking Warnings */}
                                  {row.warnings_json && row.warnings_json.length > 0 && (
                                    <div className="mt-1 space-y-0.5">
                                      {row.warnings_json.map((warn, warnIdx) => (
                                        <div
                                          key={warnIdx}
                                          className="text-[10px] text-[var(--nx-ink)]"
                                        >
                                          • Info: {warn}
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Error Details */}
                                  {row.errors_json.length > 0 && (
                                    <div className="mt-1 space-y-0.5">
                                      {row.errors_json.map((err, errIdx) => (
                                        <div
                                          key={errIdx}
                                          className="text-[10px] text-[var(--nx-ink)] font-semibold"
                                        >
                                          • {err}
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Toggle itemized breakdown */}
                                  {componentCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpandRow(row.row_number)}
                                      className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] underline cursor-pointer"
                                    >
                                      {isExpanded ? (
                                        <>
                                          <ChevronUp className="w-3 h-3" />
                                          <span>Tutup Rincian ({componentCount} item)</span>
                                        </>
                                      ) : (
                                        <>
                                          <ChevronDown className="w-3 h-3" />
                                          <span>Lihat Rincian ({componentCount} item)</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </td>
                                <td className="p-2.5 text-end font-mono font-medium nx-tabular text-[var(--nx-ink)] align-top whitespace-nowrap">
                                  Rp {row.gross.toLocaleString('id-ID')}
                                </td>
                                <td className="p-2.5 text-end font-mono font-medium nx-tabular text-[var(--nx-ink)] align-top whitespace-nowrap">
                                  Rp {row.deductions.toLocaleString('id-ID')}
                                </td>
                                <td className="p-2.5 text-end font-mono font-bold nx-tabular text-[var(--nx-ink)] align-top whitespace-nowrap">
                                  Rp {row.net.toLocaleString('id-ID')}
                                </td>
                                <td className="p-2.5 text-center align-top">
                                  {showResolutionControls ? (
                                    <div className="space-y-1.5 text-start">
                                      <NativeSelect
                                        disabled={resolvingRowId === row.id}
                                        searchable
                                        searchPlaceholder="Cari nama atau NIP pegawai..."
                                        onChange={(e) =>
                                          row.id && handleManualResolve(row.id, e.target.value)
                                        }
                                        value={row.matched_employee_id || ''}
                                        size="sm"
                                        fullWidth
                                        placeholder="Pilih Pegawai..."
                                        aria-label={`Resolusi pegawai baris ${row.row_number}`}
                                      >
                                        <option value="" disabled>
                                          Pilih Pegawai...
                                        </option>
                                        {orderedOptions.map(({ emp, isSuggested, isUsed }) => (
                                          <option key={emp.id} value={emp.id} disabled={isUsed}>
                                            {isSuggested ? '★ Saran: ' : ''}
                                            {emp.full_name} ({emp.employee_code})
                                            {isUsed ? ' [Sudah Dipakai]' : ''}
                                          </option>
                                        ))}
                                      </NativeSelect>

                                      <div className="flex items-center justify-between gap-2">
                                        {resolvingRowId === row.id ? (
                                          <span className="text-[10px] text-[var(--nx-ink)] inline-flex items-center gap-1">
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                            <span>Memetakan...</span>
                                          </span>
                                        ) : isEditing ? (
                                          <button
                                            type="button"
                                            onClick={() => setEditingRowId(null)}
                                            className="text-[10px] font-semibold text-[var(--nx-ink)] underline cursor-pointer"
                                          >
                                            Batal Ubah
                                          </button>
                                        ) : (
                                          <span />
                                        )}

                                        {row.id && (
                                          <button
                                            type="button"
                                            disabled={excludingRowId === row.id}
                                            onClick={() => handleExcludeRow(row)}
                                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] hover:underline cursor-pointer"
                                            title="Kecualikan baris ini dari penerbitan slip gaji"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            <span>
                                              {excludingRowId === row.id
                                                ? 'Menghapus...'
                                                : 'Kecualikan'}
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)]">
                                        <CheckCircle2 className="w-3 h-3 text-[var(--nx-ink)]" />
                                        <span>Valid</span>
                                      </span>
                                      {row.id && (
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setEditingRowId(row.id || null)}
                                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] hover:underline cursor-pointer"
                                          >
                                            <Pencil className="w-2.5 h-2.5" />
                                            <span>Ubah</span>
                                          </button>
                                          <button
                                            type="button"
                                            disabled={excludingRowId === row.id}
                                            onClick={() => handleExcludeRow(row)}
                                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--nx-ink)] hover:underline cursor-pointer"
                                            title="Kecualikan baris ini dari penerbitan slip gaji"
                                          >
                                            <Trash2 className="w-2.5 h-2.5" />
                                            <span>Kecualikan</span>
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>

                              {/* Expandable Itemized Earnings & Deductions Audit Drawer */}
                              {isExpanded && (
                                <tr className="bg-[var(--nx-field)]">
                                  <td colSpan={6} className="p-3 border-t border-[var(--nx-hairline)]">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                      <div className="p-2.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
                                        <div className="text-[10px] uppercase font-bold text-[var(--nx-ink)] mb-1.5">
                                          Rincian Pendapatan ({row.earnings_json.length})
                                        </div>
                                        {row.earnings_json.length === 0 ? (
                                          <div className="text-[11px] text-[var(--nx-ink)]">
                                            Tidak ada komponen pendapatan.
                                          </div>
                                        ) : (
                                          <div className="space-y-1">
                                            {row.earnings_json.map((item, idx) => (
                                              <div
                                                key={`${item.code}-${idx}`}
                                                className="flex items-center justify-between gap-2 text-[11px] text-[var(--nx-ink)]"
                                              >
                                                <span>{item.label}</span>
                                                <span className="font-mono nx-tabular font-semibold">
                                                  Rp {item.amount.toLocaleString('id-ID')}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <div className="p-2.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
                                        <div className="text-[10px] uppercase font-bold text-[var(--nx-ink)] mb-1.5">
                                          Rincian Potongan ({row.deductions_json.length})
                                        </div>
                                        {row.deductions_json.length === 0 ? (
                                          <div className="text-[11px] text-[var(--nx-ink)]">
                                            Tidak ada potongan.
                                          </div>
                                        ) : (
                                          <div className="space-y-1">
                                            {row.deductions_json.map((item, idx) => (
                                              <div
                                                key={`${item.code}-${idx}`}
                                                className="flex items-center justify-between gap-2 text-[11px] text-[var(--nx-ink)]"
                                              >
                                                <span>{item.label}</span>
                                                <span className="font-mono nx-tabular font-semibold">
                                                  - Rp {item.amount.toLocaleString('id-ID')}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}

                        {displayedRows.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-6 text-center text-[var(--nx-ink)]">
                              Tidak ada baris pada filter ini.
                            </td>
                          </tr>
                        )}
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
                  onClick={resetStagingState}
                  className="text-xs text-[var(--nx-ink)] underline cursor-pointer"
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
                className="min-h-[44px] rounded-full bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] font-semibold px-5 py-2 text-xs transition-colors cursor-pointer"
              >
                Batal
              </button>

              {stagedImport && (
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={isPublishing || hasBlockingErrors || stagedRows.length === 0}
                  className={`min-h-[44px] px-5 py-2 text-xs font-semibold rounded-full transition-colors flex items-center gap-1.5 ${
                    hasBlockingErrors || stagedRows.length === 0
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
