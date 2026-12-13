// scripts/migrate-supabase-project.mjs
// Zero-Docker, zero-data-loss full migration engine for Tibyan Employee Hub:
//   OLD Supabase (bijibaewmhlbnzgnyuoe) -> NEW Supabase (gclbfgszstthdsbtwsjg)
//
// Migrates:
//   Stage 1: All SQL migrations in supabase/migrations/ (001..059) + extra-column parity check
//   Stage 2: auth.users (preserving UUIDs & bcrypt encrypted_password hashes), auth.identities, auth.mfa_factors
//   Stage 3: 100% of public.* tables in FK topological order + deferred self/cycle FKs + sequences + Vault push secrets
//   Stage 4: 100% of Storage buckets & binary files (via storage.objects introspection + Storage Admin API)
//   Stage 5: Full row-count & storage-object parity verification report
//
// Security:
//   - Credentials are read strictly from process.env (never written to disk or committed to git).
//   - Never prints raw secrets, passwords, tokens, or personal employee PII to stdout.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import {
  LEGACY_SOURCE_PROJECT_REF,
  TARGET_CANONICAL_PROJECT_REF,
  quoteIdent,
  injectPasswordIntoPostgresUri,
  validateDatabaseUrlsSafety,
  filterWritableColumns,
  serializePgParamValue,
  computeTableCopyOrder,
  computeSafeBatchSize,
  buildBatchInsertQuery,
  formatColumnTypeDdl,
} from './supabaseMigrationHelpers.mjs';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'supabase', 'migrations');
const WEB_PUSH_SECRETS_FILE = path.join(ROOT_DIR, '.web-push-secrets.json');

const ARGS = new Set(process.argv.slice(2));
const DRY_RUN = ARGS.has('--dry-run');
const VERIFY_ONLY = ARGS.has('--verify-only');
const SKIP_MIGRATIONS = ARGS.has('--skip-migrations');
const SKIP_STORAGE = ARGS.has('--skip-storage');
const FORCE = ARGS.has('--force');

function logSection(title) {
  console.log('\n=================================================================');
  console.log(`  ${title}`);
  console.log('=================================================================');
}

function logInfo(msg) {
  console.log(`[INFO] ${msg}`);
}

function logOk(msg) {
  console.log(`[OK]   ${msg}`);
}

function logWarn(msg) {
  console.warn(`[WARN] ${msg}`);
}

function logErr(msg) {
  console.error(`[ERR]  ${msg}`);
}

async function connectPg(connectionString, label) {
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 300_000,
    query_timeout: 300_000,
    connectionTimeoutMillis: 25_000,
  });
  try {
    await client.connect();
    const ver = await client.query('SELECT current_database() AS db, version() AS ver');
    const shortVer = String(ver.rows[0]?.ver || '').split(',')[0];
    logOk(`Terhubung ke ${label}: ${shortVer}`);
    return client;
  } catch (err) {
    const rawMsg = err?.message || String(err);
    const hint = /password authentication failed/i.test(rawMsg)
      ? ' (Periksa kembali Database Password proyek tersebut; jika lupa, reset lewat Project Settings -> Database -> Reset database password)'
      : /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED/i.test(rawMsg)
        ? ' (Pastikan memakai Method: Session pooler port 5432, bukan Direct connection IPv6)'
        : '';
    throw new Error(`Gagal terhubung ke ${label}: ${rawMsg}${hint}`);
  }
}

async function listSchemaTables(client, schema) {
  const res = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
    [schema]
  );
  return res.rows.map((r) => r.table_name);
}

async function getTableColumns(client, schema, table) {
  const res = await client.query(
    `SELECT column_name, data_type, udt_name, is_nullable, is_generated, generation_expression
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2
     ORDER BY ordinal_position`,
    [schema, table]
  );
  return res.rows;
}

async function getPrimaryKeyColumns(client, schema, table) {
  const res = await client.query(
    `SELECT a.attname AS column_name
     FROM pg_index i
     JOIN pg_class c ON c.oid = i.indrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
     WHERE i.indisprimary
       AND n.nspname = $1
       AND c.relname = $2
     ORDER BY array_position(i.indkey, a.attnum)`,
    [schema, table]
  );
  return res.rows.map((r) => r.column_name);
}

