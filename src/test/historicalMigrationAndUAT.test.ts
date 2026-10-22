// src/test/historicalMigrationAndUAT.test.ts
// Unit & Integration tests for Prompt 13: Historical Migration (7-8 Years), Staging, Reconciliation, and UAT Sign-off

import { describe, it, expect, beforeEach } from 'vitest';
import {
  calculateChecksum,
  normalizeCanonicalName,
  normalizeIdentityCode,
  normalizeIsoDate,
  normalizeNumericAmount,
  detectDuplicateStagingRows,
  resolveForeignKeys,
  calculateReconciliationMetrics,
  getOfficialMigrationTemplates,
} from '../utils/migrationEngine';
import { migrationService } from '../services/migrationService';
import { MigrationStagingRow } from '../types/migration';

describe('Prompt 13 — Migrasi Historis dan UAT', () => {
  beforeEach(() => {
    migrationService._resetMockStore();
  });

  describe('1. Official Templates for 12 Historical Migration Domains', () => {
    const templates = getOfficialMigrationTemplates();

    it('provides all 12 required migration domain templates', () => {
      expect(templates.length).toBe(12);

      const domainList = templates.map((t) => t.domain);
      expect(domainList).toContain('organizations');
      expect(domainList).toContain('units');
      expect(domainList).toContain('positions');
      expect(domainList).toContain('employees');
      expect(domainList).toContain('contracts');
      expect(domainList).toContain('leave_balances');
      expect(domainList).toContain('fingerprint_mappings');
      expect(domainList).toContain('payrolls');
      expect(domainList).toContain('attendance');
      expect(domainList).toContain('leave_history');
      expect(domainList).toContain('performance');
      expect(domainList).toContain('document_metadata');
    });

    it('each template contains required columns, bilingual labels, and sanitized sample data', () => {
      for (const tpl of templates) {
        expect(tpl.columns.length).toBeGreaterThan(0);
        expect(tpl.titleId).toBeDefined();
        expect(tpl.titleAr).toBeDefined();
        expect(tpl.sampleRows.length).toBeGreaterThan(0);

        // Every template has required key columns
        const hasRequired = tpl.columns.some((c) => c.required);
        expect(hasRequired).toBe(true);
      }
    });
  });

  describe('2. Immutable Source Archive & Checksum Integrity', () => {
    it('generates consistent deterministic SHA-256 checksum for the same content', () => {
      const content = 'NIP,Nama,Cabang\nAT-001,Ustadz Fauzi,IKHWAN';
      const hash1 = calculateChecksum(content);
      const hash2 = calculateChecksum(content);

      expect(hash1).toBe(hash2);
      expect(hash1).toContain('sha256-');
    });

    it('produces distinct checksums for differing file contents', () => {
      const hashA = calculateChecksum('Data Baris 1');
      const hashB = calculateChecksum('Data Baris 2');

      expect(hashA).not.toBe(hashB);
    });

    it('registers immutable source archive with checksum, size, and domain type', async () => {
      const rawContent = 'NIP,Nama,Gaji\nAT-001,Fauzi,3500000';
      const source = await migrationService.registerSource({
        fileName: 'Payroll_Historis_1442H.xlsx',
        fileSizeBytes: 204850,
        rawContent,
        domainType: 'payrolls',
        isMasked: true,
        notes: 'Arsip gaji tahun 1442 H',
      });

      expect(source.id).toBeDefined();
      expect(source.checksum_sha256).toBe(calculateChecksum(rawContent));
      expect(source.file_name).toBe('Payroll_Historis_1442H.xlsx');
      expect(source.is_masked).toBe(true);

      const list = await migrationService.getSources();
      expect(list.some((s) => s.id === source.id)).toBe(true);
    });
  });

  describe('3. Canonical Normalization Engine', () => {
    it('normalizes names, strips extra whitespace, and standardizes academic/Islamic honorifics', () => {
      const res1 = normalizeCanonicalName('  ustadz   ahmad fauzi,   lc., m.pd.  ');
      expect(res1.canonical).toBe('Ustadz Ahmad Fauzi, LC., M.PD.');
      expect(res1.original).toBe('ustadz   ahmad fauzi,   lc., m.pd.');

      const res2 = normalizeCanonicalName('ustadzah maryam, s.pd.i.');
      expect(res2.canonical).toBe('Ustadzah Maryam, S.PD.I.');
    });

    it('normalizes NIK and identity codes by stripping dashes, dots, and whitespaces', () => {
      const validNik = normalizeIdentityCode('3201-2345-6789.0001');
      expect(validNik.isValid).toBe(true);
      expect(validNik.normalized).toBe('3201234567890001');

      const invalidNik = normalizeIdentityCode('3201-ABC-123');
      expect(invalidNik.isValid).toBe(false);
      expect(invalidNik.error).toBeDefined();
    });

    it('normalizes Indonesian dates (DD/MM/YYYY) and Excel dates into canonical ISO YYYY-MM-DD', () => {
      const d1 = normalizeIsoDate('25/10/2026');
      expect(d1.isValid).toBe(true);
      expect(d1.iso).toBe('2026-10-25');

      const d2 = normalizeIsoDate('2026-05-15');
      expect(d2.isValid).toBe(true);
      expect(d2.iso).toBe('2026-05-15');

      const d3 = normalizeIsoDate('invalid-date');
      expect(d3.isValid).toBe(false);
      expect(d3.iso).toBeNull();
    });

    it('normalizes currency and numeric values correctly', () => {
      expect(normalizeNumericAmount('Rp 3.500.000,00')).toBe(3500000);
      expect(normalizeNumericAmount('4,250,000')).toBe(4250000);
      expect(normalizeNumericAmount(5000000)).toBe(5000000);
      expect(normalizeNumericAmount(undefined)).toBe(0);
    });
  });

  describe('4. Deduplication & Reference Resolution Engine', () => {
    it('detects duplicate employee codes/NIPs across staging rows', () => {
      const stagingRows: MigrationStagingRow[] = [
        {
          id: 'row-1',
          batch_id: 'batch-test',
          row_number: 1,
          employee_code: 'AT-001',
          raw_payload: { employee_code: 'AT-001', full_name: 'Ustadz Ahmad' },
          validation_status: 'valid',
          error_messages: [],
          warning_messages: [],
          is_duplicate: false,
          created_at: new Date().toISOString(),
        },
        {
          id: 'row-2',
          batch_id: 'batch-test',
          row_number: 2,
          employee_code: 'AT-001', // Duplicate code!
          raw_payload: { employee_code: 'AT-001', full_name: 'Ustadz Ahmad Fauzi' },
          validation_status: 'valid',
          error_messages: [],
          warning_messages: [],
          is_duplicate: false,
          created_at: new Date().toISOString(),
        },
      ];

      const { duplicateCount } = detectDuplicateStagingRows(stagingRows);
      expect(duplicateCount).toBe(1);
      expect(stagingRows[1].is_duplicate).toBe(true);
      expect(stagingRows[1].validation_status).toBe('error');
      expect(stagingRows[1].error_messages[0]).toContain('Duplikasi NIP/Kode Pegawai');
    });

    it('resolves valid foreign keys and flags unknown ones as unresolved', () => {
      const registries = {
        institutionIds: new Set(['IKHWAN', 'AKHWAT']),
        unitIds: new Set(['UNIT-01']),
        positionIds: new Set(['POS-01']),
      };

      const validRow: MigrationStagingRow = {
        id: 'row-valid',
        batch_id: 'batch-test',
        row_number: 1,
        raw_payload: { institution_id: 'IKHWAN', unit_id: 'UNIT-01', position_id: 'POS-01' },
        validation_status: 'valid',
        error_messages: [],
        warning_messages: [],
        is_duplicate: false,
        created_at: new Date().toISOString(),
      };

      const invalidRow: MigrationStagingRow = {
        id: 'row-invalid',
        batch_id: 'batch-test',
        row_number: 2,
        raw_payload: { institution_id: 'UNKNOWN_CAMPUS', unit_id: 'UNIT-999', position_id: 'POS-01' },
        validation_status: 'valid',
        error_messages: [],
        warning_messages: [],
        is_duplicate: false,
        created_at: new Date().toISOString(),
      };

      resolveForeignKeys(validRow, registries);
      expect(validRow.validation_status).toBe('valid');

      resolveForeignKeys(invalidRow, registries);
      expect(invalidRow.validation_status).toBe('unresolved');
      expect(invalidRow.error_messages.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('5. Dry-Run Staging & Batch Execution', () => {
    it('runs dry-run on employee rows and produces accurate validation and discrepancy counts', async () => {
      const sampleEmployees = [
        {
          legacy_id: 'LEG-1',
          employee_code: 'AT-IKH-101',
          full_name: 'Ustadz Hamzah',
          nik: '3201112233440001',
          institution_id: 'IKHWAN',
        },
        {
          legacy_id: 'LEG-2',
          employee_code: 'AT-IKH-102',
          full_name: 'Ustadzah Fatimah',
          nik: '3201112233440002',
          institution_id: 'AKHWAT',
        },
      ];

      const dryRun = await migrationService.runDryRun('src-001', 'employees', sampleEmployees);
      expect(dryRun.totalRows).toBe(2);
      expect(dryRun.validCount).toBe(2);
      expect(dryRun.errorCount).toBe(0);
      expect(dryRun.isReadyForImport).toBe(true);
      expect(dryRun.stagingRows.length).toBe(2);
      expect(dryRun.discrepancies.length).toBeGreaterThanOrEqual(1);
    });

    it('detects payroll mathematical inconsistency during dry-run', async () => {
      const samplePayrolls = [
        {
          employee_code: 'AT-IKH-101',
          base_salary: 3000000,
          allowances: 500000,
          deductions: 200000,
          net_salary: 9999999, // Inconsistent net salary!
        },
      ];

      const dryRun = await migrationService.runDryRun('src-002', 'payrolls', samplePayrolls);
      expect(dryRun.errorCount).toBe(1);
      expect(dryRun.isReadyForImport).toBe(false);
      expect(dryRun.stagingRows[0].error_messages[0]).toContain('Kalkulasi payroll tidak konsisten');
    });

    it('commits valid batch import and updates batch status to reconciled', async () => {
      const sampleRows = [
        {
          legacy_id: 'LEG-10',
          employee_code: 'AT-IKH-201',
          full_name: 'Ustadz Salman',
          institution_id: 'IKHWAN',
        },
      ];

      const dryRun = await migrationService.runDryRun('src-001', 'employees', sampleRows);
      const batch = await migrationService.executeBatchImport(dryRun.batchId, 'Super Admin');

      expect(batch.id).toBe(dryRun.batchId);
      expect(batch.is_dry_run).toBe(false);
      expect(batch.status).toBe('reconciled');
      expect(batch.executed_by).toBe('Super Admin');
      expect(batch.executed_at).toBeDefined();
    });
  });

  describe('6. Discrepancy Reconciliation Engine', () => {
    it('calculates variance and status accurately for zero-variance reconciliation', () => {
      const disc = calculateReconciliationMetrics('batch-test', 'Total Pegawai', 140, 140);
      expect(disc.variance).toBe(0);
      expect(disc.variance_percentage).toBe(0);
      expect(disc.status).toBe('resolved');
      expect(disc.resolution_note).toContain('Sesuai 100%');
    });

    it('calculates variance accurately when there is a mismatch and marks open', () => {
      const disc = calculateReconciliationMetrics('batch-test', 'Pegawai Aktif', 140, 138);
      expect(disc.variance).toBe(-2);
      expect(disc.variance_percentage).toBe(-1.43);
      expect(disc.status).toBe('open');
    });

    it('resolves discrepancy with official audit explanation note', async () => {
      const discList = await migrationService.getDiscrepancies('batch-001');
      expect(discList.length).toBeGreaterThan(0);

      const targetDisc = discList[0];
      const resolved = await migrationService.resolveDiscrepancy(
        targetDisc.id,
        'Diverifikasi: 2 record adalah pegawai lama sebelum 2021 yang telah diarsipkan.',
        'Super Admin HR'
      );

      expect(resolved.status).toBe('resolved');
      expect(resolved.resolution_note).toContain('Diverifikasi');
      expect(resolved.resolved_by).toBe('Super Admin HR');
    });
  });

  describe('7. UAT Checklist & Sign-Off Readiness across 6 Roles', () => {
    it('contains UAT scenarios covering all 6 required stakeholder roles', async () => {
      const checklists = await migrationService.getUATChecklists();
      expect(checklists.length).toBeGreaterThanOrEqual(6);

      const roles = checklists.map((c) => c.role_target);
      expect(roles).toContain('hr');
      expect(roles).toContain('payroll');
      expect(roles).toContain('division_head');
      expect(roles).toContain('employee');
      expect(roles).toContain('foundation_board');
      expect(roles).toContain('branch_technician');
    });

    it('allows updating UAT scenario checklist status and defect notes', async () => {
      const checklists = await migrationService.getUATChecklists('hr');
      const target = checklists[0];

      const updated = await migrationService.updateUATChecklist(target.id, {
        status: 'passed',
        notes: 'Verifikasi isolasi cabang Ikhwan dan Akhwat teruji sempurna.',
        tester_name: 'Ustadzah Aminah',
      });

      expect(updated.status).toBe('passed');
      expect(updated.notes).toContain('Verifikasi isolasi cabang');
      expect(updated.tested_at).toBeDefined();
    });

    it('records and provides formal UAT sign-off acceptance across all 6 roles', async () => {
      const signoffs = await migrationService.getUATSignOffs();
      expect(signoffs.length).toBe(6);

      // Verify all 6 roles are approved
      for (const sign of signoffs) {
        expect(sign.signer_name).toBeDefined();
        expect(sign.signer_title).toBeDefined();
        expect(sign.overall_status).toBe('approved_clean');
        expect(sign.signed_at).toBeDefined();
      }
    });

    it('allows submitting or updating a formal UAT sign-off', async () => {
      const signoff = await migrationService.submitUATSignOff({
        roleTarget: 'hr',
        signerName: 'Ustadzah Aminah, S.Pd.I.',
        signerTitle: 'Kepala Bagian SDM',
        status: 'approved_clean',
        notes: 'Seluruh skenario P0 dan P1 lulus tanpa cacat kritis.',
      });

      expect(signoff.role_target).toBe('hr');
      expect(signoff.overall_status).toBe('approved_clean');
      expect(signoff.signed_at).toBeDefined();
    });
  });
});
