import { DEMO_USERS } from '../modules/auth/demoUsers';
import {
  supabase,
  authProvisioningClient,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../lib/supabase';
import {
  CANONICAL_SUPABASE_PROJECT_REF,
  CANONICAL_SUPABASE_PROJECT_URL,
} from '../lib/supabaseConstants';
import type { RoleCode, ProfileStatus, RoleAssignment } from '../types/auth';
import { isSuperAdmin, ROLE_HIERARCHY } from '../modules/auth/scopeResolver';
import { formatInstitutionDisplayName } from '../utils/institutionFormat';
import type { Employee } from '../types/employee';
import {
  getStoredEmployees,
  getStoredEmployeesReadonly,
  saveStoredEmployees,
  isDummyEmployeeRecord,
} from '../modules/employees/initialEmployees';
import { cloudSyncService } from './cloudSyncService';
import { getDeterministicEmployeeUuid } from '../utils/uuid';
import {
  isAuthPermissionError,
  isCloudTransportCircuitOpen,
  isDevProxyCircuitOpen,
  isTransientCloudTransportError,
  shouldLogRateLimitedWarning,
} from '../utils/devLocalNetworkGuard';
import type {
  UserAccount,
  EmailDomainConfig,
  UsernamePattern,
  BulkUserCandidate,
  CreateUserPayload,
} from '../types/userManagement';

const STORAGE_ACCOUNTS_KEY = 'tibyan_user_accounts_real_v3';
const STORAGE_EMAIL_CONFIG_KEY = 'tibyan_email_config';
const STORAGE_BOOTSTRAP_PASSWORD_KEY = 'tibyan_bootstrap_password';
const STORAGE_DELETED_ACCOUNTS_KEY = 'tibyan_deleted_user_accounts_v1';
const EXPLICIT_ROLE_OVERRIDES_KEY = 'tibyan_explicit_role_overrides_v1';

interface ExplicitRoleOverrideRecord {
  roleCodes: RoleCode[];
  updatedAt: string;
}

function readExplicitRoleOverrideMap(): Record<string, ExplicitRoleOverrideRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(EXPLICIT_ROLE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ExplicitRoleOverrideRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeExplicitRoleOverrideMap(map: Record<string, ExplicitRoleOverrideRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EXPLICIT_ROLE_OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const PROFILES_SYNC_TTL_MS = 20_000;
const PROFILES_SYNC_BASE_BACKOFF_MS = 15_000;
const PROFILES_SYNC_MAX_BACKOFF_MS = 120_000;

let inFlightRemoteProfilesPromise: Promise<UserAccount[]> | null = null;
let lastRemoteProfilesSucceededAt = 0;
let remoteProfilesCooldownUntil = 0;
let remoteProfilesConsecutiveFailures = 0;

function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
  );
}

function shouldScrubDummyUsers(): boolean {
  return !import.meta.env.DEV || !isTestEnvironment();
}

export function isDummyUserAccount(acc: Partial<UserAccount> | null | undefined): boolean {
  if (!acc) return false;
  return isDummyEmployeeRecord({
    id: acc.employee_id || acc.profile_id || acc.id || '',
    employee_code: acc.employee_code || '',
    email: acc.email || '',
    full_name: acc.full_name || '',
  });
}

export interface DeletedAccountTombstone {
  id?: string;
  profile_id?: string;
  email: string;
  employee_id?: string;
  employee_code?: string;
  deleted_at: string;
}

export const HARDCODED_EMAIL_DOMAIN = 'attibyan.sch.id' as const;
export const HARDCODED_USERNAME_PATTERN = 'name_and_code_or_device' as const;
export const HARDCODED_PASSWORD_PATTERN = (
  import.meta.env.DEV || import.meta.env.MODE === 'test' ? 'fixed' : 'random'
) as 'fixed' | 'random';
// SECURITY (CRIT-04): Static bootstrap password is strictly tree-shaken out of production Web & APK bundles.
// Production provisioning uses cryptographically random per-account temporary passwords via crypto.getRandomValues().
export const DEFAULT_BOOTSTRAP_PASSWORD: string =
  import.meta.env.DEV || import.meta.env.MODE === 'test' ? 'Attibyan2026' : '';

/**
 * Hardcoded, immutable email & credential provisioning template for all employees.
 * Ensures Web PWA, Android APK, and Supabase Auth always use @attibyan.sch.id,
 * Full Name + Employee Code / Device ID, and Attibyan2026 without manual choices.
 */
export const HARDCODED_EMAIL_TEMPLATE_CONFIG: EmailDomainConfig = {
  domain: HARDCODED_EMAIL_DOMAIN,
  usernamePattern: HARDCODED_USERNAME_PATTERN,
  defaultRole: 'pegawai',
  defaultPasswordPattern: HARDCODED_PASSWORD_PATTERN,
  fixedPassword: DEFAULT_BOOTSTRAP_PASSWORD,
  bootstrapPassword: DEFAULT_BOOTSTRAP_PASSWORD,
  autoDetectRoleFromPosition: true,
};

export const DEFAULT_EMAIL_CONFIG: EmailDomainConfig = {
  ...HARDCODED_EMAIL_TEMPLATE_CONFIG,
};

export const ROLE_DISPLAY_NAMES: Record<RoleCode, string> = {
  super_admin: 'Super Admin',
  pembina_yayasan: 'Pembina Yayasan',
  admin_hr: 'Admin HR',
  admin_payroll: 'Admin Payroll',
  pimpinan_pesantren: 'Pimpinan Pesantren',
  kepala_divisi: 'Kepala Divisi',
  kepala_unit: 'Kepala Unit',
  recruiter: 'Admin Rekrutmen',
  pegawai: 'Pegawai / Guru',
};

const MAX_SANITIZE_CACHE_SIZE = 1500;
const SANITIZED_NAME_CACHE = new Map<string, string>();
const SANITIZED_CODE_CACHE = new Map<string, string>();

const NAME_PREFIX_REGEX =
  /^(?:(?:Prof|Dr|dr|Drs|Dra|Ir|K\.?H|KH|H|Hj)\.?(?=\s|\.|$)\s*|(?:(?:Al-)?(?:Ustadzah|Ustazah|Ustadz|Ust)|Kyai|Kiai|Gus|Ning|Bpk|Bapak|Ibu)\b(?:\.|\s+)\s*)/i;
const NAME_SUFFIX_DEGREE_REGEX =
  /\b(S\.?Pd\.?I?|M\.?Pd\.?I?|Lc\.?|M\.?A\.?|S\.?Sos\.?|M\.?Sos\.?|S\.?Kom\.?|M\.?Kom\.?|S\.?T\.?|M\.?T\.?|S\.?E\.?|M\.?M\.?|S\.?Ag\.?|M\.?Ag\.?|S\.?Psi\.?|M\.?Psi\.?|S\.?Si\.?|M\.?Si\.?|S\.?H\.?|M\.?H\.?|Gr\.?|S\.?Th\.?I\.?|Ph\.?D\.?|Al-Hafizh|Al-Hafiz)\b/gi;
const NAME_HYPHEN_UNDERSCORE_REGEX = /[-_]/g;
const NAME_NON_ALNUM_SPACE_REGEX = /[^a-z0-9\s]/g;
const NAME_WHITESPACE_REGEX = /\s+/;
const CODE_NON_ALNUM_REGEX = /[^a-z0-9]/g;
const CODE_MULTI_DOT_REGEX = /\.+/g;
const CODE_EDGE_DOT_REGEX = /^\.|\.$/g;

interface EmployeeIdentityIndex {
  sourceLength: number;
  byUserId: Map<string, Employee>;
  byId: Map<string, Employee>;
  byCodeUpper: Map<string, Employee>;
  byEmailLower: Map<string, Employee>;
  byCodeUsername: Map<string, Employee>;
  byExactNameLower: Map<string, Employee>;
  bySanitizedName: Map<string, Employee>;
}

const EMPLOYEE_IDENTITY_INDEX_CACHE = new WeakMap<readonly Employee[], EmployeeIdentityIndex>();

function getOrBuildEmployeeIdentityIndex(employees: readonly Employee[]): EmployeeIdentityIndex {
  const existing = EMPLOYEE_IDENTITY_INDEX_CACHE.get(employees);
  if (existing && existing.sourceLength === employees.length) {
    return existing;
  }

  const byUserId = new Map<string, Employee>();
  const byId = new Map<string, Employee>();
  const byCodeUpper = new Map<string, Employee>();
  const byEmailLower = new Map<string, Employee>();
  const byCodeUsername = new Map<string, Employee>();
  const byExactNameLower = new Map<string, Employee>();
  const bySanitizedName = new Map<string, Employee>();

  for (const emp of employees) {
    if (emp.user_id && !byUserId.has(emp.user_id)) {
      byUserId.set(emp.user_id, emp);
    }
    if (emp.id && !byId.has(emp.id)) {
      byId.set(emp.id, emp);
    }
    const upperCode = (emp.employee_code || '').trim().toUpperCase();
    if (upperCode && !byCodeUpper.has(upperCode)) {
      byCodeUpper.set(upperCode, emp);
    }
    const lowerEmail = (emp.email || '').trim().toLowerCase();
    if (lowerEmail && !byEmailLower.has(lowerEmail)) {
      byEmailLower.set(lowerEmail, emp);
    }
    if (emp.employee_code) {
      const codeUsername = sanitizeCodeToUsername(emp.employee_code);
      if (codeUsername && !byCodeUsername.has(codeUsername)) {
        byCodeUsername.set(codeUsername, emp);
      }
    }
    if (emp.full_name) {
      const exactLower = emp.full_name.trim().toLowerCase();
      if (exactLower && !byExactNameLower.has(exactLower)) {
        byExactNameLower.set(exactLower, emp);
      }
      const cleanName = sanitizeNameToUsername(emp.full_name, 'full');
      if (cleanName && !bySanitizedName.has(cleanName)) {
        bySanitizedName.set(cleanName, emp);
      }
    }
  }

  const index: EmployeeIdentityIndex = {
    sourceLength: employees.length,
    byUserId,
    byId,
    byCodeUpper,
    byEmailLower,
    byCodeUsername,
    byExactNameLower,
    bySanitizedName,
  };
  EMPLOYEE_IDENTITY_INDEX_CACHE.set(employees, index);
  return index;
}

function setBoundedSanitizeCache(cache: Map<string, string>, key: string, value: string): void {
  if (cache.size >= MAX_SANITIZE_CACHE_SIZE) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) {
      cache.delete(firstKey);
    }
  }
  cache.set(key, value);
}

/**
 * Normalizes full name into clean dot-separated email username
 * e.g. "Dr. H. Muhammad Ilyas, M.A." -> "muhammad.ilyas"
 */
export function sanitizeNameToUsername(
  name: string,
  mode: 'full' | 'first_last' | 'initial_last' | 'first_only' | 'last_only' | 'compact' = 'full'
): string {
  if (!name) return 'pegawai';

  const cacheKey = `${mode}\u0000${name}`;
  const cached = SANITIZED_NAME_CACHE.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  // 1. Remove academic degrees and suffix titles after comma
  // e.g. "MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd." -> "MUHAMMAD RIZKI DERMAWAN SARAGIH"
  // e.g. "MUHAMMAD IKHSAN, S.Sos." -> "MUHAMMAD IKHSAN"
  let clean = name.includes(',') ? name.split(',')[0].trim() : name.trim();

  // 2. Strip prefix honorifics & titles repeatedly (longest matches first)
  // Requires word boundary and dot or whitespace to prevent truncating actual names
  // e.g. "GUSTI" must NOT match "Gus", "IBUNDA" must NOT match "Ibu"
  while (NAME_PREFIX_REGEX.test(clean)) {
    const after = clean.replace(NAME_PREFIX_REGEX, '').trim();
    if (!after || after === clean) break;
    clean = after;
  }

  // 3. Strip standalone suffix degrees without commas (e.g. "SUARSONO Lc")
  clean = clean
    .replace(NAME_SUFFIX_DEGREE_REGEX, '')
    .trim()
    .toLowerCase();

  const parts = clean
    .replace(NAME_HYPHEN_UNDERSCORE_REGEX, ' ')
    .replace(NAME_NON_ALNUM_SPACE_REGEX, '')
    .split(NAME_WHITESPACE_REGEX)
    .filter(Boolean);

  let result: string;
  if (parts.length === 0) {
    result = 'pegawai';
  } else if (parts.length === 1) {
    result = parts[0];
  } else {
    switch (mode) {
      case 'first_last':
        result = `${parts[0]}.${parts[parts.length - 1]}`;
        break;

      case 'initial_last':
        result = `${parts[0][0]}.${parts[parts.length - 1]}`;
        break;

      case 'first_only':
        result = parts[0];
        break;

      case 'last_only':
        result = parts[parts.length - 1];
        break;

      case 'compact':
        result = parts.join('').slice(0, 20);
        break;

      case 'full':
      default:
        result = parts.join('.');
        break;
    }
  }

  setBoundedSanitizeCache(SANITIZED_NAME_CACHE, cacheKey, result);
  return result;
}

/**
 * Sanitizes employee code for email prefix
 * e.g. "TYB-IKH-2022-0042" -> "tyb.ikh.0042" or "ikh0042"
 */
export function sanitizeCodeToUsername(code: string): string {
  if (!code) return '';
  const cached = SANITIZED_CODE_CACHE.get(code);
  if (cached !== undefined) {
    return cached;
  }
  const result = code
    .toLowerCase()
    .replace(CODE_NON_ALNUM_REGEX, '.')
    .replace(CODE_MULTI_DOT_REGEX, '.')
    .replace(CODE_EDGE_DOT_REGEX, '');
  setBoundedSanitizeCache(SANITIZED_CODE_CACHE, code, result);
  return result;
}

/**
 * Generates username according to chosen pattern and employee record
 */
export function generateUsername(emp: Employee, pattern: UsernamePattern): string {
  if (pattern === 'name_dots') {
    return sanitizeNameToUsername(emp.full_name, 'full');
  }
  if (pattern === 'name_first_last') {
    return sanitizeNameToUsername(emp.full_name, 'first_last');
  }
  if (pattern === 'name_first_initial_last') {
    return sanitizeNameToUsername(emp.full_name, 'initial_last');
  }
  if (pattern === 'name_first_only') {
    return sanitizeNameToUsername(emp.full_name, 'first_only');
  }
  if (pattern === 'name_last_only') {
    return sanitizeNameToUsername(emp.full_name, 'last_only');
  }
  if (pattern === 'name_clean_compact') {
    return sanitizeNameToUsername(emp.full_name, 'compact');
  }
  if (pattern === 'name_and_code_or_device') {
    const namePart = sanitizeNameToUsername(emp.full_name, 'full');
    const numMatch = (emp.employee_code || '').match(/\d+$/);
    const codeSuffix = numMatch ? numMatch[0] : sanitizeCodeToUsername(emp.employee_code || emp.id);
    const idOrCode =
      (emp.device_user_id ? emp.device_user_id.trim().toLowerCase().replace(/[^a-z0-9]/g, '') : '') ||
      codeSuffix;
    return `${namePart}.${idOrCode}`;
  }
  if (pattern === 'name_and_device_id') {
    const namePart = sanitizeNameToUsername(emp.full_name, 'full');
    const numMatch = (emp.employee_code || '').match(/\d+$/);
    const codeSuffix = numMatch ? numMatch[0] : sanitizeCodeToUsername(emp.employee_code || emp.id);
    const deviceId =
      (emp.device_user_id ? emp.device_user_id.trim().toLowerCase().replace(/[^a-z0-9]/g, '') : '') ||
      codeSuffix;
    return `${namePart}.${deviceId}`;
  }
  if (pattern === 'name_and_code') {
    const namePart = sanitizeNameToUsername(emp.full_name, 'full');
    const numMatch = (emp.employee_code || '').match(/\d+$/);
    const codeSuffix = numMatch ? numMatch[0] : sanitizeCodeToUsername(emp.employee_code || emp.id);
    return `${namePart}.${codeSuffix}`;
  }
  if (pattern === 'nipty' && emp.device_user_id) {
    return emp.device_user_id.toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  if (pattern === 'nik' && emp.nik) {
    return `nik.${emp.nik}`;
  }
  if (pattern === 'nip' && emp.nip) {
    return `nip.${emp.nip}`;
  }
  return sanitizeCodeToUsername(emp.employee_code || emp.id);
}

/**
 * Auto-detects appropriate system role based on employee's position title
 */
export function detectRoleFromPosition(positionTitle?: string): RoleCode {
  if (!positionTitle) return 'pegawai';
  const pos = positionTitle.toLowerCase();

  if (pos.includes('pimpinan') || pos.includes('mudir') || pos.includes('kepala cabang')) return 'pimpinan_pesantren';
  if (pos.includes('pembina yayasan')) return 'pembina_yayasan';
  if (pos.includes('kepegawaian') || pos.includes('admin hr') || pos.includes('sdm')) return 'admin_hr';
  if (pos.includes('keuangan') || pos.includes('payroll') || pos.includes('bendahara')) return 'admin_payroll';
  if (pos.includes('kepala bagian') || pos.includes('kepala divisi')) return 'kepala_divisi';
  if (pos.includes('kepala unit') || pos.includes('koordinator')) return 'kepala_unit';
  if (pos.includes('rekrutmen') || pos.includes('recruiter')) return 'recruiter';

  return 'pegawai';
}

/**
 * Auto-detects appropriate system role based on username or email query
 * e.g. "adminhr01" -> "admin_hr", "payroll01" -> "admin_payroll", "superadmin" -> "super_admin"
 */
export function detectRoleFromUsernameOrEmail(emailOrUsername: string): RoleCode {
  if (!emailOrUsername) return 'pegawai';
  const user = emailOrUsername.toLowerCase().split('@')[0].replace(/[^a-z0-9]/g, '');

  if (user.includes('superadmin') || user === 'admin' || user.startsWith('super')) return 'super_admin';
  if (user.includes('pembina') || user.includes('yayasan')) return 'pembina_yayasan';
  if (user.includes('pimpinan') || user.includes('mudir') || user.includes('kancab') || user.includes('kepalacabang')) return 'pimpinan_pesantren';
  if (user.includes('adminhr') || user.includes('hr0') || user.includes('hrd') || user.includes('sdm') || user === 'hr') return 'admin_hr';
  if (user.includes('adminpayroll') || user.includes('payroll') || user.includes('keuangan') || user.includes('bendahara')) return 'admin_payroll';
  if (user.includes('kadiv') || user.includes('kepaladivisi')) return 'kepala_divisi';
  if (user.includes('kaunit') || user.includes('kepalaunit')) return 'kepala_unit';
  if (user.includes('recruiter') || user.includes('rekrutmen')) return 'recruiter';

  return 'pegawai';
}


function generateSecureRandomPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const randomInt = (max: number): number => {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / max) * max;
      let val: number;
      do {
        globalThis.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % max;
    }
    return Math.floor(Math.random() * max);
  };
  const pick = (pool: string): string => pool.charAt(randomInt(pool.length));
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  // Fisher-Yates shuffle using unbiased CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Generates initial temporary password according to chosen pattern.
 * In production builds (where DEFAULT_BOOTSTRAP_PASSWORD is empty), always emits a unique CSPRNG password.
 */
export function generateInitialPassword(
  pattern: EmailDomainConfig['defaultPasswordPattern'],
  employeeCode: string,
  fixedPassword = DEFAULT_BOOTSTRAP_PASSWORD
): string {
  if (pattern === 'fixed') {
    const candidate = fixedPassword || DEFAULT_BOOTSTRAP_PASSWORD;
    if (candidate) return candidate;
    return generateSecureRandomPassword(14);
  }
  if (pattern === 'code_year') {
    const cleanCode = employeeCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `${cleanCode.slice(-4) || 'TYB'}#2026!`;
  }
  return `Tb!${generateSecureRandomPassword(11)}`;
}

export const VALID_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return Boolean(value && VALID_UUID_REGEX.test(value.trim()));
}

export function isValidRoleCode(code: unknown): code is RoleCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(ROLE_HIERARCHY, code);
}

export interface SyncAccountOptions {
  /**
   * Preserves existing role_assignments stored in Supabase by unioning them with target roles.
   * Defaults to true so bulk provisioning & cloud sync NEVER strip elevated roles (e.g. super_admin).
   */
  preserveExistingRoles?: boolean;
  /**
   * Avoids overwriting custom profile fields (full_name, email, institution_id, status) when an active
   * profile already exists on Supabase. Defaults to true.
   */
  preserveExistingProfile?: boolean;
}

/**
 * Extracts normalized 4-digit canonical sequence key from deterministic employee IDs
 * (`emp-095` or `bbbbbbbb-0095-...` -> `'0095'`).
 */
export function extractEmployeeSequenceKey(id?: string | null): string | null {
  const clean = (id || '').trim();
  if (!clean) return null;
  const empMatch = clean.match(/^emp-(\d+)$/i);
  if (empMatch) {
    return empMatch[1].padStart(4, '0');
  }
  const uuidMatch = clean.match(/^bbbbbbbb-(\d{4})-/i);
  if (uuidMatch) {
    return uuidMatch[1].padStart(4, '0');
  }
  return null;
}

interface ExistingAccountMatcher {
  existingEmployeeIds: Set<string>;
  existingSeqKeys: Set<string>;
  existingCodesUpper: Set<string>;
  existingNonDemoEmails: Set<string>;
  existingAllEmails: Set<string>;
  hasAccountForEmployee: (emp: Employee) => boolean;
}

function buildExistingAccountMatcher(
  existingAccounts: UserAccount[],
  employees: Employee[]
): ExistingAccountMatcher {
  const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
  const existingEmployeeIds = new Set<string>();
  const existingSeqKeys = new Set<string>();
  const existingCodesUpper = new Set<string>();
  const existingNonDemoEmails = new Set<string>();
  const existingAllEmails = new Set<string>();

  const registerEmployeeKey = (empId?: string | null) => {
    const trimmed = (empId || '').trim();
    if (!trimmed) return;
    existingEmployeeIds.add(trimmed);
    const seq = extractEmployeeSequenceKey(trimmed);
    if (seq) existingSeqKeys.add(seq);
  };

  for (const a of existingAccounts) {
    const emailLower = (a.email || '').trim().toLowerCase();
    const isOfflineDemoAccount =
      !a.synced_with_supabase && !a.employee_id && Boolean(emailLower && demoEmailSet.has(emailLower));
    if (emailLower) {
      existingAllEmails.add(emailLower);
      if (!isOfflineDemoAccount) {
        existingNonDemoEmails.add(emailLower);
      }
    }
    if (Array.isArray(a.email_aliases)) {
      for (const alias of a.email_aliases) {
        const cleanAlias = (alias || '').trim().toLowerCase();
        if (cleanAlias) {
          existingAllEmails.add(cleanAlias);
          if (!demoEmailSet.has(cleanAlias) || Boolean(a.synced_with_supabase) || Boolean(a.employee_id)) {
            existingNonDemoEmails.add(cleanAlias);
          }
        }
      }
    }

    registerEmployeeKey(a.employee_id);

    if ((!isOfflineDemoAccount || Boolean(a.synced_with_supabase)) && a.employee_code && a.employee_code.trim()) {
      existingCodesUpper.add(a.employee_code.trim().toUpperCase());
    }

    // Resolve canonical employee record for any real / non-demo or explicitly linked account
    if (!isOfflineDemoAccount || Boolean(a.employee_id) || Boolean(a.synced_with_supabase)) {
      const resolved = resolveEmployeeForIdentity(a, employees);
      if (resolved) {
        registerEmployeeKey(resolved.id);
        if (resolved.employee_code && resolved.employee_code.trim()) {
          existingCodesUpper.add(resolved.employee_code.trim().toUpperCase());
        }
      }
    }
  }

  const hasAccountForEmployee = (emp: Employee): boolean => {
    if (existingEmployeeIds.has(emp.id)) return true;
    const seq = extractEmployeeSequenceKey(emp.id);
    if (seq && existingSeqKeys.has(seq)) return true;
    if (emp.employee_code && existingCodesUpper.has(emp.employee_code.trim().toUpperCase())) {
      return true;
    }
    if (emp.email && existingNonDemoEmails.has(emp.email.trim().toLowerCase())) {
      return true;
    }
    return false;
  };

  return {
    existingEmployeeIds,
    existingSeqKeys,
    existingCodesUpper,
    existingNonDemoEmails,
    existingAllEmails,
    hasAccountForEmployee,
  };
}