async function getPublicForeignKeyEdges(client) {
  const res = await client.query(
    `SELECT
       src.relname AS from_table,
       src_att.attname AS from_column,
       tgt.relname AS to_table,
       tgt_att.attname AS to_column,
       NOT src_att.attnotnull AS is_nullable
     FROM pg_constraint con
     JOIN pg_class src ON src.oid = con.conrelid
     JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
     JOIN pg_class tgt ON tgt.oid = con.confrelid
     JOIN pg_namespace tgt_ns ON tgt_ns.oid = tgt.relnamespace
     JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS cols(src_attnum, tgt_attnum, ord) ON true
     JOIN pg_attribute src_att ON src_att.attrelid = src.oid AND src_att.attnum = cols.src_attnum
     JOIN pg_attribute tgt_att ON tgt_att.attrelid = tgt.oid AND tgt_att.attnum = cols.tgt_attnum
     WHERE con.contype = 'f'
       AND src_ns.nspname = 'public'
       AND tgt_ns.nspname = 'public'`
  );
  return res.rows.map((r) => ({
    fromTable: r.from_table,
    fromColumn: r.from_column,
    toTable: r.to_table,
    toColumn: r.to_column,
    isNullable: Boolean(r.is_nullable),
  }));
}

async function getRowCount(client, schema, table) {
  const res = await client.query(
    `SELECT COUNT(*)::bigint AS cnt FROM ${quoteIdent(schema)}.${quoteIdent(table)}`
  );
  return Number(res.rows[0]?.cnt ?? 0);
}

