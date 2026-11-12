// src/utils/uuid.ts
/**
 * UUID Validation and Employee ID <-> Supabase UUID Resolver.
 *
 * Prevents PostgreSQL 400 Bad Request errors:
 * `{"code":"22P02","message":"invalid input syntax for type uuid: \"emp-098\""}`
 * when querying Supabase live database tables where employee_id / id is of type UUID.
 *
 * Mappings:
 * - Direct valid UUIDs pass through unchanged.
 * - String IDs (e.g. "emp-098", "emp-001") are deterministically mapped to the canonical
 *   UUIDs seeded in Supabase migration 018_seed_all_145_user_accounts.sql.
 *   (e.g., emp-098 -> bbbbbbbb-0098-0000-0000-000000000062)
 * - Remote lookups query `employees` table by `employee_code` or `email` (TEXT columns)
 *   if deterministic mapping is not available.
 * - If no valid UUID can be resolved and not in test mode, returns null so services
 *   gracefully avoid firing invalid queries that trigger 400 Bad Request network errors.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getStoredEmployees } from '../modules/employees/initialEmployees';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTestEnv(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    import.meta.env.MODE === 'test'
  );
}

/**
 * Checks whether a given value is a syntactically valid RFC 4122 UUID.
 */
export function isValidUuid(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  return UUID_REGEX.test(val.trim());
}

/**
 * Maps deterministic mock employee IDs (e.g. "emp-098", "emp-001") to the canonical
 * deterministic UUID seeded in Supabase migrations (018_seed_all_145_user_accounts.sql).
 *
 * Formula:
 * - seq = parsed sequence number (e.g. 98 from "emp-098")
 * - seqPad = String(seq).padStart(4, '0') -> "0098"
 * - hexPad = seq.toString(16).padStart(12, '0') -> "000000000062"
 * - Result: `bbbbbbbb-${seqPad}-0000-0000-${hexPad}`
 */
export function getDeterministicEmployeeUuid(empIdOrCode?: string | null): string | null {
  if (!empIdOrCode) return null;
  const trimmed = empIdOrCode.trim();
  if (!trimmed) return null;

  if (UUID_REGEX.test(trimmed)) return trimmed;

  // 1. Match emp-098, emp_098, or emp098
  const match = trimmed.match(/^emp[-_]?(\d+)$/i);
  if (match) {
    const seq = parseInt(match[1], 10);
    if (!Number.isNaN(seq) && seq > 0 && seq <= 9999) {
      if (seq === 95) {
        return 'bbbbbbbb-0095-0000-0000-000000000095';
      }
      const seqPad = String(seq).padStart(4, '0');
      const hexPad = seq.toString(16).padStart(12, '0');
      return `bbbbbbbb-${seqPad}-0000-0000-${hexPad}`;
    }
  }

  // 2. Match TYB-IKH-260043 or code / name by finding stored employee
  try {
    const stored = getStoredEmployees().find(
      (e) =>
        e.id.toLowerCase() === trimmed.toLowerCase() ||
        (e.employee_code && e.employee_code.toLowerCase() === trimmed.toLowerCase())
    );
    if (stored && stored.id && stored.id !== trimmed) {
      return getDeterministicEmployeeUuid(stored.id);
    }
  } catch {
    // ignore
  }

  return null;
}

// In-memory cache for resolved live UUIDs
const resolvedUuidCache = new Map<string, string>();

/**
 * Synchronous resolution using in-memory cache and deterministic formula.
 */
export function syncResolveEmployeeUuid(
  employeeId?: string | null,
  fallbackEmail?: string | null
): string | null {
  if (!employeeId && !fallbackEmail) return null;

  const rawId = (employeeId || '').trim();
  if (UUID_REGEX.test(rawId)) return rawId;

  const cacheKey = `${rawId}::${(fallbackEmail || '').trim().toLowerCase()}`;
  if (resolvedUuidCache.has(cacheKey)) {
    return resolvedUuidCache.get(cacheKey)!;
  }

  const deterministic = getDeterministicEmployeeUuid(rawId);
  if (deterministic && UUID_REGEX.test(deterministic)) {
    resolvedUuidCache.set(cacheKey, deterministic);
    return deterministic;
  }

  if (isTestEnv() && rawId) {
    return rawId;
  }

  return null;
}

/**
 * Resolves an employee identifier (UUID, mock ID like "emp-098", or employee code)
 * to a verified Supabase UUID for database queries.
 *
 * Returns null if no valid UUID can be resolved and not in test mode,
 * preventing invalid queries from triggering PostgreSQL 400 Bad Request.
 */
export async function resolveLiveEmployeeUuid(
  employeeId?: string | null,
  fallbackEmail?: string | null
): Promise<string | null> {
  const syncResult = syncResolveEmployeeUuid(employeeId, fallbackEmail);
  if (syncResult) return syncResult;

  const rawId = (employeeId || '').trim();
  const cacheKey = `${rawId}::${(fallbackEmail || '').trim().toLowerCase()}`;

  // If Supabase is live, attempt remote lookup via TEXT columns (employee_code, email)
  if (isSupabaseConfigured()) {
    try {
      const storedEmp = getStoredEmployees().find(
        (e) =>
          e.id === rawId ||
          (fallbackEmail && e.email?.toLowerCase() === fallbackEmail.toLowerCase())
      );
      const codeToQuery = storedEmp?.employee_code || (rawId.startsWith('TYB-') ? rawId : null);
      const emailToQuery = fallbackEmail || storedEmp?.email;

      if (codeToQuery) {
        const { data } = await supabase
          .from('employees')
          .select('id')
          .eq('employee_code', codeToQuery)
          .maybeSingle();

        if (data?.id && isValidUuid(data.id)) {
          resolvedUuidCache.set(cacheKey, data.id);
          return data.id;
        }
      }

      if (emailToQuery) {
        const { data } = await supabase
          .from('employees')
          .select('id')
          .eq('email', emailToQuery)
          .maybeSingle();

        if (data?.id && isValidUuid(data.id)) {
          resolvedUuidCache.set(cacheKey, data.id);
          return data.id;
        }
      }
    } catch {
      // Remote lookup failed; return null
    }
  }

  if (isTestEnv() && rawId) {
    return rawId;
  }

  return null;
}
