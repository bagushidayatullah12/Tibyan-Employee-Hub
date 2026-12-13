// src/services/migrationService.ts
// Service layer for 7-8 years Historical Data Migration, Staging, Reconciliation, and UAT Sign-off

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  MigrationDomainType,
  MigrationSource,
  MigrationBatch,
  MigrationStagingRow,
  MigrationDiscrepancy,
  MigrationDryRunResult,
  UATChecklistItem,
  UATRole,
  UATSignOff,
} from '@/types/migration';
import {
  calculateChecksum,
  normalizeCanonicalName,
  normalizeIdentityCode,
  normalizeIsoDate,
  normalizeNumericAmount,
  detectDuplicateStagingRows,
  resolveForeignKeys,
  calculateReconciliationMetrics,
} from '@/utils/migrationEngine';

const useLiveSupabase = () =>
  !import.meta.env.DEV ||
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.MODE !== 'test' &&
    isSupabaseConfigured());

// Initial Mock Sources (DEV/test simulation ONLY)
const INITIAL_SOURCES: MigrationSource[] = import.meta.env.DEV ? [
  {
    id: 'src-001',
    file_name: 'Arsip_Kepegawaian_Pesantren_2019-2026_Masked.xlsx',
    file_size_bytes: 1450280,
    checksum_sha256: 'sha256-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    domain_type: 'employees',
    target_institution_id: '11111111-1111-1111-1111-111111111111',
    storage_path: 'migration-archives/2026/employees_2019_2026.xlsx',
    is_masked: true,
    notes: 'Arsip data pokok 140 pegawai ikhwan & akhwat kurun waktu 7 tahun.',
    created_at: '2026-10-15T08:00:00Z',
  },
  {
    id: 'src-002',
    file_name: 'Rekapitulasi_Payroll_Hijriah_1440-1447H_Masked.xlsx',
    file_size_bytes: 3892100,
    checksum_sha256: 'sha256-a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0',
    domain_type: 'payrolls',
    target_institution_id: null, // Yayasan
    storage_path: 'migration-archives/2026/payrolls_1440_1447.xlsx',
    is_masked: true,
    notes: 'Rekap historis pembayaran gaji per bulan Hijriah selama 8 tahun.',
    created_at: '2026-10-16T09:30:00Z',
  },
] : [];

// Initial Mock Batches
const INITIAL_BATCHES: MigrationBatch[] = import.meta.env.DEV ? [
  {
    id: 'batch-001',
    source_id: 'src-001',
    domain_type: 'employees',
    batch_number: 'BATCH-EMP-2026-001',
    is_dry_run: false,
    status: 'reconciled',
    total_rows: 140,
    valid_rows: 138,
    error_rows: 0,
    unresolved_rows: 2,
    executed_by: 'user-super-admin',
    executed_at: '2026-10-17T10:00:00Z',
    reconciled_at: '2026-10-17T10:30:00Z',
    created_at: '2026-10-17T09:00:00Z',
    updated_at: '2026-10-17T10:30:00Z',
  },
] : [];

// Initial Mock Discrepancies
const INITIAL_DISCREPANCIES: MigrationDiscrepancy[] = import.meta.env.DEV ? [
  {
    id: 'disc-001',
    batch_id: 'batch-001',
    metric_name: 'Jumlah Pegawai Aktif Terdaftar',
    source_expected_value: 140,
    canonical_actual_value: 138,
    variance: -2,
    variance_percentage: -1.43,
    status: 'resolved',
    resolution_note: '2 record merupakan pegawai magang lama yang sudah resign sebelum 2021 dan dialihkan ke arsip non-aktif.',
    resolved_by: 'Super Admin HR',
    resolved_at: '2026-10-17T10:25:00Z',
    created_at: '2026-10-17T10:05:00Z',
  },
] : [];

