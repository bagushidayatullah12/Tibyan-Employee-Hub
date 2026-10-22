// src/types/migration.ts
// Domain Types for 7-8 Years Historical Migration, Staging, Reconciliation, and UAT Sign-off

export type MigrationDomainType =
  | 'organizations'
  | 'units'
  | 'positions'
  | 'employees'
  | 'contracts'
  | 'leave_balances'
  | 'fingerprint_mappings'
  | 'payrolls'
  | 'attendance'
  | 'leave_history'
  | 'performance'
  | 'document_metadata';

export type MigrationValidationStatus = 'pending' | 'valid' | 'error' | 'unresolved';

export type MigrationBatchStatus =
  | 'staged'
  | 'validating'
  | 'validated_with_errors'
  | 'ready_for_import'
  | 'imported'
  | 'reconciled'
  | 'failed';

export interface MigrationSource {
  id: string;
  file_name: string;
  file_size_bytes: number;
  checksum_sha256: string;
  domain_type: MigrationDomainType;
  target_institution_id?: string | null;
  storage_path: string;
  uploaded_by?: string;
  is_masked: boolean;
  notes?: string;
  created_at: string;
}

export interface MigrationBatch {
  id: string;
  source_id: string;
  domain_type: MigrationDomainType;
  batch_number: string;
  is_dry_run: boolean;
  status: MigrationBatchStatus;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  unresolved_rows: number;
  executed_by?: string;
  executed_at?: string | null;
  reconciled_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MigrationStagingRow {
  id: string;
  batch_id: string;
  row_number: number;
  legacy_id?: string | null;
  employee_code?: string | null;
  raw_payload: Record<string, unknown>;
  normalized_payload?: Record<string, unknown> | null;
  validation_status: MigrationValidationStatus;
  error_messages: string[];
  warning_messages: string[];
  is_duplicate: boolean;
  canonical_entity_id?: string | null;
  created_at: string;
}

export interface MigrationDiscrepancy {
  id: string;
  batch_id: string;
  metric_name: string;
  source_expected_value: number;
  canonical_actual_value: number;
  variance: number;
  variance_percentage: number;
  status: 'open' | 'investigating' | 'resolved' | 'accepted_with_note';
  resolution_note?: string;
  resolved_by?: string;
  resolved_at?: string;
  created_at: string;
}

export interface MigrationTemplateColumn {
  key: string;
  labelId: string;
  labelAr: string;
  required: boolean;
  description: string;
  example: string;
}

export interface MigrationTemplateDefinition {
  domain: MigrationDomainType;
  titleId: string;
  titleAr: string;
  description: string;
  columns: MigrationTemplateColumn[];
  sampleRows: Record<string, unknown>[];
}

export type UATRole =
  | 'hr'
  | 'payroll'
  | 'division_head'
  | 'employee'
  | 'foundation_board'
  | 'branch_technician';

export type UATStatus = 'untested' | 'passed' | 'failed' | 'blocked' | 'skipped';
export type UATSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface UATChecklistItem {
  id: string;
  role_target: UATRole;
  scenario_code: string;
  scenario_title: string;
  test_steps: string;
  expected_result: string;
  status: UATStatus;
  severity: UATSeverity;
  tester_name?: string;
  notes?: string;
  tested_at?: string;
}

export interface UATSignOff {
  id: string;
  role_target: UATRole;
  signer_name: string;
  signer_title: string;
  institution_name: string;
  overall_status: 'pending' | 'approved_clean' | 'approved_with_notes' | 'rejected';
  notes?: string;
  signed_at?: string;
  created_at: string;
}

export interface MigrationDryRunResult {
  batchId: string;
  domainType: MigrationDomainType;
  totalRows: number;
  validCount: number;
  errorCount: number;
  unresolvedCount: number;
  isReadyForImport: boolean;
  stagingRows: MigrationStagingRow[];
  discrepancies: MigrationDiscrepancy[];
}
