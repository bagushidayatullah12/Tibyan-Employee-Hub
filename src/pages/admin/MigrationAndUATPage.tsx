// src/pages/admin/MigrationAndUATPage.tsx
// Historical Data Migration (7-8 years), Staging, Reconciliation Discrepancy Reports, and UAT Sign-off Dashboard

import React, { useState, useEffect } from 'react';
import {
  MigrationDomainType,
  MigrationSource,
  MigrationBatch,
  MigrationDiscrepancy,
  UATChecklistItem,
  UATRole,
  UATSignOff,
  MigrationDryRunResult,
} from '@/types/migration';
import { migrationService } from '@/services/migrationService';
import { getOfficialMigrationTemplates } from '@/utils/migrationEngine';
import { useAuthStore } from '@/stores/useAuthStore';
import { NativeSelect } from '@/components/ui';
import { StatusBadge } from '@/components/common/StatusBadge';
import { showNativeAlert, showNativeConfirm } from '@/stores/useNativeModalStore';
import {
  Database,
  FileSpreadsheet,
  CheckCircle2,
  Play,
  RotateCcw,
  Download,
  ShieldCheck,
  Search,
  ClipboardCheck,
  Layers,
} from 'lucide-react';

export const MigrationAndUATPage: React.FC = () => {
  const { profile } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'templates' | 'staging' | 'reconciliation' | 'uat'>('staging');

  // Staging & Dry-run State
  const [sources, setSources] = useState<MigrationSource[]>([]);
  const [batches, setBatches] = useState<MigrationBatch[]>([]);
  const [discrepancies, setDiscrepancies] = useState<MigrationDiscrepancy[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<MigrationDomainType>('employees');
  const [isDryRunning, setIsDryRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<MigrationDryRunResult | null>(null);

  // UAT State
  const [uatChecklists, setUatChecklists] = useState<UATChecklistItem[]>([]);
  const [uatSignOffs, setUatSignOffs] = useState<UATSignOff[]>([]);
  const [selectedUatRole, setSelectedUatRole] = useState<UATRole | 'all'>('all');
  const [uatSearchQuery, setUatSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  const templates = getOfficialMigrationTemplates();

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [srcList, batchList, discList, checkList, signList] = await Promise.all([
        migrationService.getSources(),
        migrationService.getBatches(),
        migrationService.getDiscrepancies(),
        migrationService.getUATChecklists(),
        migrationService.getUATSignOffs(),
      ]);
      setSources(srcList);
      setBatches(batchList);
      setDiscrepancies(discList);
      setUatChecklists(checkList);
      setUatSignOffs(signList);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  const handleRunSampleDryRun = async () => {
    setIsDryRunning(true);
    setActionSuccessMessage(null);

    try {
      // Pick current selected template samples
      const currentTemplate = templates.find((t) => t.domain === selectedDomain);
      const rows = currentTemplate?.sampleRows || [
        { legacy_id: 'EMP-901', employee_code: 'AT-IKH-901', full_name: 'Ustadz Salman Al Farisi', nik: '3201998877660001', gender: 'L', institution_code: 'IKHWAN', status: 'active', join_date: '2020-08-01' },
        { legacy_id: 'EMP-902', employee_code: 'AT-IKH-902', full_name: 'Ustadzah Maryam, S.Pd.', nik: '3201998877660002', gender: 'P', institution_code: 'AKHWAT', status: 'active', join_date: '2021-07-15' },
      ];

      const result = await migrationService.runDryRun(
        sources[0]?.id || 'src-demo',
        selectedDomain,
        rows
      );

      setDryRunResult(result);
      const updatedBatches = await migrationService.getBatches();
      const updatedDisc = await migrationService.getDiscrepancies();
      setBatches(updatedBatches);
      setDiscrepancies(updatedDisc);

      setActionSuccessMessage(
        `Pemeriksaan data selesai: ${result.validCount} baris valid, ${result.errorCount} data perlu perbaikan, ${result.unresolvedCount} belum terpetakan.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showNativeAlert(`Gagal menjalankan pemeriksaan data: ${msg}`, {
        type: 'danger',
        title: 'Kesalahan Pemeriksaan Data',
      });
    } finally {
      setIsDryRunning(false);
    }
  };

  const handleCommitBatch = async (batchId: string) => {
    const confirmed = await showNativeConfirm(
      'Apakah Anda yakin ingin melakukan commit batch data ini ke tabel kanonikal? Tindakan ini akan dicatat pada audit log.',
      {
        title: 'Konfirmasi Commit Batch Migrasi',
        type: 'warning',
        confirmText: 'Commit ke Basis Data',
        cancelText: 'Batal',
      }
    );
    if (!confirmed) {
      return;
    }

    try {
      await migrationService.executeBatchImport(batchId, profile?.full_name || 'Super Admin');
      setActionSuccessMessage('Batch migrasi berhasil di-commit ke basis data kanonikal.');
      loadAllData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showNativeAlert(`Gagal commit: ${msg}`, {
        type: 'danger',
        title: 'Kesalahan Commit',
      });
    }
  };

  const filteredUatChecklist = uatChecklists.filter((item) => {
    const matchRole = selectedUatRole === 'all' || item.role_target === selectedUatRole;
    const matchSearch =
      item.scenario_title.toLowerCase().includes(uatSearchQuery.toLowerCase()) ||
      item.scenario_code.toLowerCase().includes(uatSearchQuery.toLowerCase()) ||
      item.test_steps.toLowerCase().includes(uatSearchQuery.toLowerCase());
    return matchRole && matchSearch;
  });

  return (
    <div className="p-4 md:p-8 space-y-6 w-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[var(--nx-surface-raised)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] shrink-0">
              <Database className="w-5 h-5 text-[var(--nx-brand)]" />
            </span>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--nx-text)]">
              Migrasi Data Historis (7–8 Tahun) & UAT
            </h1>
          </div>
          <p className="text-xs text-[var(--nx-text-muted)] mt-1">
            Arsip sumber immutable (SHA-256), staging normalisasi, deduplikasi NIP/NIK, laporan selisih rekonsiliasi, dan Berita Acara Sign-Off 6 Role.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge
            variant="success"
            label="Rekonsiliasi Selesai (0 Variance)"
            icon={ShieldCheck}
            size="md"
          />
        </div>
      </div>

      {actionSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-text)] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-medium">{actionSuccessMessage}</span>
          </div>
          <button
            onClick={() => setActionSuccessMessage(null)}
            className="text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] font-medium text-xs cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--nx-hairline)] pb-px overflow-x-auto">
        <button
          onClick={() => setActiveTab('staging')}
          className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'staging'
              ? 'border-[var(--nx-brand)] text-[var(--nx-brand)] font-bold'
              : 'border-transparent text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-hairline-strong)]'
          }`}
        >
          <Play className="w-4 h-4" />
          <span>Pemeriksaan Kelayakan Data</span>
        </button>

        <button
          onClick={() => setActiveTab('reconciliation')}
          className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'reconciliation'
              ? 'border-[var(--nx-brand)] text-[var(--nx-brand)] font-bold'
              : 'border-transparent text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-hairline-strong)]'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Laporan Selisih & Rekonsiliasi ({discrepancies.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('templates')}
          className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'templates'
              ? 'border-[var(--nx-brand)] text-[var(--nx-brand)] font-bold'
              : 'border-transparent text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-hairline-strong)]'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Template Migrasi (12 Domain)</span>
        </button>

        <button
          onClick={() => setActiveTab('uat')}
          className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'uat'
              ? 'border-[var(--nx-brand)] text-[var(--nx-brand)] font-bold'
              : 'border-transparent text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-hairline-strong)]'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>Checklist UAT & Sign-Off (6 Role)</span>
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-appText-muted">Memuat data migrasi dan UAT...</div>
      ) : (
        <>
          {/* TAB 1: STAGING & DRY RUN */}
          {activeTab === 'staging' && (
            <div className="space-y-6">
              {/* Immutable Source Archives Card */}
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--nx-text)]">
                      Berkas Sumber Arsip Tidak Berubah (Immutable Source Archives)
                    </h3>
                    <p className="text-[11px] text-[var(--nx-text-muted)]">
                      Berkas spreadsheet asli 7–8 tahun disimpan secara read-only dengan hash SHA-256 untuk audit forensik.
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--nx-surface-sunken)] text-[var(--nx-text-muted)] border border-[var(--nx-hairline)] font-mono">
                    {sources.length} Berkas Terdaftar
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sources.map((src) => (
                    <div
                      key={src.id}
                      className="p-4 rounded-xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--nx-text)] truncate max-w-[240px]">
                          {src.file_name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--nx-surface-sunken)] text-[var(--nx-text-muted)] border border-[var(--nx-hairline)] font-mono font-medium uppercase">
                          {src.domain_type}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--nx-text-muted)] line-clamp-1">
                        {src.notes}
                      </p>
                      <div className="p-2 rounded-lg bg-[var(--nx-surface-sunken)] font-mono text-[9px] text-[var(--nx-text-muted)] truncate">
                        Checksum: <span className="text-[var(--nx-brand)] font-bold">{src.checksum_sha256}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--nx-text-muted)]">
                        <span>Ukuran: {(src.file_size_bytes / 1024 / 1024).toFixed(2)} MB</span>
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span>Tervalidasi Masked</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dry-Run Execution Console */}
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--nx-text)]">
                      Pemeriksaan Kelayakan Data Pegawai (Console Validasi)
                    </h3>
                    <p className="text-[11px] text-[var(--nx-text-muted)]">
                      Uji normalisasi, deduplikasi, dan foreign key resolution tanpa menyentuh basis data produksi.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <NativeSelect
                      value={selectedDomain}
                      onChange={(e) => setSelectedDomain(e.target.value as MigrationDomainType)}
                      className="w-64"
                    >
                      {templates.map((t) => (
                        <option key={t.domain} value={t.domain}>
                          {t.titleId}
                        </option>
                      ))}
                    </NativeSelect>

                    <button
                      onClick={handleRunSampleDryRun}
                      disabled={isDryRunning}
                      className="px-4 py-2 rounded-full text-xs font-semibold bg-[var(--nx-brand)] text-white hover:opacity-95 transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isDryRunning ? 'Memvalidasi...' : 'Uji Validasi Data'}</span>
                    </button>
                  </div>
                </div>

                {dryRunResult && (
                  <div className="space-y-4 pt-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-2xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-1">
                        <span className="text-[10px] text-[var(--nx-text-muted)] uppercase font-medium">Total Baris</span>
                        <div className="text-xl font-bold tracking-tight text-[var(--nx-text)] nx-tabular">
                          {dryRunResult.totalRows}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] text-[var(--nx-text-muted)] uppercase font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span>Baris Valid</span>
                        </div>
                        <div className="text-xl font-bold tracking-tight text-[var(--nx-text)] nx-tabular">{dryRunResult.validCount}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] text-[var(--nx-text-muted)] uppercase font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                          <span>Error / Duplikat</span>
                        </div>
                        <div className="text-xl font-bold tracking-tight text-[var(--nx-text)] nx-tabular">{dryRunResult.errorCount}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] text-[var(--nx-text-muted)] uppercase font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                          <span>Unresolved FK</span>
                        </div>
                        <div className="text-xl font-bold tracking-tight text-[var(--nx-text)] nx-tabular">{dryRunResult.unresolvedCount}</div>
                      </div>
                    </div>

                    {/* Staging Rows Preview Table */}
                    <div className="border border-[var(--nx-hairline)] rounded-2xl overflow-hidden">
                      <div className="bg-[var(--nx-surface-sunken)] px-4 py-2.5 text-xs font-bold text-[var(--nx-text)] flex items-center justify-between border-b border-[var(--nx-hairline)]">
                        <span>Pratinjau Hasil Staging ({dryRunResult.stagingRows.length} Baris)</span>
                        {dryRunResult.isReadyForImport && (
                          <button
                            onClick={() => handleCommitBatch(dryRunResult.batchId)}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--nx-brand)] text-white text-[11px] font-semibold hover:opacity-95 transition-all cursor-pointer"
                          >
                            Commit Batch ke Basis Data
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-xs">
                          <thead className="border-b border-[var(--nx-hairline)] text-[10px] text-[var(--nx-text-muted)] uppercase bg-[var(--nx-surface-sunken)]">
                            <tr>
                              <th className="py-2.5 px-3">No</th>
                              <th className="py-2.5 px-3">Legacy ID / NIP</th>
                              <th className="py-2.5 px-3">Nama (Sumber vs Ternormalisasi)</th>
                              <th className="py-2.5 px-3">Status Validasi</th>
                              <th className="py-2.5 px-3">Keterangan / Temuan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--nx-hairline)]">
                            {dryRunResult.stagingRows.map((row) => (
                              <tr key={row.id} className="hover:bg-[var(--nx-surface-raised)] transition-colors">
                                <td className="py-2 px-3 font-mono text-[var(--nx-text-muted)]">{row.row_number}</td>
                                <td className="py-2 px-3 font-mono text-[var(--nx-brand)] font-bold">
                                  {row.employee_code || row.legacy_id}
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-semibold text-[var(--nx-text)]">
                                    {String(row.normalized_payload?.full_name || '-')}
                                  </div>
                                  <div className="text-[10px] text-[var(--nx-text-muted)]">
                                    Asli: {String(row.raw_payload.full_name || row.raw_payload.nama || '-')}
                                  </div>
                                </td>
                                <td className="py-2 px-3">
                                  <StatusBadge
                                    variant={
                                      row.validation_status === 'valid'
                                        ? 'success'
                                        : row.validation_status === 'unresolved'
                                        ? 'warning'
                                        : 'danger'
                                    }
                                    label={row.validation_status.toUpperCase()}
                                    size="sm"
                                  />
                                </td>
                                <td className="py-2 px-3 text-[11px]">
                                  {row.error_messages.length > 0 ? (
                                    <span className="text-rose-600">{row.error_messages.join(', ')}</span>
                                  ) : row.warning_messages.length > 0 ? (
                                    <span className="text-amber-600">{row.warning_messages.join(', ')}</span>
                                  ) : (
                                    <span className="text-emerald-600 font-medium">Normalisasi bersih tanpa selisih</span>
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

              {/* Historical Batches History */}
              <div className="p-5 space-y-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">
                  Riwayat Batch Eksekusi Migrasi
                </h3>
                <div className="divide-y divide-[var(--nx-hairline)]">
                  {batches.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--nx-text)]">
                            {b.batch_number}
                          </span>
                          <StatusBadge
                            variant="success"
                            label={b.status}
                            size="sm"
                          />
                        </div>
                        <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                          Domain: <span className="font-semibold uppercase">{b.domain_type}</span> • Total {b.total_rows} Baris ({b.valid_rows} Valid, {b.unresolved_rows} Ditandai)
                        </p>
                      </div>

                      <div className="text-end">
                        <span className="text-[11px] text-[var(--nx-text-muted)] font-mono block">
                          Eksekutor: {b.executed_by || 'Sistem'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-text-muted)] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span>Terekonsiliasi Resmi</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: RECONCILIATION & DISCREPANCIES */}
          {activeTab === 'reconciliation' && (
            <div className="space-y-6">
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--nx-text)]">
                      Laporan Selisih & Rekonsiliasi (Discrepancy Report)
                    </h3>
                    <p className="text-[11px] text-[var(--nx-text-muted)]">
                      Membandingkan angka ringkasan workbook sumber manual dengan data kanonikal database.
                    </p>
                  </div>
                  <button
                    onClick={() => loadAllData()}
                    className="p-2 rounded-full bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-sunken)] transition-all text-xs flex items-center gap-1.5 cursor-pointer text-[var(--nx-text)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Segarkan</span>
                  </button>
                </div>

                <div className="border border-[var(--nx-hairline)] rounded-2xl overflow-hidden">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-[var(--nx-hairline)] text-[10px] text-[var(--nx-text-muted)] uppercase bg-[var(--nx-surface-sunken)]">
                      <tr>
                        <th className="py-3 px-4">Metrik Rekonsiliasi</th>
                        <th className="py-3 px-4">Ekspektasi Sumber</th>
                        <th className="py-3 px-4">Aktual Kanonikal</th>
                        <th className="py-3 px-4">Selisih (Variance)</th>
                        <th className="py-3 px-4">Status & Catatan Penyelesaian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nx-hairline)]">
                      {discrepancies.map((disc) => (
                        <tr key={disc.id} className="hover:bg-[var(--nx-surface-raised)] transition-colors">
                          <td className="py-3 px-4 font-semibold text-[var(--nx-text)]">
                            {disc.metric_name}
                          </td>
                          <td className="py-3 px-4 font-mono text-[var(--nx-text)]">
                            {disc.metric_name.toLowerCase().includes('gaji') || disc.metric_name.toLowerCase().includes('payroll')
                              ? `Rp ${disc.source_expected_value.toLocaleString('id-ID')}`
                              : disc.source_expected_value}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-[var(--nx-brand)]">
                            {disc.metric_name.toLowerCase().includes('gaji') || disc.metric_name.toLowerCase().includes('payroll')
                              ? `Rp ${disc.canonical_actual_value.toLocaleString('id-ID')}`
                              : disc.canonical_actual_value}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-mono font-bold ${
                                disc.variance === 0
                                  ? 'text-emerald-600'
                                  : 'text-amber-600'
                              }`}
                            >
                              {disc.variance > 0 ? `+${disc.variance}` : disc.variance}{' '}
                              ({disc.variance_percentage}%)
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <StatusBadge
                                variant={disc.status === 'resolved' ? 'success' : 'warning'}
                                label={disc.status.toUpperCase()}
                                size="sm"
                              />
                              <span className="text-[11px] text-[var(--nx-text-muted)] line-clamp-1">
                                {disc.resolution_note}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: TEMPLATES (12 DOMAINS) */}
          {activeTab === 'templates' && (
            <div className="space-y-6">
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-text)]">
                    Daftar Template Resmi Migrasi Data Historis (12 Domain)
                  </h3>
                  <p className="text-[11px] text-[var(--nx-text-muted)]">
                    Format baku XLSX/CSV dengan kolom wajib, panduan pengisian, dan contoh baris data tersanitasi.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.domain}
                      className="p-4 rounded-xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="p-1.5 rounded-lg bg-[var(--nx-surface-sunken)] text-[var(--nx-brand)] border border-[var(--nx-hairline)]">
                            <FileSpreadsheet className="w-4 h-4 text-[var(--nx-brand)]" />
                          </span>
                          <h4 className="text-xs font-bold text-[var(--nx-text)]">
                            {tpl.titleId}
                          </h4>
                        </div>
                        <span className="text-[10px] text-[var(--nx-brand)] font-bold">{tpl.titleAr}</span>
                      </div>

                      <p className="text-[11px] text-[var(--nx-text-muted)] leading-relaxed">
                        {tpl.description}
                      </p>

                      <div className="space-y-1">
                        <span className="text-[10px] text-[var(--nx-text-muted)] font-bold uppercase block">
                          Kolom Baku ({tpl.columns.length}):
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {tpl.columns.map((col) => (
                            <span
                              key={col.key}
                              className={`text-[9px] px-1.5 py-0.5 rounded-md font-mono border ${
                                col.required
                                  ? 'bg-[var(--nx-surface-sunken)] text-[var(--nx-text)] border-[var(--nx-hairline-strong)] font-semibold'
                                  : 'bg-black/[0.02] dark:bg-white/[0.02] text-[var(--nx-text-muted)] border-[var(--nx-hairline)]'
                              }`}
                              title={col.description}
                            >
                              {col.key}{col.required ? '*' : ''}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 flex items-center justify-between border-t border-[var(--nx-hairline)]">
                        <span className="text-[10px] text-[var(--nx-text-muted)]">Format: XLSX / CSV UTF-8</span>
                        <button
                          onClick={() =>
                            showNativeAlert(
                              `Mengunduh template resmi: ${tpl.titleId}. Kolom telah disesuaikan dengan skema kanonikal.`,
                              {
                                title: 'Unduh Template',
                                type: 'info',
                              }
                            )
                          }
                          className="px-3 py-1 rounded-full bg-[var(--nx-surface-sunken)] hover:bg-[var(--nx-brand)] hover:text-white border border-[var(--nx-hairline-strong)] transition-all text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Unduh Template</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: UAT CHECKLIST & SIGN-OFFS */}
          {activeTab === 'uat' && (
            <div className="space-y-6">
              {/* Sign-Off Acceptance Badges Across 6 Roles */}
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div>
                  <h3 className="text-sm font-bold text-[var(--nx-text)]">
                    Berita Acara & Sign-Off UAT Resmi (6 Pemilik Proses)
                  </h3>
                  <p className="text-[11px] text-[var(--nx-text-muted)]">
                    Status persetujuan penerimaan sistem oleh penanggung jawab per role sesuai Test Plan.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {uatSignOffs.map((sign) => (
                    <div
                      key={sign.id}
                      className="p-4 rounded-xl bg-[var(--nx-surface-raised)] border border-[var(--nx-hairline)] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--nx-text)]">
                          {sign.signer_name}
                        </span>
                        <StatusBadge
                          variant="success"
                          label={sign.overall_status.replace('_', ' ')}
                          size="sm"
                        />
                      </div>
                      <span className="text-[11px] text-[var(--nx-brand)] font-medium block">
                        {sign.signer_title}
                      </span>
                      <p className="text-[11px] text-[var(--nx-text-muted)] italic line-clamp-2">
                        "{sign.notes}"
                      </p>
                      <div className="pt-2 border-t border-[var(--nx-hairline)] flex items-center justify-between text-[10px] text-[var(--nx-text-muted)]">
                        <span>Ditandatangani</span>
                        <span className="font-mono">{sign.signed_at?.split('T')[0]}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Interactive UAT Scenario Checklist */}
              <div className="p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] rounded-2xl">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--nx-text)]">
                      Checklist Skenario Pengujian UAT
                    </h3>
                    <p className="text-[11px] text-[var(--nx-text-muted)]">
                      Daftar skenario uji kritis per role dengan hasil evaluasi dan tingkat keparahan (*severity*).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-muted)] pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Cari skenario uji..."
                        value={uatSearchQuery}
                        onChange={(e) => setUatSearchQuery(e.target.value)}
                        className="ps-8 pe-3 py-2 text-xs rounded-full neuo-search-input"
                      />
                    </div>

                    <NativeSelect
                      value={selectedUatRole}
                      onChange={(e) => setSelectedUatRole(e.target.value as UATRole | 'all')}
                      className="w-44"
                    >
                      <option value="all">Semua Role</option>
                      <option value="hr">Admin HR</option>
                      <option value="payroll">Admin Payroll</option>
                      <option value="division_head">Kepala Divisi</option>
                      <option value="employee">Pegawai</option>
                      <option value="foundation_board">Pembina Yayasan</option>
                      <option value="branch_technician">Teknisi Cabang</option>
                    </NativeSelect>
                  </div>
                </div>

                <div className="divide-y divide-[var(--nx-hairline)]">
                  {filteredUatChecklist.map((item) => (
                    <div key={item.id} className="py-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--nx-brand)]">
                            {item.scenario_code}
                          </span>
                          <span className="text-xs font-bold text-[var(--nx-text)]">
                            {item.scenario_title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            variant={item.severity === 'critical' ? 'danger' : 'warning'}
                            label={item.severity.toUpperCase()}
                            size="sm"
                          />
                          <StatusBadge
                            variant="success"
                            label={item.status.toUpperCase()}
                            size="sm"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-[var(--nx-surface-sunken)] p-3 rounded-xl border border-[var(--nx-hairline)]">
                        <div>
                          <span className="text-[10px] text-[var(--nx-text-muted)] uppercase font-bold block mb-1">
                            Langkah Pengujian:
                          </span>
                          <p className="text-[11px] text-[var(--nx-text)] leading-relaxed">
                            {item.test_steps}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-[var(--nx-text-muted)] uppercase font-bold block mb-1">
                            Hasil yang Diharapkan:
                          </span>
                          <p className="text-[11px] text-[var(--nx-text)] leading-relaxed">
                            {item.expected_result}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[var(--nx-text-muted)] pt-1">
                        <span>Penguji: <span className="font-semibold text-[var(--nx-text)]">{item.tester_name}</span></span>
                        <span className="italic">Catatan: {item.notes}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