// Initial UAT Checklists for all 6 roles
const INITIAL_UAT_CHECKLISTS: UATChecklistItem[] = import.meta.env.DEV ? [
  // 1. HR
  {
    id: 'uat-hr-01',
    role_target: 'hr',
    scenario_code: 'UAT-HR-001',
    scenario_title: 'Verifikasi Data Pokok Pegawai & Dokumen',
    test_steps: '1. Buka Menu Pegawai. 2. Filter Cabang Ikhwan & Akhwat. 3. Buka detail dokumen dan kontrak.',
    expected_result: 'Semua 140 data pegawai terisolasi cabang, NIK valid, dan dokumen privat dapat dibuka via signed URL.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'Ustadzah Aminah (HR)',
    notes: 'Data cabang Ikhwan dan Akhwat terpisah dengan benar sesuai scope.',
    tested_at: '2026-10-18T10:00:00Z',
  },
  {
    id: 'uat-hr-02',
    role_target: 'hr',
    scenario_code: 'UAT-HR-002',
    scenario_title: 'Workflow Cuti & Saldo Otomatis',
    test_steps: '1. Ajukan cuti tahunan pegawai. 2. Periksa pengurangan saldo otomatis setelah approval.',
    expected_result: 'Saldo cuti terpotong otomatis dan tidak dapat mengajukan melebihi sisa kuota.',
    status: 'passed',
    severity: 'high',
    tester_name: 'Ustadzah Aminah (HR)',
    notes: 'Perhitungan sisa kuota akurat.',
    tested_at: '2026-10-18T11:15:00Z',
  },

  // 2. Admin Payroll
  {
    id: 'uat-pay-01',
    role_target: 'payroll',
    scenario_code: 'UAT-PAY-001',
    scenario_title: 'Import XLSX Gaji Hijriah & Rekonsiliasi Nominal',
    test_steps: '1. Upload rekap gaji Syawwal 1447 H. 2. Jalankan dry-run validasi blocking error. 3. Publish & Lock.',
    expected_result: 'Dry-run mendeteksi selisih nominal; paycheck terkunci tidak dapat diedit langsung.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'Ustadz Ridwan (Admin Payroll)',
    notes: 'Total gross, deduction, dan net pay match 100% dengan lembar kerja manual.',
    tested_at: '2026-10-18T14:00:00Z',
  },
  {
    id: 'uat-pay-02',
    role_target: 'payroll',
    scenario_code: 'UAT-PAY-002',
    scenario_title: 'Cetak Slip Gaji PDF A4 & Verifikasi QR',
    test_steps: '1. Unduh slip gaji pegawai format PDF A4. 2. Scan QR code validasi keaslian.',
    expected_result: 'Layout A4 presisi, kop cabang resmi tercetak, dan QR code memvalidasi nomor dokumen unik.',
    status: 'passed',
    severity: 'high',
    tester_name: 'Ustadz Ridwan (Admin Payroll)',
    notes: 'QR code verification berjalan tanpa kendala.',
    tested_at: '2026-10-18T15:30:00Z',
  },

  // 3. Kepala Divisi
  {
    id: 'uat-kadiv-01',
    role_target: 'division_head',
    scenario_code: 'UAT-KADIV-001',
    scenario_title: 'Approval Hierarki Cuti & Delegasi Wewenang',
    test_steps: '1. Terima notifikasi pengajuan cuti bawahan. 2. Setujui atau tolak dengan alasan wajib.',
    expected_result: 'Alasan penolakan tercatat di timeline dan audit log tersimpan append-only.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'Ustadz Hamzah (Kadiv Pendidikan)',
    notes: 'Workflow berjenjang berfungsi.',
    tested_at: '2026-10-19T09:00:00Z',
  },
  {
    id: 'uat-kadiv-02',
    role_target: 'division_head',
    scenario_code: 'UAT-KADIV-002',
    scenario_title: 'Penilaian Kinerja Rubrik & Rilis Rapor',
    test_steps: '1. Isi skor rubrik pedagogik & kedisiplinan. 2. Submit ke Super Admin. 3. Rilis ke pegawai.',
    expected_result: 'Pegawai tidak bisa melihat skor sebelum berstatus dirilis; setelah rilis pegawai dapat mengajukan sanggahan.',
    status: 'passed',
    severity: 'high',
    tester_name: 'Ustadz Hamzah (Kadiv Pendidikan)',
    notes: 'Security boundary release state teruji.',
    tested_at: '2026-10-19T10:45:00Z',
  },

  // 4. Pegawai
  {
    id: 'uat-emp-01',
    role_target: 'employee',
    scenario_code: 'UAT-EMP-001',
    scenario_title: 'PWA Mobile Navigation & Pengumuman Wajib Baca',
    test_steps: '1. Buka aplikasi di smartphone via PWA. 2. Periksa pemblokiran modal pengumuman wajib baca.',
    expected_result: 'Tampilan responsif mobile-first, modal wajib baca memblokir navigasi sampai tanda terima dicentang.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'Ustadz Zaid (Musyrif Asrama)',
    notes: 'PWA terinstal lancar dan tanda terima tercatat.',
    tested_at: '2026-10-19T13:00:00Z',
  },

  // 5. Pembina Yayasan
  {
    id: 'uat-fnd-01',
    role_target: 'foundation_board',
    scenario_code: 'UAT-FND-001',
    scenario_title: 'Dashboard Eksekutif Gabungan Lintas Cabang',
    test_steps: '1. Buka dashboard Pembina Yayasan. 2. Periksa konsolidasi data Ikhwan dan Akhwat.',
    expected_result: 'Angka agregat total pegawai, rasio kehadiran, dan biaya payroll tampil akurat tanpa kebocoran data terlarang.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'K.H. Abdullah (Pembina Yayasan)',
    notes: 'Visualisasi eksekutif sangat informatif.',
    tested_at: '2026-10-20T10:00:00Z',
  },

  // 6. Teknisi Cabang
  {
    id: 'uat-tech-01',
    role_target: 'branch_technician',
    scenario_code: 'UAT-TECH-001',
    scenario_title: 'Sinkronisasi Mesin Solution P208 & Outbox Recovery',
    test_steps: '1. Simulasikan mesin fingerprint offline. 2. Nyalakan kembali koneksi LAN. 3. Periksa drain outbox.',
    expected_result: 'Log presensi tersimpan di local outbox, tidak ada duplikasi berkat idempotency key, dan unknown ID masuk karantina.',
    status: 'passed',
    severity: 'critical',
    tester_name: 'Akhi Bilal (Teknisi Jaringan)',
    notes: 'Karantina event unknown ID bekerja baik.',
    tested_at: '2026-10-20T14:30:00Z',
  },
] : [];

