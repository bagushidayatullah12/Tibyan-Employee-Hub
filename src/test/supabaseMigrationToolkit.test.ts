import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  LEGACY_SOURCE_PROJECT_REF,
  TARGET_CANONICAL_PROJECT_REF,
  quoteIdent,
  extractSupabaseRefFromUri,
  injectPasswordIntoPostgresUri,
  validateDatabaseUrlsSafety,
  filterWritableColumns,
  serializePgParamValue,
  computeTableCopyOrder,
  computeSafeBatchSize,
  buildBatchInsertQuery,
  formatColumnTypeDdl,
} from '../../scripts/supabaseMigrationHelpers.mjs';

const rootDir = path.resolve(__dirname, '../..');

describe('Supabase Full Migration Toolkit (Opsi A — Zero-Docker, Zero-Data-Loss)', () => {
  describe('1. URI Extraction & Anti-Overwrite Safety Guards', () => {
    it('extracts Supabase project ref from Session Pooler, Direct DB, and HTTPS URIs', () => {
      expect(
        extractSupabaseRefFromUri(
          'postgresql://postgres.bijibaewmhlbnzgnyuoe:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres'
        )
      ).toBe('bijibaewmhlbnzgnyuoe');

      expect(
        extractSupabaseRefFromUri(
          'postgresql://postgres:secret@db.gclbfgszstthdsbtwsjg.supabase.co:5432/postgres'
        )
      ).toBe('gclbfgszstthdsbtwsjg');

      expect(extractSupabaseRefFromUri('https://gclbfgszstthdsbtwsjg.supabase.co')).toBe(
        'gclbfgszstthdsbtwsjg'
      );
    });

    it('blocks swapped, identical, or legacy-targeted NEW_DATABASE_URL before any write', () => {
      const oldPooler =
        'postgresql://postgres.bijibaewmhlbnzgnyuoe:p1@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';
      const newPooler =
        'postgresql://postgres.gclbfgszstthdsbtwsjg:p2@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres';

      expect(validateDatabaseUrlsSafety(oldPooler, newPooler)).toEqual({
        ok: true,
        oldRef: LEGACY_SOURCE_PROJECT_REF,
        newRef: TARGET_CANONICAL_PROJECT_REF,
      });

      // Swapped URLs: NEW points at OLD project -> MUST reject!
      const swapped = validateDatabaseUrlsSafety(newPooler, oldPooler);
      expect(swapped.ok).toBe(false);
      if (!swapped.ok) {
        expect(swapped.error).toContain(LEGACY_SOURCE_PROJECT_REF);
      }

      // Identical URLs -> MUST reject!
      const identical = validateDatabaseUrlsSafety(newPooler, newPooler);
      expect(identical.ok).toBe(false);

      // Invalid URI protocol -> MUST reject!
      const badProto = validateDatabaseUrlsSafety('https://example.com', newPooler);
      expect(badProto.ok).toBe(false);

      // Unreplaced [YOUR-PASSWORD] placeholder -> MUST reject cleanly!
      const unreplaced = validateDatabaseUrlsSafety(
        'postgresql://postgres.bijibaewmhlbnzgnyuoe:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
        newPooler
      );
      expect(unreplaced.ok).toBe(false);
    });

    it('URL-encodes special password characters when injecting passwords into raw Supabase pooler URIs', () => {
      const template =
        'postgresql://postgres.bijibaewmhlbnzgnyuoe:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';
      const injected = injectPasswordIntoPostgresUri(template, 'P@ss#word$2026/?%');
      expect(injected).toBe(
        'postgresql://postgres.bijibaewmhlbnzgnyuoe:P%40ss%23word%242026%2F%3F%25@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres'
      );

      // Replacing an already-present password segment safely even if old password contained '@'
      const replaced = injectPasswordIntoPostgresUri(
        'postgresql://postgres.gclbfgszstthdsbtwsjg:old@pwd@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres',
        'New#Pwd@1'
      );
      expect(replaced).toBe(
        'postgresql://postgres.gclbfgszstthdsbtwsjg:New%23Pwd%401@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres'
      );
    });
  });

  describe('2. Column Filtering, JSONB Serialization & Batch SQL Builder', () => {
    it('excludes GENERATED ALWAYS columns (auth.users.confirmed_at, auth.identities.email) while preserving writable intersection', () => {
      const oldCols = [
        { column_name: 'id', data_type: 'uuid', udt_name: 'uuid', is_nullable: 'NO', is_generated: 'NEVER' },
        { column_name: 'email', data_type: 'character varying', udt_name: 'varchar', is_nullable: 'YES', is_generated: 'NEVER' },
        { column_name: 'encrypted_password', data_type: 'character varying', udt_name: 'varchar', is_nullable: 'YES', is_generated: 'NEVER' },
        { column_name: 'confirmed_at', data_type: 'timestamp with time zone', udt_name: 'timestamptz', is_nullable: 'YES', is_generated: 'ALWAYS' },
        { column_name: 'legacy_only_col', data_type: 'text', udt_name: 'text', is_nullable: 'YES', is_generated: 'NEVER' },
      ];
      const newCols = [
        { column_name: 'id', data_type: 'uuid', udt_name: 'uuid', is_nullable: 'NO', is_generated: 'NEVER' },
        { column_name: 'email', data_type: 'character varying', udt_name: 'varchar', is_nullable: 'YES', is_generated: 'NEVER' },
        { column_name: 'encrypted_password', data_type: 'character varying', udt_name: 'varchar', is_nullable: 'YES', is_generated: 'NEVER' },
        { column_name: 'confirmed_at', data_type: 'timestamp with time zone', udt_name: 'timestamptz', is_nullable: 'YES', is_generated: 'ALWAYS' },
      ];

      const writable = filterWritableColumns(oldCols, newCols);
      expect(writable.map((c) => c.column_name)).toEqual(['id', 'email', 'encrypted_password']);
    });

    it('stringifies JS arrays & objects for jsonb/json columns while keeping native Postgres arrays intact', () => {
      const jsonbCol = { column_name: 'education_records', data_type: 'jsonb', udt_name: 'jsonb' };
      const textArrCol = { column_name: 'secondary_positions', data_type: 'ARRAY', udt_name: '_text' };

      const serializedJsonArr = serializePgParamValue([{ level: 'S1', major: 'Pendidikan' }], jsonbCol);
      expect(typeof serializedJsonArr).toBe('string');
      expect(JSON.parse(serializedJsonArr as string)).toEqual([{ level: 'S1', major: 'Pendidikan' }]);

      const nativeArr = serializePgParamValue(['Wali Kelas', 'Koordinator'], textArrCol);
      expect(Array.isArray(nativeArr)).toBe(true);
      expect(nativeArr).toEqual(['Wali Kelas', 'Koordinator']);

      expect(serializePgParamValue(null, jsonbCol)).toBeNull();
    });

    it('builds safe parameterized batch INSERT with ::jsonb casts, deferred NULLs, and ON CONFLICT modes', () => {
      const cols = [
        { column_name: 'id', data_type: 'uuid', udt_name: 'uuid' },
        { column_name: 'manager_id', data_type: 'uuid', udt_name: 'uuid' },
        { column_name: 'family_members', data_type: 'jsonb', udt_name: 'jsonb' },
      ];
      const rows = [
        {
          id: '11111111-1111-4111-8111-111111111111',
          manager_id: '22222222-2222-4222-8222-222222222222',
          family_members: [{ name: 'Uji', relation: 'anak' }],
        },
      ];

      const upsert = buildBatchInsertQuery({
        schema: 'public',
        table: 'employees',
        columns: cols,
        pkColumns: ['id'],
        rows,
        deferredNullColumns: ['manager_id'],
        conflictMode: 'update',
      });

      expect(upsert).not.toBeNull();
      expect(upsert!.sql).toContain('INSERT INTO "public"."employees"');
      expect(upsert!.sql).toContain('$3::jsonb');
      expect(upsert!.sql).toContain('ON CONFLICT ("id") DO UPDATE SET');
      expect(upsert!.values[1]).toBeNull(); // deferred manager_id nulled on pass 1
      expect(typeof upsert!.values[2]).toBe('string');

      const auditNothing = buildBatchInsertQuery({
        schema: 'public',
        table: 'audit_logs',
        columns: cols,
        pkColumns: ['id'],
        rows,
        conflictMode: 'nothing',
      });
      expect(auditNothing!.sql).toContain('ON CONFLICT ("id") DO NOTHING');

      expect(computeSafeBatchSize(50)).toBeLessThanOrEqual(200);
      expect(computeSafeBatchSize(50) * 50).toBeLessThan(65535);
      expect(quoteIdent('my"col')).toBe('"my""col"');
      expect(formatColumnTypeDdl({ data_type: 'ARRAY', udt_name: '_text' })).toBe('TEXT[]');
      expect(formatColumnTypeDdl({ data_type: 'jsonb', udt_name: 'jsonb' })).toBe('JSONB');
    });
  });

  describe('3. Topological FK Ordering & Cycle / Self-FK Handling', () => {
    it('orders parent tables before child tables, defers self-FKs, and breaks mutual cycles cleanly', () => {
      const tables = [
        'leave_requests',
        'employees',
        'profiles',
        'institutions',
        'employee_assignments',
      ];
      const fkEdges = [
        { fromTable: 'employees', fromColumn: 'institution_id', toTable: 'institutions', toColumn: 'id', isNullable: false },
        { fromTable: 'profiles', fromColumn: 'institution_id', toTable: 'institutions', toColumn: 'id', isNullable: true },
        // Mutual cycle: profiles.employee_id -> employees.id AND employees.created_by -> profiles.id
        { fromTable: 'profiles', fromColumn: 'employee_id', toTable: 'employees', toColumn: 'id', isNullable: true },
        { fromTable: 'employees', fromColumn: 'created_by', toTable: 'profiles', toColumn: 'id', isNullable: true },
        // Self-referencing FK
        { fromTable: 'employee_assignments', fromColumn: 'manager_id', toTable: 'employee_assignments', toColumn: 'id', isNullable: true },
        { fromTable: 'employee_assignments', fromColumn: 'employee_id', toTable: 'employees', toColumn: 'id', isNullable: false },
        { fromTable: 'leave_requests', fromColumn: 'employee_id', toTable: 'employees', toColumn: 'id', isNullable: false },
      ];

      const { ordered, deferredFkUpdates } = computeTableCopyOrder(tables, fkEdges);
      expect(ordered).toHaveLength(tables.length);
      expect(ordered.indexOf('institutions')).toBeLessThan(ordered.indexOf('employees'));
      expect(ordered.indexOf('employees')).toBeLessThan(ordered.indexOf('leave_requests'));
      expect(ordered.indexOf('employees')).toBeLessThan(ordered.indexOf('employee_assignments'));

      // Self-FK must be deferred
      expect(deferredFkUpdates.employee_assignments).toContain('manager_id');
      // One side of the mutual profiles <-> employees cycle must have its nullable FK deferred
      const cycleDeferred = [
        ...(deferredFkUpdates.profiles || []),
        ...(deferredFkUpdates.employees || []),
      ];
      expect(cycleDeferred.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('4. Migration Scripts & Zero-PII Extended DDL Hygiene', () => {
    it('verifies scripts/migrate-supabase-project.mjs, scripts/run-supabase-migration.ps1, and 020 DDL safety', () => {
      const engineSrc = fs.readFileSync(
        path.join(rootDir, 'scripts/migrate-supabase-project.mjs'),
        'utf-8'
      );
      expect(engineSrc).toContain('DISABLE TRIGGER USER');
      expect(engineSrc).toContain('ENABLE TRIGGER USER');
      expect(engineSrc).toContain('on_auth_user_created');
      expect(engineSrc).toContain('runParityVerification');
      expect(engineSrc).toContain('configurePushVaultSecrets');

      const wizardSrc = fs.readFileSync(
        path.join(rootDir, 'scripts/run-supabase-migration.ps1'),
        'utf-8'
      );
      expect(wizardSrc).toContain('-AsSecureString');
      expect(wizardSrc).toContain('ZeroFreeBSTR');
      expect(wizardSrc).toContain('Remove-Item Env:OLD_DATABASE_URL');
      expect(wizardSrc).toContain('gclbfgszstthdsbtwsjg');

      const ddl020 = fs.readFileSync(
        path.join(rootDir, 'supabase/migrations/020_employee_extended_columns_ddl.sql'),
        'utf-8'
      );
      expect(ddl020).toContain('ADD COLUMN IF NOT EXISTS education_records JSONB');
      expect(ddl020).toContain('ADD COLUMN IF NOT EXISTS family_members JSONB');
      expect(ddl020).toContain('ADD COLUMN IF NOT EXISTS personnel_status TEXT');
      expect(ddl020).toContain('ADD COLUMN IF NOT EXISTS secondary_positions TEXT[]');
      expect(ddl020).not.toMatch(/INSERT\s+INTO/i);
    });
  });
});