async function applyMigrationsToNewDb(newClient) {
  logSection('STAGE 1: Menerapkan Skema Database (supabase/migrations/*.sql)');

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Direktori migrasi tidak ditemukan: ${MIGRATIONS_DIR}`);
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  logInfo(`Ditemukan ${files.length} file migrasi SQL.`);

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const fullPath = path.join(MIGRATIONS_DIR, file);
    const sql = fs.readFileSync(fullPath, 'utf-8');
    const stepLabel = `[${String(i + 1).padStart(2, '0')}/${files.length}] ${file}`;

    try {
      await newClient.query(sql);
      logOk(stepLabel);
    } catch (err) {
      logErr(`${stepLabel} GAGAL!`);
      logErr(`Pesan PostgreSQL: ${err?.message || String(err)}`);
      if (err?.detail) logErr(`Detail: ${err.detail}`);
      if (err?.hint) logErr(`Hint: ${err.hint}`);
      if (err?.where) logErr(`Context: ${err.where}`);
      throw err;
    }
  }
}

async function syncExtraPublicColumns(oldClient, newClient, commonTables) {
  let addedCount = 0;
  for (const table of commonTables) {
    const [oldCols, newCols] = await Promise.all([
      getTableColumns(oldClient, 'public', table),
      getTableColumns(newClient, 'public', table),
    ]);
    const newColSet = new Set(newCols.map((c) => c.column_name));
    for (const oldCol of oldCols) {
      const isGenerated = String(oldCol.is_generated ?? 'NEVER').toUpperCase() !== 'NEVER';
      if (isGenerated || newColSet.has(oldCol.column_name)) continue;

      const typeDdl = formatColumnTypeDdl(oldCol);
      logWarn(
        `Kolom tambahan terdeteksi pada DB lama: public.${table}.${oldCol.column_name} (${typeDdl}) — menambahkan ke DB baru...`
      );
      await newClient.query(
        `ALTER TABLE public.${quoteIdent(table)} ADD COLUMN IF NOT EXISTS ${quoteIdent(oldCol.column_name)} ${typeDdl}`
      );
      addedCount += 1;
    }
  }
  if (addedCount > 0) {
    logOk(`Menambahkan ${addedCount} kolom tambahan agar skema DB baru 100% identik dengan DB lama.`);
  }
}

async function copyTableData({
  oldClient,
  newClient,
  schema,
  table,
  deferredNullColumns = [],
  conflictMode = 'update',
}) {
  const [oldCols, newCols, pkCols] = await Promise.all([
    getTableColumns(oldClient, schema, table),
    getTableColumns(newClient, schema, table),
    getPrimaryKeyColumns(newClient, schema, table),
  ]);

  const writableCols = filterWritableColumns(oldCols, newCols);
  if (writableCols.length === 0) {
    logWarn(`${schema}.${table}: tidak ada kolom yang bisa ditulis, dilewati.`);
    return { copied: 0, deferredRows: [], pkCols, writableCols };
  }

  const selectColsSql = writableCols.map((c) => quoteIdent(c.column_name)).join(', ');
  const orderBySql =
    pkCols.length > 0 ? ` ORDER BY ${pkCols.map(quoteIdent).join(', ')}` : '';
  const selectRes = await oldClient.query(
    `SELECT ${selectColsSql} FROM ${quoteIdent(schema)}.${quoteIdent(table)}${orderBySql}`
  );
  const rows = selectRes.rows;
  if (rows.length === 0) {
    return { copied: 0, deferredRows: [], pkCols, writableCols };
  }

  const batchSize = computeSafeBatchSize(writableCols.length, 200);
  let copied = 0;

  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const query = buildBatchInsertQuery({
      schema,
      table,
      columns: writableCols,
      pkColumns: pkCols,
      rows: batch,
      deferredNullColumns,
      conflictMode,
    });
    if (!query) continue;
    await newClient.query(query.sql, query.values);
    copied += batch.length;
  }

  // Capture rows that had non-null values in deferred FK columns so we can backfill them
  const deferredRows = [];
  if (deferredNullColumns.length > 0 && pkCols.length > 0) {
    for (const row of rows) {
      const hasNonNullDeferred = deferredNullColumns.some(
        (colName) => row[colName] !== null && row[colName] !== undefined
      );
      if (hasNonNullDeferred) {
        deferredRows.push(row);
      }
    }
  }

  return { copied, deferredRows, pkCols, writableCols };
}

async function applyDeferredFkUpdates(newClient, schema, table, deferredCols, deferredRows, pkCols, writableCols) {
  if (!deferredRows.length || !deferredCols.length || !pkCols.length) return 0;

  const colMetaMap = new Map(writableCols.map((c) => [c.column_name, c]));
  let updated = 0;

  for (const row of deferredRows) {
    const setClauses = [];
    const params = [];

    for (const colName of deferredCols) {
      if (row[colName] === null || row[colName] === undefined) continue;
      params.push(serializePgParamValue(row[colName], colMetaMap.get(colName)));
      setClauses.push(`${quoteIdent(colName)} = $${params.length}`);
    }
    if (setClauses.length === 0) continue;

    const whereClauses = [];
    for (const pk of pkCols) {
      params.push(serializePgParamValue(row[pk], colMetaMap.get(pk)));
      whereClauses.push(`${quoteIdent(pk)} = $${params.length}`);
    }

    const sql = `UPDATE ${quoteIdent(schema)}.${quoteIdent(table)} SET ${setClauses.join(', ')} WHERE ${whereClauses.join(' AND ')}`;
    await newClient.query(sql, params);
    updated += 1;
  }

  return updated;
}

async function resetPublicSequences(newClient) {
  const res = await newClient.query(
    `SELECT
       t.relname AS table_name,
       a.attname AS column_name,
       pg_get_serial_sequence(format('%I.%I', n.nspname, t.relname), a.attname) AS seq_name
     FROM pg_class t
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN pg_attribute a ON a.attrelid = t.oid
     WHERE n.nspname = 'public'
       AND t.relkind = 'r'
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND pg_get_serial_sequence(format('%I.%I', n.nspname, t.relname), a.attname) IS NOT NULL`
  );

  for (const row of res.rows) {
    const maxRes = await newClient.query(
      `SELECT COALESCE(MAX(${quoteIdent(row.column_name)}), 0)::bigint AS max_val FROM public.${quoteIdent(row.table_name)}`
    );
    const maxVal = Number(maxRes.rows[0]?.max_val ?? 0);
    if (maxVal > 0) {
      await newClient.query(`SELECT setval($1, $2, true)`, [row.seq_name, maxVal]);
    }
  }
  if (res.rows.length > 0) {
    logOk(`Berhasil menyinkronkan ${res.rows.length} PostgreSQL sequence pada schema public.`);
  }
}

async function configurePushVaultSecrets(newClient, newSupabaseUrl) {
  if (!fs.existsSync(WEB_PUSH_SECRETS_FILE)) {
    logWarn('.web-push-secrets.json tidak ditemukan — melewati konfigurasi otomatis Vault push_webhook_secret.');
    return;
  }

  let secrets;
  try {
    secrets = JSON.parse(fs.readFileSync(WEB_PUSH_SECRETS_FILE, 'utf-8'));
  } catch {
    logWarn('Gagal membaca .web-push-secrets.json — melewati konfigurasi otomatis Vault.');
    return;
  }

  const webhookSecret = String(secrets?.PUSH_WEBHOOK_SECRET || '').trim();
  const targetUrl = String(newSupabaseUrl || `https://${TARGET_CANONICAL_PROJECT_REF}.supabase.co`).replace(/\/+$/, '');
  if (!webhookSecret || !targetUrl) {
    return;
  }

  try {
    await newClient.query(
      `DELETE FROM vault.secrets WHERE name IN ('project_url', 'push_webhook_secret')`
    );
    await newClient.query(`SELECT vault.create_secret($1, 'project_url')`, [targetUrl]);
    await newClient.query(`SELECT vault.create_secret($1, 'push_webhook_secret')`, [webhookSecret]);
    logOk(`Vault secrets ('project_url' & 'push_webhook_secret') berhasil diatur untuk ${targetUrl}.`);
  } catch (err) {
    logWarn(
      `Konfigurasi otomatis Vault dilewati (${err?.message || 'akses vault terbatas'}). Anda bisa menjalankannya manual di SQL Editor bila diperlukan.`
    );
  }
}

