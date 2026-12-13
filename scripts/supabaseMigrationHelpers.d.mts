export const LEGACY_SOURCE_PROJECT_REF: string;
export const TARGET_CANONICAL_PROJECT_REF: string;

export interface PgColumnMeta {
  column_name: string;
  data_type?: string;
  udt_name?: string;
  is_nullable?: string | boolean;
  is_generated?: string;
  generation_expression?: string | null;
}

export interface WritablePgColumn {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: boolean;
}

export interface ForeignKeyEdge {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  isNullable?: boolean;
}

export function quoteIdent(identifier: string): string;
export function extractSupabaseRefFromUri(rawUri: string): string | null;
export function injectPasswordIntoPostgresUri(rawUri: string, rawPassword: string): string;
export function validateDatabaseUrlsSafety(
  oldUrl: string,
  newUrl: string,
  options?: { forbiddenTargetRef?: string }
): { ok: true; oldRef: string | null; newRef: string | null } | { ok: false; error: string };
export function filterWritableColumns(
  oldColumns: PgColumnMeta[],
  newColumns: PgColumnMeta[]
): WritablePgColumn[];
export function serializePgParamValue(value: unknown, colMeta?: PgColumnMeta): unknown;
export function computeTableCopyOrder(
  tableNames: string[],
  fkEdges: ForeignKeyEdge[]
): { ordered: string[]; deferredFkUpdates: Record<string, string[]> };
export function computeSafeBatchSize(columnCount: number, maxRowsPerBatch?: number): number;
export function buildBatchInsertQuery(params: {
  schema: string;
  table: string;
  columns: PgColumnMeta[];
  pkColumns?: string[];
  rows: Record<string, unknown>[];
  deferredNullColumns?: string[];
  conflictMode?: 'update' | 'nothing' | 'none';
}): { sql: string; values: unknown[] } | null;
export function formatColumnTypeDdl(colMeta?: Partial<PgColumnMeta>): string;
