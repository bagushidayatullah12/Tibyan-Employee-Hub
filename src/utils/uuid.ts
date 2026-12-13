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
import * as supabaseModule from '../lib/supabase';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
import { isCloudTransportCircuitOpen } from './devLocalNetworkGuard';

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
// Verified canonical employee UUIDs fetched from live Postgres (prevents emp-095 -> ...0095 vs ...005f mismatch)
const verifiedLiveEmployeeUuidCache = new Map<string, string>();

function extractSeqDigitsLocal(raw: string): number | null {
  const empMatch = raw.match(/^emp[-_]?(\d+)$/i);
  if (empMatch) {
    const n = parseInt(empMatch[1], 10);
    return Number.isFinite(n) && n > 0 && n <= 9999 ? n : null;
  }
  const uuidMatch = raw.match(/^bbbbbbbb-(\d{4})-0000-0000-[0-9a-f]{12}$/i);
  if (uuidMatch) {
    const n = parseInt(uuidMatch[1], 10);
    return Number.isFinite(n) && n > 0 && n <= 9999 ? n : null;
  }
  return null;
}

function buildHexUuidForSeq(seq: number): string {
  const decPad = String(seq).padStart(4, '0');
  const hexPad = seq.toString(16).padStart(12, '0');
  return `bbbbbbbb-${decPad}-0000-0000-${hexPad}`;
}

/**
 * Registers verified canonical Postgres UUID aliases for an employee row loaded from Supabase.
 * Automatically bridges Migration 018/020 hex UUIDs (e.g. Bagus `...005f`), legacy overrides (`...0095`),
 * `emp-XXX`, `employee_code`, and email so Web (PWA) and Android APK always write/query the exact same DB UUID.
 */
export function registerLiveEmployeeUuidAliases(
  canonicalUuid: string,
  aliases: Array<string | null | undefined>
): void {
  if (!isValidUuid(canonicalUuid)) return;
  const canonical = canonicalUuid.trim().toLowerCase();
  verifiedLiveEmployeeUuidCache.set(canonical, canonical);

  for (const rawAlias of aliases) {
    const clean = (rawAlias || '').trim().toLowerCase();
    if (!clean) continue;
    verifiedLiveEmployeeUuidCache.set(clean, canonical);
    const seq = extractSeqDigitsLocal(clean);
    if (seq !== null) {
      const padded = String(seq).padStart(3, '0');
      verifiedLiveEmployeeUuidCache.set(`emp-${padded}`, canonical);
      verifiedLiveEmployeeUuidCache.set(buildHexUuidForSeq(seq), canonical);
      const det = getDeterministicEmployeeUuid(`emp-${padded}`);
      if (det) {
        verifiedLiveEmployeeUuidCache.set(det.toLowerCase(), canonical);
      }
    }
  }
}

export function clearLiveEmployeeUuidCache(): void {
  resolvedUuidCache.clear();
  verifiedLiveEmployeeUuidCache.clear();
}

/**
 * Synchronous resolution using verified DB aliases, in-memory cache, stored employees, and deterministic formula.
 */