async function migrateStorageBucketsAndFiles(oldClient, newClient) {
  logSection('STAGE 4: Migrasi Storage Buckets & Seluruh File Biner');

  const bucketsRes = await oldClient.query(
    `SELECT id, name, public, file_size_limit, allowed_mime_types
     FROM storage.buckets
     ORDER BY id`
  );
  const buckets = bucketsRes.rows;

  const objectsRes = await oldClient.query(
    `SELECT bucket_id, name, metadata
     FROM storage.objects
     ORDER BY bucket_id, name`
  );
  const objects = objectsRes.rows;

  logInfo(`Storage DB lama: ${buckets.length} bucket, ${objects.length} file objek.`);

  if (buckets.length === 0 && objects.length === 0) {
    logOk('Tidak ada bucket atau file Storage pada DB lama — selesai.');
    return { bucketsProcessed: 0, filesCopied: 0, filesFailed: 0 };
  }

  const oldSupabaseUrl = (
    process.env.OLD_SUPABASE_URL || `https://${LEGACY_SOURCE_PROJECT_REF}.supabase.co`
  ).replace(/\/+$/, '');
  const newSupabaseUrl = (
    process.env.NEW_SUPABASE_URL || `https://${TARGET_CANONICAL_PROJECT_REF}.supabase.co`
  ).replace(/\/+$/, '');
  const oldServiceKey = (process.env.OLD_SUPABASE_SERVICE_KEY || '').trim();
  const newSecretKey = (process.env.NEW_SUPABASE_SECRET_KEY || '').trim();

  if (!oldServiceKey || !newSecretKey) {
    throw new Error(
      `Ditemukan ${buckets.length} bucket dan ${objects.length} file di Storage lama, tetapi OLD_SUPABASE_SERVICE_KEY atau NEW_SUPABASE_SECRET_KEY belum diisi.`
    );
  }

  const oldStorageClient = createClient(oldSupabaseUrl, oldServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const newStorageClient = createClient(newSupabaseUrl, newSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Ensure every bucket exists on NEW project with identical settings
  const { data: existingNewBuckets } = await newStorageClient.storage.listBuckets();
  const existingBucketIds = new Set((existingNewBuckets || []).map((b) => b.id));

  for (const bucket of buckets) {
    if (existingBucketIds.has(bucket.id)) {
      logInfo(`Bucket "${bucket.id}" sudah ada di proyek baru.`);
      continue;
    }
    const { error } = await newStorageClient.storage.createBucket(bucket.id, {
      public: Boolean(bucket.public),
      fileSizeLimit: bucket.file_size_limit ?? undefined,
      allowedMimeTypes: Array.isArray(bucket.allowed_mime_types)
        ? bucket.allowed_mime_types
        : undefined,
    });
    if (error && !String(error.message || '').toLowerCase().includes('already exists')) {
      throw new Error(`Gagal membuat bucket "${bucket.id}" di proyek baru: ${error.message}`);
    }
    logOk(`Bucket "${bucket.id}" berhasil dibuat (public=${Boolean(bucket.public)}).`);
  }

  // Copy every object binary with retry
  let filesCopied = 0;
  let filesFailed = 0;

  for (let idx = 0; idx < objects.length; idx += 1) {
    const obj = objects[idx];
    const contentType =
      obj?.metadata?.mimetype ||
      obj?.metadata?.contentType ||
      'application/octet-stream';

    let uploaded = false;
    let lastError = '';

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const { data: blob, error: dlErr } = await oldStorageClient.storage
          .from(obj.bucket_id)
          .download(obj.name);
        if (dlErr || !blob) {
          throw new Error(dlErr?.message || 'download returned empty blob');
        }

        const buffer = Buffer.from(await blob.arrayBuffer());
        const { error: ulErr } = await newStorageClient.storage
          .from(obj.bucket_id)
          .upload(obj.name, buffer, {
            upsert: true,
            contentType,
          });
        if (ulErr) {
          throw new Error(ulErr.message);
        }
        uploaded = true;
        break;
      } catch (err) {
        lastError = err?.message || String(err);
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, attempt * 1000));
        }
      }
    }

    if (uploaded) {
      filesCopied += 1;
      if (filesCopied % 25 === 0 || filesCopied === objects.length) {
        logInfo(`Progres Storage: ${filesCopied}/${objects.length} file disalin...`);
      }
    } else {
      filesFailed += 1;
      logErr(`Gagal menyalin objek #${idx + 1} pada bucket "${obj.bucket_id}": ${lastError}`);
    }
  }

  logOk(
    `Storage selesai: ${buckets.length} bucket dipastikan ada, ${filesCopied}/${objects.length} file berhasil disalin, ${filesFailed} gagal.`
  );

  // Verify storage.objects counts in NEW DB
  const newObjCount = await getRowCount(newClient, 'storage', 'objects');
  logInfo(`Total storage.objects di DB baru sekarang: ${newObjCount} (DB lama: ${objects.length}).`);

  return { bucketsProcessed: buckets.length, filesCopied, filesFailed };
}

