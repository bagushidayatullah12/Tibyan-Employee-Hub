import { useState, type ChangeEvent } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Download,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  parseSpreadsheetBuffer,
  dryRunValidateEmployeeRows,
} from '../../modules/employees/employeeImporter';
import type { EmployeeImportRow, ImportDryRunResult } from '../../types/employee';
import { showNativeAlert } from '../../stores/useNativeModalStore';
import { ModalPortal } from '../common/ModalPortal';
import { staffMasterConfigService } from '../../services/staffMasterConfigService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (count: number, importedData?: EmployeeImportRow[]) => void;
}

export function BulkImportModal({ isOpen, onClose, onImportSuccess }: Props) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<ImportDryRunResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setIsProcessing(true);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const rawRows = parseSpreadsheetBuffer(arrayBuffer);
      const result = dryRunValidateEmployeeRows(rawRows);
      setDryRunResult(result);
    } catch (err: unknown) {
      showNativeAlert('Gagal membaca file: ' + (err instanceof Error ? err.message : 'Format tidak didukung.'), {
        type: 'danger',
        title: 'Kesalahan Berkas',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadSample = () => {
    const masterPositions = staffMasterConfigService.getPositions().filter((p) => p.active !== false);
    const masterPersonnel = staffMasterConfigService.getPersonnelStatuses().filter((p) => p.active !== false);
    const masterEmployment = staffMasterConfigService.getEmploymentStatuses().filter((p) => p.active !== false);
    const masterDivisions = staffMasterConfigService.getDivisions('ikhwan');

    const div1 = masterDivisions[0]?.name || 'Pendidikan & Pengajaran';
    const unit1 = masterDivisions[0]?.units?.[0]?.name || 'Kurikulum Diniyah';
    const div2 = masterDivisions[1]?.name || masterDivisions[0]?.name || 'Kepengasuhan & Asrama';
    const unit2 = masterDivisions[1]?.units?.[0]?.name || 'Asrama Santri';

    const pos1 = masterPositions[0]?.name || 'Guru Diniyah / Asatidz';
    const pos2 = masterPositions[4]?.name || 'Musyrif / Musyrifah Asrama';
    const pers1 = masterPersonnel[0]?.name || 'Guru / Tenaga Pendidik';
    const pers2 = masterPersonnel[1]?.name || 'Pegawai / Staf';
    const empStat1 = masterEmployment[0]?.labelId || 'Pegawai Tetap';
    const empStat2 = masterEmployment[1]?.labelId || 'Pegawai Kontrak';

    const sampleRows = [
      {
        'Kode Pegawai': 'TYB-IKH-2026-0101',
        'Nama Lengkap': 'Ustadz Salman Al Farisi, Lc.',
        'NIK': '3201012001850001',
        'NIP': '198501202026011001',
        'Jenis Kelamin': 'L',
        'Tempat Lahir': 'Bogor',
        'Tanggal Lahir': '1985-01-20',
        'No HP': '081234567890',
        'Email': 'salman@tibyan.sch.id',
        'Alamat': 'Komplek Ponpes At Tibyan Ikhwan',
        'Divisi': div1,
        'Unit': unit1,
        'Jabatan': pos1,
        'Status Personel': pers1,
        'Tanggal Masuk': '2026-01-01',
        'ID Fingerprint': '101',
        'Status': empStat1,
      },
      {
        'Kode Pegawai': 'TYB-IKH-2026-0102',
        'Nama Lengkap': 'Ustadz Bilal Ramadhan, S.Pd.',
        'NIK': '3201011505920002',
        'NIP': '199205152026011002',
        'Jenis Kelamin': 'L',
        'Tempat Lahir': 'Jakarta',
        'Tanggal Lahir': '1992-05-15',
        'No HP': '081298765432',
        'Email': 'bilal@tibyan.sch.id',
        'Alamat': 'Jl. H. Ilyas No. 12',
        'Divisi': div2,
        'Unit': unit2,
        'Jabatan': pos2,
        'Status Personel': pers2,
        'Tanggal Masuk': '2026-02-01',
        'ID Fingerprint': '102',
        'Status': empStat2,
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template_Pegawai');

    // Reference Sheet: 5 Kolom Master Data
    const refRows = [
      ...masterPositions.map((p) => ({ 'Kategori Master': '3. Jabatan Utama', 'Kode': p.code, 'Nama Nilai Baku': p.name })),
      ...masterPersonnel.map((pr) => ({ 'Kategori Master': '4. Status Personel', 'Kode': pr.code, 'Nama Nilai Baku': pr.name })),
      ...masterEmployment.map((em) => ({ 'Kategori Master': '5. Status Kepegawaian', 'Kode': String(em.code), 'Nama Nilai Baku': em.labelId })),
      ...masterDivisions.flatMap((d) => [
        { 'Kategori Master': '1. Divisi Induk', 'Kode': d.id, 'Nama Nilai Baku': d.name },
        ...d.units.map((u) => ({ 'Kategori Master': `2. Unit Kerja (${d.name})`, 'Kode': u.code, 'Nama Nilai Baku': u.name })),
      ]),
    ];
    const refWorksheet = XLSX.utils.json_to_sheet(refRows);
    XLSX.utils.book_append_sheet(workbook, refWorksheet, 'Referensi_5_Kolom_Master');

    XLSX.writeFile(workbook, 'Template_Import_Pegawai_At_Tibyan.xlsx');
  };

  const handleConfirmImport = () => {
    if (!dryRunResult || !dryRunResult.canImport) return;
    setIsProcessing(true);

    setTimeout(() => {
      setIsProcessing(false);
      onImportSuccess(dryRunResult.validRows, dryRunResult.parsedData);
      onClose();
    }, 600);
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/45 overflow-y-auto animate-fade-in"
      >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-[32px] md:rounded-[28px] bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-float)] md:shadow-[var(--nx-shadow-menu)] p-5 sm:p-6 space-y-5 overflow-hidden">
        <div className="md:hidden w-9 h-1 rounded-full bg-[var(--nx-hairline-strong)] mx-auto -mt-1 shrink-0" />
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--nx-hairline)] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-[14px] bg-[var(--nx-brand-soft)] text-[var(--nx-brand)]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--nx-text)]">
                Import Massal & Migrasi Data Pegawai
              </h2>
              <p className="text-[11px] text-[var(--nx-text-2)]">
                Dukungan file XLSX / CSV dengan pemeriksaan kelayakan data & deduplikasi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-text-2)] hover:text-[var(--nx-text)] transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action: Download template */}
        <div className="flex items-center justify-between p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-xs gap-2 flex-wrap">
          <span className="text-[var(--nx-text-2)]">
            Gunakan format kolom resmi agar data terpetakan sempurna.
          </span>
          <button
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 text-[var(--nx-brand)] font-semibold hover:underline cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Template XLSX</span>
          </button>
        </div>

        {/* Upload Zone */}
        <div className="bg-[var(--nx-field)] rounded-[20px] p-6 text-center space-y-3 border-2 border-dashed border-[var(--nx-hairline-strong)] hover:border-[var(--nx-brand)] transition-colors">
          <input
            type="file"
            id="file-upload"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <label htmlFor="file-upload" className="cursor-pointer space-y-2 block">
            <div className="w-12 h-12 rounded-[16px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-brand)] flex items-center justify-center mx-auto">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-[var(--nx-brand)]">Klik untuk memilih file</span>
              <span className="text-xs text-[var(--nx-text-2)]"> atau tarik file ke sini</span>
            </div>
            <p className="text-[10px] text-[var(--nx-text-3)]">Mendukung format .XLSX dan .CSV</p>
          </label>
          {fileName && (
            <div className="text-xs font-semibold text-[var(--nx-text)]">
              File Terpilih: <span className="text-[var(--nx-brand)]">{fileName}</span>
            </div>
          )}
        </div>

        {/* Dry-Run Result Summary */}
        {dryRunResult && (
          <div className="space-y-3 flex-1 overflow-y-auto">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-[14px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]">
                <span className="text-[10px] text-[var(--nx-text-2)]">Total Baris</span>
                <div className="text-base font-semibold text-[var(--nx-text)] nx-tabular">
                  {dryRunResult.totalRows}
                </div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] text-[var(--nx-success)]">
                <span className="text-[10px]">Baris Valid</span>
                <div className="text-base font-semibold nx-tabular">{dryRunResult.validRows}</div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-[var(--nx-danger-bg)] border border-[var(--nx-hairline)] text-[var(--nx-danger)]">
                <span className="text-[10px]">Error Blocking</span>
                <div className="text-base font-semibold nx-tabular">{dryRunResult.errorRows}</div>
              </div>
              <div className="p-2.5 rounded-[14px] bg-[var(--nx-warning-bg)] border border-[var(--nx-hairline)] text-[var(--nx-warning)]">
                <span className="text-[10px]">Peringatan</span>
                <div className="text-base font-semibold nx-tabular">{dryRunResult.warningRows}</div>
              </div>
            </div>

            {/* Validation Issues Table */}
            {dryRunResult.issues.length > 0 ? (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-[var(--nx-text)]">
                  Laporan Hasil Pemeriksaan Awal Data:
                </h4>
                <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                  {dryRunResult.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-[12px] flex items-start gap-2 text-[11px] border border-[var(--nx-hairline)] ${
                        issue.type === 'error'
                          ? 'bg-[var(--nx-danger-bg)] text-[var(--nx-danger)]'
                          : 'bg-[var(--nx-warning-bg)] text-[var(--nx-warning)]'
                      }`}
                    >
                      {issue.type === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span>
                        <strong>Baris {issue.row} ({issue.field}):</strong> {issue.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-[16px] bg-[var(--nx-success-bg)] border border-[var(--nx-hairline)] text-[var(--nx-success)] flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Seluruh data valid dan siap untuk diimpor ke sistem.</span>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3.5 border-t border-[var(--nx-hairline)]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-[var(--nx-surface-pressed)] text-[var(--nx-text)] border border-[var(--nx-hairline)] text-xs font-semibold hover:bg-[var(--nx-field)] transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={handleConfirmImport}
            disabled={!dryRunResult?.canImport || isProcessing}
            className="px-5 py-2 rounded-full bg-[var(--nx-ink)] text-[var(--nx-on-ink)] text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
          >
            {isProcessing ? 'Mengimpor...' : 'Eksekusi Import Data'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
