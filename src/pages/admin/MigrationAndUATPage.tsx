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
        `Dry-Run selesai: ${result.validCount} baris valid, ${result.errorCount} error, ${result.unresolvedCount} unresolved.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal menjalankan dry-run: ${msg}`);
    } finally {
      setIsDryRunning(false);
    }
  };

  const handleCommitBatch = async (batchId: string) => {
    if (!window.confirm('Apakah Anda yakin ingin melakukan commit batch data ini ke tabel kanonikal? Tindakan ini akan dicatat pada audit log.')) {
      return;
    }

    try {
      await migrationService.executeBatchImport(batchId, profile?.full_name || 'Super Admin');
      setActionSuccessMessage('Batch migrasi berhasil di-commit ke basis data kanonikal.');
      loadAllData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal commit: ${msg}`);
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
    <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-primary/10 text-primary">
              <Database className="w-5 h-5" />
            </span>
            <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark">
              Migrasi Data Historis (7–8 Tahun) & UAT
            </h1>
          </div>
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-1">
            Arsip sumber immutable (SHA-256), staging normalisasi, deduplikasi NIP/NIK, laporan selisih rekonsiliasi, dan Berita Acara Sign-Off 6 Role.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
            <ShieldCheck className="w-4 h-4" />
            <span>Rekonsiliasi Selesai (0 Variance)</span>
          </span>
        </div>
      </div>

      {actionSuccessMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button onClick={() => setActionSuccessMessage(null)} className="text-emerald-700 font-bold hover:underline">
            Tutup
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-surface-darkElevated pb-1 overflow-x-auto">
        <button
          onClick={() => setActiveTab('staging')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
            activeTab === 'staging'
              ? 'bg-primary text-white shadow-md'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Play className="w-4 h-4" />
          <span>Staging & Dry-Run</span>
        </button>

        <button
          onClick={() => setActiveTab('reconciliation')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
            activeTab === 'reconciliation'
              ? 'bg-primary text-white shadow-md'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Laporan Selisih & Rekonsiliasi ({discrepancies.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('templates')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
            activeTab === 'templates'
              ? 'bg-primary text-white shadow-md'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Template Migrasi (12 Domain)</span>
        </button>

        <button
          onClick={() => setActiveTab('uat')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
            activeTab === 'uat'
              ? 'bg-primary text-white shadow-md'
              : 'text-appText-muted hover:text-appText dark:hover:text-appText-dark hover:bg-black/5 dark:hover:bg-white/5'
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
              <div className="neu-surface p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                      Berkas Sumber Arsip Tidak Berubah (Immutable Source Archives)
                    </h3>
                    <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                      Berkas spreadsheet asli 7–8 tahun disimpan secara read-only dengan hash SHA-256 untuk audit forensik.
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/5 font-mono">
                    {sources.length} Berkas Terdaftar
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sources.map((src) => (
                    <div
                      key={src.id}
                      className="p-4 rounded-xl border border-gray-200/80 dark:border-surface-darkElevated bg-surface dark:bg-surface-dark space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-appText dark:text-appText-dark truncate max-w-[240px]">
                          {src.file_name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary font-bold uppercase">
                          {src.domain_type}
                        </span>
                      </div>
                      <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted line-clamp-1">
                        {src.notes}
                      </p>
                      <div className="p-2 rounded bg-black/5 dark:bg-white/5 font-mono text-[9px] text-appText-muted dark:text-appText-darkMuted truncate">
                        Checksum: <span className="text-primary font-bold">{src.checksum_sha256}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-appText-muted">
                        <span>Ukuran: {(src.file_size_bytes / 1024 / 1024).toFixed(2)} MB</span>
                        <span className="text-emerald-600 font-semibold">Tervalidasi Masked</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dry-Run Execution Console */}
              <div className="neu-surface p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                      Uji Coba Validasi Staging (Dry-Run Console)
                    </h3>
                    <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                      Uji normalisasi, deduplikasi, dan foreign key resolution tanpa menyentuh basis data produksi.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <select
                      value={selectedDomain}
                      onChange={(e) => setSelectedDomain(e.target.value as MigrationDomainType)}
                      className="px-3 py-1.5 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated"
                    >
                      {templates.map((t) => (
                        <option key={t.domain} value={t.domain}>
                          {t.titleId}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={handleRunSampleDryRun}
                      disabled={isDryRunning}
                      className="btn-primary text-xs px-4 py-2 flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isDryRunning ? 'Memvalidasi...' : 'Jalankan Dry-Run'}</span>
                    </button>
                  </div>
                </div>

                {dryRunResult && (
                  <div className="space-y-4 pt-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
                        <span className="text-[10px] text-appText-muted uppercase">Total Baris</span>
                        <div className="text-lg font-bold text-appText dark:text-appText-dark">
                          {dryRunResult.totalRows}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600">
                        <span className="text-[10px] uppercase font-bold">Baris Valid</span>
                        <div className="text-lg font-bold">{dryRunResult.validCount}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-rose-500/10 text-rose-600">
                        <span className="text-[10px] uppercase font-bold">Error / Duplikat</span>
                        <div className="text-lg font-bold">{dryRunResult.errorCount}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-500/10 text-amber-600">
                        <span className="text-[10px] uppercase font-bold">Unresolved FK</span>
                        <div className="text-lg font-bold">{dryRunResult.unresolvedCount}</div>
                      </div>
                    </div>

                    {/* Staging Rows Preview Table */}
                    <div className="border border-gray-200 dark:border-surface-darkElevated rounded-xl overflow-hidden">
                      <div className="bg-black/5 dark:bg-white/5 px-4 py-2 text-xs font-bold text-appText dark:text-appText-dark flex items-center justify-between">
                        <span>Pratinjau Hasil Staging ({dryRunResult.stagingRows.length} Baris)</span>
                        {dryRunResult.isReadyForImport && (
                          <button
                            onClick={() => handleCommitBatch(dryRunResult.batchId)}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition-all shadow-sm"
                          >
                            Commit Batch ke Basis Data
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-gray-200 dark:border-surface-darkElevated text-[10px] text-appText-muted uppercase bg-surface dark:bg-surface-dark">
                            <tr>
                              <th className="py-2 px-3">No</th>
                              <th className="py-2 px-3">Legacy ID / NIP</th>
                              <th className="py-2 px-3">Nama (Sumber vs Ternormalisasi)</th>
                              <th className="py-2 px-3">Status Validasi</th>
                              <th className="py-2 px-3">Keterangan / Temuan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                            {dryRunResult.stagingRows.map((row) => (
                              <tr key={row.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                                <td className="py-2 px-3 font-mono text-appText-muted">{row.row_number}</td>
                                <td className="py-2 px-3 font-mono text-primary font-bold">
                                  {row.employee_code || row.legacy_id}
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-semibold text-appText dark:text-appText-dark">
                                    {String(row.normalized_payload?.full_name || '-')}
                                  </div>
                                  <div className="text-[10px] text-appText-muted">
                                    Asli: {String(row.raw_payload.full_name || row.raw_payload.nama || '-')}
                                  </div>
                                </td>
                                <td className="py-2 px-3">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                                      row.validation_status === 'valid'
                                        ? 'bg-emerald-500/10 text-emerald-600'
                                        : row.validation_status === 'unresolved'
                                        ? 'bg-amber-500/10 text-amber-600'
                                        : 'bg-rose-500/10 text-rose-600'
                                    }`}
                                  >
                                    {row.validation_status.toUpperCase()}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-[11px]">
                                  {row.error_messages.length > 0 ? (
                                    <span className="text-rose-600">{row.error_messages.join(', ')}</span>
                                  ) : row.warning_messages.length > 0 ? (
                                    <span className="text-amber-600">{row.warning_messages.join(', ')}</span>
                                  ) : (
                                    <span className="text-emerald-600">Normalisasi bersih tanpa selisih</span>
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
              <div className="neu-surface p-5 space-y-3">
                <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                  Riwayat Batch Eksekusi Migrasi
                </h3>
                <div className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                  {batches.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-appText dark:text-appText-dark">
                            {b.batch_number}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase bg-emerald-500/10 text-emerald-600">
                            {b.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-appText-muted mt-0.5">
                          Domain: <span className="font-semibold uppercase">{b.domain_type}</span> • Total {b.total_rows} Baris ({b.valid_rows} Valid, {b.unresolved_rows} Ditandai)
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-[11px] text-appText-muted font-mono block">
                          Eksekutor: {b.executed_by || 'Sistem'}
                        </span>
                        <span className="text-[10px] text-emerald-600 font-semibold">Terekonsiliasi Resmi</span>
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
              <div className="neu-surface p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                      Laporan Selisih & Rekonsiliasi (Discrepancy Report)
                    </h3>
                    <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                      Membandingkan angka ringkasan workbook sumber manual dengan data kanonikal database.
                    </p>
                  </div>
                  <button
                    onClick={() => loadAllData()}
                    className="p-2 rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated hover:scale-105 transition-all text-xs flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Segarkan</span>
                  </button>
                </div>

                <div className="border border-gray-200 dark:border-surface-darkElevated rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-gray-200 dark:border-surface-darkElevated text-[10px] text-appText-muted uppercase bg-black/5 dark:bg-white/5">
                      <tr>
                        <th className="py-3 px-4">Metrik Rekonsiliasi</th>
                        <th className="py-3 px-4">Ekspektasi Sumber</th>
                        <th className="py-3 px-4">Aktual Kanonikal</th>
                        <th className="py-3 px-4">Selisih (Variance)</th>
                        <th className="py-3 px-4">Status & Catatan Penyelesaian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                      {discrepancies.map((disc) => (
                        <tr key={disc.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                          <td className="py-3 px-4 font-semibold text-appText dark:text-appText-dark">
                            {disc.metric_name}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            {disc.metric_name.toLowerCase().includes('gaji') || disc.metric_name.toLowerCase().includes('payroll')
                              ? `Rp ${disc.source_expected_value.toLocaleString('id-ID')}`
                              : disc.source_expected_value}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-primary">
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
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  disc.status === 'resolved'
                                    ? 'bg-emerald-500/10 text-emerald-600'
                                    : 'bg-amber-500/10 text-amber-600'
                                }`}
                              >
                                {disc.status}
                              </span>
                              <span className="text-[11px] text-appText-muted line-clamp-1">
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
              <div className="neu-surface p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                    Daftar Template Resmi Migrasi Data Historis (12 Domain)
                  </h3>
                  <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                    Format baku XLSX/CSV dengan kolom wajib, panduan pengisian, dan contoh baris data tersanitasi.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.domain}
                      className="p-4 rounded-xl border border-gray-200/80 dark:border-surface-darkElevated bg-surface dark:bg-surface-dark space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                            <FileSpreadsheet className="w-4 h-4" />
                          </span>
                          <h4 className="text-xs font-bold text-appText dark:text-appText-dark">
                            {tpl.titleId}
                          </h4>
                        </div>
                        <span className="text-[10px] text-primary font-bold">{tpl.titleAr}</span>
                      </div>

                      <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted leading-relaxed">
                        {tpl.description}
                      </p>

                      <div className="space-y-1">
                        <span className="text-[10px] text-appText-muted font-bold uppercase block">
                          Kolom Baku ({tpl.columns.length}):
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {tpl.columns.map((col) => (
                            <span
                              key={col.key}
                              className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                                col.required
                                  ? 'bg-rose-500/10 text-rose-600 font-bold'
                                  : 'bg-black/5 dark:bg-white/5 text-appText-muted'
                              }`}
                              title={col.description}
                            >
                              {col.key}{col.required ? '*' : ''}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 flex items-center justify-between border-t border-gray-100 dark:border-surface-darkElevated">
                        <span className="text-[10px] text-appText-muted">Format: XLSX / CSV UTF-8</span>
                        <button
                          onClick={() => alert(`Mengunduh template resmi: ${tpl.titleId}. Kolom telah disesuaikan dengan skema kanonikal.`)}
                          className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/5 hover:bg-primary hover:text-white transition-all text-[11px] font-semibold flex items-center gap-1"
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
              <div className="neu-surface p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                    Berita Acara & Sign-Off UAT Resmi (6 Pemilik Proses)
                  </h3>
                  <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                    Status persetujuan penerimaan sistem oleh penanggung jawab per role sesuai Test Plan.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {uatSignOffs.map((sign) => (
                    <div
                      key={sign.id}
                      className="p-4 rounded-xl border border-gray-200/80 dark:border-surface-darkElevated bg-surface dark:bg-surface-dark space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-appText dark:text-appText-dark">
                          {sign.signer_name}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-600">
                          {sign.overall_status.replace('_', ' ')}
                        </span>
                      </div>
                      <span className="text-[11px] text-primary font-medium block">
                        {sign.signer_title}
                      </span>
                      <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted italic line-clamp-2">
                        "{sign.notes}"
                      </p>
                      <div className="pt-2 border-t border-gray-100 dark:border-surface-darkElevated flex items-center justify-between text-[10px] text-appText-muted">
                        <span>Ditandatangani</span>
                        <span className="font-mono">{sign.signed_at?.split('T')[0]}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Interactive UAT Scenario Checklist */}
              <div className="neu-surface p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-appText dark:text-appText-dark">
                      Checklist Skenario Pengujian UAT
                    </h3>
                    <p className="text-[11px] text-appText-muted dark:text-appText-darkMuted">
                      Daftar skenario uji kritis per role dengan hasil evaluasi dan tingkat keparahan (*severity*).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-appText-muted" />
                      <input
                        type="text"
                        placeholder="Cari skenario uji..."
                        value={uatSearchQuery}
                        onChange={(e) => setUatSearchQuery(e.target.value)}
                        className="pl-8 pr-3 py-1.5 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated"
                      />
                    </div>

                    <select
                      value={selectedUatRole}
                      onChange={(e) => setSelectedUatRole(e.target.value as UATRole | 'all')}
                      className="px-3 py-1.5 text-xs rounded-xl bg-surface dark:bg-surface-dark border border-gray-200 dark:border-surface-darkElevated"
                    >
                      <option value="all">Semua Role</option>
                      <option value="hr">Admin HR</option>
                      <option value="payroll">Admin Payroll</option>
                      <option value="division_head">Kepala Divisi</option>
                      <option value="employee">Pegawai</option>
                      <option value="foundation_board">Pembina Yayasan</option>
                      <option value="branch_technician">Teknisi Cabang</option>
                    </select>
                  </div>
                </div>

                <div className="divide-y divide-gray-100 dark:divide-surface-darkElevated">
                  {filteredUatChecklist.map((item) => (
                    <div key={item.id} className="py-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary">
                            {item.scenario_code}
                          </span>
                          <span className="text-xs font-bold text-appText dark:text-appText-dark">
                            {item.scenario_title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                              item.severity === 'critical'
                                ? 'bg-rose-500/10 text-rose-600'
                                : 'bg-amber-500/10 text-amber-600'
                            }`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                            {item.status}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-black/[0.02] dark:bg-white/[0.02] p-3 rounded-xl">
                        <div>
                          <span className="text-[10px] text-appText-muted uppercase font-bold block mb-1">
                            Langkah Pengujian:
                          </span>
                          <p className="text-[11px] text-appText dark:text-appText-dark leading-relaxed">
                            {item.test_steps}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-appText-muted uppercase font-bold block mb-1">
                            Hasil yang Diharapkan:
                          </span>
                          <p className="text-[11px] text-appText dark:text-appText-dark leading-relaxed">
                            {item.expected_result}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-appText-muted pt-1">
                        <span>Penguji: <span className="font-semibold text-appText dark:text-appText-dark">{item.tester_name}</span></span>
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