export interface SyncCapability {
  mode: 'live' | 'local';
  canMutateRemote: boolean;
  reason?: string;
}

/**
 * Resolves a local Employee record from any combination of employee_id (emp-XXX or UUID),
 * employee_code, email (including employee_code-derived email aliases), or full_name.
 */
export function resolveEmployeeForIdentity(
  identity: {
    user_id?: string | null;
    employee_id?: string | null;
    employee_code?: string | null;
    email?: string | null;
    full_name?: string | null;
  },
  employeesList?: Employee[]
): Employee | null {
  const employees: readonly Employee[] = employeesList || getStoredEmployeesReadonly();
  if (!employees || employees.length === 0) return null;

  const index = getOrBuildEmployeeIdentityIndex(employees);

  const userId = (identity.user_id || '').trim();
  const empId = (identity.employee_id || '').trim();
  const empCode = (identity.employee_code || '').trim().toUpperCase();
  const email = (identity.email || '').trim().toLowerCase();
  const emailUser = email.includes('@') ? email.split('@')[0] : email;
  const rawName = (identity.full_name || '').trim();

  // 0. Direct user_id link on Employee record
  if (userId) {
    const byUserId = index.byUserId.get(userId);
    if (byUserId) return byUserId;
  }

  // 1. Direct employee_id match or deterministic Supabase UUID bbbbbbbb-XXXX-... -> emp-XXX
  if (empId) {
    const direct = index.byId.get(empId);
    if (direct) return direct;

    const uuidSeqMatch = empId.match(/^bbbbbbbb-(\d{4})-/i);
    if (uuidSeqMatch) {
      const seqNum = parseInt(uuidSeqMatch[1], 10);
      if (!Number.isNaN(seqNum) && seqNum > 0) {
        const localEmpId = `emp-${String(seqNum).padStart(3, '0')}`;
        const bySeq = index.byId.get(localEmpId);
        if (bySeq) return bySeq;
      }
    }
  }

  // 2. Match by employee_code
  if (empCode) {
    const byCode = index.byCodeUpper.get(empCode);
    if (byCode) return byCode;
  }

  // 3. Match by email or code-based email alias (e.g. tyb.ikh.260040@tibyan.sch.id -> TYB-IKH-260040)
  if (email) {
    const byEmail = index.byEmailLower.get(email);
    if (byEmail) return byEmail;

    if (emailUser) {
      const byEmailCode = index.byCodeUsername.get(emailUser);
      if (byEmailCode) return byEmailCode;
    }
  }

  // 4. Match by exact full_name or sanitized multi-part full name
  if (rawName) {
    const lowerName = rawName.toLowerCase();
    const byExactName = index.byExactNameLower.get(lowerName);
    if (byExactName) return byExactName;

    const cleanTarget = sanitizeNameToUsername(rawName, 'full');
    if (cleanTarget && cleanTarget !== 'pegawai' && cleanTarget.includes('.')) {
      const bySanitized = index.bySanitizedName.get(cleanTarget);
      if (bySanitized) return bySanitized;
    }
  }

  return null;
}

/**
 * Checks whether an account/profile/employee identity corresponds to the canonical
 * multi-role Super Admin + Pegawai founder/owner account (Bagus Hidayatullah, S.Pd. / TYB-IKH-260040).
 */
export function isCanonicalMultiRoleSuperAdmin(identity: {
  employee_id?: string | null;
  employee_code?: string | null;
  email?: string | null;
  full_name?: string | null;
}): boolean {
  if (!import.meta.env.DEV) return false;
  const empId = (identity.employee_id || '').trim().toLowerCase();
  const empCode = (identity.employee_code || '').trim().toUpperCase();
  const email = (identity.email || '').trim().toLowerCase();
  const name = (identity.full_name || '').trim().toLowerCase();

  if (
    empId === 'emp-095' ||
    empId === 'bbbbbbbb-0095-0000-0000-000000000095' ||
    empId === 'bbbbbbbb-0095-0000-0000-00000000005f'
  ) {
    return true;
  }
  if (empCode === 'TYB-IKH-260040') return true;
  if (
    email === 'bagus.hidayatullah.040@attibyan.sch.id' ||
    email === 'bagus.hidayatullah.s.pd@tibyan.sch.id' ||
    email === 'tyb.ikh.260040@tibyan.sch.id' ||
    email.startsWith('bagus.hidayatullah')
  ) {
    return true;
  }
  if (name.includes('bagus hidayatullah')) return true;
  return false;
}

/**
 * Checks whether an account/profile/employee identity corresponds to the canonical
 * multi-role Admin HR + Admin Payroll + Admin Rekrutmen + Pegawai account
 * (Fattah Alisyahputra Harahap, S.Pd. / TYB-IKH-260043 / emp-098).
 */
export function isCanonicalMultiRoleAdminHR(identity: {
  employee_id?: string | null;
  employee_code?: string | null;
  email?: string | null;
  full_name?: string | null;
}): boolean {
  if (!import.meta.env.DEV) return false;
  const empId = (identity.employee_id || '').trim().toLowerCase();
  const empCode = (identity.employee_code || '').trim().toUpperCase();
  const email = (identity.email || '').trim().toLowerCase();
  const name = (identity.full_name || '').trim().toLowerCase();

  if (
    empId === 'emp-098' ||
    empId === 'bbbbbbbb-0098-0000-0000-000000000062' ||
    empId === 'bbbbbbbb-0098-0000-0000-000000000098' ||
    empId === 'bbbbbbbb-0043-0000-0000-000000000043' ||
    empId === '68bfcb35-066a-45fb-ac8f-b2f5f2294957'
  ) {
    return true;
  }
  if (empCode === 'TYB-IKH-260043') return true;
  if (
    email.startsWith('fattah.alisyahputra') ||
    email.includes('fattah.alisyahputra.harahap') ||
    email === 'tyb.ikh.260043@tibyan.sch.id'
  ) {
    return true;
  }
  if (name.includes('fattah alisyahputra')) return true;
  return false;
}

/**
 * Resolves the canonical roles for an identity.
 * - Bagus Hidayatullah: ['super_admin', 'pegawai']
 * - Fattah Alisyahputra Harahap: ['admin_hr', 'admin_payroll', 'recruiter', 'pegawai']
 * - Other employees: [defaultRole]
 */
export function getCanonicalMultiRoles(
  identity: {
    employee_id?: string | null;
    employee_code?: string | null;
    email?: string | null;
    full_name?: string | null;
  },
  defaultRole: RoleCode = 'pegawai'
): RoleCode[] {
  if (isCanonicalMultiRoleSuperAdmin(identity)) {
    return ['super_admin', 'pegawai'];
  }
  if (isCanonicalMultiRoleAdminHR(identity)) {
    return ['admin_hr', 'admin_payroll', 'recruiter', 'pegawai'];
  }
  return [defaultRole];
}

function buildExplicitRoleOverrideKeys(
  identity: {
    employeeId?: string | null;
    employeeCode?: string | null;
    email?: string | null;
    emailAliases?: string[] | null;
    fullName?: string | null;
  },
  employeesList?: readonly Employee[]
): string[] {
  const keys = new Set<string>();
  const cleanEmpId = (identity.employeeId || '').trim();
  if (cleanEmpId) {
    keys.add(`emp:${cleanEmpId.toLowerCase()}`);
    const seq = extractEmployeeSequenceKey(cleanEmpId);
    if (seq) keys.add(`seq:${seq}`);
  }
  const cleanCode = (identity.employeeCode || '').trim().toUpperCase();
  if (cleanCode) keys.add(`code:${cleanCode}`);

  const addEmail = (rawEmail?: string | null) => {
    const clean = (rawEmail || '').trim().toLowerCase();
    if (!clean) return;
    keys.add(`email:${clean}`);
  };
  addEmail(identity.email);
  if (Array.isArray(identity.emailAliases)) {
    for (const al of identity.emailAliases) addEmail(al);
  }

  if (identity.fullName) {
    const cleanName = sanitizeNameToUsername(identity.fullName, 'full');
    if (cleanName && cleanName !== 'pegawai' && cleanName.includes('.')) {
      keys.add(`name:${cleanName}`);
    }
  }

  const employees = employeesList || getStoredEmployeesReadonly();
  const matchedEmp = resolveEmployeeForIdentity(
    {
      employee_id: identity.employeeId,
      employee_code: identity.employeeCode,
      email: identity.email,
      full_name: identity.fullName,
    },
    employees as Employee[]
  );
  if (matchedEmp) {
    keys.add(`emp:${matchedEmp.id.toLowerCase()}`);
    const seq = extractEmployeeSequenceKey(matchedEmp.id);
    if (seq) keys.add(`seq:${seq}`);
    if (matchedEmp.employee_code) keys.add(`code:${matchedEmp.employee_code.trim().toUpperCase()}`);
    if (matchedEmp.email) keys.add(`email:${matchedEmp.email.trim().toLowerCase()}`);
    if (matchedEmp.full_name) {
      const cleanEmpName = sanitizeNameToUsername(matchedEmp.full_name, 'full');
      if (cleanEmpName && cleanEmpName !== 'pegawai' && cleanEmpName.includes('.')) {
        keys.add(`name:${cleanEmpName}`);
      }
    }
  }
  return Array.from(keys);
}

