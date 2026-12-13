// src/pages/admin/MigrationAndUATPage.tsx
// Historical Data Migration (7-8 years), Staging, Reconciliation Discrepancy Reports, and UAT Sign-off Dashboard

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
import { useUIStore } from '@/stores/useUIStore';
import { Button, NativeSelect } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { SectionLoadingState } from '@/components/feedback/LoadingSkeleton';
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
  AlertTriangle,
  Archive,
  X,
} from 'lucide-react';

type MigrationTabId = 'staging' | 'reconciliation' | 'templates' | 'uat';

function formatDiscrepancyValue(metricName: string, value: number): string {
  const lower = metricName.toLowerCase();
  if (lower.includes('gaji') || lower.includes('payroll')) {
    return `Rp ${value.toLocaleString('id-ID')}`;
  }
  return value.toLocaleString('id-ID');
}

function formatByteSizeMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.00 MB';
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const MigrationAndUATPage: React.FC = () => {
  const { profile } = useAuthStore();
  const locale = useUIStore((state) => state.locale);
  const isAr = locale === 'ar';

  const [activeTab, setActiveTab] = useState<MigrationTabId>('staging');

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
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);

  const templates = useMemo(() => getOfficialMigrationTemplates(), []);

  const loadAllData = useCallback(async (silent = false) => {
    if (silent && hasLoadedOnceRef.current) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);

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
      hasLoadedOnceRef.current = true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isArabicLocale = useUIStore.getState().locale === 'ar';
      setLoadError(
        msg ||
          (isArabicLocale
            ? 'تعذر تحميل بيانات الترحيل وجودة النظام.'
            : 'Gagal memuat data impor dan kelayakan sistem.')
      );
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  const handleRunSampleDryRun = async () => {
    setIsDryRunning(true);
    setActionSuccessMessage(null);

    try {
      const currentTemplate = templates.find((t) => t.domain === selectedDomain);
      const rows = currentTemplate?.sampleRows || [
        {
          legacy_id: 'EMP-901',
          employee_code: 'AT-IKH-901',
          full_name: 'Ustadz Salman Al Farisi',
          nik: '3201998877660001',
          gender: 'L',
          institution_code: 'IKHWAN',
          status: 'active',
          join_date: '2020-08-01',
        },
        {
          legacy_id: 'EMP-902',
          employee_code: 'AT-IKH-902',
          full_name: 'Ustadzah Maryam, S.Pd.',
          nik: '3201998877660002',
          gender: 'P',
          institution_code: 'AKHWAT',
          status: 'active',
          join_date: '2021-07-15',
        },
      ];

      const result = await migrationService.runDryRun(
        sources[0]?.id || 'src-demo',
        selectedDomain,
        rows
      );

      setDryRunResult(result);
      const [updatedBatches, updatedDisc] = await Promise.all([
        migrationService.getBatches(),
        migrationService.getDiscrepancies(),
      ]);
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
      await loadAllData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showNativeAlert(`Gagal commit: ${msg}`, {
        type: 'danger',
        title: 'Kesalahan Commit',
      });
    }
  };

  const filteredUatChecklist = useMemo(() => {
    const query = uatSearchQuery.trim().toLowerCase();
    return uatChecklists.filter((item) => {
      const matchRole = selectedUatRole === 'all' || item.role_target === selectedUatRole;
      const matchSearch =
        !query ||
        item.scenario_title.toLowerCase().includes(query) ||
        item.scenario_code.toLowerCase().includes(query) ||
        item.test_steps.toLowerCase().includes(query);
      return matchRole && matchSearch;
    });
  }, [uatChecklists, selectedUatRole, uatSearchQuery]);

  const unresolvedDiscrepancyCount = useMemo(
    () => discrepancies.filter((d) => d.status !== 'resolved').length,
    [discrepancies]
  );

  const navTabs: Array<{
    id: MigrationTabId;
    label: string;
    badge?: string | number;
    icon: React.ComponentType<{ className?: string }>;
    testId: string;
  }> = [
    {
      id: 'staging',
      label: 'Pemeriksaan Kelayakan Data',
      icon: Play,
      testId: 'migration-tab-staging',
    },
    {
      id: 'reconciliation',
      label: 'Laporan Selisih & Rekonsiliasi',
      badge: discrepancies.length,
      icon: Layers,
      testId: 'migration-tab-reconciliation',
    },
    {
      id: 'templates',
      label: 'Template Migrasi',
      badge: `${templates.length} Domain`,
      icon: FileSpreadsheet,
      testId: 'migration-tab-templates',
    },
    {
      id: 'uat',
      label: 'Checklist UAT & Sign-Off',
      badge: '6 Role',
      icon: ClipboardCheck,
      testId: 'migration-tab-uat',
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0 animate-fadeIn">
      {/* Header */}
      <PageHeader
        eyebrow={isAr ? 'الترحيل وفحص جودة البيانات' : 'Impor & Kelayakan Data'}
        icon={Database}
        title={
          isAr
            ? 'ترحيل البيانات التاريخية (7–8 سنوات) واختبار القبول'
            : 'Migrasi Data Historis (7–8 Tahun) & UAT'
        }
        description={
          isAr
            ? 'أرشفة المصادر الثابتة (SHA-256)، تطبيع البيانات، مطابقة الهوية، تقارير الفروقات، ومحضر اعتماد الأدوار الستة.'
            : 'Arsip sumber immutable (SHA-256), staging normalisasi, deduplikasi NIP/NIK, laporan selisih rekonsiliasi, dan Berita Acara Sign-Off 6 Role.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="h-9 px-3.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] inline-flex items-center">
              <StatusBadge
                variant={unresolvedDiscrepancyCount === 0 ? 'success' : 'warning'}
                label={
                  unresolvedDiscrepancyCount === 0
                    ? 'Rekonsiliasi Selesai (0 Variance)'
                    : `${unresolvedDiscrepancyCount} Selisih Terbuka`
                }
                icon={ShieldCheck}
                size="sm"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="iconSm"
              onClick={() => void loadAllData(true)}
              disabled={isRefreshing || loading}
              aria-busy={isRefreshing}
              title={isAr ? 'تحديث البيانات' : 'Muat Ulang Data'}
              aria-label={isAr ? 'تحديث البيانات' : 'Muat Ulang Data'}
              className="bg-[var(--nx-surface)] shrink-0"
            >
              <RotateCcw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        }
      />

      {/* Action Feedback Banner */}
      {actionSuccessMessage && (
        <div
          role="status"
          className="p-3.5 sm:px-4 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] text-xs sm:text-[13px] flex items-start sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-medium leading-relaxed">{actionSuccessMessage}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="iconXs"
            onClick={() => setActionSuccessMessage(null)}
            aria-label="Tutup notifikasi"
            className="shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Navigation Tabs — wrapped proportional tray with zero truncation on mobile */}
      <div
        data-testid="migration-tabs"
        role="group"
        aria-label="Navigasi Impor & Kelayakan Data"
        className="p-1.5 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] flex flex-wrap items-center gap-1.5 w-full xl:w-fit max-w-full"
      >
        {navTabs.map((tab) => {
          const TabIcon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={tab.testId}
              aria-pressed={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3 sm:px-3.5 rounded-full text-xs sm:text-[13px] font-semibold transition-[background-color,color,transform] duration-150 inline-flex items-center justify-center gap-1.5 whitespace-nowrap max-w-full cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-focus)] ${
                isActive
                  ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                  : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] leading-none font-semibold nx-tabular shrink-0 ${
                    isActive
                      ? 'bg-black/15 border border-white/30 text-white'
                      : 'bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      {loading ? (
        <SectionLoadingState label="Memuat data migrasi dan UAT..." />
      ) : loadError ? (
        <div className="p-6 sm:p-8 rounded-[20px] bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="nx-card-title text-[var(--nx-ink)]">
              Gagal Memuat Data Impor & Kelayakan
            </h2>
            <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
              {loadError}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAllData(false)}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </Button>
        </div>
      ) : (
        <>
          {/* TAB 1: STAGING & DRY RUN */}
          {activeTab === 'staging' && (
            <div className="space-y-5 sm:space-y-6 min-w-0">
              {/* Card 1: Immutable Source Archives */}
              <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-4 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <h2 className="nx-card-title text-[var(--nx-ink)]">
                      Berkas Sumber Arsip Tidak Berubah (Immutable Source Archives)
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                      Berkas spreadsheet asli 7–8 tahun disimpan secara read-only dengan hash SHA-256 untuk audit forensik.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] sm:text-xs font-semibold text-[var(--nx-ink)] font-mono nx-tabular shrink-0 self-start">
                    {sources.length} Berkas Terdaftar
                  </span>
                </div>

                {sources.length === 0 ? (
                  <div className="p-6 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-center space-y-2">
                    <Archive className="w-7 h-7 text-[var(--nx-ink)] opacity-75 mx-auto" />
                    <h3 className="text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)]">
                      Belum Ada Berkas Arsip Terdaftar
                    </h3>
                    <p className="text-xs text-[var(--nx-ink)] opacity-75 max-w-md mx-auto leading-relaxed">
                      Arsip sumber spreadsheet dengan tanda tangan SHA-256 akan tampil di sini setelah diunggah ke penyimpanan arsip migrasi.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {sources.map((src) => (
                      <article
                        key={src.id}
                        className="p-4 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-2.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <span className="text-xs sm:text-[13px] font-bold text-[var(--nx-ink)] truncate flex-1 min-w-0">
                            {src.file_name}
                          </span>
                          <span className="shrink-0 h-5 px-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] inline-flex items-center text-[10px] text-[var(--nx-ink)] font-mono font-semibold uppercase">
                            {src.domain_type}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--nx-ink)] opacity-80 line-clamp-2 leading-relaxed">
                          {src.notes}
                        </p>
                        <div className="px-2.5 py-2 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)] font-mono text-[11px] text-[var(--nx-ink)] truncate">
                          Checksum:{' '}
                          <span className="font-semibold">{src.checksum_sha256}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nx-ink)] opacity-85 pt-0.5">
                          <span className="nx-tabular">
                            Ukuran: {formatByteSizeMb(src.file_size_bytes)}
                          </span>
                          <StatusBadge
                            variant="success"
                            label={src.is_masked ? 'Tervalidasi Masked' : 'Tervalidasi Penuh'}
                            size="sm"
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Card 2: Dry-Run Execution Console */}
              <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
                <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <h2 className="nx-card-title text-[var(--nx-ink)]">
                      Pemeriksaan Kelayakan Data Pegawai (Console Validasi)
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                      Uji normalisasi, deduplikasi, dan foreign key resolution tanpa menyentuh basis data produksi.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto min-w-0 shrink-0">
                    <div className="w-full sm:w-72 min-w-0">
                      <NativeSelect
                        value={selectedDomain}
                        onChange={(e) => setSelectedDomain(e.target.value as MigrationDomainType)}
                        size="sm"
                        fullWidth
                        aria-label="Pilih Domain Validasi Data"
                      >
                        {templates.map((t) => (
                          <option key={t.domain} value={t.domain}>
                            {t.titleId}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRunSampleDryRun}
                      disabled={isDryRunning}
                      data-testid="btn-run-dry-run"
                      className="bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 text-white w-full sm:w-auto shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>{isDryRunning ? 'Memvalidasi...' : 'Uji Validasi Data'}</span>
                    </Button>
                  </div>
                </div>

                {dryRunResult && (
                  <div className="space-y-4 pt-1 min-w-0">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                        <span className="text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-semibold tracking-wide block">
                          Total Baris
                        </span>
                        <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-ink)] nx-tabular">
                          {dryRunResult.totalRows}
                        </div>
                      </div>
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-semibold tracking-wide">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                          <span>Baris Valid</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-ink)] nx-tabular">
                          {dryRunResult.validCount}
                        </div>
                      </div>
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-semibold tracking-wide">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-ink)] shrink-0" />
                          <span>Error / Duplikat</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-ink)] nx-tabular">
                          {dryRunResult.errorCount}
                        </div>
                      </div>
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-semibold tracking-wide">
                          <span className="w-1.5 h-1.5 rounded-full border border-[var(--nx-ink)] bg-transparent shrink-0" />
                          <span>Unresolved FK</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-ink)] nx-tabular">
                          {dryRunResult.unresolvedCount}
                        </div>
                      </div>
                    </div>

                    {/* Staging Rows Preview (Mobile Cards + Desktop Table) */}
                    <div className="border border-[var(--nx-hairline)] rounded-2xl overflow-hidden bg-[var(--nx-surface)]">
                      <div className="bg-[var(--nx-field)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[var(--nx-hairline)]">
                        <span className="text-xs sm:text-[13px] font-bold text-[var(--nx-ink)]">
                          Pratinjau Hasil Staging ({dryRunResult.stagingRows.length} Baris)
                        </span>
                        {dryRunResult.isReadyForImport && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleCommitBatch(dryRunResult.batchId)}
                            className="bg-[#064e3b] dark:bg-emerald-600 hover:bg-[#043d2e] dark:hover:bg-emerald-500 text-white w-full sm:w-auto shrink-0"
                          >
                            Commit Batch ke Basis Data
                          </Button>
                        )}
                      </div>

                      {/* Mobile Card View */}
                      <div className="md:hidden divide-y divide-[var(--nx-hairline)]">
                        {dryRunResult.stagingRows.map((row) => (
                          <div key={row.id} className="p-3.5 space-y-2 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold text-[var(--nx-ink)] nx-tabular">
                                #{row.row_number} · {row.employee_code || row.legacy_id}
                              </span>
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
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[var(--nx-ink)] truncate">
                                {String(row.normalized_payload?.full_name || '-')}
                              </div>
                              <div className="text-[11px] text-[var(--nx-ink)] opacity-75 truncate">
                                Asli: {String(row.raw_payload.full_name || row.raw_payload.nama || '-')}
                              </div>
                            </div>
                            <p className="text-xs text-[var(--nx-ink)] opacity-85 leading-relaxed">
                              {row.error_messages.length > 0
                                ? row.error_messages.join(', ')
                                : row.warning_messages.length > 0
                                ? row.warning_messages.join(', ')
                                : 'Normalisasi bersih tanpa selisih'}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Desktop Table View */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-start text-xs">
                          <thead className="border-b border-[var(--nx-hairline)] text-[11px] text-[var(--nx-ink)] font-semibold uppercase tracking-wide bg-[var(--nx-field)]">
                            <tr>
                              <th className="py-3 px-4">No</th>
                              <th className="py-3 px-4">Legacy ID / NIP</th>
                              <th className="py-3 px-4">Nama (Sumber vs Ternormalisasi)</th>
                              <th className="py-3 px-4">Status Validasi</th>
                              <th className="py-3 px-4">Keterangan / Temuan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--nx-hairline)]">
                            {dryRunResult.stagingRows.map((row) => (
                              <tr key={row.id} className="hover:bg-[var(--nx-field)] transition-colors">
                                <td className="py-2.5 px-4 font-mono text-[var(--nx-ink)] nx-tabular">
                                  {row.row_number}
                                </td>
                                <td className="py-2.5 px-4 font-mono text-[var(--nx-ink)] font-bold">
                                  {row.employee_code || row.legacy_id}
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="font-semibold text-[var(--nx-ink)]">
                                    {String(row.normalized_payload?.full_name || '-')}
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-ink)] opacity-75">
                                    Asli: {String(row.raw_payload.full_name || row.raw_payload.nama || '-')}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4">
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
                                <td className="py-2.5 px-4 text-xs text-[var(--nx-ink)]">
                                  {row.error_messages.length > 0 ? (
                                    <span className="font-medium">{row.error_messages.join(', ')}</span>
                                  ) : row.warning_messages.length > 0 ? (
                                    <span className="font-medium">{row.warning_messages.join(', ')}</span>
                                  ) : (
                                    <span className="font-medium opacity-85">
                                      Normalisasi bersih tanpa selisih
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
              </section>

              {/* Card 3: Historical Batches History */}
              <section className="p-4 sm:p-5 space-y-3 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                  <h2 className="nx-card-title text-[var(--nx-ink)]">
                    Riwayat Batch Eksekusi Migrasi
                  </h2>
                  <span className="inline-flex items-center h-7 px-3 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] sm:text-xs font-semibold text-[var(--nx-ink)] font-mono nx-tabular self-start sm:self-auto shrink-0">
                    {batches.length} Batch
                  </span>
                </div>

                {batches.length === 0 ? (
                  <div className="p-6 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-center space-y-1.5">
                    <CheckCircle2 className="w-7 h-7 text-[var(--nx-ink)] mx-auto opacity-80" />
                    <h3 className="text-xs sm:text-[13px] font-semibold text-[var(--nx-ink)]">
                      Belum Ada Riwayat Eksekusi Batch
                    </h3>
                    <p className="text-xs text-[var(--nx-ink)] opacity-75">
                      Riwayat batch validasi dan commit migrasi akan tercatat otomatis di sini.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--nx-hairline)]">
                    {batches.map((b) => (
                      <div
                        key={b.id}
                        className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-mono text-xs sm:text-[13px] font-bold text-[var(--nx-ink)] break-all">
                              {b.batch_number}
                            </span>
                            <StatusBadge variant="success" label={b.status} size="sm" />
                          </div>
                          <p className="text-xs text-[var(--nx-ink)] opacity-80 leading-relaxed nx-tabular">
                            Domain:{' '}
                            <span className="font-semibold uppercase text-[var(--nx-ink)]">
                              {b.domain_type}
                            </span>{' '}
                            · Total {b.total_rows} Baris ({b.valid_rows} Valid, {b.unresolved_rows} Ditandai)
                          </p>
                        </div>

                        <div className="flex flex-wrap sm:flex-col sm:items-end justify-between gap-1.5 shrink-0 pt-0.5 sm:pt-0">
                          <span className="text-xs text-[var(--nx-ink)] opacity-85 font-mono">
                            Eksekutor: {b.executed_by || 'Sistem'}
                          </span>
                          <StatusBadge
                            variant="success"
                            label="Terekonsiliasi Resmi"
                            size="sm"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: RECONCILIATION & DISCREPANCIES */}
          {activeTab === 'reconciliation' && (
            <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <h2 className="nx-card-title text-[var(--nx-ink)]">
                    Laporan Selisih & Rekonsiliasi (Discrepancy Report)
                  </h2>
                  <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                    Membandingkan angka ringkasan workbook sumber manual dengan data kanonikal database.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadAllData(true)}
                  disabled={isRefreshing}
                  className="w-full sm:w-auto shrink-0"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>Segarkan</span>
                </Button>
              </div>

              {discrepancies.length === 0 ? (
                <div className="p-8 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
                  <h3 className="nx-card-title text-[var(--nx-ink)]">
                    Tidak Ada Selisih Rekonsiliasi
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 max-w-md mx-auto">
                    Seluruh metrik sumber historis sesuai 100% dengan data kanonikal database.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {discrepancies.map((disc) => (
                      <article
                        key={disc.id}
                        className="p-3.5 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] space-y-3 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[13px] font-semibold text-[var(--nx-ink)] leading-snug">
                            {disc.metric_name}
                          </h3>
                          <StatusBadge
                            variant={disc.status === 'resolved' ? 'success' : 'warning'}
                            label={disc.status.toUpperCase()}
                            size="sm"
                            className="shrink-0"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-hairline)]">
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-semibold text-[var(--nx-ink)] opacity-70 block">
                              Sumber
                            </span>
                            <span className="text-xs font-mono font-medium text-[var(--nx-ink)] nx-tabular break-words">
                              {formatDiscrepancyValue(disc.metric_name, disc.source_expected_value)}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-semibold text-[var(--nx-ink)] opacity-70 block">
                              Aktual
                            </span>
                            <span className="text-xs font-mono font-bold text-[var(--nx-ink)] nx-tabular break-words">
                              {formatDiscrepancyValue(disc.metric_name, disc.canonical_actual_value)}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-semibold text-[var(--nx-ink)] opacity-70 block">
                              Selisih
                            </span>
                            <span className="text-xs font-mono font-bold text-[var(--nx-ink)] nx-tabular break-words">
                              {disc.variance > 0 ? `+${disc.variance}` : disc.variance} (
                              {disc.variance_percentage}%)
                            </span>
                          </div>
                        </div>

                        {disc.resolution_note && (
                          <p className="text-xs text-[var(--nx-ink)] opacity-85 leading-relaxed">
                            {disc.resolution_note}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block border border-[var(--nx-hairline)] rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto w-full">
                      <table className="w-full text-start text-xs">
                        <thead className="border-b border-[var(--nx-hairline)] text-[11px] text-[var(--nx-ink)] font-semibold uppercase tracking-wide bg-[var(--nx-field)]">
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
                            <tr
                              key={disc.id}
                              className="hover:bg-[var(--nx-field)] transition-colors"
                            >
                              <td className="py-3 px-4 font-semibold text-[var(--nx-ink)]">
                                {disc.metric_name}
                              </td>
                              <td className="py-3 px-4 font-mono text-[var(--nx-ink)] nx-tabular whitespace-nowrap">
                                {formatDiscrepancyValue(
                                  disc.metric_name,
                                  disc.source_expected_value
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-[var(--nx-ink)] nx-tabular whitespace-nowrap">
                                {formatDiscrepancyValue(
                                  disc.metric_name,
                                  disc.canonical_actual_value
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="font-mono font-bold text-[var(--nx-ink)] nx-tabular">
                                  {disc.variance > 0 ? `+${disc.variance}` : disc.variance} (
                                  {disc.variance_percentage}%)
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-col xl:flex-row xl:items-center gap-1.5 xl:gap-2.5">
                                  <StatusBadge
                                    variant={disc.status === 'resolved' ? 'success' : 'warning'}
                                    label={disc.status.toUpperCase()}
                                    size="sm"
                                    className="shrink-0"
                                  />
                                  <span className="text-xs text-[var(--nx-ink)] opacity-85 leading-relaxed">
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
                </>
              )}
            </section>
          )}

          {/* TAB 3: TEMPLATES (12 DOMAINS) */}
          {activeTab === 'templates' && (
            <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-4 min-w-0">
                <div className="space-y-1 min-w-0">
                  <h2 className="nx-card-title text-[var(--nx-ink)]">
                    Daftar Template Resmi Migrasi Data Historis (12 Domain)
                  </h2>
                  <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                    Format baku XLSX/CSV dengan kolom wajib, panduan pengisian, dan contoh baris data tersanitasi.
                  </p>
                </div>
                <span className="inline-flex items-center h-7 px-3 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] sm:text-xs font-semibold text-[var(--nx-ink)] font-mono nx-tabular shrink-0 self-start">
                  {templates.length} Domain Baku
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                {templates.map((tpl) => (
                  <article
                    key={tpl.domain}
                    className="p-4 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex flex-col justify-between gap-3.5 min-w-0"
                  >
                    <div className="space-y-3 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 min-w-0">
                        <div className="flex items-start gap-2 min-w-0">
                          <FileSpreadsheet className="w-4 h-4 text-[var(--nx-ink)] shrink-0 mt-0.5" />
                          <h3 className="text-[13px] sm:text-sm font-bold text-[var(--nx-ink)] leading-snug">
                            {tpl.titleId}
                          </h3>
                        </div>
                        <span
                          dir="rtl"
                          className="text-[11px] text-[var(--nx-ink)] opacity-85 font-bold shrink-0 self-start"
                        >
                          {tpl.titleAr}
                        </span>
                      </div>

                      <p className="text-xs text-[var(--nx-ink)] opacity-85 leading-relaxed">
                        {tpl.description}
                      </p>

                      <div className="space-y-1.5">
                        <span className="text-[11px] text-[var(--nx-ink)] opacity-75 font-bold uppercase tracking-wide block nx-tabular">
                          Kolom Baku ({tpl.columns.length}):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {tpl.columns.map((col) => (
                            <span
                              key={col.key}
                              className={`text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md font-mono border bg-[var(--nx-surface)] text-[var(--nx-ink)] ${
                                col.required
                                  ? 'border-[var(--nx-hairline-strong)] font-semibold'
                                  : 'border-[var(--nx-hairline)] opacity-85'
                              }`}
                              title={col.description}
                            >
                              {col.key}
                              {col.required ? '*' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--nx-hairline)]">
                      <span className="text-[11px] text-[var(--nx-ink)] opacity-75 font-medium">
                        Format: XLSX / CSV UTF-8
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          showNativeAlert(
                            `Mengunduh template resmi: ${tpl.titleId}. Kolom telah disesuaikan dengan skema kanonikal.`,
                            {
                              title: 'Unduh Template',
                              type: 'info',
                            }
                          )
                        }
                        className="bg-[var(--nx-surface)] shrink-0"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Unduh Template</span>
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* TAB 4: UAT CHECKLIST & SIGN-OFFS */}
          {activeTab === 'uat' && (
            <div className="space-y-5 sm:space-y-6 min-w-0">
              {/* Sign-Off Acceptance Badges Across 6 Roles */}
              <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-4 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <h2 className="nx-card-title text-[var(--nx-ink)]">
                      Berita Acara & Sign-Off UAT Resmi (6 Pemilik Proses)
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                      Status persetujuan penerimaan sistem oleh penanggung jawab per role sesuai Test Plan.
                    </p>
                  </div>
                  <span className="inline-flex items-center h-7 px-3 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-[11px] sm:text-xs font-semibold text-[var(--nx-ink)] font-mono nx-tabular shrink-0 self-start">
                    {uatSignOffs.length} Role Disahkan
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {uatSignOffs.map((sign) => (
                    <article
                      key={sign.id}
                      className="p-4 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] flex flex-col justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <span className="text-[13px] font-bold text-[var(--nx-ink)] leading-snug">
                            {sign.signer_name}
                          </span>
                          <StatusBadge
                            variant="success"
                            label={sign.overall_status.replace(/_/g, ' ')}
                            size="sm"
                            className="shrink-0"
                          />
                        </div>
                        <span className="text-xs text-[var(--nx-ink)] opacity-85 font-medium block">
                          {sign.signer_title}
                        </span>
                        {sign.notes && (
                          <p className="text-xs text-[var(--nx-ink)] opacity-80 italic line-clamp-3 leading-relaxed">
                            "{sign.notes}"
                          </p>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-[var(--nx-hairline)] flex items-center justify-between text-[11px] text-[var(--nx-ink)] opacity-80">
                        <span>Ditandatangani</span>
                        <span className="font-mono nx-tabular">
                          {sign.signed_at?.split('T')[0] || '-'}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* Interactive UAT Scenario Checklist */}
              <section className="p-4 sm:p-5 space-y-4 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] rounded-[20px] min-w-0">
                <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <h2 className="nx-card-title text-[var(--nx-ink)]">
                      Checklist Skenario Pengujian UAT
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 leading-relaxed">
                      Daftar skenario uji kritis per role dengan hasil evaluasi dan tingkat keparahan (severity).
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full xl:w-auto min-w-0 shrink-0">
                    <div className="relative w-full sm:w-64 min-w-0">
                      <Search className="w-3.5 h-3.5 absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Cari skenario uji..."
                        value={uatSearchQuery}
                        onChange={(e) => setUatSearchQuery(e.target.value)}
                        className="w-full h-9 ps-9 pe-3.5 text-xs sm:text-[13px] rounded-full neuo-search-input text-[var(--nx-ink)]"
                      />
                    </div>

                    <div className="w-full sm:w-48 min-w-0">
                      <NativeSelect
                        value={selectedUatRole}
                        onChange={(e) => setSelectedUatRole(e.target.value as UATRole | 'all')}
                        size="sm"
                        fullWidth
                        aria-label="Filter Role UAT"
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
                </div>

                {filteredUatChecklist.length === 0 ? (
                  <div className="p-8 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)] text-center space-y-2.5">
                    <CheckCircle2 className="w-8 h-8 text-[var(--nx-ink)] mx-auto" />
                    <h3 className="nx-card-title text-[var(--nx-ink)]">
                      Skenario Uji Tidak Ditemukan
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[var(--nx-ink)] opacity-80 max-w-md mx-auto">
                      Tidak ada skenario pengujian UAT yang cocok dengan kata kunci atau filter role saat ini.
                    </p>
                    {(uatSearchQuery || selectedUatRole !== 'all') && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setUatSearchQuery('');
                          setSelectedUatRole('all');
                        }}
                      >
                        Reset Filter
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--nx-hairline)]">
                    {filteredUatChecklist.map((item) => (
                      <div key={item.id} className="py-4 first:pt-1 last:pb-1 space-y-3 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="h-6 px-2.5 rounded-full bg-[var(--nx-field)] border border-[var(--nx-hairline)] inline-flex items-center font-mono text-[11px] font-bold text-[var(--nx-ink)] shrink-0">
                              {item.scenario_code}
                            </span>
                            <span className="text-[13px] sm:text-sm font-bold text-[var(--nx-ink)] leading-snug">
                              {item.scenario_title}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-[var(--nx-field)] p-3.5 rounded-[16px] border border-[var(--nx-hairline)]">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-bold block tracking-wide">
                              Langkah Pengujian:
                            </span>
                            <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                              {item.test_steps}
                            </p>
                          </div>
                          <div className="space-y-1 min-w-0">
                            <span className="text-[11px] text-[var(--nx-ink)] opacity-75 uppercase font-bold block tracking-wide">
                              Hasil yang Diharapkan:
                            </span>
                            <p className="text-xs text-[var(--nx-ink)] leading-relaxed">
                              {item.expected_result}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-[var(--nx-ink)] opacity-85">
                          <span>
                            Penguji:{' '}
                            <span className="font-semibold text-[var(--nx-ink)]">
                              {item.tester_name}
                            </span>
                          </span>
                          <span className="italic">Catatan: {item.notes}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
};