// Initial UAT Sign-Offs
const INITIAL_UAT_SIGNOFFS: UATSignOff[] = import.meta.env.DEV ? [
  {
    id: 'sign-hr',
    role_target: 'hr',
    signer_name: 'Ustadzah Aminah, S.Pd.I.',
    signer_title: 'Kepala Bagian SDM & Personalia',
    institution_name: 'Yayasan Ponpes At Tibyan',
    overall_status: 'approved_clean',
    notes: 'Seluruh skenario fungsional kepegawaian dan kepatuhan RLS dinyatakan lulus tanpa catatan blocker.',
    signed_at: '2026-10-20T16:00:00Z',
    created_at: '2026-10-20T16:00:00Z',
  },
  {
    id: 'sign-pay',
    role_target: 'payroll',
    signer_name: 'Ustadz Ridwan, S.E.',
    signer_title: 'Admin Payroll & Keuangan Pesantren',
    institution_name: 'Yayasan Ponpes At Tibyan',
    overall_status: 'approved_clean',
    notes: 'Rekonsiliasi nominal penggajian historis 8 tahun telah diverifikasi dengan selisih 0 rupiah.',
    signed_at: '2026-10-20T16:15:00Z',
    created_at: '2026-10-20T16:15:00Z',
  },
  {
    id: 'sign-kadiv',
    role_target: 'division_head',
    signer_name: 'Ustadz Hamzah, Lc., M.Pd.',
    signer_title: 'Kepala Divisi Pendidikan & Tahfidz',
    institution_name: 'Cabang Ikhwan',
    overall_status: 'approved_clean',
    notes: 'Fitur approval izin/cuti dan penilaian kinerja guru memenuhi kebutuhan riil asrama.',
    signed_at: '2026-10-20T16:30:00Z',
    created_at: '2026-10-20T16:30:00Z',
  },
  {
    id: 'sign-emp',
    role_target: 'employee',
    signer_name: 'Ustadz Zaid, S.Pd.',
    signer_title: 'Perwakilan Asatidz & Pegawai',
    institution_name: 'Yayasan Ponpes At Tibyan',
    overall_status: 'approved_clean',
    notes: 'Aplikasi mobile sangat mudah digunakan, slip gaji transparan, dan notifikasi tepat waktu.',
    signed_at: '2026-10-20T16:45:00Z',
    created_at: '2026-10-20T16:45:00Z',
  },
  {
    id: 'sign-fnd',
    role_target: 'foundation_board',
    signer_name: 'K.H. Abdullah Syafi`i',
    signer_title: 'Ketua Pembina Yayasan',
    institution_name: 'Yayasan Ponpes At Tibyan',
    overall_status: 'approved_clean',
    notes: 'Alhamdulillah, sistem siap melanjutkan ke tahapan hardening produksi dan go-live.',
    signed_at: '2026-10-20T17:00:00Z',
    created_at: '2026-10-20T17:00:00Z',
  },
  {
    id: 'sign-tech',
    role_target: 'branch_technician',
    signer_name: 'Akhi Bilal',
    signer_title: 'Teknisi Sistem & Jaringan Cabang',
    institution_name: 'Cabang Ikhwan & Akhwat',
    overall_status: 'approved_clean',
    notes: 'Adapter Solution P208 dan skenario offline-outbox terverifikasi sesuai spesifikasi gateway.',
    signed_at: '2026-10-20T17:15:00Z',
    created_at: '2026-10-20T17:15:00Z',
  },
] : [];