function recordExplicitRoleOverride(
  identity: {
    employeeId?: string | null;
    employeeCode?: string | null;
    email?: string | null;
    emailAliases?: string[] | null;
    fullName?: string | null;
  },
  roleCodes: RoleCode[],
  employeesList?: readonly Employee[]
): void {
  const validSorted = Array.from(new Set(roleCodes.filter(isValidRoleCode))).sort(
    (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
  );
  if (validSorted.length === 0) return;

  const keys = buildExplicitRoleOverrideKeys(identity, employeesList);
  if (keys.length === 0) return;

  const map = readExplicitRoleOverrideMap();
  const entry: ExplicitRoleOverrideRecord = {
    roleCodes: validSorted,
    updatedAt: new Date().toISOString(),
  };
  for (const k of keys) {
    map[k] = entry;
  }
  writeExplicitRoleOverrideMap(map);
}

function getExplicitRoleOverride(
  identity: {
    employeeId?: string | null;
    employeeCode?: string | null;
    email?: string | null;
    emailAliases?: string[] | null;
    fullName?: string | null;
  },
  employeesList?: readonly Employee[]
): ExplicitRoleOverrideRecord | null {
  const keys = buildExplicitRoleOverrideKeys(identity, employeesList);
  if (keys.length === 0) return null;

  const map = readExplicitRoleOverrideMap();
  let newest: ExplicitRoleOverrideRecord | null = null;
  for (const k of keys) {
    const rec = map[k];
    if (!rec || !Array.isArray(rec.roleCodes) || rec.roleCodes.length === 0) continue;
    const valid = rec.roleCodes.filter(isValidRoleCode);
    if (valid.length === 0) continue;
    if (!newest || rec.updatedAt > newest.updatedAt) {
      newest = {
        roleCodes: Array.from(new Set(valid)).sort(
          (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
        ),
        updatedAt: rec.updatedAt,
      };
    }
  }
  return newest;
}

function haveSameSortedRoleCodes(a: readonly RoleCode[], b: readonly RoleCode[]): boolean {
  const cleanA = Array.from(new Set(a.filter(isValidRoleCode))).sort();
  const cleanB = Array.from(new Set(b.filter(isValidRoleCode))).sort();
  if (cleanA.length !== cleanB.length) return false;
  return cleanA.every((code, idx) => code === cleanB[idx]);
}

async function findSiblingRemoteProfiles(params: {
  primaryProfileId?: string | null;
  email?: string | null;
  emailAliases?: string[] | null;
  employeeUuid?: string | null;
  fullName?: string | null;
  matchedEmpId?: string | null;
  employees?: readonly Employee[];
}): Promise<Array<{ id: string; institution_id?: string | null }>> {
  const results = new Map<string, { id: string; institution_id?: string | null }>();
  if (params.primaryProfileId && isValidUuid(params.primaryProfileId)) {
    results.set(params.primaryProfileId.toLowerCase(), {
      id: params.primaryProfileId,
    });
  }

  try {
    if (typeof supabase.from !== 'function') {
      return Array.from(results.values());
    }

    const candidates: Array<{
      id: string;
      email?: string | null;
      full_name?: string | null;
      employee_id?: string | null;
      institution_id?: string | null;
      status?: string | null;
    }> = [];

    const collectRows = (rows: unknown) => {
      if (!Array.isArray(rows)) return;
      for (const r of rows) {
        if (r && typeof r === 'object' && isValidUuid((r as { id?: string }).id)) {
          candidates.push(r as (typeof candidates)[number]);
        }
      }
    };

    const selectCols = 'id, email, full_name, employee_id, institution_id, status';

    if (params.employeeUuid && isValidUuid(params.employeeUuid)) {
      const q = supabase.from('profiles');
      if (q && typeof q.select === 'function') {
        const s = q.select(selectCols);
        if (s && typeof s.eq === 'function') {
          const res = await s.eq('employee_id', params.employeeUuid);
          collectRows(res?.data);
        }
      }
    }

    if (params.fullName && params.fullName.trim().length > 0) {
      const q = supabase.from('profiles');
      if (q && typeof q.select === 'function') {
        const s = q.select(selectCols);
        if (s && typeof s.ilike === 'function') {
          const res = await s.ilike('full_name', params.fullName.trim());
          collectRows(res?.data);
        }
      }
    }

    const emailSet = new Set<string>();
    const cleanEmail = (params.email || '').trim().toLowerCase();
    if (cleanEmail) emailSet.add(cleanEmail);
    for (const al of params.emailAliases || []) {
      const cleanAl = (al || '').trim().toLowerCase();
      if (cleanAl) emailSet.add(cleanAl);
    }
    if (cleanEmail.includes('@')) {
      const [localPart] = cleanEmail.split('@');
      const strippedDigits = localPart.replace(/\.\d+$/, '');
      if (strippedDigits && strippedDigits !== localPart) {
        emailSet.add(`${strippedDigits}@tibyan.sch.id`);
        emailSet.add(`${strippedDigits}@attibyan.sch.id`);
      }
      emailSet.add(`${localPart}@tibyan.sch.id`);
      emailSet.add(`${localPart}@attibyan.sch.id`);
    }

    if (emailSet.size > 0) {
      const q = supabase.from('profiles');
      if (q && typeof q.select === 'function') {
        const s = q.select(selectCols);
        if (s && typeof s.in === 'function') {
          const res = await s.in('email', Array.from(emailSet));
          collectRows(res?.data);
        }
      }
    }

    const employees = params.employees || getStoredEmployeesReadonly();
    const targetCleanName = params.fullName ? sanitizeNameToUsername(params.fullName, 'full') : '';

    for (const row of candidates) {
      if (row.status === 'inactive') continue;
      const rowEmpUuidMatch = Boolean(
        params.employeeUuid &&
          row.employee_id &&
          row.employee_id.toLowerCase() === params.employeeUuid.toLowerCase()
      );
      const rowEmailLower = (row.email || '').trim().toLowerCase();
      const rowEmailMatch = Boolean(rowEmailLower && emailSet.has(rowEmailLower));
      const rowExactNameMatch = Boolean(
        params.fullName &&
          row.full_name &&
          row.full_name.trim().toLowerCase() === params.fullName.trim().toLowerCase()
      );
      const rowMatchedEmp = resolveEmployeeForIdentity(
        {
          employee_id: row.employee_id,
          email: row.email,
          full_name: row.full_name,
        },
        employees as Employee[]
      );
      const rowEmpIdMatch = Boolean(
        params.matchedEmpId && rowMatchedEmp && rowMatchedEmp.id === params.matchedEmpId
      );
      const rowSanitizedNameMatch = Boolean(
        targetCleanName &&
          targetCleanName.includes('.') &&
          row.full_name &&
          sanitizeNameToUsername(row.full_name, 'full') === targetCleanName
      );

      if (rowEmpUuidMatch || rowEmailMatch || rowExactNameMatch || rowEmpIdMatch || rowSanitizedNameMatch) {
        const key = row.id.toLowerCase();
        if (!results.has(key)) {
          results.set(key, {
            id: row.id,
            institution_id: row.institution_id,
          });
        }
      }
    }
  } catch {
    // Non-blocking fallback for offline or mocked test environments
  }

  return Array.from(results.values());
}

/**
 * Deduplicates user accounts by canonical employee identity or standalone demo email.
 * Merges sibling accounts (e.g. @attibyan.sch.id and @tibyan.sch.id for the same employee),
 * preserving alternate emails in `email_aliases` without allowing stale unsynced `@tibyan.sch.id`
 * or demo stubs to resurrect removed roles on synced `@attibyan.sch.id` accounts.
 */
export function deduplicateAccounts(
  accounts: UserAccount[],
  employeesList?: Employee[]
): UserAccount[] {
  if (!accounts || accounts.length === 0) return [];
  const employees = employeesList || getStoredEmployees();
  const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
  // Authoritative cloud state must group identically between localhost DEV and Production Web/APK
  const hasAuthoritativeCloudAccounts = accounts.some((a) => a.synced_with_supabase === true);

  const groups = new Map<string, UserAccount[]>();

  for (const acc of accounts) {
    const emailLower = (acc.email || '').trim().toLowerCase();
    const isOfflineDemoOnly =
      !hasAuthoritativeCloudAccounts && !acc.synced_with_supabase && demoEmailSet.has(emailLower);
    const matchedEmp = !isOfflineDemoOnly ? resolveEmployeeForIdentity(acc, employees) : null;
    const key = matchedEmp ? `emp:${matchedEmp.id}` : `email:${emailLower}`;

    const existing = groups.get(key);
    if (existing) {
      existing.push(acc);
    } else {
      groups.set(key, [acc]);
    }
  }

  const result: UserAccount[] = [];

  for (const [, group] of groups.entries()) {
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }

    // Sort to choose the primary canonical account
    group.sort((a, b) => {
      // 1. Prefer @attibyan.sch.id
      const aIsAttibyan = a.email.toLowerCase().endsWith('@attibyan.sch.id');
      const bIsAttibyan = b.email.toLowerCase().endsWith('@attibyan.sch.id');
      if (aIsAttibyan && !bIsAttibyan) return -1;
      if (!aIsAttibyan && bIsAttibyan) return 1;

      // 2. Prefer synced with Supabase
      if (a.synced_with_supabase && !b.synced_with_supabase) return -1;
      if (!a.synced_with_supabase && b.synced_with_supabase) return 1;

      // 3. Prefer non-placeholder
      if (!a.is_placeholder_email && b.is_placeholder_email) return -1;
      if (a.is_placeholder_email && !b.is_placeholder_email) return 1;

      // 4. Prefer fresher explicit updated_at timestamp before role count
      const aTime = a.updated_at ? Date.parse(a.updated_at) || 0 : 0;
      const bTime = b.updated_at ? Date.parse(b.updated_at) || 0 : 0;
      if (aTime !== bTime) return bTime - aTime;

      // 5. Prefer richer role_codes
      const aRoles = a.role_codes?.length || 1;
      const bRoles = b.role_codes?.length || 1;
      if (aRoles !== bRoles) return bRoles - aRoles;

      return 0;
    });

    const primary = group[0];
    const allAliases = new Set<string>(primary.email_aliases || []);
    const primaryRolesList = (
      primary.role_codes && primary.role_codes.length > 0 ? primary.role_codes : [primary.role_code]
    ).filter(isValidRoleCode);
    const explicitOverride = getExplicitRoleOverride(
      {
        employeeId: primary.employee_id,
        employeeCode: primary.employee_code,
        email: primary.email,
        emailAliases: [
          ...(primary.email_aliases || []),
          ...group.slice(1).map((s) => s.email),
        ],
        fullName: primary.full_name,
      },
      employees
    );

    const useExplicitOverride = Boolean(
      explicitOverride &&
        (!primary.synced_with_supabase ||
          haveSameSortedRoleCodes(explicitOverride.roleCodes, primaryRolesList))
    );

    const mergedRoleSet = new Set<RoleCode>(
      useExplicitOverride && explicitOverride ? explicitOverride.roleCodes : primaryRolesList
    );

    const primaryIsAttibyanSynced =
      primary.email.toLowerCase().endsWith('@attibyan.sch.id') && Boolean(primary.synced_with_supabase);
    const primaryHasNonDefault = primaryRolesList.some((r) => r !== 'pegawai');

    for (let i = 1; i < group.length; i++) {
      const sibling = group[i];
      if (sibling.email && sibling.email.toLowerCase() !== primary.email.toLowerCase()) {
        allAliases.add(sibling.email.toLowerCase());
      }
      if (sibling.email_aliases) {
        sibling.email_aliases.forEach((al) => {
          if (al.toLowerCase() !== primary.email.toLowerCase()) {
            allAliases.add(al.toLowerCase());
          }
        });
      }

      if (useExplicitOverride) continue;

      const siblingLowerEmail = (sibling.email || '').trim().toLowerCase();
      const siblingIsLegacyTibyan = siblingLowerEmail.endsWith('@tibyan.sch.id');
      const siblingIsUnsyncedDemoOrStub =
        !sibling.synced_with_supabase && (siblingIsLegacyTibyan || demoEmailSet.has(siblingLowerEmail));

      // Prevent stale unsynced legacy @tibyan.sch.id / demo rows or unlinked @tibyan.sch.id siblings
      // from re-injecting roles removed from a canonical synced @attibyan.sch.id account.
      if (siblingIsUnsyncedDemoOrStub && primary.synced_with_supabase) {
        continue;
      }
      if (primaryIsAttibyanSynced && primaryHasNonDefault && siblingIsLegacyTibyan) {
        continue;
      }

      const siblingRoles =
        sibling.role_codes && sibling.role_codes.length > 0
          ? sibling.role_codes
          : [sibling.role_code];
      for (const rc of siblingRoles) {
        if (isValidRoleCode(rc)) mergedRoleSet.add(rc);
      }
    }

    const canonicalMulti = getCanonicalMultiRoles(primary, primary.role_code);
    canonicalMulti.forEach((r) => mergedRoleSet.add(r));

    const deduplicatedRoles = Array.from(mergedRoleSet).sort(
      (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
    );
    const primaryRole = deduplicatedRoles[0] || primary.role_code;

    const mergedAccount: UserAccount = {
      ...primary,
      role_code: primaryRole,
      role_codes: deduplicatedRoles,
      role_name: deduplicatedRoles.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
      email_aliases: allAliases.size > 0 ? Array.from(allAliases) : undefined,
      synced_with_supabase: group.some((g) => g.synced_with_supabase),
    };

    result.push(mergedAccount);
  }

  return ensureUniqueAccountIds(result);
}

/**
 * Extracts per-email confirmation from `sync_bulk_user_accounts` RPC response.
 * When `synced_emails` / `protected_emails` arrays are present (Migration 047+),
 * only explicitly confirmed emails are considered committed; otherwise falls back to
 * full-chunk count verification for legacy RPC responses and unit-test mocks.
 */
function collectBulkRpcCommittedEmails(
  rpcRes: unknown,
  chunk: Array<{ email: string }>
): Set<string> {
  const committed = new Set<string>();
  const rpcObj =
    rpcRes && typeof rpcRes === 'object' ? (rpcRes as Record<string, unknown>) : null;
  if (!rpcObj) return committed;

  const hasExplicitSynced = Array.isArray(rpcObj.synced_emails);
  const hasExplicitProtected = Array.isArray(rpcObj.protected_emails);

  if (hasExplicitSynced || hasExplicitProtected) {
    if (Array.isArray(rpcObj.synced_emails)) {
      for (const em of rpcObj.synced_emails) {
        const clean = String(em || '').trim().toLowerCase();
        if (clean) committed.add(clean);
      }
    }
    if (Array.isArray(rpcObj.protected_emails)) {
      for (const em of rpcObj.protected_emails) {
        const clean = String(em || '').trim().toLowerCase();
        if (clean) committed.add(clean);
      }
    }
    return committed;
  }

  const processed = Number(rpcObj.processed ?? 0);
  const skippedProtected = Number(rpcObj.skipped_protected ?? 0);
  if (processed + skippedProtected >= chunk.length && (processed > 0 || skippedProtected > 0)) {
    for (const item of chunk) {
      const clean = item.email.toLowerCase().trim();
      if (clean) committed.add(clean);
    }
  }
  return committed;
}

/**
 * Ensures every account carries a unique non-empty `id` so React list keys
 * never collide (e.g., when seeded UUIDs share an 8-character prefix like `aaaaaaaa-...`).
 */
export function ensureUniqueAccountIds(accounts: UserAccount[]): UserAccount[] {
  if (!accounts || accounts.length === 0) return [];

  const counts = new Map<string, number>();
  for (const acc of accounts) {
    const rawId = (acc.id || '').trim();
    if (rawId) {
      counts.set(rawId, (counts.get(rawId) || 0) + 1);
    }
  }

  const usedIds = new Set<string>();
  return accounts.map((acc, idx) => {
    const rawId = (acc.id || '').trim();
    const hasCollision = !rawId || (counts.get(rawId) || 0) > 1 || usedIds.has(rawId);

    let resolvedId = rawId;
    if (hasCollision) {
      const profileId = (acc.profile_id || '').trim();
      const employeeId = (acc.employee_id || '').trim();
      const emailSlug = (acc.email || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const candidates = [
        profileId ? `usr-${profileId}` : '',
        employeeId ? `usr-${employeeId}` : '',
        emailSlug ? `usr-${emailSlug}` : '',
        rawId ? `${rawId}-${idx + 1}` : `usr-${idx + 1}`,
      ].filter(Boolean);

      resolvedId =
        candidates.find((candidate) => !usedIds.has(candidate)) ||
        `${rawId || 'usr'}-${idx + 1}`;
      let suffix = 2;
      while (usedIds.has(resolvedId)) {
        resolvedId = `${rawId || 'usr'}-${idx + 1}-${suffix++}`;
      }
    }

    usedIds.add(resolvedId);
    return resolvedId === acc.id ? acc : { ...acc, id: resolvedId };
  });
}

export const userManagementService = {
  getBootstrapPassword(): string {
    return DEFAULT_BOOTSTRAP_PASSWORD;
  },

  saveBootstrapPassword(_password: string): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_BOOTSTRAP_PASSWORD_KEY, DEFAULT_BOOTSTRAP_PASSWORD);
    localStorage.setItem(STORAGE_EMAIL_CONFIG_KEY, JSON.stringify(HARDCODED_EMAIL_TEMPLATE_CONFIG));
  },

  resetBootstrapPassword(): string {
    this.saveBootstrapPassword(DEFAULT_BOOTSTRAP_PASSWORD);
    return DEFAULT_BOOTSTRAP_PASSWORD;
  },

  getEmailDomainConfig(): EmailDomainConfig {
    return { ...HARDCODED_EMAIL_TEMPLATE_CONFIG };
  },

  saveEmailDomainConfig(_config: EmailDomainConfig): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_EMAIL_CONFIG_KEY, JSON.stringify(HARDCODED_EMAIL_TEMPLATE_CONFIG));
    localStorage.setItem(STORAGE_BOOTSTRAP_PASSWORD_KEY, DEFAULT_BOOTSTRAP_PASSWORD);
  },

  /**
   * Retrieves all deleted account tombstones to prevent auto-resurrection.
   */
  getDeletedAccountTombstones(): DeletedAccountTombstone[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_DELETED_ACCOUNTS_KEY);
      const list: DeletedAccountTombstone[] = [];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list.push(...parsed);
      }
      const cloudRaw =
        localStorage.getItem('tibyan_cloud_config_deleted_account_tombstones') ||
        localStorage.getItem('tibyan_deleted_user_accounts');
      if (cloudRaw) {
        const parsedCloud = JSON.parse(cloudRaw);
        if (Array.isArray(parsedCloud)) {
          for (const item of parsedCloud) {
            const str = String(item).toLowerCase().trim();
            if (str && !list.some((t) => t.email.toLowerCase() === str || t.id === str)) {
              list.push({ email: str, deleted_at: new Date().toISOString() });
            }
          }
        }
      }
      return list;
    } catch {
      // fallback
    }
    return [];
  },

  /**
   * Records a tombstone for a deleted account so it is never re-generated or re-imported.
   */
  recordDeletedAccountTombstone(account: Partial<UserAccount>): void {
    if (typeof window === 'undefined') return;
    try {
      const current = this.getDeletedAccountTombstones();
      const emailLower = (account.email || '').trim().toLowerCase();
      const tombstone: DeletedAccountTombstone = {
        id: account.id,
        profile_id: account.profile_id,
        email: emailLower,
        employee_id: account.employee_id || undefined,
        employee_code: account.employee_code || undefined,
        deleted_at: new Date().toISOString(),
      };

      const aliases = (account.email_aliases || []).map((a) => a.toLowerCase().trim());

      const filtered = current.filter((t) => {
        if (emailLower && t.email === emailLower) return false;
        if (account.id && t.id === account.id) return false;
        if (account.profile_id && t.profile_id === account.profile_id) return false;
        if (account.employee_id && t.employee_id === account.employee_id) return false;
        if (aliases.includes(t.email)) return false;
        return true;
      });

      filtered.push(tombstone);
      for (const al of aliases) {
        if (al && al !== emailLower) {
          filtered.push({
            ...tombstone,
            email: al,
          });
        }
      }

      localStorage.setItem(STORAGE_DELETED_ACCOUNTS_KEY, JSON.stringify(filtered));

      // Global tombstone sync via cloud config
      const tombstoneKeys = [emailLower, account.id, account.profile_id].filter(
        Boolean
      ) as string[];
      if (tombstoneKeys.length > 0) {
        cloudSyncService.addDeletedAccountTombstones(tombstoneKeys).catch(() => {});
      }
    } catch {
      // ignore
    }
  },

  /**
   * Removes tombstone when user manually re-creates an account.
   */
  removeDeletedAccountTombstone(
    criteria: { email?: string; employee_id?: string; id?: string },
    options?: { skipCloudSync?: boolean }
  ): void {
    if (typeof window === 'undefined') return;
    try {
      const current = this.getDeletedAccountTombstones();
      const emailLower = (criteria.email || '').trim().toLowerCase();
      const idLower = (criteria.id || '').trim().toLowerCase();
      const empIdLower = (criteria.employee_id || '').trim().toLowerCase();

      const toRemove = new Set<string>();
      if (emailLower) toRemove.add(emailLower);
      if (idLower) toRemove.add(idLower);
      if (empIdLower) toRemove.add(empIdLower);

      const filtered = current.filter((t) => {
        if (emailLower && t.email.toLowerCase() === emailLower) return false;
        if (criteria.id && t.id === criteria.id) return false;
        if (criteria.employee_id && t.employee_id === criteria.employee_id) return false;
        return true;
      });
      localStorage.setItem(STORAGE_DELETED_ACCOUNTS_KEY, JSON.stringify(filtered));

      // Synchronize deletion from cloud config storage keys
      for (const cloudKey of [
        'tibyan_cloud_config_deleted_account_tombstones',
        'tibyan_deleted_user_accounts',
      ]) {
        const rawCloud = localStorage.getItem(cloudKey);
        if (rawCloud) {
          try {
            const parsed = JSON.parse(rawCloud);
            if (Array.isArray(parsed)) {
              const updatedCloud = parsed.filter(
                (item) => !toRemove.has(String(item).toLowerCase().trim())
              );
              localStorage.setItem(cloudKey, JSON.stringify(updatedCloud));
            }
          } catch {
            // ignore
          }
        }
      }

      if (!options?.skipCloudSync && toRemove.size > 0) {
        cloudSyncService.removeDeletedAccountTombstones(Array.from(toRemove)).catch(() => {});
      }
    } catch {
      // ignore
    }
  },

  /**
   * Clears all tombstones (e.g. when Super Admin explicitly resets accounts).
   */
  clearAllDeletedAccountTombstones(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(STORAGE_DELETED_ACCOUNTS_KEY);
      localStorage.removeItem('tibyan_cloud_config_deleted_account_tombstones');
      localStorage.removeItem('tibyan_deleted_user_accounts');
      cloudSyncService
        .setCloudConfig('deleted_account_tombstones', [], 'Daftar akun yang dihapus lintas environment')
        .catch(() => {});
    } catch {
      // ignore
    }
  },

  /**
   * Checks whether an account identity matches any tombstone.
   */
  isAccountDeletedTombstone(
    identity: {
      id?: string | null;
      profile_id?: string | null;
      email?: string | null;
      employee_id?: string | null;
      employee_code?: string | null;
      email_aliases?: string[] | null;
    },
    cachedTombstones?: DeletedAccountTombstone[]
  ): boolean {
    const tombstones = cachedTombstones || this.getDeletedAccountTombstones();
    if (tombstones.length === 0) return false;

    const emailLower = (identity.email || '').trim().toLowerCase();
    const id = identity.id?.trim();
    const profId = identity.profile_id?.trim();
    const empId = identity.employee_id?.trim();
    const empCode = identity.employee_code?.trim().toUpperCase();
    const aliases = (identity.email_aliases || []).map((a) => a.trim().toLowerCase());

    return tombstones.some((t) => {
      const tEmail = t.email.toLowerCase();
      if (emailLower && tEmail === emailLower) return true;
      if (aliases.includes(tEmail)) return true;
      if (id && t.id && t.id === id) return true;
      if (profId && t.profile_id && t.profile_id === profId) return true;
      if (empId && t.employee_id && t.employee_id === empId) return true;
      if (empCode && t.employee_code && t.employee_code.toUpperCase() === empCode) return true;
      return false;
    });
  },

  /**
   * Initializes initial accounts from canonical DEMO_USERS fixtures
   */
  getInitialAccounts(): UserAccount[] {
    if (!import.meta.env.DEV) return [];
    const bootstrapPwd = this.getBootstrapPassword();
    return DEMO_USERS.map((demo, idx) => ({
      id: `usr-acc-${idx + 1}`,
      profile_id: demo.profile.id,
      auth_user_id: demo.profile.auth_user_id,
      employee_id: demo.profile.employee_id || null,
      employee_code: `TYB-${demo.branch === 'akhwat' ? 'AKH' : 'IKH'}-${String(idx + 1).padStart(3, '0')}`,
      full_name: demo.profile.full_name,
      email: demo.profile.email,
      phone: demo.profile.phone,
      avatar_url: demo.profile.avatar_url,
      institution_id: demo.targetInstitution.id,
      branch_name: demo.targetInstitution.name,
      role_code: demo.roleCode,
      role_codes: [demo.roleCode],
      role_name: ROLE_DISPLAY_NAMES[demo.roleCode] || demo.roleCode,
      status: demo.profile.status,
      is_placeholder_email: demo.profile.email.includes('@tibyan.sch.id'),
      initial_password: bootstrapPwd,
      created_at: demo.profile.created_at,
      updated_at: demo.profile.updated_at,
      last_sign_in_at: '2026-10-24T08:00:00Z',
    }));
  },

  /**
   * Fetches all user accounts with local persistence
   */
  getUserAccounts(): UserAccount[] {
    if (typeof window === 'undefined') return this.getInitialAccounts();
    try {
      // Purge legacy storage versions
      localStorage.removeItem('tibyan_user_accounts');
      localStorage.removeItem('tibyan_user_accounts_real');
      localStorage.removeItem('tibyan_user_accounts_real_v2');

      const tombstones = this.getDeletedAccountTombstones();
      const scrubDummy = shouldScrubDummyUsers();
      const raw = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserAccount[];
        if (Array.isArray(parsed) && parsed.length === 0 && (!import.meta.env.DEV || isSupabaseConfigured())) {
          return [];
        }
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Filter out any accounts that match tombstones or synthetic dummy seed entries
          const nonDeletedParsed = parsed.filter(
            (a) =>
              !this.isAccountDeletedTombstone(a, tombstones) &&
              !(scrubDummy && isDummyUserAccount(a))
          );

          const initial = this.getInitialAccounts().filter((a) => !this.isAccountDeletedTombstone(a, tombstones));

          // Deduplicate parsed accounts across sibling alias rows first
          const deduplicatedParsed = deduplicateAccounts(nonDeletedParsed);

          // Only seed missing structural DEV demo accounts when storage has not yet synced
          // authoritative Supabase profiles (prevents resurrecting static DEV accounts over cloud state).
          const hasAuthoritativeSynced = deduplicatedParsed.some((a) => a.synced_with_supabase === true);
          const existingEmails = new Set(deduplicatedParsed.map((a) => a.email.toLowerCase()));
          const missing = hasAuthoritativeSynced
            ? []
            : initial.filter((a) => !existingEmails.has(a.email.toLowerCase()));

          let hasUpdatedRoles = false;
          const mergedList = missing.length > 0 ? [...deduplicatedParsed, ...missing] : deduplicatedParsed;
          const harmonized = mergedList.map((acc) => {
            const isSingleRole = !acc.role_codes || acc.role_codes.length <= 1;
            if (isSingleRole) {
              const canonicalRoles = getCanonicalMultiRoles(acc, acc.role_code);
              if (canonicalRoles.length > 1) {
                const primary = canonicalRoles[0];
                hasUpdatedRoles = true;
                return {
                  ...acc,
                  role_code: primary,
                  role_codes: canonicalRoles,
                  role_name: canonicalRoles.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
                };
              }
            }
            return acc;
          });

          const finalAccounts = deduplicateAccounts(harmonized);

          const parsedIdSignature = parsed.map((a) => a.id).join('\u0000');
          const finalIdSignature = finalAccounts.map((a) => a.id).join('\u0000');
          const hasHealedIds = parsedIdSignature !== finalIdSignature;

          if (
            missing.length > 0 ||
            hasUpdatedRoles ||
            hasHealedIds ||
            finalAccounts.length !== parsed.length
          ) {
            this.saveUserAccounts(finalAccounts);
          }

          return finalAccounts;
        }
      }
    } catch {
      // fallback
    }
    const tombstones = this.getDeletedAccountTombstones();
    const initial = this.getInitialAccounts().filter((a) => !this.isAccountDeletedTombstone(a, tombstones));
    this.saveUserAccounts(initial);
    return initial;
  },

  /**
   * Resets stored accounts strictly back to the canonical 10 demo roles
   */
  resetToCanonicalDemoAccounts(): UserAccount[] {
    this.clearAllDeletedAccountTombstones();
    const initial = this.getInitialAccounts();
    this.saveUserAccounts(initial);
    return initial;
  },

  /**
   * Ensures all 145 canonical accounts (10 structural demo accounts + 135 master employees)
   * are fully populated and persisted in localStorage, respecting deleted account tombstones.
   */
  ensureCompleteCanonicalAccounts(ignoreTombstones = false): UserAccount[] {
    const full = this.getAllCanonicalAccounts(ignoreTombstones);
    this.saveUserAccounts(full);
    return full;
  },

  /**
   * Resets stored accounts completely back to all 145 canonical accounts
   */
  resetToCanonicalAccounts(): UserAccount[] {
    this.clearAllDeletedAccountTombstones();
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_ACCOUNTS_KEY);
    }
    const demo = this.getInitialAccounts();
    this.saveUserAccounts(demo);
    const full = this.getAllCanonicalAccounts(true);
    this.saveUserAccounts(full);
    return full;
  },

  getEmployees(): Employee[] {
    return getStoredEmployees();
  },

  saveUserAccounts(accounts: UserAccount[]): void {
    if (typeof window === 'undefined') return;
    const scrubDummy = shouldScrubDummyUsers();
    const cleaned = scrubDummy ? accounts.filter((acc) => !isDummyUserAccount(acc)) : accounts;
    const sanitized = import.meta.env.DEV
      ? cleaned
      : cleaned.map((acc) => ({
          ...acc,
          initial_password: '',
        }));
    localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(sanitized));
  },

  /**
   * Evaluates whether the current session can mutate remote roles in Supabase Cloud
   * or is operating in Local/Demo mode.
   */
  getSyncCapability(session: {
    isDemoSession: boolean;
    roles: RoleAssignment[];
  }): SyncCapability {
    if (!isSupabaseConfigured()) {
      return {
        mode: 'local',
        canMutateRemote: false,
        reason:
          'Koneksi Supabase Cloud belum terkonfigurasi dengan Anon Key JWT yang valid. Perubahan peran hanya berlaku di browser lokal.',
      };
    }

    if (session.isDemoSession) {
      return {
        mode: 'local',
        canMutateRemote: false,
        reason:
          'Sesi saat ini berada pada Mode Demo/Lokal. Masuk menggunakan akun Super Admin Supabase Live agar perubahan peran tersinkron ke production.',
      };
    }

    if (!isSuperAdmin(session.roles)) {
      return {
        mode: 'live',
        canMutateRemote: false,
        reason: 'Hanya Super Admin yang berwenang mengubah penugasan peran di database production.',
      };
    }

    return {
      mode: 'live',
      canMutateRemote: true,
    };
  },

  /**
   * Self-heals the authenticated Super Admin's `public.role_assignments` row in Supabase
   * if it was previously missing or cleared during a bulk sync operation.
   */
  async ensureCurrentSuperAdminRoleAssigned(): Promise<boolean> {
    // Disabled client-side metadata-based privilege self-elevation.
    // Super admin role recovery must be performed server-side in SQL/Edge Function.
    return false;
  },

  /**
   * Atomically updates a user's roles in Supabase (`public.set_profile_roles` RPC)
   * as the single source of truth, and updates the local account cache ONLY after
   * the remote transaction succeeds.
   */
  async setRolesRemote(
    target: {
      profileId?: string | null;
      email?: string | null;
      accountId?: string | null;
    },
    roleCodes: RoleCode[],
    institutionId?: string | null,
    reason?: string
  ): Promise<{ profileId: string; roleCodes: RoleCode[] }> {
    const validCodes = Array.from(new Set((roleCodes || []).filter(isValidRoleCode)));
    if (validCodes.length === 0) {
      throw new Error('Pengguna wajib memiliki minimal satu peran aktif.');
    }

    validCodes.sort((a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99));

    if (!isSupabaseConfigured()) {
      throw new Error(
        'SUPABASE_NOT_CONFIGURED: Koneksi Supabase Cloud belum dikonfigurasi dengan Anon Key JWT yang valid.'
      );
    }

    let resolvedProfileId = isValidUuid(target.profileId) ? target.profileId.trim() : '';
    let resolvedInstId = isValidUuid(institutionId) ? institutionId.trim() : null;
    const cleanEmail = (target.email || '').trim().toLowerCase();

    const preSyncAccounts = this.getUserAccounts();
    const employees = this.getEmployees();
    const targetAccount = preSyncAccounts.find(
      (a) =>
        (target.accountId && a.id === target.accountId) ||
        (resolvedProfileId && a.profile_id === resolvedProfileId) ||
        (cleanEmail && a.email.toLowerCase() === cleanEmail)
    );
    const targetEmp = resolveEmployeeForIdentity(
      {
        employee_id: targetAccount?.employee_id,
        employee_code: targetAccount?.employee_code,
        email: cleanEmail || targetAccount?.email,
        full_name: targetAccount?.full_name,
      },
      employees
    );
    const targetEmpUuid =
      (targetAccount?.employee_id && isValidUuid(targetAccount.employee_id)
        ? targetAccount.employee_id
        : null) ||
      getDeterministicEmployeeUuid(targetEmp?.id || targetAccount?.employee_id || targetAccount?.employee_code);

    if (!resolvedProfileId && cleanEmail) {
      const { data: profRow, error: profErr } = await supabase
        .from('profiles')
        .select('id, institution_id')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (profErr && profErr.code !== 'PGRST116') {
        throw new Error(`Gagal mencari profil di Supabase: ${profErr.message}`);
      }
      if (profRow?.id && isValidUuid(profRow.id)) {
        resolvedProfileId = profRow.id;
        if (!resolvedInstId && profRow.institution_id && isValidUuid(profRow.institution_id)) {
          resolvedInstId = profRow.institution_id;
        }
      }
    }

    let assignedCodes: RoleCode[] = validCodes;

    if (resolvedProfileId) {
      let { data: rpcRes, error: rpcErr } = await supabase.rpc('set_profile_roles', {
        p_profile_id: resolvedProfileId,
        p_role_codes: validCodes,
        p_institution_id: resolvedInstId,
        p_reason: reason || 'Perubahan peran melalui Manajemen Pengguna',
      });

      // If FORBIDDEN_SCOPE occurred because the Super Admin's own role_assignments row was cleared,
      // self-heal the current Super Admin's role assignment in Supabase and retry immediately.
      if (rpcErr && (rpcErr.message || '').includes('FORBIDDEN_SCOPE')) {
        const healed = await this.ensureCurrentSuperAdminRoleAssigned();
        if (healed) {
          const retry = await supabase.rpc('set_profile_roles', {
            p_profile_id: resolvedProfileId,
            p_role_codes: validCodes,
            p_institution_id: resolvedInstId,
            p_reason: reason || 'Perubahan peran melalui Manajemen Pengguna',
          });
          rpcRes = retry.data;
          rpcErr = retry.error;
        }
      }

      if (rpcErr) {
        // Fallback to assign_user_roles_by_id ONLY if set_profile_roles migration 019 hasn't been executed yet
        const isMissingFunc =
          rpcErr.code === 'PGRST202' ||
          rpcErr.code === '42883' ||
          (rpcErr.message || '').includes('set_profile_roles');

        if (isMissingFunc) {
          const { data: fallbackRes, error: fallbackErr } = await supabase.rpc(
            'assign_user_roles_by_id',
            {
              p_profile_id: resolvedProfileId,
              p_role_codes: validCodes,
              p_institution_id: resolvedInstId,
            }
          );

          if (fallbackErr || !fallbackRes?.success) {
            throw new Error(
              fallbackErr?.message ||
                'Gagal menyimpan perubahan peran ke server Supabase (assign_user_roles_by_id).'
            );
          }
          if (Array.isArray(fallbackRes.assigned_roles)) {
            const parsed = fallbackRes.assigned_roles.filter(isValidRoleCode);
            if (parsed.length > 0) assignedCodes = parsed;
          }
        } else {
          throw new Error(rpcErr.message || 'Gagal menyimpan perubahan peran ke server Supabase.');
        }
      } else if (rpcRes) {
        if (rpcRes.success === false) {
          throw new Error(
            (typeof rpcRes.error === 'string' && rpcRes.error) ||
              'Server Supabase menolak perubahan peran.'
          );
        }
        if (Array.isArray(rpcRes.assigned_roles)) {
          const parsed = rpcRes.assigned_roles.filter(isValidRoleCode);
          if (parsed.length > 0) assignedCodes = parsed;
        }
      }
    } else if (cleanEmail) {
      // Fallback by email if local cache did not yet hold the profile UUID
      let { data: emailRpcRes, error: emailRpcErr } = await supabase.rpc('assign_user_roles', {
        p_email: cleanEmail,
        p_role_codes: validCodes,
        p_institution_id: resolvedInstId,
      });

      if (emailRpcErr && (emailRpcErr.message || '').includes('FORBIDDEN_SCOPE')) {
        const healed = await this.ensureCurrentSuperAdminRoleAssigned();
        if (healed) {
          const retry = await supabase.rpc('assign_user_roles', {
            p_email: cleanEmail,
            p_role_codes: validCodes,
            p_institution_id: resolvedInstId,
          });
          emailRpcRes = retry.data;
          emailRpcErr = retry.error;
        }
      }

      if (emailRpcErr || !emailRpcRes?.success) {
        throw new Error(
          emailRpcErr?.message ||
            `Profil dengan email ${cleanEmail} belum terdaftar di database Supabase.`
        );
      }
      if (isValidUuid(emailRpcRes.profile_id)) {
        resolvedProfileId = emailRpcRes.profile_id;
      }
      if (Array.isArray(emailRpcRes.assigned_roles)) {
        const parsed = emailRpcRes.assigned_roles.filter(isValidRoleCode);
        if (parsed.length > 0) assignedCodes = parsed;
      }
    } else {
      throw new Error('ID profil atau email pengguna tidak valid untuk sinkronisasi ke Supabase.');
    }

    assignedCodes = Array.from(new Set(assignedCodes)).sort(
      (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
    );

    // Record authoritative Super Admin role decision so legacy alias rows / demo seeds
    // can never resurrect removed roles during deduplication or Realtime reconciliation.
    recordExplicitRoleOverride(
      {
        employeeId: targetEmp?.id || targetAccount?.employee_id,
        employeeCode: targetEmp?.employee_code || targetAccount?.employee_code,
        email: cleanEmail || targetAccount?.email,
        emailAliases: targetAccount?.email_aliases,
        fullName: targetEmp?.full_name || targetAccount?.full_name,
      },
      assignedCodes,
      employees
    );

    // Synchronize ALL sibling profile rows (e.g. legacy @tibyan.sch.id duplicate rows) in Supabase
    // so Realtime role_assignments reconciliation never re-adds removed roles.
    const siblingProfiles = await findSiblingRemoteProfiles({
      primaryProfileId: resolvedProfileId,
      email: cleanEmail || targetAccount?.email,
      emailAliases: targetAccount?.email_aliases,
      employeeUuid: targetEmpUuid,
      fullName: targetEmp?.full_name || targetAccount?.full_name,
      matchedEmpId: targetEmp?.id || null,
      employees,
    });
    for (const sibling of siblingProfiles) {
      if (!sibling.id || sibling.id.toLowerCase() === resolvedProfileId.toLowerCase()) continue;
      try {
        await supabase.rpc('set_profile_roles', {
          p_profile_id: sibling.id,
          p_role_codes: assignedCodes,
          p_institution_id:
            sibling.institution_id && isValidUuid(sibling.institution_id)
              ? sibling.institution_id
              : resolvedInstId,
          p_reason:
            reason || 'Sinkronisasi konsisten peran ke seluruh profil pegawai terkait',
        });
      } catch {
        // Non-blocking best-effort cleanup for sibling profile rows
      }
    }

    const primaryRole: RoleCode = assignedCodes[0] || 'pegawai';
    const roleName = assignedCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');
    const nowIso = new Date().toISOString();

    // Update local cache strictly from server-confirmed roles across the canonical account & any local aliases
    const accounts = this.getUserAccounts();
    let updatedAny = false;
    const nextAccounts = accounts.map((acc) => {
      const matchById = Boolean(target.accountId && acc.id === target.accountId);
      const matchByProfile = Boolean(resolvedProfileId && acc.profile_id === resolvedProfileId);
      const matchByEmail = Boolean(
        cleanEmail &&
          (acc.email.toLowerCase() === cleanEmail ||
            (acc.email_aliases || []).some((al) => al.toLowerCase() === cleanEmail))
      );
      const accEmp = targetEmp ? resolveEmployeeForIdentity(acc, employees) : null;
      const matchByEmp = Boolean(targetEmp && accEmp && accEmp.id === targetEmp.id);

      if (matchById || matchByProfile || matchByEmail || matchByEmp) {
        updatedAny = true;
        return {
          ...acc,
          profile_id: matchById || matchByProfile ? resolvedProfileId || acc.profile_id : acc.profile_id,
          role_code: primaryRole,
          role_codes: assignedCodes,
          role_name: roleName,
          synced_with_supabase: true,
          updated_at: nowIso,
        };
      }
      return acc;
    });

    if (updatedAny) {
      this.saveUserAccounts(nextAccounts);
    }

    return {
      profileId: resolvedProfileId,
      roleCodes: assignedCodes,
    };
  },

  /**
   * Generates bulk account candidates from entered employees using comprehensive identity matching
   * (direct employee_id, sequence key alias emp-XXX <-> bbbbbbbb-XXXX, employee_code, and email/aliases).
   */
  generateBulkCandidates(
    employees: Employee[],
    existingAccounts: UserAccount[],
    _config: EmailDomainConfig = HARDCODED_EMAIL_TEMPLATE_CONFIG
  ): BulkUserCandidate[] {
    const lockedConfig = HARDCODED_EMAIL_TEMPLATE_CONFIG;
    const scrubDummy = shouldScrubDummyUsers();
    const cleanEmployees = scrubDummy
      ? employees.filter((emp) => !isDummyEmployeeRecord(emp))
      : employees;
    const matcher = buildExistingAccountMatcher(existingAccounts, cleanEmployees);

    const domain = lockedConfig.domain;
    const seenNewEmails = new Map<string, number>();

    return cleanEmployees.map((emp) => {
      const hasAccount = matcher.hasAccountForEmployee(emp);

      // Generate username prefix strictly from locked Full Name + Code / Device ID pattern
      const username = generateUsername(emp, lockedConfig.usernamePattern);

      let email = `${username}@${domain}`.toLowerCase();

      // Deduplicate email collision
      if (matcher.existingAllEmails.has(email) || seenNewEmails.has(email)) {
        const count = (seenNewEmails.get(email) || 1) + 1;
        seenNewEmails.set(email, count);
        email = `${username}${count}@${domain}`.toLowerCase();
      } else {
        seenNewEmails.set(email, 1);
      }

      // Determine role from position automatically
      const role = lockedConfig.autoDetectRoleFromPosition
        ? detectRoleFromPosition(emp.primary_assignment?.position?.name)
        : lockedConfig.defaultRole;

      const password = generateInitialPassword(
        lockedConfig.defaultPasswordPattern,
        emp.employee_code,
        lockedConfig.fixedPassword
      );

      const branchName =
        emp.institution_id === '22222222-2222-2222-2222-222222222222'
          ? 'Ponpes At Tibyan Akhwat'
          : 'Ponpes At Tibyan Ikhwan';

      return {
        employee_id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        nik: emp.nik,
        phone: emp.phone,
        institution_id: emp.institution_id,
        branch_name: branchName,
        division_name: emp.primary_assignment?.division?.name,
        unit_name: emp.primary_assignment?.unit?.name,
        position_name: emp.primary_assignment?.position?.name,
        suggested_email: email,
        suggested_role: role,
        suggested_password: password,
        has_existing_account: hasAccount,
        selected: !hasAccount, // auto-select those without account
        validation_status: hasAccount ? 'warning' : 'valid',
        validation_message: hasAccount ? 'Pegawai sudah memiliki akun aktif' : 'Siap digenerate',
      };
    });
  },

  /**
   * Returns employees who genuinely do not yet have any matching account
   * (checking employee_id, UUID sequence alias, employee_code, and email/aliases).
   */
  getUnprovisionedEmployees(
    employeesList?: Employee[],
    existingAccountsList?: UserAccount[]
  ): Employee[] {
    const scrubDummy = shouldScrubDummyUsers();
    const rawEmployees = employeesList || this.getEmployees();
    const employees = scrubDummy
      ? rawEmployees.filter((emp) => !isDummyEmployeeRecord(emp))
      : rawEmployees;
    const accounts = existingAccountsList || this.getUserAccounts();
    const matcher = buildExistingAccountMatcher(accounts, employees);
    return employees.filter((emp) => !matcher.hasAccountForEmployee(emp));
  },

  /**
   * Helper to retrieve candidates directly using current storage state
   */
  getBulkUserCandidates(): BulkUserCandidate[] {
    const employees = this.getEmployees();
    const accounts = this.getUserAccounts();
    const config = this.getEmailDomainConfig();
    return this.generateBulkCandidates(employees, accounts, config);
  },

  /**
   * Returns all 145 canonical accounts: 10 structural demo roles + all 135 master employees.
   * Useful for complete Supabase seeding, cloud synchronization, and offline fallback.
   * Respects deleted account tombstones unless ignoreTombstones is explicitly true.
   */
  getAllCanonicalAccounts(ignoreTombstones = false): UserAccount[] {
    const tombstones = ignoreTombstones ? [] : this.getDeletedAccountTombstones();
    const employees = this.getEmployees();
    const current = deduplicateAccounts(this.getUserAccounts(), employees).filter(
      (a) => ignoreTombstones || !this.isAccountDeletedTombstone(a, tombstones)
    );
    const initialDemo = this.getInitialAccounts().filter(
      (d) => ignoreTombstones || !this.isAccountDeletedTombstone(d, tombstones)
    );
    const hasAuthoritativeSynced = current.some((a) => a.synced_with_supabase === true);
    const currentMatcher = buildExistingAccountMatcher(current, employees);
    const demoEmailSet = new Set(current.map((a) => a.email.toLowerCase()));
    const missingDemo = hasAuthoritativeSynced
      ? []
      : initialDemo.filter((d) => {
          if (demoEmailSet.has(d.email.toLowerCase())) return false;
          const resolvedDemoEmp = resolveEmployeeForIdentity(d, employees);
          if (resolvedDemoEmp && currentMatcher.hasAccountForEmployee(resolvedDemoEmp)) {
            return false;
          }
          return true;
        });
    const baseCurrent = missingDemo.length > 0 ? [...current, ...missingDemo] : current;

    // Harmonize canonical multi-roles across all accounts in baseCurrent
    const harmonizedBase = deduplicateAccounts(
      baseCurrent.map((account) => {
        const isSingleRole = !account.role_codes || account.role_codes.length <= 1;
        if (isSingleRole) {
          const canonicalRoles = getCanonicalMultiRoles(account, account.role_code);
          if (canonicalRoles.length > 1) {
            const primary = canonicalRoles[0];
            return {
              ...account,
              role_code: primary,
              role_codes: canonicalRoles,
              role_name: canonicalRoles.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
            };
          }
        }
        return account;
      }),
      employees
    );

    const matcher = buildExistingAccountMatcher(harmonizedBase, employees);
    const missingEmployees = employees.filter((e) => {
      if (matcher.hasAccountForEmployee(e)) return false;
      if (
        !ignoreTombstones &&
        this.isAccountDeletedTombstone(
          {
            employee_id: e.id,
            employee_code: e.employee_code,
            email: e.email,
          },
          tombstones
        )
      ) {
        return false;
      }
      return true;
    });

    if (missingEmployees.length === 0) {
      return deduplicateAccounts(harmonizedBase);
    }

    const candidates = this.generateBulkCandidates(
      missingEmployees,
      harmonizedBase,
      HARDCODED_EMAIL_TEMPLATE_CONFIG
    );
    const existingEmails = new Set(harmonizedBase.map((a) => a.email.toLowerCase()));

    const generatedAccounts: UserAccount[] = candidates.map((c, idx) => {
      let email = c.suggested_email.trim().toLowerCase();
      if (existingEmails.has(email)) {
        const cleanCode = (c.employee_code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        email = email.replace('@', `.${cleanCode || String(idx + 1)}@`);
      }
      existingEmails.add(email);

      const roleCodes: RoleCode[] = getCanonicalMultiRoles(
        {
          employee_id: c.employee_id,
          employee_code: c.employee_code,
          email,
          full_name: c.full_name,
        },
        c.suggested_role
      );
      const primaryRole: RoleCode = roleCodes[0];

      return {
        id: `usr-bulk-${c.employee_id}`,
        profile_id: `prof-${c.employee_id}`,
        auth_user_id: `auth-${c.employee_id}`,
        employee_id: c.employee_id,
        employee_code: c.employee_code,
        full_name: c.full_name,
        email,
        phone: c.phone || null,
        avatar_url: null,
        institution_id: c.institution_id,
        branch_name: c.branch_name,
        role_code: primaryRole,
        role_codes: roleCodes,
        role_name: roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
        status: 'active',
        is_placeholder_email: true,
        initial_password: c.suggested_password,
        synced_with_supabase: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_sign_in_at: null,
      };
    });

    return deduplicateAccounts([...harmonizedBase, ...generatedAccounts]);
  },

  /**
   * Generates a fully executable, idempotent SQL script for Supabase SQL Editor.
   * Inserts all provided (or current) accounts directly into auth.users and auth.identities
   * using pgcrypto bcrypt password hashing, and syncs to public.profiles, role_assignments, and employees.
   */
  generateSupabaseAuthSql(targetAccounts?: UserAccount[]): string {
    if (!import.meta.env.DEV) {
      return '-- Pembuatan skrip SQL auth dinonaktifkan di build produksi.';
    }
    const totalPossible = this.getEmployees().length + 10;
    const accounts =
      targetAccounts && targetAccounts.length >= totalPossible
        ? targetAccounts
        : this.getAllCanonicalAccounts();
    const bootstrapPwd = this.getBootstrapPassword();

    const escapeSql = (str: string) => (str || '').replace(/'/g, "''").replace(/\\/g, '\\\\');

    // Deterministic UUID generator based on email/id for stable upserts
    const toUuid = (seed: string, index: number): string => {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seed)) {
        return seed;
      }
      const hex = (index + 1).toString(16).padStart(12, '0');
      return `c0000000-0000-0000-0000-${hex}`;
    };

    const lines: string[] = [
      '-- ==============================================================================',
      '-- TIBYAN EMPLOYEE HUB — SQL SEED AUTH USERS & PROFILES',
      `-- Total Akun: ${accounts.length}`,
      `-- Proyek Target: ${CANONICAL_SUPABASE_PROJECT_REF} (${CANONICAL_SUPABASE_PROJECT_URL})`,
      '-- ==============================================================================',
      '-- Cara Penggunaan:',
      `-- 1. Buka Supabase Dashboard -> SQL Editor (https://supabase.com/dashboard/project/${CANONICAL_SUPABASE_PROJECT_REF}/sql)`,
      '-- 2. Buat "New Query", tempel (paste) seluruh script ini, lalu klik RUN.',
      '-- 3. Seluruh akun akan langsung terdaftar di menu Authentication > Users dan tabel public.profiles.',
      '-- Default Password: ' + bootstrapPwd,
      '-- ==============================================================================',
      '',
      'CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;',
      '',
      '-- Perbaikan helper is_super_admin dan trigger privilege escalation',
      'CREATE OR REPLACE FUNCTION public.is_super_admin()',
      'RETURNS BOOLEAN',
      'LANGUAGE sql',
      'STABLE',
      'SECURITY DEFINER',
      'SET search_path = public, auth',
      'AS $$',
      '    SELECT EXISTS (',
      '        SELECT 1',
      '        FROM public.role_assignments ra',
      '        JOIN public.roles r ON r.id = ra.role_id',
      '        WHERE r.code = \'super_admin\'',
      '          AND (',
      '              ra.profile_id = public.current_profile_id()',
      '              OR ra.profile_id IN (',
      '                  SELECT p.id FROM public.profiles p',
      '                  WHERE p.auth_user_id = auth.uid()',
      '                     OR (',
      '                         p.employee_id IS NOT NULL',
      '                         AND p.employee_id IN (',
      '                             SELECT p_own.employee_id',
      '                             FROM public.profiles p_own',
      '                             WHERE p_own.auth_user_id = auth.uid()',
      '                               AND p_own.employee_id IS NOT NULL',
      '                         )',
      '                     )',
      '              )',
      '          )',
      '    )',
      '    OR EXISTS (',
      '        SELECT 1',
      '        FROM auth.users u',
      '        WHERE u.id = auth.uid()',
      '          AND (',
      '              u.raw_user_meta_data->>\'role_code\' = \'super_admin\'',
      '              OR (',
      '                  jsonb_typeof(u.raw_user_meta_data->\'role_codes\') = \'array\'',
      '                  AND (u.raw_user_meta_data->\'role_codes\') ? \'super_admin\'',
      '              )',
      '          )',
      '    );',
      '$$;',
      '',
      'CREATE OR REPLACE FUNCTION public.check_privilege_escalation()',
      'RETURNS TRIGGER',
      'LANGUAGE plpgsql',
      'SECURITY DEFINER',
      'SET search_path = public',
      'AS $$',
      'DECLARE',
      '    v_super_admin_role_id UUID;',
      '    v_other_active_super_admins INTEGER;',
      'BEGIN',
      "    IF current_setting('role', true) = 'anon' THEN",
      "        RAISE EXCEPTION 'UNAUTHORIZED: Pengguna anonim tidak diizinkan mengubah role_assignments.';",
      '    END IF;',
      '    IF auth.uid() IS NOT NULL AND NOT public.is_service_or_postgres_context() AND NOT public.is_super_admin() THEN',
      "        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';",
      '    END IF;',
      "    IF TG_OP = 'DELETE' THEN",
      "        SELECT id INTO v_super_admin_role_id FROM public.roles WHERE code = 'super_admin' LIMIT 1;",
      '        IF v_super_admin_role_id IS NOT NULL AND OLD.role_id = v_super_admin_role_id THEN',
      '            IF EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.profile_id AND status = \'active\') THEN',
      '                SELECT count(DISTINCT p.id) INTO v_other_active_super_admins',
      '                FROM public.role_assignments ra JOIN public.profiles p ON p.id = ra.profile_id',
      '                WHERE ra.role_id = v_super_admin_role_id AND p.status = \'active\' AND p.id <> OLD.profile_id;',
      '                IF COALESCE(v_other_active_super_admins, 0) < 1 THEN',
      "                    RAISE EXCEPTION 'LAST_SUPER_ADMIN: Tidak dapat mencabut peran Super Admin terakhir di sistem.';",
      '                END IF;',
      '            END IF;',
      '        END IF;',
      '        RETURN OLD;',
      '    END IF;',
      '    RETURN NEW;',
      'END;',
      '$$;',
      '',
      'CREATE OR REPLACE FUNCTION extensions.hash_password(raw_pwd TEXT)',
      'RETURNS TEXT AS $$',
      'BEGIN',
      "    RETURN extensions.crypt(raw_pwd, extensions.gen_salt('bf', 10));",
      'END;',
      '$$ LANGUAGE plpgsql IMMUTABLE;',
      '',
      '-- Helper Function untuk upsert user & identity secara aman tanpa ketergantungan ON CONFLICT (bebas error 42P10)',
      'CREATE OR REPLACE FUNCTION public.seed_tibyan_auth_user(',
      '    p_id UUID,',
      '    p_email TEXT,',
      '    p_password_hash TEXT,',
      '    p_full_name TEXT,',
      '    p_role_code TEXT,',
      '    p_institution_id UUID,',
      '    p_employee_id TEXT DEFAULT NULL,',
      '    p_phone TEXT DEFAULT NULL,',
      '    p_device_user_id TEXT DEFAULT NULL',
      ') RETURNS UUID AS $$',
      'DECLARE',
      '    v_user_id UUID;',
      "    v_instance_id CONSTANT UUID := '00000000-0000-0000-0000-000000000000';",
      '    v_clean_email TEXT := lower(trim(p_email));',
      'BEGIN',
      '    SELECT id INTO v_user_id',
      '    FROM auth.users',
      '    WHERE lower(email) = v_clean_email',
      '    LIMIT 1;',
      '',
      '    IF v_user_id IS NOT NULL THEN',
      '        UPDATE auth.users',
      '        SET encrypted_password = COALESCE(NULLIF(encrypted_password, \'\'), p_password_hash),',
      '            email_confirmed_at = COALESCE(email_confirmed_at, now()),',
      '            raw_app_meta_data = \'{"provider":"email","providers":["email"]}\'::jsonb,',
      '            raw_user_meta_data = jsonb_build_object(',
      '                \'full_name\', p_full_name,',
      '                \'role_code\', p_role_code,',
      '                \'institution_id\', p_institution_id,',
      '                \'employee_id\', COALESCE(p_employee_id, \'\'),',
      '                \'phone\', COALESCE(p_phone, \'\'),',
      '                \'device_user_id\', COALESCE(p_device_user_id, \'\')',
      '            ),',
      '            confirmation_token = COALESCE(confirmation_token, \'\'),',
      '            recovery_token = COALESCE(recovery_token, \'\'),',
      '            email_change_token_new = COALESCE(email_change_token_new, \'\'),',
      '            email_change = COALESCE(email_change, \'\'),',
      '            updated_at = now()',
      '        WHERE id = v_user_id;',
      '    ELSE',
      '        v_user_id := COALESCE(p_id, gen_random_uuid());',
      '',
      '        INSERT INTO auth.users (',
      '            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,',
      '            raw_app_meta_data, raw_user_meta_data,',
      '            confirmation_token, recovery_token, email_change_token_new, email_change,',
      '            created_at, updated_at',
      '        )',
      '        VALUES (',
      '            v_user_id, v_instance_id, \'authenticated\', \'authenticated\', v_clean_email, p_password_hash, now(),',
      '            \'{"provider":"email","providers":["email"]}\'::jsonb,',
      '            jsonb_build_object(',
      '                \'full_name\', p_full_name,',
      '                \'role_code\', p_role_code,',
      '                \'institution_id\', p_institution_id,',
      '                \'employee_id\', COALESCE(p_employee_id, \'\'),',
      '                \'phone\', COALESCE(p_phone, \'\'),',
      '                \'device_user_id\', COALESCE(p_device_user_id, \'\')',
      '            ),',
      '            \'\', \'\', \'\', \'\',',
      '            now(), now()',
      '        );',
      '    END IF;',
      '',
      '    DELETE FROM auth.identities',
      '    WHERE user_id = v_user_id OR (provider = \'email\' AND provider_id = v_clean_email);',
      '',
      '    INSERT INTO auth.identities (',
      '        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at',
      '    )',
      '    VALUES (',
      '        v_user_id, v_user_id,',
      '        jsonb_build_object(\'sub\', v_user_id, \'email\', v_clean_email),',
      '        \'email\', v_clean_email, now(), now(), now()',
      '    );',
      '',
      '    RETURN v_user_id;',
      'END;',
      '$$ LANGUAGE plpgsql SECURITY DEFINER;',
      '',
      'DO $$',
      'DECLARE',
      '    v_pwd_hash TEXT;',
      'BEGIN',
      `    v_pwd_hash := extensions.hash_password('${escapeSql(bootstrapPwd)}');`,
      '',
    ];

    accounts.forEach((acc, idx) => {
      const email = acc.email.toLowerCase().trim();
      const uuid = toUuid(acc.auth_user_id || acc.id, idx);
      const fullName = escapeSql(acc.full_name);
      const roleCode = acc.role_code || 'pegawai';
      const instId = acc.institution_id || '11111111-1111-1111-1111-111111111111';
      const empId = escapeSql(acc.employee_id || '');
      const phone = escapeSql(acc.phone || '');
      const pwdExpr =
        acc.initial_password && acc.initial_password !== bootstrapPwd
          ? `extensions.hash_password('${escapeSql(acc.initial_password)}')`
          : 'v_pwd_hash';

      lines.push(
        `    PERFORM public.seed_tibyan_auth_user('${uuid}', '${email}', ${pwdExpr}, '${fullName}', '${roleCode}', '${instId}'::UUID, '${empId}', '${phone}', '');`
      );
    });

    lines.push(
      '',
      '    -- Sinkronisasi auth_user_id ke profil yang sudah ada berdasarkan email',
      '    UPDATE public.profiles p',
      '    SET auth_user_id = u.id,',
      "        full_name = COALESCE(u.raw_user_meta_data->>'full_name', p.full_name),",
      '        updated_at = now()',
      '    FROM auth.users u',
      '    WHERE lower(p.email) = lower(u.email)',
      '      AND (p.auth_user_id IS NULL OR p.auth_user_id != u.id);',
      '',
      '    -- Insert profil untuk user yang belum memiliki profil',
      '    INSERT INTO public.profiles (',
      '        id, auth_user_id, institution_id, full_name, email, phone, status, preferred_language, preferred_theme',
      '    )',
      '    SELECT',
      '        gen_random_uuid(),',
      '        u.id,',
      "        COALESCE((u.raw_user_meta_data->>'institution_id')::UUID, '11111111-1111-1111-1111-111111111111'::UUID),",
      "        COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),",
      '        u.email,',
      "        u.raw_user_meta_data->>'phone',",
      "        'active',",
      "        'id',",
      "        'system'",
      '    FROM auth.users u',
      "    WHERE (u.email LIKE '%@attibyan.sch.id' OR u.email LIKE '%@tibyan.sch.id')",
      '      AND NOT EXISTS (',
      '          SELECT 1 FROM public.profiles p WHERE p.auth_user_id = u.id',
      '      );',
      '',
      '    -- Sinkronisasi role assignments berdasarkan role_code di metadata',
      '    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type)',
      '    SELECT',
      '        p.id,',
      '        r.id,',
      "        CASE WHEN u.raw_user_meta_data->>'role_code' IN ('super_admin', 'pembina_yayasan') THEN NULL ELSE p.institution_id END,",
      "        CASE WHEN u.raw_user_meta_data->>'role_code' IN ('super_admin', 'pembina_yayasan') THEN 'global' ELSE 'institution' END",
      '    FROM auth.users u',
      '    JOIN public.profiles p ON p.auth_user_id = u.id',
      "    JOIN public.roles r ON r.code = COALESCE(u.raw_user_meta_data->>'role_code', 'pegawai')",
      '    WHERE NOT EXISTS (',
      '        SELECT 1 FROM public.role_assignments ra ',
      '        WHERE ra.profile_id = p.id AND ra.role_id = r.id',
      '    );',
      '',
      '    -- Tautkan profil ke record pegawai via metadata employee_id di auth.users (jika berupa UUID valid)',
      '    UPDATE public.profiles p',
      '    SET employee_id = (u.raw_user_meta_data->>\'employee_id\')::UUID,',
      '        updated_at = now()',
      '    FROM auth.users u',
      '    WHERE p.employee_id IS NULL',
      '      AND p.auth_user_id = u.id',
      '      AND u.raw_user_meta_data->>\'employee_id\' ~* \'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$\'',
      '      AND EXISTS (',
      '          SELECT 1 FROM public.employees e',
      '          WHERE e.id = (u.raw_user_meta_data->>\'employee_id\')::UUID',
      '      );',
      '',
      '    -- Tautkan profil ke record pegawai via kecocokan email jika masih belum tertaut',
      '    UPDATE public.profiles p',
      '    SET employee_id = e.id,',
      '        updated_at = now()',
      '    FROM public.employees e',
      '    WHERE p.employee_id IS NULL',
      '      AND lower(e.email) = lower(p.email);',
      '',
      '    -- Pastikan pegawai yang tertaut akun berstatus aktif',
      '    UPDATE public.employees e',
      '    SET active = true,',
      '        updated_at = now()',
      '    FROM public.profiles p',
      '    WHERE p.employee_id = e.id;',
      '',
      '    -- Pastikan seluruh profil milik Bagus Hidayatullah (termasuk alias tyb.ikh.260040) memegang multi-role Super Admin + Pegawai',
      '    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)',
      '    SELECT p.id, r.id, NULL, \'global\', NULL',
      '    FROM public.profiles p',
      '    CROSS JOIN public.roles r',
      "    WHERE r.code = 'super_admin'",
      '      AND (',
      "          lower(p.email) LIKE 'bagus.hidayatullah%'",
      "          OR lower(p.email) = 'tyb.ikh.260040@tibyan.sch.id'",
      "          OR lower(p.full_name) LIKE '%bagus hidayatullah%'",
      '      )',
      '      AND NOT EXISTS (',
      '          SELECT 1 FROM public.role_assignments ra WHERE ra.profile_id = p.id AND ra.role_id = r.id',
      '      );',
      '',
      '    INSERT INTO public.role_assignments (profile_id, role_id, institution_id, scope_type, scope_id)',
      '    SELECT p.id, r.id, COALESCE(p.institution_id, \'11111111-1111-1111-1111-111111111111\'::UUID), \'institution\', COALESCE(p.institution_id, \'11111111-1111-1111-1111-111111111111\'::UUID)',
      '    FROM public.profiles p',
      '    CROSS JOIN public.roles r',
      "    WHERE r.code = 'pegawai'",
      '      AND (',
      "          lower(p.email) LIKE 'bagus.hidayatullah%'",
      "          OR lower(p.email) = 'tyb.ikh.260040@tibyan.sch.id'",
      "          OR lower(p.full_name) LIKE '%bagus hidayatullah%'",
      '      )',
      '      AND NOT EXISTS (',
      '          SELECT 1 FROM public.role_assignments ra WHERE ra.profile_id = p.id AND ra.role_id = r.id',
      '      );',
      '',
      "    RAISE NOTICE 'ALHAMDULILLAH: Seluruh akun pengguna berhasil di-seed ke auth.users dan public.profiles!';",
      'END $$;',
      '',
      '-- Bersihkan function helper sementara',
      'DROP FUNCTION IF EXISTS public.seed_tibyan_auth_user(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);',
      'DROP FUNCTION IF EXISTS public.seed_tibyan_auth_user;'
    );

    return lines.join('\n');
  },

  /**
   * Registers/syncs an account with Supabase Authentication (auth.users)
   * and public.profiles / public.role_assignments.
   * Safe & non-destructive by default: preserves existing Supabase profiles, auth users,
   * and elevated multi-role assignments (e.g. super_admin) during bulk provisioning & cloud sync.
   */
  async syncAccountToSupabase(
    account: UserAccount,
    rawPassword?: string,
    options?: SyncAccountOptions
  ): Promise<{
    authUserId?: string;
    profileId?: string;
    success: boolean;
    skipped?: boolean;
    error?: string;
    hadRemoteError?: boolean;
  }> {
    const preserveExistingRoles = options?.preserveExistingRoles ?? true;
    const preserveExistingProfile = options?.preserveExistingProfile ?? true;
    const pwd = rawPassword || account.initial_password || this.getBootstrapPassword();
    const instId = account.institution_id || '11111111-1111-1111-1111-111111111111';

    // Never fake a successful cloud sync when Supabase is not configured with a valid JWT Anon Key
    if (!isSupabaseConfigured()) {
      return {
        success: false,
        skipped: true,
        error:
          'SUPABASE_NOT_CONFIGURED: Anon Key Supabase belum dikonfigurasi dengan JWT yang valid. Perubahan hanya tersimpan secara lokal di browser ini.',
      };
    }

    const rawRoleCodes =
      account.role_codes && account.role_codes.length > 0
        ? account.role_codes
        : [account.role_code];
    const roleSet = new Set<RoleCode>(rawRoleCodes.filter(isValidRoleCode));
    if (isCanonicalMultiRoleSuperAdmin(account)) {
      roleSet.add('super_admin');
      roleSet.add('pegawai');
    }
    if (isCanonicalMultiRoleAdminHR(account)) {
      roleSet.add('admin_hr');
      roleSet.add('admin_payroll');
      roleSet.add('recruiter');
      roleSet.add('pegawai');
    }

    try {
      let authUserId =
        account.auth_user_id && !account.auth_user_id.startsWith('auth-') && isValidUuid(account.auth_user_id)
          ? account.auth_user_id
          : undefined;
      let profileId =
        account.profile_id && !account.profile_id.startsWith('prof-') && isValidUuid(account.profile_id)
          ? account.profile_id
          : undefined;

      // Resolve valid PostgreSQL UUID for employee_id (avoid 22P02 invalid UUID syntax for local 'emp-XXX' IDs)
      let resolvedEmployeeUuid: string | undefined = isValidUuid(account.employee_id)
        ? account.employee_id
        : undefined;
      if (!resolvedEmployeeUuid && account.employee_code) {
        try {
          const { data: empByCode } = await supabase
            .from('employees')
            .select('id')
            .eq('employee_code', account.employee_code.trim())
            .maybeSingle();
          if (empByCode?.id && isValidUuid(empByCode.id)) {
            resolvedEmployeeUuid = empByCode.id;
          }
        } catch {
          // ignore lookup warning
        }
      }

      // 1. Resolve existing profile from Supabase FIRST (by id, email/aliases, or employee_id)
      //    so an existing canonical / Super Admin account is NEVER overwritten or re-signed-up.
      interface RemoteProfileSnapshot {
        id: string;
        auth_user_id: string | null;
        employee_id: string | null;
        full_name: string | null;
        email: string | null;
        phone: string | null;
        institution_id: string | null;
        status: string | null;
      }
      let existingRemoteProfile: RemoteProfileSnapshot | null = null;
      const cleanAccountEmail = account.email.trim().toLowerCase();

      try {
        const profileSelectCols =
          'id, auth_user_id, employee_id, full_name, email, phone, institution_id, status';

        if (profileId) {
          const { data: byId } = await supabase
            .from('profiles')
            .select(profileSelectCols)
            .eq('id', profileId)
            .maybeSingle();
          if (byId) existingRemoteProfile = byId as RemoteProfileSnapshot;
        }

        if (!existingRemoteProfile && cleanAccountEmail) {
          const { data: byEmail } = await supabase
            .from('profiles')
            .select(profileSelectCols)
            .ilike('email', cleanAccountEmail)
            .maybeSingle();
          if (byEmail) existingRemoteProfile = byEmail as RemoteProfileSnapshot;
        }

        if (!existingRemoteProfile && Array.isArray(account.email_aliases) && account.email_aliases.length > 0) {
          for (const alias of account.email_aliases) {
            const cleanAlias = (alias || '').trim().toLowerCase();
            if (!cleanAlias || cleanAlias === cleanAccountEmail) continue;
            const { data: byAlias } = await supabase
              .from('profiles')
              .select(profileSelectCols)
              .ilike('email', cleanAlias)
              .maybeSingle();
            if (byAlias) {
              existingRemoteProfile = byAlias as RemoteProfileSnapshot;
              break;
            }
          }
        }

        if (!existingRemoteProfile && resolvedEmployeeUuid) {
          const { data: byEmployee } = await supabase
            .from('profiles')
            .select(profileSelectCols)
            .eq('employee_id', resolvedEmployeeUuid)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (byEmployee) existingRemoteProfile = byEmployee as RemoteProfileSnapshot;
        }

        if (existingRemoteProfile) {
          const remoteEmailLower = (existingRemoteProfile.email || '').trim().toLowerCase();
          // Guard: if a bulk/placeholder account (@tibyan.sch.id) resolved to an existing active canonical
          // profile with a different email (e.g. bagus...@attibyan.sch.id), skip mutation completely.
          if (
            remoteEmailLower &&
            cleanAccountEmail &&
            remoteEmailLower !== cleanAccountEmail &&
            !(account.email_aliases || []).some((al) => al.trim().toLowerCase() === remoteEmailLower)
          ) {
            return {
              authUserId: existingRemoteProfile.auth_user_id || authUserId,
              profileId: existingRemoteProfile.id,
              success: true,
              skipped: true,
            };
          }

          profileId = existingRemoteProfile.id;
          if (existingRemoteProfile.auth_user_id && !authUserId) {
            authUserId = existingRemoteProfile.auth_user_id;
          }
          if (existingRemoteProfile.employee_id && !resolvedEmployeeUuid && isValidUuid(existingRemoteProfile.employee_id)) {
            resolvedEmployeeUuid = existingRemoteProfile.employee_id;
          }
        }
      } catch (lookupErr) {
        console.warn('Supabase profile lookup warning:', lookupErr);
      }

      // 1b. Read currently assigned remote roles AND current session user before ANY mutation
      let existingRemoteRoleCodes: RoleCode[] = [];
      let remoteRolesConfirmed = false;
      if (profileId && isValidUuid(profileId)) {
        try {
          const { data: raRows, error: raReadErr } = await supabase
            .from('role_assignments')
            .select('role_id, roles(code)')
            .eq('profile_id', profileId);
          if (!raReadErr && Array.isArray(raRows)) {
            remoteRolesConfirmed = true;
            existingRemoteRoleCodes = raRows
              .map((row: { roles?: { code?: string } | Array<{ code?: string }> | null }) =>
                Array.isArray(row.roles) ? row.roles[0]?.code : row.roles?.code
              )
              .filter(isValidRoleCode);
          }
        } catch {
          remoteRolesConfirmed = false;
        }
      }

      let isCallerSelfTarget = false;
      try {
        if (typeof supabase.auth?.getUser === 'function') {
          const { data: callerData } = await supabase.auth.getUser();
          const callerUser = callerData?.user;
          if (callerUser) {
            const callerEmail = (callerUser.email || '').trim().toLowerCase();
            isCallerSelfTarget = Boolean(
              (authUserId && callerUser.id === authUserId) ||
                (callerEmail && callerEmail === cleanAccountEmail)
            );
          }
        }
      } catch {
        // ignore caller auth lookup failure
      }

      // Strict additive protection: always preserve remote elevated roles during sync/bulk provisioning,
      // and never allow sync to strip super_admin or caller's own active roles.
      if (
        preserveExistingRoles ||
        isCallerSelfTarget ||
        existingRemoteRoleCodes.includes('super_admin')
      ) {
        for (const remoteCode of existingRemoteRoleCodes) {
          roleSet.add(remoteCode);
        }
      }

      const roleCodesToSync: RoleCode[] =
        roleSet.size > 0
          ? Array.from(roleSet).sort((a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99))
          : ['pegawai'];
      const primaryRoleToSync: RoleCode = roleCodesToSync[0] || 'pegawai';

      // 2. Register in Supabase Authentication ONLY when account does NOT yet have a real auth_user_id
      //    and a non-empty password was provided for initial provisioning.
      const hasExistingAuthUser = Boolean(
        isValidUuid(authUserId) || isValidUuid(existingRemoteProfile?.auth_user_id)
      );
      if (!hasExistingAuthUser && pwd && pwd.trim().length > 0) {
        try {
          const { data: authData, error: authError } = await authProvisioningClient.auth.signUp({
            email: account.email,
            password: pwd,
            options: {
              data: {
                full_name: account.full_name,
                phone: account.phone || '',
                role_code: primaryRoleToSync,
                role_codes: roleCodesToSync,
                institution_id: instId,
                employee_id: resolvedEmployeeUuid || '',
              },
            },
          });

          if (authData?.user) {
            authUserId = authData.user.id;
          } else if (authError) {
            const errMsg = authError.message || '';
            if (
              authError.status === 401 ||
              errMsg.toLowerCase().includes('api key') ||
              errMsg.toLowerCase().includes('jwt')
            ) {
              return {
                success: false,
                error: `Autentikasi Supabase gagal: ${errMsg}`,
              };
            }

            // If already registered, find auth_user_id and profile
            if (
              errMsg.toLowerCase().includes('already registered') ||
              errMsg.toLowerCase().includes('already exist')
            ) {
              const { data: existingProfile } = await supabase
                .from('profiles')
                .select('id, auth_user_id, employee_id')
                .ilike('email', account.email.trim())
                .maybeSingle();

              if (existingProfile?.auth_user_id) {
                authUserId = existingProfile.auth_user_id;
              }
              if (existingProfile?.id) {
                profileId = existingProfile.id;
              }
              if (
                existingProfile?.employee_id &&
                !resolvedEmployeeUuid &&
                isValidUuid(existingProfile.employee_id)
              ) {
                resolvedEmployeeUuid = existingProfile.employee_id;
              }
            }
          }
        } catch (authErr) {
          console.warn('Supabase Auth signUp network error:', authErr);
        }
      }

      // 3. Upsert / patch profile into public.profiles non-destructively
      try {
        if (profileId) {
          if (preserveExistingProfile && existingRemoteProfile) {
            // Only fill missing linkage fields (auth_user_id, employee_id, phone) without overwriting custom names/emails/status
            const patchPayload: Record<string, unknown> = {};
            if (authUserId && !existingRemoteProfile.auth_user_id) {
              patchPayload.auth_user_id = authUserId;
            }
            if (resolvedEmployeeUuid && !existingRemoteProfile.employee_id) {
              patchPayload.employee_id = resolvedEmployeeUuid;
            }
            if (account.phone && !existingRemoteProfile.phone) {
              patchPayload.phone = account.phone;
            }
            if (Object.keys(patchPayload).length > 0) {
              patchPayload.updated_at = new Date().toISOString();
              await supabase.from('profiles').update(patchPayload).eq('id', profileId);
            }
          } else {
            const updatePayload: Record<string, unknown> = {
              full_name: account.full_name,
              email: cleanAccountEmail,
              phone: account.phone || null,
              institution_id: instId,
              status: account.status || 'active',
              updated_at: new Date().toISOString(),
            };
            if (resolvedEmployeeUuid) updatePayload.employee_id = resolvedEmployeeUuid;
            if (authUserId) updatePayload.auth_user_id = authUserId;

            await supabase.from('profiles').update(updatePayload).eq('id', profileId);
          }
        } else {
          const insertPayload: Record<string, unknown> = {
            full_name: account.full_name,
            email: cleanAccountEmail,
            phone: account.phone || null,
            institution_id: instId,
            status: account.status || 'active',
            employee_id: resolvedEmployeeUuid || null,
            preferred_language: 'id',
            preferred_theme: 'system',
            updated_at: new Date().toISOString(),
          };
          if (authUserId) insertPayload.auth_user_id = authUserId;

          const { data: insertedProf, error: insErr } = await supabase
            .from('profiles')
            .insert(insertPayload)
            .select('id, auth_user_id')
            .maybeSingle();

          if (insertedProf) {
            profileId = insertedProf.id;
            if (insertedProf.auth_user_id) authUserId = insertedProf.auth_user_id;
          } else {
            let syncFailMsg = insErr?.message;
            let hadRemoteErr = Boolean(insErr);
            if (insErr) {
              console.warn('Supabase profiles insert error:', insErr);
            }
            // Fallback ke SECURITY DEFINER RPC agar tetap atomik saat auth.signUp rate-limit atau RLS insert dibatasi
            if (typeof supabase.rpc === 'function') {
              try {
                const { data: rpcRes, error: rpcErr } = await supabase.rpc('sync_bulk_user_accounts', {
                  p_accounts: [
                    {
                      email: account.email.toLowerCase().trim(),
                      full_name: account.full_name,
                      phone: account.phone || null,
                      role_code: account.role_code || 'pegawai',
                      institution_id: account.institution_id || null,
                      employee_id: account.employee_id || null,
                    },
                  ],
                });
                const rpcObj =
                  rpcRes && typeof rpcRes === 'object'
                    ? (rpcRes as Record<string, unknown>)
                    : null;
                const processed = Number(rpcObj?.processed ?? 0);
                const skippedProtected = Number(rpcObj?.skipped_protected ?? 0);
                if (rpcErr) {
                  hadRemoteErr = true;
                  syncFailMsg = rpcErr.message || syncFailMsg;
                } else if (processed > 0 || skippedProtected > 0) {
                  const { data: fetchedProf } = await supabase
                    .from('profiles')
                    .select('id, auth_user_id')
                    .ilike('email', account.email.trim())
                    .maybeSingle();
                  if (fetchedProf) {
                    profileId = fetchedProf.id;
                    if (fetchedProf.auth_user_id) authUserId = fetchedProf.auth_user_id;
                  } else {
                    return {
                      authUserId,
                      profileId:
                        account.profile_id && !account.profile_id.startsWith('prof-')
                          ? account.profile_id
                          : undefined,
                      success: true,
                    };
                  }
                }
              } catch (rpcCatchErr) {
                hadRemoteErr = true;
                syncFailMsg =
                  rpcCatchErr instanceof Error ? rpcCatchErr.message : String(rpcCatchErr);
              }
            }
            if (!profileId) {
              return {
                authUserId,
                profileId: undefined,
                success: false,
                error:
                  syncFailMsg ||
                  'Profil akun tidak berhasil tersimpan di server Supabase (public.profiles).',
                hadRemoteError: hadRemoteErr,
              };
            }
          }
        }
      } catch (profErr) {
        console.warn('Supabase profiles sync skipped:', profErr);
        if (!profileId) {
          return {
            authUserId,
            profileId: undefined,
            success: false,
            error: profErr instanceof Error ? profErr.message : String(profErr),
            hadRemoteError: true,
          };
        }
      }

      // 4. Sync role assignments into public.role_assignments STRICTLY NON-DESTRUCTIVELY
      try {
        const missingRoles = roleCodesToSync.filter((rc) => !existingRemoteRoleCodes.includes(rc));
        const rolesAlreadySynced =
          remoteRolesConfirmed &&
          existingRemoteRoleCodes.length > 0 &&
          missingRoles.length === 0 &&
          (preserveExistingRoles ||
            existingRemoteRoleCodes.every((rc) => roleCodesToSync.includes(rc)));

        // Never overwrite an existing profile via replacing RPC when preserveExistingRoles is true
        // and we couldn't read existingRemoteRoleCodes first.
        const canRunReplacingRpc =
          !preserveExistingProfile && !preserveExistingRoles
            ? true
            : !existingRemoteProfile || remoteRolesConfirmed;

        if (!rolesAlreadySynced && profileId && isValidUuid(profileId)) {
          let rpcSucceeded = false;
          if (canRunReplacingRpc) {
            try {
              let { data: setRes, error: setErr } = await supabase.rpc('set_profile_roles', {
                p_profile_id: profileId,
                p_role_codes: roleCodesToSync,
                p_institution_id: instId,
                p_reason: 'Sinkronisasi akun pengguna ke Supabase',
              });
              if (setErr && (setErr.message || '').includes('FORBIDDEN_SCOPE')) {
                const healed = await this.ensureCurrentSuperAdminRoleAssigned();
                if (healed) {
                  const retry = await supabase.rpc('set_profile_roles', {
                    p_profile_id: profileId,
                    p_role_codes: roleCodesToSync,
                    p_institution_id: instId,
                    p_reason: 'Sinkronisasi akun pengguna ke Supabase',
                  });
                  setRes = retry.data;
                  setErr = retry.error;
                }
              }
              if (!setErr && setRes?.success) {
                rpcSucceeded = true;
              }
            } catch {
              // Fall through to additive insert
            }

            if (!rpcSucceeded) {
              try {
                const { data: rpcRes, error: rpcErr } = await supabase.rpc('assign_user_roles', {
                  p_email: account.email.trim(),
                  p_role_codes: roleCodesToSync,
                  p_institution_id: instId,
                });
                if (!rpcErr && rpcRes?.success) {
                  rpcSucceeded = true;
                  if (rpcRes.profile_id) profileId = rpcRes.profile_id;
                } else if (rpcErr) {
                  console.info('assign_user_roles RPC fallback:', rpcErr.message);
                }
              } catch {
                // Fall through to additive insert
              }
            }
          }

          // 4b. Strictly ADDITIVE fallback: INSERT missing roles ONLY.
          // NEVER delete from role_assignments during sync so elevated roles (super_admin) can NEVER be stripped.
          if (!rpcSucceeded && profileId && isValidUuid(profileId)) {
            const { data: existingRows } = await supabase
              .from('role_assignments')
              .select('role_id')
              .eq('profile_id', profileId);
            const existingRoleIds = new Set(
              (existingRows || []).map((r: { role_id: string }) => r.role_id)
            );

            for (const rCode of roleCodesToSync) {
              const { data: roleRow } = await supabase
                .from('roles')
                .select('id')
                .eq('code', rCode)
                .maybeSingle();

              if (roleRow?.id && !existingRoleIds.has(roleRow.id)) {
                const isGlobalRole = ['super_admin', 'pembina_yayasan'].includes(rCode);
                await supabase.from('role_assignments').insert({
                  profile_id: profileId,
                  role_id: roleRow.id,
                  institution_id: isGlobalRole ? null : instId,
                  scope_type: isGlobalRole ? 'global' : 'institution',
                  scope_id: isGlobalRole ? null : instId,
                });
                existingRoleIds.add(roleRow.id);
              }
            }
          }

          if (!preserveExistingRoles && rpcSucceeded && profileId && isValidUuid(profileId)) {
            const matchedSyncEmp = resolveEmployeeForIdentity(account, this.getEmployees());
            const siblingProfiles = await findSiblingRemoteProfiles({
              primaryProfileId: profileId,
              email: cleanAccountEmail,
              emailAliases: account.email_aliases,
              employeeUuid: resolvedEmployeeUuid,
              fullName: account.full_name,
              matchedEmpId: matchedSyncEmp?.id || null,
            });
            for (const sibling of siblingProfiles) {
              if (!sibling.id || sibling.id.toLowerCase() === profileId.toLowerCase()) continue;
              try {
                await supabase.rpc('set_profile_roles', {
                  p_profile_id: sibling.id,
                  p_role_codes: roleCodesToSync,
                  p_institution_id:
                    sibling.institution_id && isValidUuid(sibling.institution_id)
                      ? sibling.institution_id
                      : instId,
                  p_reason: 'Sinkronisasi konsisten peran ke profil saudara pegawai',
                });
              } catch {
                // Non-blocking best-effort cleanup for sibling profile rows
              }
            }
          }
        }
      } catch (roleErr) {
        console.warn('Supabase role_assignments sync warning:', roleErr);
      }

      // 5. Safely backfill employee linkage without overwriting non-placeholder @attibyan.sch.id emails
      try {
        if (resolvedEmployeeUuid && profileId && isValidUuid(profileId)) {
          const { data: empRow } = await supabase
            .from('employees')
            .select('id, email, active')
            .eq('id', resolvedEmployeeUuid)
            .maybeSingle();

          if (empRow) {
            const empEmail = (empRow.email || '').trim().toLowerCase();
            const canUpdateEmail =
              Boolean(cleanAccountEmail) &&
              (!empEmail ||
                empEmail.endsWith('@tibyan.sch.id') ||
                !account.is_placeholder_email);

            if (canUpdateEmail && empEmail !== cleanAccountEmail) {
              await supabase
                .from('employees')
                .update({
                  email: cleanAccountEmail,
                  active: account.status === 'active',
                  updated_at: new Date().toISOString(),
                })
                .eq('id', resolvedEmployeeUuid);
            }
          }
        }
      } catch (empErr) {
        console.warn('Supabase employees link skipped:', empErr);
      }

      if (!profileId) {
        return {
          authUserId,
          profileId: undefined,
          success: false,
          error: 'Profil akun tidak berhasil dibuat atau ditemukan di server Supabase.',
        };
      }

      return { authUserId, profileId, success: true };
    } catch (err: unknown) {
      console.warn('Supabase sync warning:', err);
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },

  /**
   * Syncs all local accounts into Supabase Auth & public.profiles non-destructively.
   * Always force-pulls remote Supabase profiles & role_assignments FIRST so local single-role
   * browser state never overwrites or downgrades Super Admin or multi-role assignments in Cloud.
   */
  async syncAllAccountsToSupabase(
    onProgress?: (current: number, total: number, account: UserAccount) => void,
    options?: { shouldAbort?: () => boolean }
  ): Promise<{
    total: number;
    synced: number;
    failed: number;
    errors: string[];
    cancelled?: boolean;
  }> {
    if (options?.shouldAbort?.()) {
      return { total: 0, synced: 0, failed: 0, errors: [], cancelled: true };
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const bulkCommittedEmails = new Set<string>();
    const scrubDummy = shouldScrubDummyUsers();

    // 0. Amankan akun lokal yang belum tersinkron (pending_cloud_sync / synced_with_supabase: false)
    //    terlebih dahulu ke server via RPC atomik sebelum pull menghapus perbedaan lokal-server.
    const prePullPending = this.getUserAccounts().filter(
      (a) =>
        !this.isAccountDeletedTombstone(a) &&
        !(scrubDummy && isDummyUserAccount(a)) &&
        (a.synced_with_supabase === false || a.pending_cloud_sync === true)
    );

    if (
      prePullPending.length > 0 &&
      isSupabaseConfigured() &&
      isOnline &&
      typeof supabase.rpc === 'function'
    ) {
      const CHUNK_SIZE = 40;
      for (let i = 0; i < prePullPending.length; i += CHUNK_SIZE) {
        if (options?.shouldAbort?.()) {
          return { total: 0, synced: 0, failed: 0, errors: [], cancelled: true };
        }
        const chunk = prePullPending.slice(i, i + CHUNK_SIZE);
        try {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('sync_bulk_user_accounts', {
            p_accounts: chunk.map((acc) => ({
              email: acc.email.toLowerCase().trim(),
              full_name: acc.full_name,
              phone: acc.phone || null,
              role_code: acc.role_code || 'pegawai',
              institution_id: acc.institution_id || null,
              employee_id: acc.employee_id || null,
            })),
          });
          const rpcObj =
            rpcRes && typeof rpcRes === 'object' ? (rpcRes as Record<string, unknown>) : null;
          const processed = Number(rpcObj?.processed ?? 0);
          const skippedProtected = Number(rpcObj?.skipped_protected ?? 0);
          if (!rpcErr && (processed > 0 || skippedProtected > 0)) {
            for (const item of chunk) {
              bulkCommittedEmails.add(item.email.toLowerCase().trim());
            }
          }
        } catch {
          // Lanjutkan ke per-account sync bila batch RPC tidak tersedia
        }
      }
    }

    try {
      await this.fetchRemoteSupabaseProfiles({ force: true });
    } catch {
      // Proceed cautiously with local accounts (syncAccountToSupabase still checks remote roles per account)
    }

    if (options?.shouldAbort?.()) {
      return { total: 0, synced: 0, failed: 0, errors: [], cancelled: true };
    }

    const accounts = this.getUserAccounts();
    let synced = 0;
    let failed = 0;
    let cancelled = false;
    const errors: string[] = [];

    for (let i = 0; i < accounts.length; i++) {
      if (options?.shouldAbort?.()) {
        cancelled = true;
        break;
      }

      const acc = accounts[i];
      if (onProgress) {
        onProgress(i + 1, accounts.length, acc);
      }

      const emailLower = acc.email.toLowerCase().trim();
      const alreadyCommittedByBatch = bulkCommittedEmails.has(emailLower);
      const needsIndividualSync =
        !alreadyCommittedByBatch &&
        (!isSupabaseConfigured() ||
          acc.synced_with_supabase !== true ||
          acc.pending_cloud_sync === true);

      if (!needsIndividualSync) {
        if (alreadyCommittedByBatch || acc.synced_with_supabase === true) {
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
          synced++;
          continue;
        }
      }

      const res = await this.syncAccountToSupabase(acc, undefined, {
        preserveExistingRoles: true,
        preserveExistingProfile: true,
      });
      if (res.success) {
        synced++;
        if (res.authUserId && !res.skipped) acc.auth_user_id = res.authUserId;
        if (res.profileId && !res.skipped) acc.profile_id = res.profileId;
        if (!res.skipped) {
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
        }
      } else {
        failed++;
        if (res.error) errors.push(`${acc.email}: ${res.error}`);
      }
    }

    this.saveUserAccounts(accounts);
    if (isSupabaseConfigured() && isOnline && synced > 0 && !cancelled) {
      await this.fetchRemoteSupabaseProfiles({ force: true }).catch(() => null);
    }

    return cancelled
      ? { total: accounts.length, synced, failed, errors, cancelled: true }
      : { total: accounts.length, synced, failed, errors };
  },

  /**
   * Mendorong akun lokal yang masih tertunda (pending_cloud_sync === true) ke Supabase Cloud via RPC atomik
   * lalu menyegarkan daftar akun otoritatif dari server.
   */
  async syncPendingLocalAccountsToSupabase(): Promise<{
    uploaded: number;
    remainingPending: number;
  }> {
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!isSupabaseConfigured() || !isOnline) {
      const pending = this.getUserAccounts().filter((a) => a.pending_cloud_sync === true).length;
      return { uploaded: 0, remainingPending: pending };
    }

    const accounts = this.getUserAccounts();
    const pendingAccounts = accounts.filter(
      (a) => a.pending_cloud_sync === true && !this.isAccountDeletedTombstone(a)
    );
    if (pendingAccounts.length === 0) {
      return { uploaded: 0, remainingPending: 0 };
    }

    let uploaded = 0;
    if (typeof supabase.rpc === 'function') {
      const CHUNK_SIZE = 40;
      const committed = new Set<string>();
      for (let i = 0; i < pendingAccounts.length; i += CHUNK_SIZE) {
        const chunk = pendingAccounts.slice(i, i + CHUNK_SIZE);
        try {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('sync_bulk_user_accounts', {
            p_accounts: chunk.map((acc) => ({
              email: acc.email.toLowerCase().trim(),
              full_name: acc.full_name,
              phone: acc.phone || null,
              role_code: acc.role_code || 'pegawai',
              institution_id: acc.institution_id || null,
              employee_id: acc.employee_id || null,
            })),
          });
          if (!rpcErr) {
            const chunkCommitted = collectBulkRpcCommittedEmails(rpcRes, chunk);
            chunkCommitted.forEach((em) => committed.add(em));
          }
        } catch {
          // ignore batch RPC transient failure
        }
      }

      if (committed.size > 0) {
        uploaded = committed.size;
        const updated = accounts.map((a) =>
          committed.has(a.email.toLowerCase().trim())
            ? { ...a, synced_with_supabase: true, pending_cloud_sync: false }
            : a
        );
        this.saveUserAccounts(updated);
        await this.fetchRemoteSupabaseProfiles({ force: true }).catch(() => null);
      }
    }

    const remainingPending = this.getUserAccounts().filter(
      (a) => a.pending_cloud_sync === true
    ).length;
    return { uploaded, remainingPending };
  },

  /**
   * Resets internal remote profile sync cooldowns and caches (used for tests or manual force-refresh).
   */
  resetRemoteProfilesSyncGuards(): void {
    inFlightRemoteProfilesPromise = null;
    lastRemoteProfilesSucceededAt = 0;
    remoteProfilesCooldownUntil = 0;
    remoteProfilesConsecutiveFailures = 0;
  },

  /**
   * Pulls remote profiles from Supabase and merges with local accounts,
   * unifying multi-role assignments across email aliases and employee records.
   */
  async fetchRemoteSupabaseProfiles(options?: { force?: boolean }): Promise<UserAccount[]> {
    const force = Boolean(options?.force);
    const now = Date.now();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return this.getUserAccounts();
    }

    if (
      !force &&
      (isDevProxyCircuitOpen(now) ||
        isCloudTransportCircuitOpen('GET:/rest/v1/profiles', now))
    ) {
      return this.getUserAccounts();
    }

    if (!force && now < remoteProfilesCooldownUntil) {
      return this.getUserAccounts();
    }

    if (
      !isTestEnvironment() &&
      !force &&
      lastRemoteProfilesSucceededAt > 0 &&
      now - lastRemoteProfilesSucceededAt < PROFILES_SYNC_TTL_MS
    ) {
      return this.getUserAccounts();
    }

    if (!force && inFlightRemoteProfilesPromise) {
      return inFlightRemoteProfilesPromise;
    }

    const tripFailureBackoff = (err: unknown, status?: number | null) => {
      remoteProfilesConsecutiveFailures += 1;
      const delay = Math.min(
        PROFILES_SYNC_MAX_BACKOFF_MS,
        PROFILES_SYNC_BASE_BACKOFF_MS *
          Math.pow(2, Math.max(0, remoteProfilesConsecutiveFailures - 1))
      );
      remoteProfilesCooldownUntil = Date.now() + delay;
      if (
        !isTransientCloudTransportError(err, status) &&
        shouldLogRateLimitedWarning('fetchRemoteSupabaseProfiles', 30_000)
      ) {
        console.warn('Failed to load remote Supabase profiles (using local cache):', err);
      } else if (
        isTransientCloudTransportError(err, status) &&
        shouldLogRateLimitedWarning('fetchRemoteSupabaseProfiles:transient', 30_000)
      ) {
        console.warn(
          `Supabase profiles query delayed (${status ?? 'network'}), pausing retries for ${Math.round(delay / 1000)}s.`
        );
      }
    };

    const runFetch = async (): Promise<UserAccount[]> => {
    try {
      if (!(await hasAuthenticatedSupabaseSession())) {
        return this.getUserAccounts();
      }

      // Omit nested `employees(employee_code)` join to avoid per-row PL/pgSQL
      // `can_access_employee(id)` RLS evaluations across all profiles; employee
      // linkage is resolved cleanly via `employee_id` and local employee cache.
      const baseQuery = supabase
        .from('profiles')
        .select(`
          id,
          auth_user_id,
          employee_id,
          institution_id,
          full_name,
          email,
          phone,
          avatar_url,
          status,
          created_at,
          updated_at,
          institutions(name),
          role_assignments:role_assignments!role_assignments_profile_id_fkey(
            role_id,
            roles(code, name)
          )
        `);
      const orderedQuery =
        baseQuery && typeof (baseQuery as unknown as { order?: unknown }).order === 'function'
          ? (
              baseQuery as unknown as {
                order: (col: string, opts: { ascending: boolean }) => unknown;
              }
            ).order('created_at', { ascending: true })
          : baseQuery;
      const paginatedQuery =
        orderedQuery && typeof (orderedQuery as unknown as { range?: unknown }).range === 'function'
          ? (
              orderedQuery as unknown as {
                range: (from: number, to: number) => Promise<typeof baseQuery>;
              }
            ).range(0, 999)
          : orderedQuery;
      const response = await (paginatedQuery as Promise<{
        data: unknown[] | null;
        error: { message?: string; status?: number } | null;
        status?: number;
      }>);

      const { data, error } = response;
      const httpStatus = (response as { status?: number } | null)?.status ?? null;

      if (error) {
        if (
          isTransientCloudTransportError(error, httpStatus) ||
          (typeof httpStatus === 'number' && httpStatus >= 500)
        ) {
          tripFailureBackoff(error, httpStatus);
        } else if (isAuthPermissionError(error, httpStatus)) {
          remoteProfilesCooldownUntil = Math.max(remoteProfilesCooldownUntil, Date.now() + 60_000);
        }
        return this.getUserAccounts();
      }

      remoteProfilesConsecutiveFailures = 0;
      remoteProfilesCooldownUntil = 0;
      lastRemoteProfilesSucceededAt = Date.now();

      if (!data || data.length === 0) {
        return this.getUserAccounts();
      }

      const rawStoredBefore =
        typeof window !== 'undefined' ? localStorage.getItem(STORAGE_ACCOUNTS_KEY) : null;
      const existingLocal = this.getUserAccounts();
      const employees = this.getEmployees();
      const localByEmail = new Map(existingLocal.map((a) => [a.email.toLowerCase(), a]));
      const tombstones = this.getDeletedAccountTombstones();

      interface JoinedRoleRef {
        code: RoleCode;
        name: string;
      }

      interface JoinedProfileRow {
        id: string;
        auth_user_id: string | null;
        employee_id: string | null;
        institution_id: string | null;
        full_name: string;
        email: string;
        phone: string | null;
        avatar_url: string | null;
        status: ProfileStatus;
        created_at: string;
        updated_at: string;
        institutions?: { name: string } | Array<{ name: string }> | null;
        employees?: { employee_code: string } | Array<{ employee_code: string }> | null;
        role_assignments?: Array<{
          role_id: string;
          roles: JoinedRoleRef | JoinedRoleRef[] | null;
        }>;
      }

      // Note: Do NOT turn remote `status === 'inactive'` duplicate stubs into `employee_id`
      // tombstones — doing so poisons active canonical profiles for the same employee on other devices!
      // Instead, accept all non-dummy active/suspended rows returned by Supabase and prune any stale
      // local tombstones that erroneously match currently active canonical remote profiles.
      const scrubDummy = shouldScrubDummyUsers();
      const validRows = (data as unknown as JoinedProfileRow[]).filter((row) => {
        if (!row.email || row.status === 'inactive') return false;
        const empJoin = Array.isArray(row.employees) ? row.employees[0] : row.employees;
        if (
          scrubDummy &&
          isDummyEmployeeRecord({
            id: row.employee_id || row.id,
            employee_code: empJoin?.employee_code || '',
            email: row.email,
            full_name: row.full_name,
          })
        ) {
          return false;
        }
        return true;
      });

      if (tombstones.length > 0 && validRows.length > 0 && typeof window !== 'undefined') {
        const activeIds = new Set<string>();
        const activeEmails = new Set<string>();
        const activeEmpIds = new Set<string>();
        const activeEmpCodes = new Set<string>();
        for (const r of validRows) {
          activeIds.add(r.id.toLowerCase());
          activeEmails.add(r.email.toLowerCase().trim());
          if (r.employee_id) activeEmpIds.add(r.employee_id.toLowerCase());
          const empJoin = Array.isArray(r.employees) ? r.employees[0] : r.employees;
          if (empJoin?.employee_code) activeEmpCodes.add(empJoin.employee_code.toUpperCase());
          const resolvedEmp = resolveEmployeeForIdentity(
            {
              employee_id: r.employee_id,
              employee_code: empJoin?.employee_code,
              email: r.email,
              full_name: r.full_name,
            },
            employees
          );
          if (resolvedEmp) {
            activeEmpIds.add(resolvedEmp.id.toLowerCase());
            if (resolvedEmp.employee_code) activeEmpCodes.add(resolvedEmp.employee_code.toUpperCase());
          }
        }

        const isPoisonedActiveMatch = (keyStr: string): boolean => {
          const clean = keyStr.trim().toLowerCase();
          if (!clean) return false;
          return (
            activeEmails.has(clean) ||
            activeIds.has(clean) ||
            activeEmpIds.has(clean) ||
            activeEmpCodes.has(clean.toUpperCase())
          );
        };

        const healedTombstones = tombstones.filter((t) => {
          if (t.email && isPoisonedActiveMatch(t.email)) return false;
          if (t.id && isPoisonedActiveMatch(t.id)) return false;
          if (t.profile_id && isPoisonedActiveMatch(t.profile_id)) return false;
          if (t.employee_id && isPoisonedActiveMatch(t.employee_id)) return false;
          if (t.employee_code && isPoisonedActiveMatch(t.employee_code)) return false;
          return true;
        });

        if (healedTombstones.length !== tombstones.length) {
          try {
            localStorage.setItem(STORAGE_DELETED_ACCOUNTS_KEY, JSON.stringify(healedTombstones));
            const rawCloud = localStorage.getItem('tibyan_cloud_config_deleted_account_tombstones');
            if (rawCloud) {
              const parsedCloud = JSON.parse(rawCloud);
              if (Array.isArray(parsedCloud)) {
                const cleanedCloud = parsedCloud.filter((item) => !isPoisonedActiveMatch(String(item)));
                localStorage.setItem(
                  'tibyan_cloud_config_deleted_account_tombstones',
                  JSON.stringify(cleanedCloud)
                );
              }
            }
          } catch {
            // ignore local storage write failures
          }
        }
      }

      // Group validRows by employee identity (matchedEmp.id) or standalone email — identical across DEV & PROD
      interface ProfileRowGroup {
        matchedEmp: Employee | null;
        rows: JoinedProfileRow[];
      }
      const groupsByIdentity = new Map<string, ProfileRowGroup>();

      for (const row of validRows) {
        const empJoin = Array.isArray(row.employees) ? row.employees[0] : row.employees;
        const existing = localByEmail.get(row.email.toLowerCase());
        const matchedEmp = resolveEmployeeForIdentity(
          {
            employee_id: row.employee_id || existing?.employee_id || null,
            employee_code: empJoin?.employee_code || existing?.employee_code || null,
            email: row.email,
            full_name: row.full_name,
          },
          employees
        );

        const groupKey = matchedEmp
          ? `emp:${matchedEmp.id}`
          : `email:${row.email.toLowerCase().trim()}`;

        const existingGroup = groupsByIdentity.get(groupKey);
        if (existingGroup) {
          existingGroup.rows.push(row);
        } else {
          groupsByIdentity.set(groupKey, { matchedEmp, rows: [row] });
        }
      }

      const remoteAccounts: UserAccount[] = Array.from(groupsByIdentity.values()).map((group) => {
        // Sort rows to choose primary canonical profile:
        group.rows.sort((a, b) => {
          // 1. Prefer active domain (@attibyan.sch.id)
          const aIsAttibyan = a.email.toLowerCase().endsWith('@attibyan.sch.id');
          const bIsAttibyan = b.email.toLowerCase().endsWith('@attibyan.sch.id');
          if (aIsAttibyan && !bIsAttibyan) return -1;
          if (!aIsAttibyan && bIsAttibyan) return 1;

          // 2. Prefer valid auth_user_id
          const aHasAuth = isValidUuid(a.auth_user_id);
          const bHasAuth = isValidUuid(b.auth_user_id);
          if (aHasAuth && !bHasAuth) return -1;
          if (!aHasAuth && bHasAuth) return 1;

          // 3. Prefer fresher updated_at timestamp before role count
          const aUpdated = a.updated_at ? Date.parse(a.updated_at) || 0 : 0;
          const bUpdated = b.updated_at ? Date.parse(b.updated_at) || 0 : 0;
          if (aUpdated !== bUpdated) return bUpdated - aUpdated;

          // 4. Prefer richer role_assignments
          const aRoles = a.role_assignments?.length || 0;
          const bRoles = b.role_assignments?.length || 0;
          if (aRoles !== bRoles) return bRoles - aRoles;

          return 0;
        });

        const primaryRow = group.rows[0];
        const matchedEmp = group.matchedEmp;

        const existing =
          localByEmail.get(primaryRow.email.toLowerCase()) ||
          (matchedEmp ? existingLocal.find((l) => l.employee_id === matchedEmp.id) : null);
        const empJoin = Array.isArray(primaryRow.employees) ? primaryRow.employees[0] : primaryRow.employees;
        const instJoin = Array.isArray(primaryRow.institutions) ? primaryRow.institutions[0] : primaryRow.institutions;

        const primaryRowCodes = (primaryRow.role_assignments || [])
          .map((ra) => (Array.isArray(ra.roles) ? ra.roles[0]?.code : ra.roles?.code))
          .filter(isValidRoleCode);

        const explicitOverride = getExplicitRoleOverride(
          {
            employeeId: primaryRow.employee_id || matchedEmp?.id || existing?.employee_id,
            employeeCode:
              empJoin?.employee_code || matchedEmp?.employee_code || existing?.employee_code,
            email: primaryRow.email,
            emailAliases: group.rows.slice(1).map((r) => r.email),
            fullName: primaryRow.full_name,
          },
          employees
        );
        const useExplicitOverride = Boolean(
          explicitOverride &&
            (primaryRowCodes.length === 0 ||
              haveSameSortedRoleCodes(explicitOverride.roleCodes, primaryRowCodes))
        );

        // Collect role assignments carefully so stale roles on legacy @tibyan.sch.id duplicate rows
        // never snap back onto an @attibyan.sch.id profile whose roles were edited by Super Admin.
        const allAssignedRoleCodes = new Set<RoleCode>();
        if (useExplicitOverride && explicitOverride) {
          for (const c of explicitOverride.roleCodes) allAssignedRoleCodes.add(c);
        } else {
          const primaryIsAttibyan = primaryRow.email.toLowerCase().endsWith('@attibyan.sch.id');
          const primaryHasNonDefault = primaryRowCodes.some((c) => c !== 'pegawai');

          for (const r of group.rows) {
            const rowIsAttibyan = r.email.toLowerCase().endsWith('@attibyan.sch.id');
            if (
              r.id !== primaryRow.id &&
              primaryIsAttibyan &&
              primaryHasNonDefault &&
              !rowIsAttibyan
            ) {
              continue;
            }
            const codes = (r.role_assignments || [])
              .map((ra) => (Array.isArray(ra.roles) ? ra.roles[0]?.code : ra.roles?.code))
              .filter(isValidRoleCode);
            for (const c of codes) allAssignedRoleCodes.add(c);
          }
        }

        const mergedRoleSet = new Set<RoleCode>(allAssignedRoleCodes);
        if (allAssignedRoleCodes.size === 0 && !useExplicitOverride && existing) {
          // Only fall back to verified local multi-roles when Supabase returned 0 role rows
          // (e.g. restrictive RLS hiding role_assignments).
          const existingLocalRoles = (
            existing.role_codes && existing.role_codes.length > 0
              ? existing.role_codes
              : [existing.role_code]
          ).filter(isValidRoleCode);
          if (existingLocalRoles.length > 1 || existingLocalRoles.some((r) => r !== 'pegawai')) {
            for (const rc of existingLocalRoles) {
              mergedRoleSet.add(rc);
            }
          }
        }

        if (
          isCanonicalMultiRoleSuperAdmin({
            employee_id: primaryRow.employee_id || matchedEmp?.id,
            employee_code: empJoin?.employee_code || matchedEmp?.employee_code,
            email: primaryRow.email,
            full_name: primaryRow.full_name,
          })
        ) {
          mergedRoleSet.add('super_admin');
          mergedRoleSet.add('pegawai');
          if (!allAssignedRoleCodes.has('super_admin')) {
            void this.ensureCurrentSuperAdminRoleAssigned();
          }
        }

        if (
          isCanonicalMultiRoleAdminHR({
            employee_id: primaryRow.employee_id || matchedEmp?.id,
            employee_code: empJoin?.employee_code || matchedEmp?.employee_code,
            email: primaryRow.email,
            full_name: primaryRow.full_name,
          })
        ) {
          mergedRoleSet.add('admin_hr');
          mergedRoleSet.add('admin_payroll');
          mergedRoleSet.add('recruiter');
          mergedRoleSet.add('pegawai');
        }

        const deduplicatedRemoteRoles = Array.from(mergedRoleSet).filter(isValidRoleCode);

        // Sort by hierarchy priority so the most authoritative role comes first
        deduplicatedRemoteRoles.sort(
          (a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99)
        );

        const primaryRole: RoleCode = deduplicatedRemoteRoles[0] || 'pegawai';
        const roleCodes: RoleCode[] =
          deduplicatedRemoteRoles.length > 0 ? deduplicatedRemoteRoles : [primaryRole];
        const roleName = roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');

        const aliases = Array.from(
          new Set(
            group.rows
              .map((r) => r.email.toLowerCase())
              .filter((em) => em !== primaryRow.email.toLowerCase())
          )
        );

        const truncatedPrefixId = `usr-${primaryRow.id.slice(0, 8)}`;
        const resolvedAccountId =
          existing?.id && existing.id !== truncatedPrefixId
            ? existing.id
            : `usr-${primaryRow.id}`;

        return {
          id: resolvedAccountId,
          profile_id: primaryRow.id,
          auth_user_id: primaryRow.auth_user_id || undefined,
          employee_id: primaryRow.employee_id || existing?.employee_id || matchedEmp?.id || null,
          employee_code:
            empJoin?.employee_code || existing?.employee_code || matchedEmp?.employee_code || null,
          full_name: primaryRow.full_name,
          email: primaryRow.email,
          email_aliases: aliases.length > 0 ? aliases : undefined,
          phone: primaryRow.phone,
          avatar_url: primaryRow.avatar_url,
          institution_id: primaryRow.institution_id,
          branch_name:
            formatInstitutionDisplayName(instJoin?.name) ||
            formatInstitutionDisplayName(existing?.branch_name) ||
            'Ponpes At Tibyan',
          role_code: primaryRole,
          role_codes: roleCodes,
          role_name: roleName,
          status: primaryRow.status,
          is_placeholder_email: primaryRow.email.toLowerCase().includes('@tibyan.sch.id'),
          initial_password: existing?.initial_password || this.getBootstrapPassword(),
          synced_with_supabase: true,
          created_at: primaryRow.created_at,
          updated_at: primaryRow.updated_at,
          last_sign_in_at: existing?.last_sign_in_at || null,
        };
      });

      if (remoteAccounts.length > 0) {
        const remoteEmails = new Set<string>();
        const remoteEmpIds = new Set<string>();
        const remoteEmpSeqKeys = new Set<string>();
        for (const rem of remoteAccounts) {
          remoteEmails.add(rem.email.toLowerCase());
          if (rem.email_aliases) {
            for (const al of rem.email_aliases) remoteEmails.add(al.toLowerCase());
          }
          if (rem.employee_id) {
            remoteEmpIds.add(rem.employee_id);
            const seq = extractEmployeeSequenceKey(rem.employee_id);
            if (seq) remoteEmpSeqKeys.add(seq);
          }
        }

        const freshTombstones = this.getDeletedAccountTombstones();

        // Supabase Cloud (public.profiles) adalah sumber kebenaran otoritatif lintas perangkat.
        // Hanya pertahankan akun lokal yang memang dibuat offline (pending_cloud_sync === true)
        // dan belum tersimpan di server, agar akun DEV statis maupun akun yang sudah dihapus
        // di perangkat lain tidak membengkakkan jumlah akun di Desktop dibanding Android APK.
        const localOnly = existingLocal.filter((l) => {
          const emailLower = l.email.toLowerCase();
          if (remoteEmails.has(emailLower)) return false;
          if (this.isAccountDeletedTombstone(l, freshTombstones)) return false;
          if (l.employee_id) {
            if (remoteEmpIds.has(l.employee_id)) return false;
            const seq = extractEmployeeSequenceKey(l.employee_id);
            if (seq && remoteEmpSeqKeys.has(seq)) return false;
          }
          const locEmp = resolveEmployeeForIdentity(l, employees);
          if (locEmp) {
            if (remoteEmpIds.has(locEmp.id)) return false;
            const locSeq = extractEmployeeSequenceKey(locEmp.id);
            if (locSeq && remoteEmpSeqKeys.has(locSeq)) return false;
          }
          if (l.synced_with_supabase === true) return false;
          return l.pending_cloud_sync === true;
        });

        const finalMerged = deduplicateAccounts(
          [...remoteAccounts, ...localOnly],
          employees
        ).filter(
          (acc) =>
            !this.isAccountDeletedTombstone(acc, freshTombstones) &&
            !(scrubDummy && isDummyUserAccount(acc))
        );

        const serializedToPersist = JSON.stringify(
          import.meta.env.DEV
            ? finalMerged
            : finalMerged.map((acc) => ({
                ...acc,
                initial_password: '',
              }))
        );
        if (rawStoredBefore !== serializedToPersist) {
          this.saveUserAccounts(finalMerged);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('tibyan:user-accounts-updated', {
                detail: { accounts: finalMerged },
              })
            );
          }
        }
        return finalMerged;
      }
    } catch (err) {
      tripFailureBackoff(err);
    }
    return this.getUserAccounts();
    };

    const currentPromise = runFetch().finally(() => {
      if (inFlightRemoteProfilesPromise === currentPromise) {
        inFlightRemoteProfilesPromise = null;
      }
    });
    inFlightRemoteProfilesPromise = currentPromise;
    return currentPromise;
  },

  /**
   * Creates an individual user account and syncs with Supabase
   */
  async createUserAccount(
    payload: CreateUserPayload,
    actorRolesOrName?: RoleAssignment[] | string
  ): Promise<UserAccount> {
    const isMultiRole = payload.role_codes && payload.role_codes.length > 1;
    if (isMultiRole && Array.isArray(actorRolesOrName) && !isSuperAdmin(actorRolesOrName)) {
      throw new Error(
        'Akses ditolak: Hanya Super Admin yang berwenang mengonfigurasi perangkapan beberapa peran (multi-role)!'
      );
    }

    const accounts = this.getUserAccounts();

    // Check email uniqueness
    const emailLower = payload.email.trim().toLowerCase();
    const existing = accounts.find((a) => a.email.toLowerCase() === emailLower);
    if (existing) {
      throw new Error(`Email ${payload.email} sudah terdaftar pada pengguna lain (${existing.full_name})!`);
    }

    const newId = `usr-acc-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const branchName =
      payload.institution_id === '22222222-2222-2222-2222-222222222222'
        ? 'Ponpes At Tibyan Akhwat'
        : payload.institution_id === '11111111-1111-1111-1111-111111111111'
        ? 'Ponpes At Tibyan Ikhwan'
        : 'Lintas Cabang / Global';

    const storedEmployees = getStoredEmployees();
    let linkedEmployeeCode = payload.employee_id ? `EMP-${newId.slice(-4)}` : null;

    if (payload.employee_id) {
      const empIdx = storedEmployees.findIndex((e) => e.id === payload.employee_id);
      if (empIdx !== -1) {
        linkedEmployeeCode = storedEmployees[empIdx].employee_code || linkedEmployeeCode;
        storedEmployees[empIdx] = {
          ...storedEmployees[empIdx],
          user_id: newId,
          email: emailLower,
          active: true,
          updated_at: new Date().toISOString(),
        };
        saveStoredEmployees(storedEmployees);
      }
    }

    const initialPwd = payload.initial_password || this.getBootstrapPassword();

    const roleCodes =
      payload.role_codes && payload.role_codes.length > 0
        ? payload.role_codes
        : [payload.role_code];

    const primaryRole = roleCodes[0];
    const roleName = roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');

    const newAccount: UserAccount = {
      id: newId,
      profile_id: `prof-${Date.now()}`,
      auth_user_id: `auth-${Date.now()}`,
      employee_id: payload.employee_id || null,
      employee_code: linkedEmployeeCode,
      full_name: payload.full_name.trim(),
      email: emailLower,
      phone: payload.phone || null,
      avatar_url: null,
      institution_id: payload.institution_id || null,
      branch_name: branchName,
      role_code: primaryRole,
      role_codes: roleCodes,
      role_name: roleName,
      status: payload.status || 'active',
      is_placeholder_email: emailLower.includes('@tibyan.sch.id'),
      initial_password: initialPwd,
      synced_with_supabase: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_sign_in_at: null,
    };

    // Clear tombstone first (both local and cloud) before provisioning remotely
    this.removeDeletedAccountTombstone({
      email: newAccount.email,
      employee_id: newAccount.employee_id || undefined,
      id: newAccount.id,
    });
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (isSupabaseConfigured() && isOnline) {
      await cloudSyncService
        .removeDeletedAccountTombstones([
          newAccount.email,
          newAccount.id,
          newAccount.profile_id,
          ...(newAccount.employee_id ? [newAccount.employee_id] : []),
        ])
        .catch(() => {});
    }

    // Live sync to Supabase Auth & public.profiles
    const syncRes = await this.syncAccountToSupabase(newAccount, initialPwd);
    if (syncRes.success && !syncRes.skipped) {
      if (syncRes.authUserId) newAccount.auth_user_id = syncRes.authUserId;
      if (syncRes.profileId) newAccount.profile_id = syncRes.profileId;
      newAccount.synced_with_supabase = true;
      newAccount.pending_cloud_sync = false;
    } else if (syncRes.success && syncRes.skipped && syncRes.profileId) {
      const canonicalList = await this.fetchRemoteSupabaseProfiles({ force: true }).catch(
        () => [] as UserAccount[]
      );
      const matched = canonicalList.find((a) => a.profile_id === syncRes.profileId);
      if (matched) return matched;
      newAccount.profile_id = syncRes.profileId;
      newAccount.synced_with_supabase = true;
      newAccount.pending_cloud_sync = false;
    } else {
      newAccount.synced_with_supabase = false;
      if (isSupabaseConfigured() && isOnline && !syncRes.skipped) {
        let hasLiveSession = false;
        try {
          if (typeof supabase.auth?.getSession === 'function') {
            const { data: sessionData } = await supabase.auth.getSession();
            hasLiveSession = Boolean(sessionData?.session?.user?.id);
          }
        } catch {
          hasLiveSession = false;
        }
        if (hasLiveSession || syncRes.hadRemoteError) {
          throw new Error(
            syncRes.error ||
              'Gagal menyimpan akun baru ke server Supabase pusat. Periksa koneksi atau hak akses lalu coba lagi.'
          );
        }
      }
      newAccount.pending_cloud_sync = true;
    }

    const updatedList = [newAccount, ...accounts];
    this.saveUserAccounts(updatedList);

    if (newAccount.synced_with_supabase && isSupabaseConfigured() && isOnline) {
      await this.fetchRemoteSupabaseProfiles({ force: true }).catch(() => null);
    }

    return newAccount;
  },

  /**
   * Executes bulk creation of user accounts and syncs with Supabase non-destructively.
   * Re-checks canonical employee/email identity so existing synced / Super Admin accounts
   * can NEVER be recreated or overwritten as placeholder 'pegawai' accounts.
   */
  async bulkCreateUserAccounts(
    candidates: BulkUserCandidate[],
    _actorName = 'Admin'
  ): Promise<{
    createdCount: number;
    newAccounts: UserAccount[];
    syncedCount?: number;
    failedSyncCount?: number;
    syncErrors?: string[];
  }> {
    const existingAccounts = this.getUserAccounts();
    const storedEmployees = getStoredEmployees();
    const matcher = buildExistingAccountMatcher(existingAccounts, storedEmployees);
    const existingEmails = new Set(existingAccounts.map((a) => a.email.toLowerCase()));
    let hasEmployeeUpdates = false;

    const newlyCreated: UserAccount[] = [];

    for (const c of candidates) {
      if (!c.selected || c.has_existing_account) continue;

      const empMatch = c.employee_id
        ? storedEmployees.find((e) => e.id === c.employee_id)
        : undefined;
      if (empMatch && matcher.hasAccountForEmployee(empMatch)) continue;
      if (c.employee_code && matcher.existingCodesUpper.has(c.employee_code.trim().toUpperCase())) {
        continue;
      }

      let email = c.suggested_email.trim().toLowerCase();
      // Guard duplicate
      if (existingEmails.has(email)) {
        email = email.replace('@', `${Date.now().toString().slice(-3)}@`);
      }
      existingEmails.add(email);

      const accId = `usr-bulk-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const roleCodes: RoleCode[] = getCanonicalMultiRoles(
        {
          employee_id: c.employee_id,
          employee_code: c.employee_code,
          email,
          full_name: c.full_name,
        },
        c.suggested_role
      );
      const primaryRole: RoleCode = roleCodes[0];
      const newAcc: UserAccount = {
        id: accId,
        profile_id: `prof-${accId}`,
        auth_user_id: `auth-${accId}`,
        employee_id: c.employee_id,
        employee_code: c.employee_code,
        full_name: c.full_name,
        email,
        phone: c.phone || null,
        avatar_url: null,
        institution_id: c.institution_id,
        branch_name: c.branch_name,
        role_code: primaryRole,
        role_codes: roleCodes,
        role_name: roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
        status: 'active',
        is_placeholder_email: true,
        initial_password: c.suggested_password,
        synced_with_supabase: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_sign_in_at: null,
      };

      newlyCreated.push(newAcc);

      // Bidirectional sync to Employee database
      if (c.employee_id) {
        const empIdx = storedEmployees.findIndex((e) => e.id === c.employee_id);
        if (empIdx !== -1) {
          storedEmployees[empIdx] = {
            ...storedEmployees[empIdx],
            user_id: accId,
            email,
            active: true,
            updated_at: new Date().toISOString(),
          };
          hasEmployeeUpdates = true;
        }
      }
    }

    if (hasEmployeeUpdates) {
      saveStoredEmployees(storedEmployees);
    }

    // Clear tombstones first (local + single batched cloud update) before server provisioning
    if (newlyCreated.length > 0) {
      const tombstoneIdentifiers: string[] = [];
      for (const acc of newlyCreated) {
        this.removeDeletedAccountTombstone(
          {
            email: acc.email,
            employee_id: acc.employee_id || undefined,
            id: acc.id,
          },
          { skipCloudSync: true }
        );
        tombstoneIdentifiers.push(acc.email, acc.id, acc.profile_id);
        if (acc.employee_id) tombstoneIdentifiers.push(acc.employee_id);
      }

      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (isSupabaseConfigured() && isOnline && tombstoneIdentifiers.length > 0) {
        await cloudSyncService
          .removeDeletedAccountTombstones(Array.from(new Set(tombstoneIdentifiers)))
          .catch(() => {});
      }
    }

    let syncedCount = 0;
    let failedSyncCount = 0;
    const syncErrors: string[] = [];
    let bulkSyncedViaRpc = false;
    let hadExplicitRemoteErr = false;
    const rpcSyncedEmails = new Set<string>();
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

    if (newlyCreated.length > 0 && isSupabaseConfigured() && isOnline) {
      // 1. Prioritaskan SECURITY DEFINER RPC batch agar public.profiles & role_assignments tersimpan
      //    atomik di server walaupun auth.signUp terkena rate limit Supabase.
      if (typeof supabase.rpc === 'function') {
        const CHUNK_SIZE = 40;
        for (let i = 0; i < newlyCreated.length; i += CHUNK_SIZE) {
          const chunk = newlyCreated.slice(i, i + CHUNK_SIZE);
          try {
            const { data: rpcRes, error: rpcErr } = await supabase.rpc('sync_bulk_user_accounts', {
              p_accounts: chunk.map((acc) => ({
                email: acc.email.toLowerCase().trim(),
                full_name: acc.full_name,
                phone: acc.phone || null,
                role_code: acc.role_code || 'pegawai',
                institution_id: acc.institution_id || null,
                employee_id: acc.employee_id || null,
              })),
            });
            if (rpcErr) {
              hadExplicitRemoteErr = true;
              syncErrors.push(rpcErr.message);
            } else {
              const chunkCommitted = collectBulkRpcCommittedEmails(rpcRes, chunk);
              if (chunkCommitted.size > 0) {
                bulkSyncedViaRpc = true;
                chunkCommitted.forEach((em) => rpcSyncedEmails.add(em));
              }
            }
          } catch (chunkErr) {
            hadExplicitRemoteErr = true;
            syncErrors.push(chunkErr instanceof Error ? chunkErr.message : String(chunkErr));
          }
        }
      }

      // 2. Lengkapi provisioning Auth & multi-role (berhenti membuat auth user baru jika kena rate limit)
      let authRateLimited = false;
      for (const acc of newlyCreated) {
        const emailLower = acc.email.toLowerCase().trim();
        const isRpcCommitted = rpcSyncedEmails.has(emailLower);
        const hasMultiRole = (acc.role_codes?.length || 1) > 1;
        const shouldInvokePerAccountSync =
          !isRpcCommitted || hasMultiRole || (newlyCreated.length <= 15 && !authRateLimited);

        if (!shouldInvokePerAccountSync) {
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
          syncedCount++;
          continue;
        }

        const syncRes = await this.syncAccountToSupabase(acc, acc.initial_password, {
          preserveExistingRoles: true,
          preserveExistingProfile: true,
        });
        if (syncRes.error && /rate\s*limit|429|too many requests|over_email/i.test(syncRes.error)) {
          authRateLimited = true;
        }
        if (syncRes.hadRemoteError) hadExplicitRemoteErr = true;

        if (syncRes.success && !syncRes.skipped) {
          if (syncRes.authUserId) acc.auth_user_id = syncRes.authUserId;
          if (syncRes.profileId) acc.profile_id = syncRes.profileId;
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
          syncedCount++;
        } else if (isRpcCommitted) {
          // Profil sudah tersimpan atomik via sync_bulk_user_accounts di server pusat
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
          syncedCount++;
        } else if (syncRes.success && syncRes.skipped) {
          if (syncRes.profileId) acc.profile_id = syncRes.profileId;
          acc.synced_with_supabase = true;
          acc.pending_cloud_sync = false;
          syncedCount++;
        } else {
          acc.synced_with_supabase = false;
          acc.pending_cloud_sync = true;
          failedSyncCount++;
          if (syncRes.error) syncErrors.push(`${acc.email}: ${syncRes.error}`);
        }
      }

      if (syncedCount === 0 && failedSyncCount > 0) {
        let hasLiveSession = false;
        try {
          if (typeof supabase.auth?.getSession === 'function') {
            const { data: sessionData } = await supabase.auth.getSession();
            hasLiveSession = Boolean(sessionData?.session?.user?.id);
          }
        } catch {
          hasLiveSession = false;
        }
        if (hasLiveSession || hadExplicitRemoteErr) {
          throw new Error(
            syncErrors[0] ||
              'Gagal menyimpan akun massal ke server Supabase pusat. Periksa koneksi/hak akses lalu coba lagi.'
          );
        }
      }
    } else if (newlyCreated.length > 0) {
      for (const acc of newlyCreated) {
        acc.synced_with_supabase = false;
        acc.pending_cloud_sync = isSupabaseConfigured();
      }
    }

    const combined = [...newlyCreated, ...existingAccounts];
    this.saveUserAccounts(combined);

    if ((bulkSyncedViaRpc || syncedCount > 0) && isSupabaseConfigured() && isOnline) {
      const freshRemote = await this.fetchRemoteSupabaseProfiles({ force: true }).catch(() => null);
      if (freshRemote && freshRemote.length > 0) {
        const byEmail = new Map(freshRemote.map((r) => [r.email.toLowerCase(), r]));
        for (const acc of newlyCreated) {
          const remoteMatch = byEmail.get(acc.email.toLowerCase());
          if (remoteMatch) {
            acc.profile_id = remoteMatch.profile_id;
            if (remoteMatch.auth_user_id) acc.auth_user_id = remoteMatch.auth_user_id;
            acc.synced_with_supabase = true;
            acc.pending_cloud_sync = false;
          }
        }
      }
    }

    return {
      createdCount: newlyCreated.length,
      newAccounts: newlyCreated,
      syncedCount,
      failedSyncCount,
      syncErrors,
    };
  },

  /**
   * Updates an existing user account
   */
  updateUserAccount(id: string, updates: Partial<UserAccount>): UserAccount {
    const accounts = this.getUserAccounts();
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error('Pengguna tidak ditemukan');

    const roleCodes = updates.role_codes
      ? updates.role_codes
      : updates.role_code
      ? [updates.role_code]
      : accounts[idx].role_codes || [accounts[idx].role_code];

    const primaryRole = roleCodes[0] || updates.role_code || accounts[idx].role_code;
    const roleName = updates.role_name
      ? updates.role_name
      : roleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');

    const updated: UserAccount = {
      ...accounts[idx],
      ...updates,
      role_code: primaryRole,
      role_codes: roleCodes,
      role_name: roleName,
      updated_at: new Date().toISOString(),
    };

    accounts[idx] = updated;
    this.saveUserAccounts(accounts);

    // Write-through to Supabase profiles & auth.users via RPC update_user_account_admin
    if (
      isSupabaseConfigured() &&
      typeof (supabase as unknown as { rpc?: unknown }).rpc === 'function'
    ) {
      const targetProfileId =
        updated.profile_id ||
        (typeof updated.id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(updated.id)
          ? updated.id
          : null);

      if (targetProfileId) {
        supabase
          .rpc('update_user_account_admin', {
            p_profile_id: targetProfileId,
            p_full_name: updated.full_name,
            p_email: updated.email,
            p_phone: updated.phone || null,
            p_institution_id:
              updated.institution_id &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                updated.institution_id
              )
                ? updated.institution_id
                : null,
            p_employee_id:
              updated.employee_id &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                updated.employee_id
              )
                ? updated.employee_id
                : null,
            p_status: updated.status || 'active',
            p_new_password: updates.initial_password || null,
            p_reason: 'Pembaruan data akun via User Management Hub',
          })
          .then(() => {}, () => {});
      }
    }

    return updated;
  },

  /**
   * Mengatur atau memperbarui perangkapan peran (multiple roles) pada akun pengguna.
   * STRICT SECURITY:
   * Khusus mereka yang merangkap role, yang berhak mengatur/mengonfigurasinya HANYA Super Admin!
   */
  updateUserRoles(
    id: string,
    newRoleCodes: RoleCode[],
    actorRoles?: RoleAssignment[]
  ): UserAccount {
    const accounts = this.getUserAccounts();
    const idx = accounts.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error('Pengguna tidak ditemukan');

    const targetAccount = accounts[idx];

    if (!newRoleCodes || newRoleCodes.length === 0) {
      throw new Error('Pengguna wajib memiliki minimal satu peran.');
    }

    const isMultiRole = newRoleCodes.length > 1;
    const wasMultiRole = Boolean(targetAccount.role_codes && targetAccount.role_codes.length > 1);

    // STRICT PRIVILEGE ESCALATION DEFENSE:
    // Khusus akun yang merangkap role, yang berhak mengatur dan mengonfigurasinya HANYA Super Admin!
    if ((isMultiRole || wasMultiRole) && actorRoles && !isSuperAdmin(actorRoles)) {
      throw new Error(
        'Akses ditolak: Hanya Super Admin yang berwenang mengatur dan mengonfigurasi perangkapan beberapa peran (multi-role)!'
      );
    }

    // Determine primary role: if super_admin is among roles, it must take precedence as primary administrative role
    const primaryRole = newRoleCodes.includes('super_admin')
      ? 'super_admin'
      : newRoleCodes[0];
    const roleName = newRoleCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');

    const updated: UserAccount = {
      ...targetAccount,
      role_code: primaryRole,
      role_codes: newRoleCodes,
      role_name: roleName,
      updated_at: new Date().toISOString(),
    };

    accounts[idx] = updated;

    // Also keep any alias accounts belonging to the exact same employee synchronized
    const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
    const employees = this.getEmployees();
    const targetEmp = resolveEmployeeForIdentity(targetAccount, employees);
    if (!demoEmailSet.has(targetAccount.email.toLowerCase())) {
      if (targetEmp) {
        for (let i = 0; i < accounts.length; i++) {
          if (i === idx) continue;
          if (demoEmailSet.has(accounts[i].email.toLowerCase())) continue;
          const otherEmp = resolveEmployeeForIdentity(accounts[i], employees);
          if (otherEmp && otherEmp.id === targetEmp.id) {
            accounts[i] = {
              ...accounts[i],
              role_code: primaryRole,
              role_codes: newRoleCodes,
              role_name: roleName,
              updated_at: updated.updated_at,
            };
          }
        }
      }
    }

    recordExplicitRoleOverride(
      {
        employeeId: targetEmp?.id || updated.employee_id,
        employeeCode: targetEmp?.employee_code || updated.employee_code,
        email: updated.email,
        emailAliases: updated.email_aliases,
        fullName: targetEmp?.full_name || updated.full_name,
      },
      newRoleCodes,
      employees
    );

    this.saveUserAccounts(accounts);

    // Sync to Supabase role_assignments and persist resolved IDs
    this.syncAccountToSupabase(updated, undefined, {
      preserveExistingRoles: false,
      preserveExistingProfile: true,
    })
      .then((syncResult) => {
        if (syncResult?.success && !syncResult.skipped) {
          const curAccs = this.getUserAccounts();
          const cIdx = curAccs.findIndex((a) => a.id === updated.id);
          if (cIdx !== -1) {
            if (syncResult.authUserId) curAccs[cIdx].auth_user_id = syncResult.authUserId;
            if (syncResult.profileId) curAccs[cIdx].profile_id = syncResult.profileId;
            curAccs[cIdx].synced_with_supabase = true;
            curAccs[cIdx].pending_cloud_sync = false;
            this.saveUserAccounts(curAccs);
          }
        }
      })
      .catch((syncErr) => {
        console.warn('Sync account to Supabase warning:', syncErr);
      });

    return updated;
  },

  /**
   * Toggles active/suspended account status
   */
  toggleUserStatus(id: string): UserAccount {
    const accounts = this.getUserAccounts();
    const target = accounts.find((a) => a.id === id);
    if (!target) throw new Error('Pengguna tidak ditemukan');

    const newStatus: ProfileStatus = target.status === 'active' ? 'suspended' : 'active';
    return this.updateUserAccount(id, { status: newStatus });
  },

  /**
   * Resets password to a new value
   */
  resetPassword(id: string, newPassword?: string): { account: UserAccount; temporaryPassword: string } {
    const password = newPassword || `Tibyan#${Math.floor(1000 + Math.random() * 9000)}!`;
    const updated = this.updateUserAccount(id, { initial_password: password });
    return { account: updated, temporaryPassword: password };
  },

  /**
   * Deletes a user account and unlinks it from the associated employee record.
   * Cleans up all duplicate/sibling alias accounts, marks tombstones to prevent auto-resurrection,
   * and executes server-side deletion in Supabase Cloud via delete_user_account_admin RPC.
   */
  async deleteUserAccount(id: string): Promise<UserAccount> {
    const accounts = this.getUserAccounts();
    const idx = accounts.findIndex(
      (a) =>
        a.id === id ||
        a.profile_id === id ||
        (isValidUuid(id) && (a.profile_id === id || a.employee_id === id))
    );
    if (idx === -1) {
      throw new Error('Pengguna tidak ditemukan');
    }

    const targetAccount = accounts[idx];
    const targetEmail = targetAccount.email.toLowerCase();
    const targetAliases = new Set<string>([
      targetEmail,
      ...(targetAccount.email_aliases || []).map((e) => e.toLowerCase()),
    ]);
    const targetEmpId = targetAccount.employee_id;
    const targetProfId = targetAccount.profile_id;

    // Collect all matching sibling/duplicate accounts
    const accountsToDelete: UserAccount[] = [];
    accounts.forEach((acc) => {
      const accEmail = acc.email.toLowerCase();
      const isMatch =
        acc.id === targetAccount.id ||
        (targetProfId && acc.profile_id === targetProfId) ||
        (targetEmpId && acc.employee_id === targetEmpId) ||
        targetAliases.has(accEmail) ||
        (acc.email_aliases && acc.email_aliases.some((al) => targetAliases.has(al.toLowerCase())));

      if (isMatch) {
        accountsToDelete.push(acc);
      }
    });

    // 1. Record Tombstones to permanently prevent resurrection
    accountsToDelete.forEach((acc) => {
      this.recordDeletedAccountTombstone(acc);
    });

    // 2. Unlink employee if linked
    const storedEmployees = getStoredEmployees();
    let employeeUpdated = false;
    const deleteEmpIds = new Set(accountsToDelete.map((a) => a.employee_id).filter(Boolean));
    const deleteAccIds = new Set(accountsToDelete.map((a) => a.id));
    const deleteProfIds = new Set(accountsToDelete.map((a) => a.profile_id).filter(Boolean));

    storedEmployees.forEach((emp, eIdx) => {
      if (
        (emp.id && deleteEmpIds.has(emp.id)) ||
        (emp.user_id && deleteAccIds.has(emp.user_id)) ||
        (emp.user_id && deleteProfIds.has(emp.user_id))
      ) {
        storedEmployees[eIdx] = {
          ...emp,
          user_id: undefined,
          updated_at: new Date().toISOString(),
        };
        employeeUpdated = true;
      }
    });

    if (employeeUpdated) {
      saveStoredEmployees(storedEmployees);
    }

    // 3. Supabase Cloud cleanup (RPC delete_user_account_admin with fallback)
    if (isSupabaseConfigured()) {
      let rpcSuccess = false;
      const rpcProfileId = isValidUuid(targetAccount.profile_id) ? targetAccount.profile_id : null;
      const rpcEmpId = isValidUuid(targetAccount.employee_id) ? targetAccount.employee_id : null;

      try {
        const { data: rpcRes, error: rpcErr } = await supabase.rpc('delete_user_account_admin', {
          p_profile_id: rpcProfileId,
          p_email: targetAccount.email,
          p_employee_id: rpcEmpId,
          p_reason: 'Dihapus oleh Super Admin dari Manajemen Pengguna',
        });
        if (!rpcErr && rpcRes?.success) {
          rpcSuccess = true;
        }
      } catch (err) {
        console.warn('RPC delete_user_account_admin failed or unavailable:', err);
      }

      if (!rpcSuccess) {
        try {
          const profileIdsToPurge: string[] = [];
          if (rpcProfileId) profileIdsToPurge.push(rpcProfileId);

          for (const em of targetAliases) {
            const { data: profRows } = await supabase
              .from('profiles')
              .select('id')
              .ilike('email', em);
            if (profRows) {
              profRows.forEach((r) => {
                if (isValidUuid(r.id) && !profileIdsToPurge.includes(r.id)) {
                  profileIdsToPurge.push(r.id);
                }
              });
            }
          }

          if (rpcEmpId) {
            const { data: empProfRows } = await supabase
              .from('profiles')
              .select('id')
              .eq('employee_id', rpcEmpId);
            if (empProfRows) {
              empProfRows.forEach((r) => {
                if (isValidUuid(r.id) && !profileIdsToPurge.includes(r.id)) {
                  profileIdsToPurge.push(r.id);
                }
              });
            }
          }

          for (const pid of profileIdsToPurge) {
            await supabase.from('role_assignments').delete().eq('profile_id', pid);

            const { error: delErr } = await supabase.from('profiles').delete().eq('id', pid);
            if (delErr) {
              // Soft-purge if hard delete blocked by RLS / FK
              await supabase
                .from('profiles')
                .update({
                  status: 'inactive',
                  employee_id: null,
                  email: `deleted.${Date.now()}.${targetEmail}`,
                })
                .eq('id', pid);
            }
          }
        } catch (fallbackErr) {
          console.warn('Supabase profile deletion skipped or failed:', fallbackErr);
        }
      }
    }

    // 4. Remove all matching sibling/duplicate accounts from local state
    const deleteIdSet = new Set(accountsToDelete.map((a) => a.id));
    const remainingAccounts = accounts.filter((a) => !deleteIdSet.has(a.id));
    this.saveUserAccounts(remainingAccounts);

    return targetAccount;
  },

  /**
   * Resolves the corresponding Employee record for a UserAccount
   */
  getEmployeeForAccount(account: UserAccount): Employee | null {
    const employees = getStoredEmployees();
    const direct =
      employees.find(
        (e) =>
          (account.employee_id && e.id === account.employee_id) ||
          (account.email && e.email?.toLowerCase() === account.email.toLowerCase()) ||
          (account.employee_code && e.employee_code === account.employee_code)
      ) || null;
    if (direct) return direct;

    if (!account.synced_with_supabase) {
      const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
      if (demoEmailSet.has((account.email || '').toLowerCase())) {
        return null;
      }
    }
    return resolveEmployeeForIdentity(account, employees);
  },

  /**
   * Authenticates a user against local user accounts with fuzzy domain matching
   * and Master Employee database auto-provisioning fallback.
   */
  authenticateLocalUser(
    emailOrCode: string,
    password: string
  ): {
    account: UserAccount;
    employee: Employee | null;
  } | null {
    if (!import.meta.env.DEV) return null;
    const rawQuery = (emailOrCode || '').trim();
    if (!rawQuery) return null;

    const query = rawQuery.toLowerCase();
    const queryUser = query.includes('@') ? query.split('@')[0] : query;
    const queryDomain = query.includes('@') ? query.split('@')[1] : null;

    const accounts = this.getUserAccounts();

    // 1. Find account in existing user accounts
    let account = accounts.find((a) => {
      const emailLower = (a.email || '').toLowerCase();
      if (emailLower === query) return true;

      // Match against alternate email aliases (e.g. legacy @tibyan.sch.id alias)
      if (a.email_aliases && a.email_aliases.some((al) => al.toLowerCase() === query)) {
        return true;
      }

      const accountUser = emailLower.includes('@') ? emailLower.split('@')[0] : emailLower;
      // Cross-domain username prefix match (e.g. "fattah.alisyahputra.harahap.043" matches across @attibyan.sch.id and @tibyan.sch.id)
      if (accountUser === queryUser) return true;

      // Check username prefix against aliases as well
      if (
        a.email_aliases &&
        a.email_aliases.some((al) => {
          const alUser = al.includes('@') ? al.split('@')[0] : al;
          return alUser === queryUser;
        })
      ) {
        return true;
      }

      // Employee code match
      if (
        a.employee_code &&
        (a.employee_code.toLowerCase() === query || a.employee_code.toLowerCase() === queryUser)
      ) {
        return true;
      }

      return false;
    });

    let employee: Employee | null;
    const storedEmployees = this.getEmployees();

    if (account) {
      employee = this.getEmployeeForAccount(account);
    } else {
      // 2. Resilient fallback: Search Master Employees database if account not yet generated/persisted
      employee =
        storedEmployees.find((e) => {
          const empEmail = (e.email || '').toLowerCase();
          const empEmailUser = empEmail.includes('@') ? empEmail.split('@')[0] : empEmail;
          const empCode = (e.employee_code || '').toLowerCase();
          const empDeviceId = (e.device_user_id || '').toLowerCase();
          const empNik = (e.nik || '').toLowerCase();

          if (empEmail === query || empEmailUser === queryUser) return true;
          if (empCode === query || empCode === queryUser) return true;
          if (empDeviceId && (empDeviceId === query || empDeviceId === queryUser)) return true;
          if (empNik && (empNik === query || empNik === queryUser)) return true;

          // Check against supported generated username patterns for this employee
          const patterns: UsernamePattern[] = [
            'name_and_code_or_device',
            'name_and_device_id',
            'name_dots',
            'name_first_last',
            'name_clean_compact',
            'employee_code',
          ];

          for (const p of patterns) {
            const generated = generateUsername(e, p).toLowerCase();
            if (generated === queryUser) return true;
          }

          // Also check clean full name without honorifics/degrees
          const cleanName = sanitizeNameToUsername(e.full_name, 'full').toLowerCase();
          if (cleanName === queryUser) return true;

          return false;
        }) || null;

      // If employee matched, auto-provision UserAccount so the employee can log in seamlessly
      if (employee) {
        const config = this.getEmailDomainConfig();
        const domain = queryDomain || config.domain || 'attibyan.sch.id';
        const role = detectRoleFromPosition(employee.primary_assignment?.position?.name);
        const branchName =
          employee.institution_id === '22222222-2222-2222-2222-222222222222'
            ? 'Ponpes At Tibyan Akhwat'
            : 'Ponpes At Tibyan Ikhwan';

        const targetEmail = query.includes('@') ? query : `${queryUser}@${domain}`;

        const initialAccounts = this.getInitialAccounts();
        const initialMatch = initialAccounts.find(
          (ia) =>
            ia.email.toLowerCase() === targetEmail.toLowerCase() ||
            (ia.employee_id && ia.employee_id === employee?.id)
        );

        let assignedRoles: RoleCode[] = getCanonicalMultiRoles(employee, role);
        if (initialMatch?.role_codes && initialMatch.role_codes.length > 0) {
          assignedRoles = initialMatch.role_codes;
        }
        const primaryRole: RoleCode = assignedRoles[0] || role;

        account = {
          id: initialMatch?.id || `usr-acc-auto-${employee.id}`,
          profile_id: initialMatch?.profile_id || `prof-${employee.id}`,
          auth_user_id: initialMatch?.auth_user_id || `auth-${employee.id}`,
          employee_id: employee.id,
          employee_code: employee.employee_code,
          full_name: employee.full_name,
          email: targetEmail,
          phone: employee.phone || null,
          avatar_url: null,
          institution_id: employee.institution_id,
          branch_name: branchName,
          role_code: primaryRole,
          role_codes: assignedRoles,
          role_name: assignedRoles.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', '),
          status: employee.active ? 'active' : 'suspended',
          is_placeholder_email: true,
          initial_password: this.getBootstrapPassword(),
          synced_with_supabase: false,
          created_at: employee.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
          last_sign_in_at: new Date().toISOString(),
        };

        const updatedAccounts = [account, ...accounts];
        this.saveUserAccounts(updatedAccounts);
      } else {
        // 3. Fallback for accounts created or seeded for official At-Tibyan institutional domains
        const isOfficialDomain =
          query.endsWith('@attibyan.sch.id') ||
          query.endsWith('@tibyan.sch.id') ||
          !query.includes('@');

        if (isOfficialDomain) {
          const bootstrapPassword = this.getBootstrapPassword();
          const config = this.getEmailDomainConfig();
          const candidatePasswords = [
            bootstrapPassword,
            DEFAULT_BOOTSTRAP_PASSWORD,
            config.bootstrapPassword,
            config.fixedPassword,
          ].filter(Boolean);

          const isValidPassword = candidatePasswords.some((p) => p === password);

          if (isValidPassword) {
            const detectedRole = detectRoleFromUsernameOrEmail(queryUser);
            const domain = queryDomain || config.domain || 'attibyan.sch.id';
            const cleanEmail = query.includes('@') ? query : `${queryUser}@${domain}`;

            // Format clean display name
            const roleName = ROLE_DISPLAY_NAMES[detectedRole] || detectedRole;
            const cleanUserName =
              queryUser
                .split(/[._\-0-9]/)
                .filter(Boolean)
                .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                .join(' ') || roleName;
            const fullName = `${roleName} (${cleanUserName})`;

            const isAkhwat = queryUser.includes('akhwat');
            const instId = isAkhwat
              ? '22222222-2222-2222-2222-222222222222'
              : '11111111-1111-1111-1111-111111111111';
            const branchName = isAkhwat ? 'Ponpes At Tibyan Akhwat' : 'Ponpes At Tibyan Ikhwan';

            const autoId = `usr-auto-${Date.now().toString().slice(-6)}`;
            account = {
              id: autoId,
              profile_id: `prof-${autoId}`,
              auth_user_id: `auth-${autoId}`,
              employee_id: null,
              employee_code: null,
              full_name: fullName,
              email: cleanEmail,
              phone: null,
              avatar_url: null,
              institution_id: ['super_admin', 'pembina_yayasan'].includes(detectedRole) ? null : instId,
              branch_name: branchName,
              role_code: detectedRole,
              role_name: roleName,
              status: 'active',
              is_placeholder_email: true,
              initial_password: password || bootstrapPassword,
              synced_with_supabase: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              last_sign_in_at: new Date().toISOString(),
            };

            const updatedAccounts = [account, ...accounts];
            this.saveUserAccounts(updatedAccounts);
          }
        }
      }
    }

    if (!account) return null;

    // Check account status
    if (account.status !== 'active') {
      throw new Error('Akun Anda sedang dinonaktifkan. Hubungi Admin HR.');
    }

    // Check password (dev/local simulation only — blocked in production builds)
    const bootstrapPassword = this.getBootstrapPassword();
    const config = this.getEmailDomainConfig();
    const empCode = employee?.employee_code || account.employee_code || '';

    const validPasswords = [
      account.initial_password,
      bootstrapPassword,
      DEFAULT_BOOTSTRAP_PASSWORD,
      config.bootstrapPassword,
      config.fixedPassword,
      empCode,
      empCode.toLowerCase(),
    ].filter(Boolean);

    const isMatch = validPasswords.some((p) => p === password);

    if (!isMatch) {
      throw new Error('Kata sandi yang Anda masukkan salah.');
    }

    // Resolves linked employee from database if not yet resolved
    if (!employee) {
      employee = this.getEmployeeForAccount(account);
    }

    // If employee exists and account didn't have employee_id, bind them
    if (employee && !account.employee_id) {
      account.employee_id = employee.id;
      account.employee_code = employee.employee_code;
      this.updateUserAccount(account.id, {
        employee_id: employee.id,
        employee_code: employee.employee_code,
      });
    }

    // Update last sign in
    this.updateUserAccount(account.id, {
      last_sign_in_at: new Date().toISOString(),
    });

    return { account, employee };
  },
};