async function runParityVerification(oldClient, newClient) {
  logSection('STAGE 5: Verifikasi Paritas Data (DB Lama vs DB Baru)');

  const mismatches = [];
  const reportRows = [];

  const checkCount = async (schema, table) => {
    const [oldCnt, newCnt] = await Promise.all([
      getRowCount(oldClient, schema, table),
      getRowCount(newClient, schema, table),
    ]);
    const status = oldCnt === newCnt ? 'MATCH' : 'MISMATCH';
    reportRows.push({ name: `${schema}.${table}`, oldCnt, newCnt, status });
    if (status === 'MISMATCH') {
      mismatches.push({ name: `${schema}.${table}`, oldCnt, newCnt });
    }
  };

  // 1. Auth core tables
  for (const authTbl of ['users', 'identities']) {
    await checkCount('auth', authTbl);
  }

  // 2. All public tables
  const [oldPublicTables, newPublicTables] = await Promise.all([
    listSchemaTables(oldClient, 'public'),
    listSchemaTables(newClient, 'public'),
  ]);
  const newPublicSet = new Set(newPublicTables);
  for (const tbl of oldPublicTables) {
    if (!newPublicSet.has(tbl)) {
      mismatches.push({ name: `public.${tbl}`, oldCnt: 'EXISTS', newCnt: 'MISSING' });
      reportRows.push({ name: `public.${tbl}`, oldCnt: 'EXISTS', newCnt: 'MISSING', status: 'MISMATCH' });
      continue;
    }
    await checkCount('public', tbl);
  }

  // 3. Storage counts (when storage not skipped)
  if (!SKIP_STORAGE) {
    await checkCount('storage', 'buckets');
    await checkCount('storage', 'objects');
  }

  console.log('');
  console.log('Tabel / Koleksi                                 |  Lama  |  Baru  | Status');
  console.log('------------------------------------------------+--------+--------+---------');
  for (const row of reportRows) {
    const namePad = row.name.padEnd(47, ' ');
    const oldPad = String(row.oldCnt).padStart(6, ' ');
    const newPad = String(row.newCnt).padStart(6, ' ');
    console.log(`${namePad} | ${oldPad} | ${newPad} | ${row.status}`);
  }
  console.log('------------------------------------------------+--------+--------+---------');

  if (mismatches.length === 0) {
    logOk(`VERIFIKASI 100% LULUS! Seluruh ${reportRows.length} tabel/koleksi memiliki jumlah baris IDENTIK.`);
    return true;
  }

  logErr(`Ditemukan ${mismatches.length} perbedaan jumlah baris:`);
  for (const m of mismatches) {
    logErr(`  - ${m.name}: Lama=${m.oldCnt}, Baru=${m.newCnt}`);
  }
  return false;
}