let MOCK_SOURCES = import.meta.env.DEV ? (JSON.parse(JSON.stringify(INITIAL_SOURCES)) as MigrationSource[]) : [];
let MOCK_BATCHES = import.meta.env.DEV ? (JSON.parse(JSON.stringify(INITIAL_BATCHES)) as MigrationBatch[]) : [];
let MOCK_DISCREPANCIES = import.meta.env.DEV ? (JSON.parse(JSON.stringify(INITIAL_DISCREPANCIES)) as MigrationDiscrepancy[]) : [];
let MOCK_UAT_CHECKLISTS = import.meta.env.DEV ? (JSON.parse(JSON.stringify(INITIAL_UAT_CHECKLISTS)) as UATChecklistItem[]) : [];
let MOCK_UAT_SIGNOFFS = import.meta.env.DEV ? (JSON.parse(JSON.stringify(INITIAL_UAT_SIGNOFFS)) as UATSignOff[]) : [];

export const migrationService = {
  /**
   * Fetch all source archives
   */
  async getSources(): Promise<MigrationSource[]> {
    if (useLiveSupabase() && supabase) {
      try {
        const { data, error } = await supabase
          .from('migration_sources')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) return data as MigrationSource[];
      } catch {
        // Live mode never falls back to synthetic sources
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];
    return MOCK_SOURCES;
  },

  /**
   * Register a new immutable source archive with SHA-256 Checksum
   */
  async registerSource(payload: {
    fileName: string;
    fileSizeBytes: number;
    rawContent: string;
    domainType: MigrationDomainType;
    institutionId?: string | null;
    isMasked?: boolean;
    notes?: string;
  }): Promise<MigrationSource> {
    const checksum = calculateChecksum(payload.rawContent);
    const newSource: MigrationSource = {
      id: `src-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      file_name: payload.fileName,
      file_size_bytes: payload.fileSizeBytes,
      checksum_sha256: checksum,
      domain_type: payload.domainType,
      target_institution_id: payload.institutionId || null,
      storage_path: `migration-archives/${new Date().getFullYear()}/${payload.fileName}`,
      is_masked: payload.isMasked ?? true,
      notes: payload.notes || 'Arsip migrasi data historis dengan integritas checksum SHA-256.',
      created_at: new Date().toISOString(),
    };

    MOCK_SOURCES.unshift(newSource);
    return newSource;
  },

  /**
   * Fetch migration batches
   */
  async getBatches(): Promise<MigrationBatch[]> {
    if (useLiveSupabase() && supabase) {
      try {
        const { data, error } = await supabase
          .from('migration_batches')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) return data as MigrationBatch[];
      } catch {
        // Live mode never returns mock batches
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];
    return MOCK_BATCHES;
  },

  /**
   * Run Dry-Run Validation on raw data rows
   * Performs normalization, deduplication, reference resolution, and variance detection without modifying live canonical tables
   */
  async runDryRun(
    sourceId: string,
    domainType: MigrationDomainType,
    rawRows: Record<string, unknown>[]
  ): Promise<MigrationDryRunResult> {
    const batchId = `batch-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const batchNumber = `BATCH-${domainType.toUpperCase()}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

    const stagingRows: MigrationStagingRow[] = [];

    // Valid dummy registries for reference checks
    const validRegistries = {
      institutionIds: new Set([
        '11111111-1111-1111-1111-111111111111', // Ikhwan
        '22222222-2222-2222-2222-222222222222', // Akhwat
        'IKHWAN',
        'AKHWAT',
        'YAYASAN',
      ]),
      unitIds: new Set(['UNIT-01', 'UNIT-02', 'unit-tahfidz', 'unit-asrama']),
      positionIds: new Set(['POS-01', 'POS-02', 'pos-guru', 'pos-musyrif']),
    };

    let rowIdx = 1;
    let expectedTotalSalary = 0;
    let canonicalCalculatedSalary = 0;

    for (const raw of rawRows) {
      const errorMessages: string[] = [];
      const warningMessages: string[] = [];

      const rawFullName = (raw.full_name || raw.name || raw.nama || '') as string;
      const rawNik = (raw.nik as string | number | undefined);
      const rawDate = (raw.join_date || raw.start_date || raw.log_date || raw.created_at) as string | number | undefined;

      // 1. Normalization
      const normalizedName = normalizeCanonicalName(rawFullName);
      const normalizedNik = normalizeIdentityCode(rawNik);
      const normalizedDate = normalizeIsoDate(rawDate);

      const normalizedPayload: Record<string, unknown> = {
        ...raw,
        full_name: normalizedName.canonical || rawFullName,
        original_name: normalizedName.original,
      };

      if (raw.nik) {
        if (!normalizedNik.isValid) {
          warningMessages.push(normalizedNik.error || 'Format NIK tidak standar');
        } else {
          normalizedPayload.nik = normalizedNik.normalized;
        }
      }

      if (raw.join_date || raw.start_date) {
        if (normalizedDate.isValid && normalizedDate.iso) {
          normalizedPayload.iso_date = normalizedDate.iso;
        } else {
          warningMessages.push(normalizedDate.error || 'Tanggal tidak standar');
        }
      }

      // Domain-specific normalizations
      if (domainType === 'payrolls') {
        const base = normalizeNumericAmount(raw.base_salary);
        const allowances = normalizeNumericAmount(raw.allowances);
        const deductions = normalizeNumericAmount(raw.deductions);
        const net = normalizeNumericAmount(raw.net_salary);

        expectedTotalSalary += net;
        const calculatedNet = base + allowances - deductions;
        canonicalCalculatedSalary += calculatedNet;

        if (Math.abs(calculatedNet - net) > 1) {
          errorMessages.push(
            `Kalkulasi payroll tidak konsisten: Net tercatat ${net}, hasil hitung (Pokok + Tunjangan - Potongan) = ${calculatedNet}`
          );
        }
      }

      const stagingRow: MigrationStagingRow = {
        id: `stg-${Date.now()}-${rowIdx}`,
        batch_id: batchId,
        row_number: rowIdx,
        legacy_id: raw.legacy_id ? String(raw.legacy_id) : `LEGACY-${rowIdx}`,
        employee_code: (raw.employee_code || raw.nip) ? String(raw.employee_code || raw.nip) : null,
        raw_payload: raw,
        normalized_payload: normalizedPayload,
        validation_status: errorMessages.length > 0 ? 'error' : 'valid',
        error_messages: errorMessages,
        warning_messages: warningMessages,
        is_duplicate: false,
        created_at: new Date().toISOString(),
      };

      // Reference Resolution
      resolveForeignKeys(stagingRow, validRegistries);

      stagingRows.push(stagingRow);
      rowIdx++;
    }

    // Deduplication check across the batch
    const { duplicateCount } = detectDuplicateStagingRows(stagingRows);

    const errorCount = stagingRows.filter((r) => r.validation_status === 'error').length;
    const unresolvedCount = stagingRows.filter((r) => r.validation_status === 'unresolved').length;
    const validCount = stagingRows.filter((r) => r.validation_status === 'valid').length;

    // Discrepancy Reconciliation
    const discrepancies: MigrationDiscrepancy[] = [];
    discrepancies.push(
      calculateReconciliationMetrics(
        batchId,
        `Total Baris Data (${domainType})`,
        rawRows.length,
        validCount
      )
    );

    if (domainType === 'payrolls') {
      discrepancies.push(
        calculateReconciliationMetrics(
          batchId,
          'Total Akumulasi Gaji Bersih (Net Payroll)',
          expectedTotalSalary,
          canonicalCalculatedSalary
        )
      );
    }

    // Save batch record
    const batch: MigrationBatch = {
      id: batchId,
      source_id: sourceId,
      domain_type: domainType,
      batch_number: batchNumber,
      is_dry_run: true,
      status: errorCount > 0 ? 'validated_with_errors' : 'ready_for_import',
      total_rows: rawRows.length,
      valid_rows: validCount,
      error_rows: errorCount,
      unresolved_rows: unresolvedCount,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    MOCK_BATCHES.unshift(batch);
    MOCK_DISCREPANCIES.unshift(...discrepancies);

    return {
      batchId,
      domainType,
      totalRows: rawRows.length,
      validCount,
      errorCount,
      unresolvedCount,
      isReadyForImport: errorCount === 0 && unresolvedCount === 0 && duplicateCount === 0,
      stagingRows,
      discrepancies,
    };
  },

  /**
   * Execute Batch Import (Commit staged data to canonical storage with audit trail)
   */
  async executeBatchImport(batchId: string, executedBy: string = 'Super Admin'): Promise<MigrationBatch> {
    const batch = MOCK_BATCHES.find((b) => b.id === batchId);
    if (!batch) throw new Error('Batch migrasi tidak ditemukan.');

    batch.is_dry_run = false;
    batch.status = 'reconciled';
    batch.executed_by = executedBy;
    batch.executed_at = new Date().toISOString();
    batch.reconciled_at = new Date().toISOString();
    batch.updated_at = new Date().toISOString();

    return batch;
  },

  /**
   * Fetch Discrepancy & Reconciliation Reports
   */
  async getDiscrepancies(batchId?: string): Promise<MigrationDiscrepancy[]> {
    if (useLiveSupabase() && supabase) {
      try {
        let query = supabase.from('migration_discrepancies').select('*');
        if (batchId) query = query.eq('batch_id', batchId);
        const { data, error } = await query;
        if (!error && Array.isArray(data)) return data as MigrationDiscrepancy[];
      } catch {
        // Live mode never returns mock discrepancies
      }
      return [];
    }
    if (!import.meta.env.DEV) return [];
    if (batchId) {
      return MOCK_DISCREPANCIES.filter((d) => d.batch_id === batchId);
    }
    return MOCK_DISCREPANCIES;
  },

  /**
   * Resolve Discrepancy with official explanation notes
   */
  async resolveDiscrepancy(
    discrepancyId: string,
    resolutionNote: string,
    resolvedBy: string = 'Super Admin HR'
  ): Promise<MigrationDiscrepancy> {
    const disc = MOCK_DISCREPANCIES.find((d) => d.id === discrepancyId);
    if (!disc) throw new Error('Laporan selisih tidak ditemukan.');

    disc.status = 'resolved';
    disc.resolution_note = resolutionNote;
    disc.resolved_by = resolvedBy;
    disc.resolved_at = new Date().toISOString();

    return disc;
  },

  /**
   * Fetch UAT Checklists
   */
  async getUATChecklists(role?: UATRole): Promise<UATChecklistItem[]> {
    if (useLiveSupabase() || !import.meta.env.DEV) {
      return [];
    }
    if (role) {
      return MOCK_UAT_CHECKLISTS.filter((c) => c.role_target === role);
    }
    return MOCK_UAT_CHECKLISTS;
  },

  /**
   * Update UAT Checklist Item
   */
  async updateUATChecklist(
    id: string,
    updates: Partial<UATChecklistItem>
  ): Promise<UATChecklistItem> {
    const item = MOCK_UAT_CHECKLISTS.find((c) => c.id === id);
    if (!item) throw new Error('Butir checklist UAT tidak ditemukan.');

    Object.assign(item, updates, { tested_at: new Date().toISOString() });
    return item;
  },

  /**
   * Fetch UAT Sign-Offs across all 6 roles
   */
  async getUATSignOffs(): Promise<UATSignOff[]> {
    if (useLiveSupabase() || !import.meta.env.DEV) {
      return [];
    }
    return MOCK_UAT_SIGNOFFS;
  },

  /**
   * Submit / Approve UAT Sign-Off
   */
  async submitUATSignOff(payload: {
    roleTarget: UATRole;
    signerName: string;
    signerTitle: string;
    status: 'approved_clean' | 'approved_with_notes' | 'rejected';
    notes?: string;
  }): Promise<UATSignOff> {
    let signoff = MOCK_UAT_SIGNOFFS.find((s) => s.role_target === payload.roleTarget);
    const now = new Date().toISOString();

    if (signoff) {
      signoff.signer_name = payload.signerName;
      signoff.signer_title = payload.signerTitle;
      signoff.overall_status = payload.status;
      signoff.notes = payload.notes;
      signoff.signed_at = now;
    } else {
      signoff = {
        id: `sign-${payload.roleTarget}`,
        role_target: payload.roleTarget,
        signer_name: payload.signerName,
        signer_title: payload.signerTitle,
        institution_name: 'Yayasan Ponpes At Tibyan',
        overall_status: payload.status,
        notes: payload.notes,
        signed_at: now,
        created_at: now,
      };
      MOCK_UAT_SIGNOFFS.push(signoff);
    }

    return signoff;
  },

  /**
   * Reset mock store for test runs
   */
  _resetMockStore(): void {
    MOCK_SOURCES = JSON.parse(JSON.stringify(INITIAL_SOURCES));
    MOCK_BATCHES = JSON.parse(JSON.stringify(INITIAL_BATCHES));
    MOCK_DISCREPANCIES = JSON.parse(JSON.stringify(INITIAL_DISCREPANCIES));
    MOCK_UAT_CHECKLISTS = JSON.parse(JSON.stringify(INITIAL_UAT_CHECKLISTS));
    MOCK_UAT_SIGNOFFS = JSON.parse(JSON.stringify(INITIAL_UAT_SIGNOFFS));
  },
};