export function syncResolveEmployeeUuid(
  employeeId?: string | null,
  fallbackEmail?: string | null
): string | null {
  if (!employeeId && !fallbackEmail) return null;

  const rawId = (employeeId || '').trim();
  const rawLower = rawId.toLowerCase();
  const emailLower = (fallbackEmail || '').trim().toLowerCase();

  if (rawLower && verifiedLiveEmployeeUuidCache.has(rawLower)) {
    return verifiedLiveEmployeeUuidCache.get(rawLower)!;
  }
  if (emailLower && verifiedLiveEmployeeUuidCache.has(emailLower)) {
    return verifiedLiveEmployeeUuidCache.get(emailLower)!;
  }

  // Check stored employee store first in case Postgres UUID (e.g. ...005f) is already hydrated locally
  try {
    const stored = getStoredEmployees();
    const matched = stored.find((e) => {
      const eId = (e.id || '').trim().toLowerCase();
      if (rawLower && eId === rawLower) return true;
      if (emailLower && (e.email || '').trim().toLowerCase() === emailLower) return true;
      if (rawLower && (e.employee_code || '').trim().toLowerCase() === rawLower) return true;
      const rawSeq = rawLower ? extractSeqDigitsLocal(rawLower) : null;
      const empSeq = extractSeqDigitsLocal(eId);
      return rawSeq !== null && empSeq !== null && rawSeq === empSeq && isValidUuid(e.id);
    });
    if (matched && isValidUuid(matched.id)) {
      registerLiveEmployeeUuidAliases(matched.id, [
        rawId,
        matched.employee_code,
        matched.email,
        fallbackEmail,
      ]);
      return matched.id;
    }
  } catch {
    // Ignore localStorage unavailability during SSR/edge
  }

  if (UUID_REGEX.test(rawId)) return rawId;

  const cacheKey = `${rawId}::${emailLower}`;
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
 * When Supabase is configured and online, checks canonical `employees.id` first so
 * synthetic IDs like `emp-095` resolve to the live DB row (`...005f` or `...0095`) cleanly.
 */
export async function resolveLiveEmployeeUuid(
  employeeId?: string | null,
  fallbackEmail?: string | null,
  fallbackCode?: string | null
): Promise<string | null> {
  const rawId = (employeeId || '').trim();
  const rawLower = rawId.toLowerCase();
  const emailLower = (fallbackEmail || '').trim().toLowerCase();
  const codeTrimmed = (fallbackCode || '').trim();

  if (rawLower && verifiedLiveEmployeeUuidCache.has(rawLower)) {
    return verifiedLiveEmployeeUuidCache.get(rawLower)!;
  }
  if (emailLower && verifiedLiveEmployeeUuidCache.has(emailLower)) {
    return verifiedLiveEmployeeUuidCache.get(emailLower)!;
  }
  if (codeTrimmed && verifiedLiveEmployeeUuidCache.has(codeTrimmed.toLowerCase())) {
    return verifiedLiveEmployeeUuidCache.get(codeTrimmed.toLowerCase())!;
  }

  const syncResult = syncResolveEmployeeUuid(employeeId, fallbackEmail);
  const seq = rawId ? extractSeqDigitsLocal(rawId) : null;
  const detCandidate = seq !== null ? getDeterministicEmployeeUuid(`emp-${String(seq).padStart(3, '0')}`) : null;
  const hexCandidate = seq !== null ? buildHexUuidForSeq(seq) : null;
  const needsRemoteVerification =
    !syncResult ||
    (seq !== null && detCandidate !== hexCandidate) ||
    !isValidUuid(rawId);

  const cacheKey = `${rawId}::${emailLower}`;

  // If Supabase is live and transport is healthy, verify/resolve real DB row ID before falling back
  let hasAuthSession = true;
  try {
    const checker = supabaseModule.hasAuthenticatedSupabaseSession;
    if (typeof checker === 'function') {
      hasAuthSession = await checker();
    }
  } catch {
    hasAuthSession = true;
  }
  if (
    needsRemoteVerification &&
    isSupabaseConfigured() &&
    hasAuthSession &&
    typeof supabase?.from === 'function' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false) &&
    !isCloudTransportCircuitOpen('GET:/rest/v1/employees')
  ) {
    try {
      const storedEmp = getStoredEmployees().find(
        (e) =>
          e.id === rawId ||
          (emailLower && e.email?.toLowerCase() === emailLower) ||
          (codeTrimmed && e.employee_code?.toLowerCase() === codeTrimmed.toLowerCase())
      );
      const codeToQuery = codeTrimmed || storedEmp?.employee_code || (rawId.startsWith('TYB-') ? rawId : null);
      const emailToQuery = fallbackEmail || storedEmp?.email;

      if (codeToQuery) {
        const builder = supabase.from('employees');
        if (builder && typeof builder.select === 'function') {
          const { data } = await builder
            .select('id, employee_code, email')
            .eq('employee_code', codeToQuery)
            .maybeSingle();

          if (data?.id && isValidUuid(data.id)) {
            registerLiveEmployeeUuidAliases(data.id, [
              rawId,
              data.employee_code,
              data.email,
              codeToQuery,
              emailToQuery,
            ]);
            resolvedUuidCache.set(cacheKey, data.id);
            return data.id;
          }
        }
      }

      if (emailToQuery) {
        const builder = supabase.from('employees');
        if (builder && typeof builder.select === 'function') {
          const { data } = await builder
            .select('id, employee_code, email')
            .eq('email', emailToQuery)
            .maybeSingle();

          if (data?.id && isValidUuid(data.id)) {
            registerLiveEmployeeUuidAliases(data.id, [
              rawId,
              data.employee_code,
              data.email,
              emailToQuery,
            ]);
            resolvedUuidCache.set(cacheKey, data.id);
            return data.id;
          }
        }
      }

      // Check candidate deterministic/hex UUIDs (e.g. seq=95 ...0095 vs ...005f) when non-test or uncached
      const uuidCandidates = Array.from(
        new Set(
          [detCandidate, hexCandidate, isValidUuid(rawId) ? rawId : null].filter(
            (v): v is string => Boolean(v && isValidUuid(v))
          )
        )
      );
      if (uuidCandidates.length > 0 && !isTestEnv()) {
        const builder = supabase.from('employees');
        if (builder && typeof builder.select === 'function') {
          const { data } = await builder
            .select('id, employee_code, email')
            .in('id', uuidCandidates)
            .limit(1);
          const matchedRow = Array.isArray(data) ? data[0] : null;
          if (matchedRow?.id && isValidUuid(matchedRow.id)) {
            registerLiveEmployeeUuidAliases(matchedRow.id, [
              rawId,
              matchedRow.employee_code,
              matchedRow.email,
            ]);
            resolvedUuidCache.set(cacheKey, matchedRow.id);
            return matchedRow.id;
          }
        }
      }
    } catch {
      // Remote lookup failed; fall through to syncResult / null
    }
  }

  if (syncResult) return syncResult;

  if (isTestEnv() && rawId) {
    return rawId;
  }

  return null;
}
