// scripts/supabaseMigrationHelpers.mjs
// Pure helper utilities for zero-Docker, zero-data-loss Supabase PostgreSQL & Storage migration.

export const LEGACY_SOURCE_PROJECT_REF = 'bijibaewmhlbnzgnyuoe';
export const TARGET_CANONICAL_PROJECT_REF = 'gclbfgszstthdsbtwsjg';

/**
 * Safely double-quotes a PostgreSQL identifier.
 */
export function quoteIdent(identifier) {
  const str = String(identifier ?? '').trim();
  if (!str) {
    throw new Error('PostgreSQL identifier cannot be empty');
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Extracts Supabase project ref from either a Postgres connection URI
 * (e.g. postgres://postgres.<ref>:pwd@aws-0-...pooler.supabase.com:5432/postgres
 *  or postgres://postgres:pwd@db.<ref>.supabase.co:5432/postgres)
 * or a Supabase HTTP URL (https://<ref>.supabase.co).
 */
export function extractSupabaseRefFromUri(rawUri) {
  const input = String(rawUri ?? '').trim();
  if (!input) return null;

  // 1. Direct DB hostname: db.<ref>.supabase.co
  const directDbMatch = input.match(/db\.([a-z0-9]{12,32})\.supabase\.co/i);
  if (directDbMatch) return directDbMatch[1].toLowerCase();

  // 2. Pooler username: postgres.<ref>:
  const poolerUserMatch = input.match(/postgres\.([a-z0-9]{12,32})(?:[:@])/i);
  if (poolerUserMatch) return poolerUserMatch[1].toLowerCase();

  // 3. HTTP project URL: https://<ref>.supabase.co
  const httpMatch = input.match(/https?:\/\/([a-z0-9]{12,32})\.supabase\.co/i);
  if (httpMatch) return httpMatch[1].toLowerCase();

  return null;
}

/**
 * Safely injects a raw database password into a Postgres URI template (such as Supabase's
 * `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-...pooler.supabase.com:5432/postgres`),
 * automatically URL-encoding special characters (`@`, `#`, `$`, `%`, `:`, `/`, `?`, `&`, `+`).
 */
export function injectPasswordIntoPostgresUri(rawUri, rawPassword) {
  const uri = String(rawUri ?? '').trim();
  const pwd = String(rawPassword ?? '').trim();
  if (!uri || !pwd) return uri;

  const encodedPwd = encodeURIComponent(pwd);
  if (/\[YOUR-PASSWORD\]/i.test(uri)) {
    return uri.replace(/\[YOUR-PASSWORD\]/gi, encodedPwd);
  }

  // Replace existing password segment between first `:` after scheme and last `@`
  const schemeMatch = uri.match(/^(postgres(?:ql)?:\/\/)/i);
  if (!schemeMatch) return uri;

  const scheme = schemeMatch[1];
  const rest = uri.slice(scheme.length);
  const atIndex = rest.lastIndexOf('@');
  if (atIndex === -1) return uri;

  const userInfo = rest.slice(0, atIndex);
  const hostAndPath = rest.slice(atIndex + 1);
  const colonIndex = userInfo.indexOf(':');
  const username = colonIndex === -1 ? userInfo : userInfo.slice(0, colonIndex);
  return `${scheme}${username}:${encodedPwd}@${hostAndPath}`;
}

/**
 * Validates OLD and NEW database URIs before any destructive/write action so
 * it is impossible to accidentally point NEW_DATABASE_URL at the OLD database.
 */
export function validateDatabaseUrlsSafety(oldUrl, newUrl, options = {}) {
  const cleanOld = String(oldUrl ?? '').trim();
  const cleanNew = String(newUrl ?? '').trim();

  if (!/^postgres(ql)?:\/\//i.test(cleanOld)) {
    return {
      ok: false,
      error: 'OLD_DATABASE_URL harus berupa Postgres URI yang valid (postgresql://... atau postgres://...).',
    };
  }
  if (!/^postgres(ql)?:\/\//i.test(cleanNew)) {
    return {
      ok: false,
      error: 'NEW_DATABASE_URL harus berupa Postgres URI yang valid (postgresql://... atau postgres://...).',
    };
  }
  if (/\[YOUR-PASSWORD\]/i.test(cleanOld)) {
    return {
      ok: false,
      error: 'OLD_DATABASE_URL masih berisi placeholder [YOUR-PASSWORD]. Masukkan password database proyek LAMA.',
    };
  }
  if (/\[YOUR-PASSWORD\]/i.test(cleanNew)) {
    return {
      ok: false,
      error: 'NEW_DATABASE_URL masih berisi placeholder [YOUR-PASSWORD]. Masukkan password database proyek BARU.',
    };
  }
  if (cleanOld === cleanNew) {
    return {
      ok: false,
      error: 'KEAMANAN: OLD_DATABASE_URL dan NEW_DATABASE_URL identik! Migrasi dibatalkan agar database lama tidak tertimpa.',
    };
  }

  const oldRef = extractSupabaseRefFromUri(cleanOld);
  const newRef = extractSupabaseRefFromUri(cleanNew);

  if (oldRef && newRef && oldRef === newRef) {
    return {
      ok: false,
      error: `KEAMANAN: OLD_DATABASE_URL dan NEW_DATABASE_URL sama-sama merujuk ke proyek "${oldRef}"! Migrasi dibatalkan.`,
    };
  }

  const forbiddenTargetRef = options.forbiddenTargetRef ?? LEGACY_SOURCE_PROJECT_REF;
  if (forbiddenTargetRef && newRef === forbiddenTargetRef) {
    return {
      ok: false,
      error: `KEAMANAN: NEW_DATABASE_URL merujuk ke proyek LAMA (${forbiddenTargetRef})! Pastikan Anda tidak tertukar antara URI lama dan baru.`,
    };
  }

  return {
    ok: true,
    oldRef,
    newRef,
  };
}

/**
 * Intersects columns between source and target tables while skipping PostgreSQL
 * GENERATED ALWAYS columns (e.g. auth.users.confirmed_at, auth.identities.email).
 */
export function filterWritableColumns(oldColumns, newColumns) {
  const newByName = new Map();
  for (const col of newColumns) {
    const isGenerated =
      String(col.is_generated ?? 'NEVER').toUpperCase() !== 'NEVER' ||
      Boolean(col.generation_expression);
    if (!isGenerated) {
      newByName.set(col.column_name, col);
    }
  }

  const result = [];
  for (const oldCol of oldColumns) {
    const targetCol = newByName.get(oldCol.column_name);
    if (!targetCol) continue;
    result.push({
      column_name: targetCol.column_name,
      data_type: targetCol.data_type || oldCol.data_type || 'text',
      udt_name: targetCol.udt_name || oldCol.udt_name || 'text',
      is_nullable: String(targetCol.is_nullable ?? 'YES').toUpperCase() === 'YES',
    });
  }
  return result;
}

/**
 * Formats a JS value read from `pg` so it can be safely re-bound into a parameterized
 * INSERT/UPDATE statement without triggering node-postgres JSONB array mis-serialization.
 */
export function serializePgParamValue(value, colMeta) {
  if (value === null || value === undefined) {
    return null;
  }

  const udt = String(colMeta?.udt_name ?? '').toLowerCase();
  const dataType = String(colMeta?.data_type ?? '').toLowerCase();

  // CRITICAL node-postgres safeguard: JS arrays passed for json/jsonb columns would
  // otherwise be serialized as Postgres array literals `{...}` instead of JSON `[...]`.
  if (udt === 'jsonb' || udt === 'json' || dataType === 'jsonb' || dataType === 'json') {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  // PostgreSQL native arrays (e.g., text[], uuid[], int4[]): pass JS array directly.
  if (dataType === 'array' || udt.startsWith('_')) {
    return value;
  }

  return value;
}

/**
 * Computes a parent-before-child topological table copy order from foreign key edges.
 * - Ignores self-referencing FKs during topological sort and reports them in `deferredFkUpdates`
 *   so rows can be inserted with NULL self-FK first and backfilled afterwards.
 * - Breaks mutual FK cycles deterministically by deferring nullable cycle edges.
 *
 * @param {string[]} tableNames
 * @param {Array<{ fromTable: string, fromColumn: string, toTable: string, toColumn: string, isNullable?: boolean }>} fkEdges
 */
export function computeTableCopyOrder(tableNames, fkEdges) {
  const uniqueTables = Array.from(new Set(tableNames)).sort();
  const tableSet = new Set(uniqueTables);

  const deferredFkColumnsByTable = new Map();
  const addDeferred = (table, col) => {
    if (!deferredFkColumnsByTable.has(table)) {
      deferredFkColumnsByTable.set(table, new Set());
    }
    deferredFkColumnsByTable.get(table).add(col);
  };

  // Build adjacency: parent -> Set(children)
  const childrenByParent = new Map();
  const inDegree = new Map();
  for (const t of uniqueTables) {
    childrenByParent.set(t, new Set());
    inDegree.set(t, 0);
  }

  const activeEdges = [];
  for (const edge of fkEdges) {
    if (!tableSet.has(edge.fromTable) || !tableSet.has(edge.toTable)) continue;
    if (edge.fromTable === edge.toTable) {
      // Self-referencing FK: defer nullable column so rows insert in any order
      if (edge.isNullable !== false) {
        addDeferred(edge.fromTable, edge.fromColumn);
      }
      continue;
    }
    activeEdges.push(edge);
    const childSet = childrenByParent.get(edge.toTable);
    if (!childSet.has(edge.fromTable)) {
      childSet.add(edge.fromTable);
      inDegree.set(edge.fromTable, (inDegree.get(edge.fromTable) || 0) + 1);
    }
  }

  const ordered = [];
  const remaining = new Set(uniqueTables);

  while (remaining.size > 0) {
    const ready = Array.from(remaining)
      .filter((t) => (inDegree.get(t) || 0) === 0)
      .sort();

    if (ready.length > 0) {
      const next = ready[0];
      ordered.push(next);
      remaining.delete(next);
      for (const child of childrenByParent.get(next) || []) {
        if (remaining.has(child)) {
          inDegree.set(child, Math.max(0, (inDegree.get(child) || 0) - 1));
        }
      }
      continue;
    }

    // Cycle detected among `remaining` tables: pick a table with the lowest in-degree
    // (preferring one whose incoming edges from `remaining` are nullable) and defer those FK columns.
    const cycleCandidates = Array.from(remaining).sort((a, b) => {
      const aIncoming = activeEdges.filter((e) => e.fromTable === a && remaining.has(e.toTable));
      const bIncoming = activeEdges.filter((e) => e.fromTable === b && remaining.has(e.toTable));
      const aAllNullable = aIncoming.every((e) => e.isNullable !== false) ? 0 : 1;
      const bAllNullable = bIncoming.every((e) => e.isNullable !== false) ? 0 : 1;
      if (aAllNullable !== bAllNullable) return aAllNullable - bAllNullable;
      return (inDegree.get(a) || 0) - (inDegree.get(b) || 0) || a.localeCompare(b);
    });

    const chosen = cycleCandidates[0];
    for (const edge of activeEdges) {
      if (edge.fromTable === chosen && remaining.has(edge.toTable) && edge.isNullable !== false) {
        addDeferred(chosen, edge.fromColumn);
      }
    }

    ordered.push(chosen);
    remaining.delete(chosen);
    for (const child of childrenByParent.get(chosen) || []) {
      if (remaining.has(child)) {
        inDegree.set(child, Math.max(0, (inDegree.get(child) || 0) - 1));
      }
    }
  }

  const deferredFkUpdates = {};
  for (const [tbl, colSet] of deferredFkColumnsByTable.entries()) {
    deferredFkUpdates[tbl] = Array.from(colSet).sort();
  }

  return { ordered, deferredFkUpdates };
}

/**
 * Computes a safe batch size respecting PostgreSQL's 65,535 bind parameter cap.
 */
export function computeSafeBatchSize(columnCount, maxRowsPerBatch = 200) {
  const safeCols = Math.max(1, Number(columnCount) || 1);
  return Math.max(1, Math.min(maxRowsPerBatch, Math.floor(30000 / safeCols)));
}

/**
 * Builds a parameterized batch INSERT (with optional ON CONFLICT upsert/nothing)
 * for a slice of rows. Optionally nulls out deferred FK columns on initial insert.
 */
export function buildBatchInsertQuery({
  schema,
  table,
  columns,
  pkColumns = [],
  rows,
  deferredNullColumns = [],
  conflictMode = 'update', // 'update' | 'nothing' | 'none'
}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  const deferredSet = new Set(deferredNullColumns);
  const colNamesSql = columns.map((c) => quoteIdent(c.column_name)).join(', ');
  const values = [];
  const tuplesSql = [];

  for (const row of rows) {
    const placeholders = [];
    for (const col of columns) {
      const rawVal = deferredSet.has(col.column_name) ? null : row[col.column_name];
      values.push(serializePgParamValue(rawVal, col));
      const idx = values.length;
      const udt = String(col.udt_name ?? '').toLowerCase();
      if (udt === 'jsonb') {
        placeholders.push(`$${idx}::jsonb`);
      } else if (udt === 'json') {
        placeholders.push(`$${idx}::json`);
      } else {
        placeholders.push(`$${idx}`);
      }
    }
    tuplesSql.push(`(${placeholders.join(', ')})`);
  }

  let conflictClause = '';
  const validPkCols = pkColumns.filter((pk) => columns.some((c) => c.column_name === pk));

  if (conflictMode === 'nothing') {
    conflictClause =
      validPkCols.length > 0
        ? ` ON CONFLICT (${validPkCols.map(quoteIdent).join(', ')}) DO NOTHING`
        : ' ON CONFLICT DO NOTHING';
  } else if (conflictMode === 'update' && validPkCols.length > 0) {
    const pkSet = new Set(validPkCols);
    const updateCols = columns.filter((c) => !pkSet.has(c.column_name));
    if (updateCols.length > 0) {
      const setSql = updateCols
        .map((c) => `${quoteIdent(c.column_name)} = EXCLUDED.${quoteIdent(c.column_name)}`)
        .join(', ');
      conflictClause = ` ON CONFLICT (${validPkCols.map(quoteIdent).join(', ')}) DO UPDATE SET ${setSql}`;
    } else {
      conflictClause = ` ON CONFLICT (${validPkCols.map(quoteIdent).join(', ')}) DO NOTHING`;
    }
  }

  const sql = `INSERT INTO ${quoteIdent(schema)}.${quoteIdent(table)} (${colNamesSql}) VALUES ${tuplesSql.join(', ')}${conflictClause}`;
  return { sql, values };
}

/**
 * Formats a PostgreSQL column type DDL clause from information_schema metadata
 * so extra ad-hoc columns present on OLD DB can be auto-added to NEW DB.
 */
export function formatColumnTypeDdl(colMeta) {
  const dataType = String(colMeta?.data_type ?? '').toLowerCase();
  const udt = String(colMeta?.udt_name ?? '').toLowerCase();

  if (dataType === 'array' && udt.startsWith('_')) {
    const base = udt.slice(1);
    const baseMap = {
      text: 'TEXT',
      varchar: 'VARCHAR',
      uuid: 'UUID',
      int4: 'INTEGER',
      int8: 'BIGINT',
      bool: 'BOOLEAN',
      numeric: 'NUMERIC',
    };
    return `${baseMap[base] || base.toUpperCase()}[]`;
  }

  const simpleMap = {
    uuid: 'UUID',
    text: 'TEXT',
    varchar: 'VARCHAR',
    bpchar: 'CHAR',
    bool: 'BOOLEAN',
    int2: 'SMALLINT',
    int4: 'INTEGER',
    int8: 'BIGINT',
    float4: 'REAL',
    float8: 'DOUBLE PRECISION',
    numeric: 'NUMERIC',
    date: 'DATE',
    time: 'TIME',
    timestamp: 'TIMESTAMP',
    timestamptz: 'TIMESTAMPTZ',
    json: 'JSON',
    jsonb: 'JSONB',
    bytea: 'BYTEA',
  };

  return simpleMap[udt] || (dataType ? dataType.toUpperCase() : 'TEXT');
}