async function main() {
  logSection('TIBYAN EMPLOYEE HUB — FULL SUPABASE MIGRATION ENGINE (ZERO-DOCKER)');
  logInfo(
    `Mode: ${DRY_RUN ? 'DRY-RUN (baca saja)' : VERIFY_ONLY ? 'VERIFY-ONLY' : 'FULL MIGRATION'}`
  );

  const oldDbUrl = injectPasswordIntoPostgresUri(
    process.env.OLD_DATABASE_URL || '',
    process.env.OLD_DATABASE_PASSWORD || ''
  );
  const newDbUrl = injectPasswordIntoPostgresUri(
    process.env.NEW_DATABASE_URL || '',
    process.env.NEW_DATABASE_PASSWORD || ''
  );

  const safety = validateDatabaseUrlsSafety(oldDbUrl, newDbUrl);
  if (!safety.ok) {
    logErr(safety.error);
    process.exit(1);
  }
  logOk(
    `Validasi keamanan URI lulus (Sumber: ${safety.oldRef || 'custom-old'} -> Target: ${safety.newRef || 'custom-new'}).`
  );

  let oldClient;
  let newClient;
  const disabledPublicTriggers = [];
  let disabledAuthTrigger = false;

  try {
    oldClient = await connectPg(oldDbUrl, 'Database LAMA (Sumber)');
    newClient = await connectPg(newDbUrl, 'Database BARU (Target)');

    const oldAuthUsersCount = await getRowCount(oldClient, 'auth', 'users');
    const newAuthUsersCount = await getRowCount(newClient, 'auth', 'users');
    const oldPublicTables = await listSchemaTables(oldClient, 'public');
    const oldStorageBuckets = await getRowCount(oldClient, 'storage', 'buckets');
    const oldStorageObjects = await getRowCount(oldClient, 'storage', 'objects');

    logInfo(
      `Ringkasan DB LAMA: ${oldAuthUsersCount} auth.users, ${oldPublicTables.length} tabel public, ${oldStorageBuckets} bucket Storage, ${oldStorageObjects} file Storage.`
    );
    logInfo(`Ringkasan DB BARU saat ini: ${newAuthUsersCount} auth.users.`);

    if (VERIFY_ONLY) {
      const ok = await runParityVerification(oldClient, newClient);
      process.exit(ok ? 0 : 1);
    }

    if (DRY_RUN) {
      logSection('DRY-RUN: Inventarisasi Lengkap DB LAMA (Tanpa Menulis ke DB Baru)');
      const fkEdges = await getPublicForeignKeyEdges(oldClient);
      const { ordered, deferredFkUpdates } = computeTableCopyOrder(oldPublicTables, fkEdges);
      let totalPublicRows = 0;
      for (const tbl of ordered) {
        const cnt = await getRowCount(oldClient, 'public', tbl);
        totalPublicRows += cnt;
        const deferredNote = deferredFkUpdates[tbl]?.length
          ? ` [deferred FK: ${deferredFkUpdates[tbl].join(', ')}]`
          : '';
        console.log(`  - public.${tbl.padEnd(36, ' ')} : ${String(cnt).padStart(6, ' ')} baris${deferredNote}`);
      }
      logOk(
        `DRY-RUN selesai. Total ${oldAuthUsersCount} akun auth + ${totalPublicRows} baris di ${ordered.length} tabel public + ${oldStorageObjects} file Storage siap dimigrasi.`
      );
      return;
    }

    if (newAuthUsersCount > 10 && !FORCE) {
      throw new Error(
        `Database BARU sudah memiliki ${newAuthUsersCount} akun di auth.users! Jalankan ulang dengan flag --force jika Anda benar-benar ingin menimpa ulang DB baru.`
      );
    }

    // STAGE 1: Apply all SQL migrations to NEW DB
    if (!SKIP_MIGRATIONS) {
      await applyMigrationsToNewDb(newClient);
    } else {
      logWarn('Melewati Stage 1 (--skip-migrations aktif).');
    }

    // Discover public tables & ensure schema column parity
    const newPublicTables = await listSchemaTables(newClient, 'public');
    const newPublicSet = new Set(newPublicTables);
    const commonPublicTables = oldPublicTables.filter((t) => newPublicSet.has(t));
    const missingInNew = oldPublicTables.filter((t) => !newPublicSet.has(t));
    if (missingInNew.length > 0) {
      logWarn(
        `Tabel pada DB lama yang tidak ada di skema migrasi baru (${missingInNew.length}): ${missingInNew.join(', ')}`
      );
    }

    await syncExtraPublicColumns(oldClient, newClient, commonPublicTables);

    // STAGE 2: Disable user triggers, clear migration-seeded rows, copy auth.*
    logSection('STAGE 2: Migrasi Akun Autentikasi (auth.users & auth.identities)');

    try {
      await newClient.query(`ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created`);
      disabledAuthTrigger = true;
      logOk('Trigger on_auth_user_created sementara dinonaktifkan untuk impor 1:1.');
    } catch (err) {
      logWarn(`Tidak dapat menonaktifkan on_auth_user_created (${err?.message}); melanjutkan dengan pembersihan aman.`);
    }

    for (const tbl of newPublicTables) {
      await newClient.query(`ALTER TABLE public.${quoteIdent(tbl)} DISABLE TRIGGER USER`);
      disabledPublicTriggers.push(tbl);
    }
    logOk(`Menonaktifkan sementara trigger USER pada ${disabledPublicTriggers.length} tabel public.`);

    if (newPublicTables.length > 0) {
      const truncateList = newPublicTables.map((t) => `public.${quoteIdent(t)}`).join(', ');
      await newClient.query(`TRUNCATE TABLE ${truncateList} RESTART IDENTITY CASCADE`);
      logOk('Membersihkan baris bootstrap bawaan migrasi di schema public sebelum salin 1:1.');
    }

    if (oldAuthUsersCount > 0) {
      await newClient.query(`DELETE FROM auth.identities`);
      await newClient.query(`DELETE FROM auth.users`);
      logOk('Membersihkan baris bootstrap auth.users/auth.identities pada DB baru.');

      const usersCopy = await copyTableData({
        oldClient,
        newClient,
        schema: 'auth',
        table: 'users',
        conflictMode: 'update',
      });
      logOk(`auth.users: ${usersCopy.copied} akun berhasil disalin (UUID & hash password terjaga 100%).`);

      const identitiesCopy = await copyTableData({
        oldClient,
        newClient,
        schema: 'auth',
        table: 'identities',
        conflictMode: 'update',
      });
      logOk(`auth.identities: ${identitiesCopy.copied} identitas login berhasil disalin.`);

      // Optional MFA factors if any exist
      const oldAuthTables = new Set(await listSchemaTables(oldClient, 'auth'));
      const newAuthTables = new Set(await listSchemaTables(newClient, 'auth'));
      if (oldAuthTables.has('mfa_factors') && newAuthTables.has('mfa_factors')) {
        const mfaCount = await getRowCount(oldClient, 'auth', 'mfa_factors');
        if (mfaCount > 0) {
          const mfaCopy = await copyTableData({
            oldClient,
            newClient,
            schema: 'auth',
            table: 'mfa_factors',
            conflictMode: 'update',
          });
          logOk(`auth.mfa_factors: ${mfaCopy.copied} faktor MFA berhasil disalin.`);
        }
      }

      // If on_auth_user_created could not be disabled and auto-inserted rows into public.*, clear again
      if (!disabledAuthTrigger && newPublicTables.length > 0) {
        const truncateList = newPublicTables.map((t) => `public.${quoteIdent(t)}`).join(', ');
        await newClient.query(`TRUNCATE TABLE ${truncateList} RESTART IDENTITY CASCADE`);
      }
    } else {
      logWarn('auth.users di DB lama kosong (0 baris).');
    }

    // STAGE 3: Copy ALL public.* tables in FK topological order
    logSection('STAGE 3: Migrasi Seluruh Data Tabel public.* (Urutan Foreign Key)');

    const fkEdges = await getPublicForeignKeyEdges(newClient);
    const { ordered, deferredFkUpdates } = computeTableCopyOrder(commonPublicTables, fkEdges);
    const pendingDeferred = [];

    for (const tbl of ordered) {
      const deferredCols = deferredFkUpdates[tbl] || [];
      const conflictMode = tbl === 'audit_logs' ? 'nothing' : 'update';
      const result = await copyTableData({
        oldClient,
        newClient,
        schema: 'public',
        table: tbl,
        deferredNullColumns: deferredCols,
        conflictMode,
      });
      logOk(`public.${tbl.padEnd(34, ' ')} -> ${result.copied} baris disalin.`);
      if (result.deferredRows.length > 0) {
        pendingDeferred.push({
          table: tbl,
          deferredCols,
          deferredRows: result.deferredRows,
          pkCols: result.pkCols,
          writableCols: result.writableCols,
        });
      }
    }

    // Apply deferred self/cycle FK updates
    for (const item of pendingDeferred) {
      const updCount = await applyDeferredFkUpdates(
        newClient,
        'public',
        item.table,
        item.deferredCols,
        item.deferredRows,
        item.pkCols,
        item.writableCols
      );
      logOk(`Deferred FK backfill public.${item.table}: ${updCount} baris diperbarui.`);
    }

    // Reset PostgreSQL sequences
    await resetPublicSequences(newClient);

    // Re-enable all user triggers BEFORE Stage 4 & 5
    for (const tbl of disabledPublicTriggers.splice(0)) {
      await newClient.query(`ALTER TABLE public.${quoteIdent(tbl)} ENABLE TRIGGER USER`);
    }
    if (disabledAuthTrigger) {
      await newClient.query(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created`);
      disabledAuthTrigger = false;
    }
    logOk('Seluruh trigger audit, RLS guard, & provisioning telah diaktifkan kembali.');

    // Configure Supabase Vault secrets for pg_net push dispatch
    await configurePushVaultSecrets(newClient, process.env.NEW_SUPABASE_URL);

    // STAGE 4: Storage Buckets & Binary Files
    if (!SKIP_STORAGE) {
      const storageRes = await migrateStorageBucketsAndFiles(oldClient, newClient);
      if (storageRes.filesFailed > 0) {
        throw new Error(`Terdapat ${storageRes.filesFailed} file Storage yang gagal disalin.`);
      }
    } else {
      logWarn('Melewati Stage 4 (--skip-storage aktif).');
    }

    // STAGE 5: Parity Verification
    const parityPassed = await runParityVerification(oldClient, newClient);
    if (!parityPassed) {
      process.exit(1);
    }

    logSection('MIGRASI SUPABASE SELESAI DENGAN SUKSES 100%');
  } finally {
    // Safety net: ALWAYS re-enable triggers even if an error occurred midway
    if (newClient) {
      for (const tbl of disabledPublicTriggers) {
        try {
          await newClient.query(`ALTER TABLE public.${quoteIdent(tbl)} ENABLE TRIGGER USER`);
        } catch {
          // ignore cleanup failure on broken connection
        }
      }
      if (disabledAuthTrigger) {
        try {
          await newClient.query(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created`);
        } catch {
          // ignore cleanup failure on broken connection
        }
      }
      try {
        await newClient.end();
      } catch {
        // ignore close error
      }
    }
    if (oldClient) {
      try {
        await oldClient.end();
      } catch {
        // ignore close error
      }
    }
  }
}

main().catch((err) => {
  logErr(`Migrasi berhenti karena error: ${err?.message || String(err)}`);
  process.exit(1);
});
