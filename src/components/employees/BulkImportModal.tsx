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
import type { ImportDryRunResult } from '../../types/employee';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (count: number) => void;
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
      alert('Gagal membaca file: ' + (err instanceof Error ? err.message : 'Format tidak didukung.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadSample = () => {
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
        'Divisi': 'Akademik',
        'Unit': 'Kurikulum & Pengajaran',
        'Jabatan': 'Guru Diniyah / Ustadz',
        'Tanggal Masuk': '2026-01-01',
        'ID Fingerprint': '101',
        'Status': 'Tetap',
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
        'Divisi': 'Pendidikan & Kepengasuhan',
        'Unit': 'Asrama & Musyrif',
        'Jabatan': 'Musyrif / Pembina Asrama',
        'Tanggal Masuk': '2026-02-01',
        'ID Fingerprint': '102',
        'Status': 'Kontrak',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template_Pegawai');
    XLSX.writeFile(workbook, 'Template_Import_Pegawai_At_Tibyan.xlsx');
  };

  const handleConfirmImport = () => {
    if (!dryRunResult || !dryRunResult.canImport) return;
    setIsProcessing(true);

    setTimeout(() => {
      setIsProcessing(false);
      onImportSuccess(dryRunResult.validRows);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="neu-surface max-w-2xl w-full p-6 space-y-5 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200/70 dark:border-surface-darkElevated pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-appText dark:text-appText-dark">
                Import Massal & Migrasi Data Pegawai
              </h2>
              <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                Dukungan file XLSX / CSV dengan validasi dry-run & deduplikasi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-appText-muted hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action: Download template */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-black/5 dark:bg-white/5 text-xs">
          <span className="text-appText-muted dark:text-appText-darkMuted">
            Gunakan format kolom resmi agar data terpetakan sempurna.
          </span>
          <button
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 text-primary font-semibold hover:underline"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Template XLSX</span>
          </button>
        </div>

        {/* Upload Zone */}
        <div className="border-2 border-dashed border-gray-200 dark:border-surface-darkElevated rounded-2xl p-6 text-center space-y-3 hover:border-primary/50 transition-colors">
          <input
            type="file"
            id="file-upload"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <label htmlFor="file-upload" className="cursor-pointer space-y-2 block">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-primary">Klik untuk memilih file</span>
              <span className="text-xs text-appText-muted"> atau tarik file ke sini</span>
            </div>
            <p className="text-[10px] text-appText-muted">Mendukung format .XLSX dan .CSV</p>
          </label>
          {fileName && (
            <div className="text-xs font-semibold text-appText dark:text-appText-dark">
              File Terpilih: <span className="text-primary">{fileName}</span>
            </div>
          )}
        </div>

        {/* Dry-Run Result Summary */}
        {dryRunResult && (
          <div className="space-y-3 flex-1 overflow-y-auto">
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-black/5 dark:bg-white/5">
                <span className="text-[10px] text-appText-muted">Total Baris</span>
                <div className="text-base font-bold text-appText dark:text-appText-dark">
                  {dryRunResult.totalRows}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-feedback-success/10 text-feedback-success">
                <span className="text-[10px]">Baris Valid</span>
                <div className="text-base font-bold">{dryRunResult.validRows}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-feedback-danger/10 text-feedback-danger">
                <span className="text-[10px]">Error Blocking</span>
                <div className="text-base font-bold">{dryRunResult.errorRows}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-feedback-warning/10 text-feedback-warning">
                <span className="text-[10px]">Peringatan</span>
                <div className="text-base font-bold">{dryRunResult.warningRows}</div>
              </div>
            </div>

            {/* Validation Issues Table */}
            {dryRunResult.issues.length > 0 ? (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-appText dark:text-appText-dark">
                  Laporan Hasil Validasi Dry-Run:
                </h4>
                <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
                  {dryRunResult.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className={`p-2 rounded-lg flex items-start gap-2 text-[11px] ${
                        issue.type === 'error'
                          ? 'bg-feedback-danger/10 text-feedback-danger'
                          : 'bg-feedback-warning/10 text-feedback-warning'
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
              <div className="p-3 rounded-xl bg-feedback-success/10 text-feedback-success flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Seluruh data valid dan siap untuk diimpor ke sistem.</span>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-gray-200/70 dark:border-surface-darkElevated">
          <button onClick={onClose} className="btn-secondary text-xs">
            Batal
          </button>
          <button
            onClick={handleConfirmImport}
            disabled={!dryRunResult?.canImport || isProcessing}
            className="btn-primary text-xs"
          >
            {isProcessing ? 'Mengimpor...' : 'Eksekusi Import Data'}
          </button>
        </div>
      </div>
    </div>
  );
}
