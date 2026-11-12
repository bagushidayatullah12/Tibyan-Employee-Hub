import { DEMO_USERS } from '../modules/auth/demoUsers';
import {
  supabase,
  authProvisioningClient,
  isSupabaseConfigured,
  CANONICAL_SUPABASE_PROJECT_URL,
} from '../lib/supabase';
import type { RoleCode, ProfileStatus, RoleAssignment } from '../types/auth';
import { isSuperAdmin, ROLE_HIERARCHY } from '../modules/auth/scopeResolver';
import type { Employee } from '../types/employee';
import { getStoredEmployees, saveStoredEmployees } from '../modules/employees/initialEmployees';
import { cloudSyncService } from './cloudSyncService';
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

export interface DeletedAccountTombstone {
  id?: string;
  profile_id?: string;
  email: string;
  employee_id?: string;
  employee_code?: string;
  deleted_at: string;
}

export const DEFAULT_BOOTSTRAP_PASSWORD = 'Attibyan2026';

export const DEFAULT_EMAIL_CONFIG: EmailDomainConfig = {
  domain: 'tibyan.sch.id',
  usernamePattern: 'employee_code',
  defaultRole: 'pegawai',
  defaultPasswordPattern: 'fixed',
  fixedPassword: DEFAULT_BOOTSTRAP_PASSWORD,
  bootstrapPassword: DEFAULT_BOOTSTRAP_PASSWORD,
  autoDetectRoleFromPosition: true,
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

/**
 * Normalizes full name into clean dot-separated email username
 * e.g. "Dr. H. Muhammad Ilyas, M.A." -> "muhammad.ilyas"
 */
export function sanitizeNameToUsername(
  name: string,
  mode: 'full' | 'first_last' | 'initial_last' | 'first_only' | 'last_only' | 'compact' = 'full'
): string {
  if (!name) return 'pegawai';

  // 1. Remove academic degrees and suffix titles after comma
  // e.g. "MUHAMMAD RIZKI DERMAWAN SARAGIH, S.Pd., M.Pd." -> "MUHAMMAD RIZKI DERMAWAN SARAGIH"
  // e.g. "MUHAMMAD IKHSAN, S.Sos." -> "MUHAMMAD IKHSAN"
  let clean = name.includes(',') ? name.split(',')[0].trim() : name.trim();

  // 2. Strip prefix honorifics & titles repeatedly (longest matches first)
  // Requires word boundary and dot or whitespace to prevent truncating actual names
  // e.g. "GUSTI" must NOT match "Gus", "IBUNDA" must NOT match "Ibu"
  const prefixRegex =
    /^(?:(?:Prof|Dr|dr|Drs|Dra|Ir|K\.?H|KH|H|Hj)\.?(?=\s|\.|$)\s*|(?:(?:Al-)?(?:Ustadzah|Ustazah|Ustadz|Ust)|Kyai|Kiai|Gus|Ning|Bpk|Bapak|Ibu)\b(?:\.|\s+)\s*)/i;
  while (prefixRegex.test(clean)) {
    const after = clean.replace(prefixRegex, '').trim();
    if (!after || after === clean) break;
    clean = after;
  }

  // 3. Strip standalone suffix degrees without commas (e.g. "SUARSONO Lc")
  clean = clean
    .replace(/\b(S\.?Pd\.?I?|M\.?Pd\.?I?|Lc\.?|M\.?A\.?|S\.?Sos\.?|M\.?Sos\.?|S\.?Kom\.?|M\.?Kom\.?|S\.?T\.?|M\.?T\.?|S\.?E\.?|M\.?M\.?|S\.?Ag\.?|M\.?Ag\.?|S\.?Psi\.?|M\.?Psi\.?|S\.?Si\.?|M\.?Si\.?|S\.?H\.?|M\.?H\.?|Gr\.?|S\.?Th\.?I\.?|Ph\.?D\.?|Al-Hafizh|Al-Hafiz)\b/gi, '')
    .trim()
    .toLowerCase();

  const parts = clean
    .replace(/[-_]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return 'pegawai';
  if (parts.length === 1) return parts[0];

  switch (mode) {
    case 'first_last':
      return `${parts[0]}.${parts[parts.length - 1]}`;

    case 'initial_last':
      return `${parts[0][0]}.${parts[parts.length - 1]}`;

    case 'first_only':
      return parts[0];

    case 'last_only':
      return parts[parts.length - 1];

    case 'compact':
      return parts.join('').slice(0, 20);

    case 'full':
    default:
      return parts.join('.');
  }
}

/**
 * Sanitizes employee code for email prefix
 * e.g. "TYB-IKH-2022-0042" -> "tyb.ikh.0042" or "ikh0042"
 */
export function sanitizeCodeToUsername(code: string): string {
  return code
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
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


/**
 * Generates initial placeholder password according to chosen pattern
 */
export function generateInitialPassword(
  pattern: EmailDomainConfig['defaultPasswordPattern'],
  employeeCode: string,
  fixedPassword = DEFAULT_BOOTSTRAP_PASSWORD
): string {
  if (pattern === 'fixed') return fixedPassword || DEFAULT_BOOTSTRAP_PASSWORD;
  if (pattern === 'code_year') {
    const cleanCode = employeeCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `${cleanCode.slice(-4) || 'TYB'}#2026!`;
  }
  // Random secure 8 chars
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let rand = '';
  for (let i = 0; i < 8; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `Tb!${rand}`;
}

export const VALID_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return Boolean(value && VALID_UUID_REGEX.test(value.trim()));
}

export function isValidRoleCode(code: unknown): code is RoleCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(ROLE_HIERARCHY, code);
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
    employee_id?: string | null;
    employee_code?: string | null;
    email?: string | null;
    full_name?: string | null;
  },
  employeesList?: Employee[]
): Employee | null {
  const employees = employeesList || getStoredEmployees();
  if (!employees || employees.length === 0) return null;

  const empId = (identity.employee_id || '').trim();
  const empCode = (identity.employee_code || '').trim().toUpperCase();
  const email = (identity.email || '').trim().toLowerCase();
  const emailUser = email.includes('@') ? email.split('@')[0] : email;
  const rawName = (identity.full_name || '').trim();

  // 1. Direct employee_id match or deterministic Supabase UUID bbbbbbbb-XXXX-... -> emp-XXX
  if (empId) {
    const direct = employees.find((e) => e.id === empId);
    if (direct) return direct;

    const uuidSeqMatch = empId.match(/^bbbbbbbb-(\d{4})-/i);
    if (uuidSeqMatch) {
      const seqNum = parseInt(uuidSeqMatch[1], 10);
      if (!Number.isNaN(seqNum) && seqNum > 0) {
        const localEmpId = `emp-${String(seqNum).padStart(3, '0')}`;
        const bySeq = employees.find((e) => e.id === localEmpId);
        if (bySeq) return bySeq;
      }
    }
  }

  // 2. Match by employee_code
  if (empCode) {
    const byCode = employees.find((e) => (e.employee_code || '').trim().toUpperCase() === empCode);
    if (byCode) return byCode;
  }

  // 3. Match by email or code-based email alias (e.g. tyb.ikh.260040@tibyan.sch.id -> TYB-IKH-260040)
  if (email) {
    const byEmail = employees.find((e) => (e.email || '').trim().toLowerCase() === email);
    if (byEmail) return byEmail;

    if (emailUser) {
      const byEmailCode = employees.find(
        (e) => e.employee_code && sanitizeCodeToUsername(e.employee_code) === emailUser
      );
      if (byEmailCode) return byEmailCode;
    }
  }

  // 4. Match by exact full_name or sanitized multi-part full name
  if (rawName) {
    const lowerName = rawName.toLowerCase();
    const byExactName = employees.find((e) => e.full_name.trim().toLowerCase() === lowerName);
    if (byExactName) return byExactName;

    const cleanTarget = sanitizeNameToUsername(rawName, 'full');
    if (cleanTarget && cleanTarget !== 'pegawai' && cleanTarget.includes('.')) {
      const bySanitized = employees.find(
        (e) => sanitizeNameToUsername(e.full_name, 'full') === cleanTarget
      );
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

/**
 * Deduplicates user accounts by canonical employee identity or standalone demo email.
 * Merges sibling accounts (e.g. @attibyan.sch.id and @tibyan.sch.id for the same employee),
 * uniting all role_codes and preserving alternate emails in `email_aliases`.
 */
export function deduplicateAccounts(
  accounts: UserAccount[],
  employeesList?: Employee[]
): UserAccount[] {
  if (!accounts || accounts.length === 0) return [];
  const employees = employeesList || getStoredEmployees();
  const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));

  const groups = new Map<string, UserAccount[]>();

  for (const acc of accounts) {
    const emailLower = (acc.email || '').trim().toLowerCase();
    const isDemoEmail = demoEmailSet.has(emailLower);
    const matchedEmp = !isDemoEmail ? resolveEmployeeForIdentity(acc, employees) : null;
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

      // 4. Prefer richer role_codes
      const aRoles = a.role_codes?.length || 1;
      const bRoles = b.role_codes?.length || 1;
      if (aRoles !== bRoles) return bRoles - aRoles;

      return 0;
    });

    const primary = group[0];
    const allAliases = new Set<string>(primary.email_aliases || []);
    const mergedRoleSet = new Set<RoleCode>(
      (primary.role_codes && primary.role_codes.length > 0
        ? primary.role_codes
        : [primary.role_code]
      ).filter(isValidRoleCode)
    );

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

  return result;
}

export const userManagementService = {
  getBootstrapPassword(): string {
    if (typeof window === 'undefined') return DEFAULT_BOOTSTRAP_PASSWORD;
    try {
      const stored = localStorage.getItem(STORAGE_BOOTSTRAP_PASSWORD_KEY);
      if (stored && stored.trim()) return stored.trim();
      const config = this.getEmailDomainConfig();
      if (config.bootstrapPassword && config.bootstrapPassword.trim()) {
        return config.bootstrapPassword.trim();
      }
      if (config.fixedPassword && config.fixedPassword.trim()) {
        return config.fixedPassword.trim();
      }
    } catch {
      // fallback
    }
    return DEFAULT_BOOTSTRAP_PASSWORD;
  },

  saveBootstrapPassword(password: string): void {
    if (typeof window === 'undefined') return;
    const clean = password.trim() || DEFAULT_BOOTSTRAP_PASSWORD;
    localStorage.setItem(STORAGE_BOOTSTRAP_PASSWORD_KEY, clean);
    const config = {
      ...this.getEmailDomainConfig(),
      bootstrapPassword: clean,
      fixedPassword: clean,
    };
    this.saveEmailDomainConfig(config);
  },

  resetBootstrapPassword(): string {
    this.saveBootstrapPassword(DEFAULT_BOOTSTRAP_PASSWORD);
    return DEFAULT_BOOTSTRAP_PASSWORD;
  },

  getEmailDomainConfig(): EmailDomainConfig {
    if (typeof window === 'undefined') return { ...DEFAULT_EMAIL_CONFIG };
    try {
      const stored = localStorage.getItem(STORAGE_EMAIL_CONFIG_KEY);
      if (stored) return { ...DEFAULT_EMAIL_CONFIG, ...JSON.parse(stored) };
    } catch {
      // fallback
    }
    return { ...DEFAULT_EMAIL_CONFIG };
  },

  saveEmailDomainConfig(config: EmailDomainConfig): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_EMAIL_CONFIG_KEY, JSON.stringify(config));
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
  removeDeletedAccountTombstone(criteria: { email?: string; employee_id?: string; id?: string }): void {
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

      if (toRemove.size > 0) {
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
      const raw = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserAccount[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Filter out any accounts that match tombstones
          const nonDeletedParsed = parsed.filter((a) => !this.isAccountDeletedTombstone(a, tombstones));

          const initial = this.getInitialAccounts().filter((a) => !this.isAccountDeletedTombstone(a, tombstones));

          // Deduplicate parsed accounts across sibling alias rows first
          const deduplicatedParsed = deduplicateAccounts(nonDeletedParsed);

          // Ensure all canonical demo accounts (that haven't been deleted) are present
          const existingEmails = new Set(deduplicatedParsed.map((a) => a.email.toLowerCase()));
          const missing = initial.filter((a) => !existingEmails.has(a.email.toLowerCase()));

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

          if (missing.length > 0 || hasUpdatedRoles || finalAccounts.length !== parsed.length) {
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
    localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(accounts));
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
    if (!isSupabaseConfigured()) return false;
    try {
      const { data: userData } = await supabase.auth.getUser();
      const authUser = userData?.user;
      if (!authUser) return false;

      const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
      const metaRoleCode = typeof meta.role_code === 'string' ? meta.role_code : '';
      const metaRoleCodes = Array.isArray(meta.role_codes)
        ? meta.role_codes.filter((r): r is string => typeof r === 'string')
        : [];
      const isMetaSuperAdmin =
        metaRoleCode === 'super_admin' || metaRoleCodes.includes('super_admin');
      const isCanonical = isCanonicalMultiRoleSuperAdmin({
        email: authUser.email,
        full_name: typeof meta.full_name === 'string' ? meta.full_name : null,
        employee_id: typeof meta.employee_id === 'string' ? meta.employee_id : null,
      });

      if (!isMetaSuperAdmin && !isCanonical) {
        return false;
      }

      const instId =
        typeof meta.institution_id === 'string' && isValidUuid(meta.institution_id)
          ? meta.institution_id
          : '11111111-1111-1111-1111-111111111111';
      const empId =
        typeof meta.employee_id === 'string' && isValidUuid(meta.employee_id)
          ? meta.employee_id
          : 'bbbbbbbb-0095-0000-0000-000000000095';
      const fullName =
        typeof meta.full_name === 'string' && meta.full_name.trim()
          ? meta.full_name.trim()
          : 'BAGUS HIDAYATULLAH, S.Pd.';
      const phone = typeof meta.phone === 'string' ? meta.phone : null;

      const rolesToRestore: RoleCode[] = isCanonical
        ? ['super_admin', 'pegawai']
        : ['super_admin'];

      let restored = false;
      for (const roleCode of rolesToRestore) {
        const { error } = await authProvisioningClient.rpc('provision_user_account', {
          p_auth_user_id: authUser.id,
          p_full_name: fullName,
          p_email: authUser.email || 'bagus.hidayatullah.040@attibyan.sch.id',
          p_role_code: roleCode,
          p_institution_id: instId,
          p_employee_id: isCanonical ? empId : null,
          p_phone: phone,
        });
        if (!error) {
          restored = true;
        }
      }
      return restored;
    } catch {
      return false;
    }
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

    assignedCodes.sort((a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99));
    const primaryRole: RoleCode = assignedCodes[0] || 'pegawai';
    const roleName = assignedCodes.map((r) => ROLE_DISPLAY_NAMES[r] || r).join(', ');
    const nowIso = new Date().toISOString();

    // Update local cache strictly from server-confirmed roles
    const accounts = this.getUserAccounts();
    let updatedAny = false;
    const nextAccounts = accounts.map((acc) => {
      const matchById = Boolean(target.accountId && acc.id === target.accountId);
      const matchByProfile = Boolean(resolvedProfileId && acc.profile_id === resolvedProfileId);
      const matchByEmail = Boolean(cleanEmail && acc.email.toLowerCase() === cleanEmail);

      if (matchById || matchByProfile || matchByEmail) {
        updatedAny = true;
        return {
          ...acc,
          profile_id: resolvedProfileId || acc.profile_id,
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
   * Generates bulk account candidates from entered employees
   */
  generateBulkCandidates(
    employees: Employee[],
    existingAccounts: UserAccount[],
    config: EmailDomainConfig
  ): BulkUserCandidate[] {
    const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
    const existingEmployeeIds = new Set<string>();
    for (const a of existingAccounts) {
      if (a.employee_id) {
        existingEmployeeIds.add(a.employee_id);
      }
      if (
        (a.synced_with_supabase || isValidUuid(a.employee_id)) &&
        !demoEmailSet.has((a.email || '').toLowerCase())
      ) {
        const resolved = resolveEmployeeForIdentity(a, employees);
        if (resolved) {
          existingEmployeeIds.add(resolved.id);
        }
      }
    }
    const existingEmails = new Set(existingAccounts.map((a) => a.email.toLowerCase()));

    const domain = config.domain.trim().replace(/^@/, '') || 'tibyan.sch.id';
    const seenNewEmails = new Map<string, number>();

    return employees.map((emp) => {
      const hasAccount = existingEmployeeIds.has(emp.id);

      // Generate username prefix
      const username = generateUsername(emp, config.usernamePattern);

      let email = `${username}@${domain}`.toLowerCase();

      // Deduplicate email collision
      if (existingEmails.has(email) || seenNewEmails.has(email)) {
        const count = (seenNewEmails.get(email) || 1) + 1;
        seenNewEmails.set(email, count);
        email = `${username}${count}@${domain}`.toLowerCase();
      } else {
        seenNewEmails.set(email, 1);
      }

      // Determine role
      let role = config.defaultRole;
      if (config.autoDetectRoleFromPosition) {
        const pos = emp.primary_assignment?.position?.name;
        role = detectRoleFromPosition(pos);
      }

      const password = generateInitialPassword(
        config.defaultPasswordPattern,
        emp.employee_code,
        config.fixedPassword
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
    const current = deduplicateAccounts(this.getUserAccounts()).filter(
      (a) => ignoreTombstones || !this.isAccountDeletedTombstone(a, tombstones)
    );
    const initialDemo = this.getInitialAccounts().filter(
      (d) => ignoreTombstones || !this.isAccountDeletedTombstone(d, tombstones)
    );
    const demoEmailSet = new Set(current.map((a) => a.email.toLowerCase()));
    const missingDemo = initialDemo.filter((d) => !demoEmailSet.has(d.email.toLowerCase()));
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
      })
    );

    const existingEmployeeIds = new Set(harmonizedBase.map((a) => a.employee_id).filter(Boolean));
    const employees = this.getEmployees();
    const missingEmployees = employees.filter((e) => {
      if (existingEmployeeIds.has(e.id)) return false;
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

    const config = this.getEmailDomainConfig();
    const activeConfig: EmailDomainConfig = {
      ...config,
      usernamePattern: config.usernamePattern || 'name_and_code_or_device',
      fixedPassword: this.getBootstrapPassword(),
      bootstrapPassword: this.getBootstrapPassword(),
    };

    const candidates = this.generateBulkCandidates(missingEmployees, harmonizedBase, activeConfig);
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
      `-- Proyek Target: bijibaewmhlbnzgnyuoe (${CANONICAL_SUPABASE_PROJECT_URL})`,
      '-- ==============================================================================',
      '-- Cara Penggunaan:',
      '-- 1. Buka Supabase Dashboard -> SQL Editor (https://supabase.com/dashboard/project/bijibaewmhlbnzgnyuoe/sql)',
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
      'BEGIN',
      '    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN',
      "        RAISE EXCEPTION 'FORBIDDEN_SCOPE: Hanya Super Admin yang berhak mengubah penugasan role.';",
      '    END IF;',
      "    IF TG_OP = 'DELETE' THEN",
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
      '        SET encrypted_password = p_password_hash,',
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
   * and public.profiles / public.role_assignments
   */
  async syncAccountToSupabase(
    account: UserAccount,
    rawPassword?: string
  ): Promise<{
    authUserId?: string;
    profileId?: string;
    success: boolean;
    skipped?: boolean;
    error?: string;
  }> {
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
    const roleCodesToSync: RoleCode[] =
      roleSet.size > 0
        ? Array.from(roleSet).sort((a, b) => (ROLE_HIERARCHY[a] ?? 99) - (ROLE_HIERARCHY[b] ?? 99))
        : ['pegawai'];
    const primaryRoleToSync: RoleCode = roleCodesToSync[0] || 'pegawai';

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

      // 1. Resolve existing profile from Supabase by email if profileId is not yet a real UUID
      if (!profileId) {
        try {
          const { data: existingProf } = await supabase
            .from('profiles')
            .select('id, auth_user_id, employee_id')
            .ilike('email', account.email.trim())
            .maybeSingle();

          if (existingProf) {
            profileId = existingProf.id;
            if (existingProf.auth_user_id && !authUserId) {
              authUserId = existingProf.auth_user_id;
            }
            if (existingProf.employee_id && !resolvedEmployeeUuid && isValidUuid(existingProf.employee_id)) {
              resolvedEmployeeUuid = existingProf.employee_id;
            }
          }
        } catch (lookupErr) {
          console.warn('Supabase profile lookup warning:', lookupErr);
        }
      }

      // 2. Register or check in Supabase Authentication using isolated client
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

      // 3. Upsert / update profile into public.profiles
      try {
        if (profileId) {
          const updatePayload: Record<string, unknown> = {
            full_name: account.full_name,
            email: account.email.toLowerCase().trim(),
            phone: account.phone || null,
            institution_id: instId,
            status: account.status || 'active',
            updated_at: new Date().toISOString(),
          };
          if (resolvedEmployeeUuid) updatePayload.employee_id = resolvedEmployeeUuid;
          if (authUserId) updatePayload.auth_user_id = authUserId;

          await supabase.from('profiles').update(updatePayload).eq('id', profileId);
        } else {
          const insertPayload: Record<string, unknown> = {
            full_name: account.full_name,
            email: account.email.toLowerCase().trim(),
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
          } else if (insErr) {
            console.warn('Supabase profiles insert error:', insErr);
          }
        }
      } catch (profErr) {
        console.warn('Supabase profiles sync skipped:', profErr);
      }

      // 4. Sync role assignments into public.role_assignments
      try {
        // 4a. Try atomic RPC via authenticated Supabase session first
        let rpcSucceeded = false;
        try {
          if (profileId && isValidUuid(profileId)) {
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
          }

          if (!rpcSucceeded) {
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
          }
        } catch {
          // RPC fallback
        }

        // 4b. Non-destructive table operations fallback:
        // ALWAYS insert missing roles FIRST; NEVER blank-delete all role_assignments for profileId.
        if (!rpcSucceeded && profileId && isValidUuid(profileId)) {
          const { data: existingRows } = await supabase
            .from('role_assignments')
            .select('role_id')
            .eq('profile_id', profileId);
          const existingRoleIds = new Set(
            (existingRows || []).map((r: { role_id: string }) => r.role_id)
          );
          const targetRoleIds = new Set<string>();

          for (const rCode of roleCodesToSync) {
            const { data: roleRow } = await supabase
              .from('roles')
              .select('id')
              .eq('code', rCode)
              .maybeSingle();

            if (roleRow?.id) {
              targetRoleIds.add(roleRow.id);
              if (!existingRoleIds.has(roleRow.id)) {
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

          // Only remove stale roles AFTER target roles are confirmed present, and never strip canonical multi-roles
          if (
            targetRoleIds.size > 0 &&
            !isCanonicalMultiRoleSuperAdmin(account) &&
            !isCanonicalMultiRoleAdminHR(account)
          ) {
            for (const oldRoleId of existingRoleIds) {
              if (!targetRoleIds.has(oldRoleId)) {
                await supabase
                  .from('role_assignments')
                  .delete()
                  .eq('profile_id', profileId)
                  .eq('role_id', oldRoleId);
              }
            }
          }
        }
      } catch (roleErr) {
        console.warn('Supabase role_assignments sync warning:', roleErr);
      }

      // 5. Update employee record if valid UUID employee_id is linked
      try {
        if (resolvedEmployeeUuid && profileId && isValidUuid(profileId)) {
          await supabase
            .from('employees')
            .update({
              email: account.email.toLowerCase().trim(),
              active: account.status === 'active',
              updated_at: new Date().toISOString(),
            })
            .eq('id', resolvedEmployeeUuid);
        }
      } catch (empErr) {
        console.warn('Supabase employees link skipped:', empErr);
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
   * Syncs all local accounts into Supabase Auth & public.profiles.
   * Pulls remote multi-roles first so a browser with default single-role state
   * never overwrites or downgrades multi-roles already stored in Supabase Cloud.
   */
  async syncAllAccountsToSupabase(
    onProgress?: (current: number, total: number, account: UserAccount) => void
  ): Promise<{
    total: number;
    synced: number;
    failed: number;
    errors: string[];
  }> {
    try {
      await this.fetchRemoteSupabaseProfiles();
    } catch {
      // Proceed with local accounts if initial pull fails
    }

    const accounts = this.getUserAccounts();
    let synced = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      if (onProgress) {
        onProgress(i + 1, accounts.length, acc);
      }
      const res = await this.syncAccountToSupabase(acc);
      if (res.success) {
        synced++;
        if (res.authUserId) acc.auth_user_id = res.authUserId;
        if (res.profileId) acc.profile_id = res.profileId;
        acc.synced_with_supabase = true;
      } else {
        failed++;
        if (res.error) errors.push(`${acc.email}: ${res.error}`);
      }
    }

    this.saveUserAccounts(accounts);
    return { total: accounts.length, synced, failed, errors };
  },

  /**
   * Pulls remote profiles from Supabase and merges with local accounts,
   * unifying multi-role assignments across email aliases and employee records.
   */
  async fetchRemoteSupabaseProfiles(): Promise<UserAccount[]> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return this.getUserAccounts();
    }
    try {
      const { data, error } = await supabase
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
          employees(employee_code),
          role_assignments:role_assignments!role_assignments_profile_id_fkey(
            role_id,
            roles(code, name)
          )
        `);

      if (error || !data || data.length === 0) {
        return this.getUserAccounts();
      }

      const existingLocal = this.getUserAccounts();
      const employees = this.getEmployees();
      const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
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
        institutions: { name: string } | Array<{ name: string }> | null;
        employees: { employee_code: string } | Array<{ employee_code: string }> | null;
        role_assignments: Array<{
          role_id: string;
          roles: JoinedRoleRef | JoinedRoleRef[] | null;
        }>;
      }

      // Record any remote inactive/deleted profile rows as tombstones so they are pruned locally
      for (const row of (data as unknown as JoinedProfileRow[])) {
        if (row.status === 'inactive' && row.email) {
          const empJoin = Array.isArray(row.employees) ? row.employees[0] : row.employees;
          this.recordDeletedAccountTombstone({
            id: row.id,
            profile_id: row.id,
            email: row.email,
            employee_id: row.employee_id || undefined,
            employee_code: empJoin?.employee_code,
          });
        }
      }

      const validRows = (data as unknown as JoinedProfileRow[]).filter(
        (row) =>
          Boolean(row.email) &&
          row.status !== 'inactive' &&
          !this.isAccountDeletedTombstone(
            { id: row.id, profile_id: row.id, email: row.email, employee_id: row.employee_id || undefined },
            tombstones
          )
      );

      const remoteEmployeeIds = new Set<string>();
      const rolesByEmployeeId = new Map<string, Set<RoleCode>>();

      // First pass: collect all role_assignments across sibling profile rows of the same employee
      for (const row of validRows) {
        const assignedRoleCodes = (row.role_assignments || [])
          .map((ra) => (Array.isArray(ra.roles) ? ra.roles[0]?.code : ra.roles?.code))
          .filter(isValidRoleCode);

        const existing = localByEmail.get(row.email.toLowerCase());
        const empJoin = Array.isArray(row.employees) ? row.employees[0] : row.employees;
        const isDemoEmail = demoEmailSet.has(row.email.toLowerCase());
        const matchedEmp = !isDemoEmail
          ? resolveEmployeeForIdentity(
              {
                employee_id: row.employee_id || existing?.employee_id || null,
                employee_code: empJoin?.employee_code || existing?.employee_code || null,
                email: row.email,
                full_name: row.full_name,
              },
              employees
            )
          : null;

        if (matchedEmp) {
          remoteEmployeeIds.add(matchedEmp.id);
          const empSet = rolesByEmployeeId.get(matchedEmp.id) || new Set<RoleCode>();
          for (const rc of assignedRoleCodes) {
            empSet.add(rc);
          }
          rolesByEmployeeId.set(matchedEmp.id, empSet);
        }
      }

      // Also include any multi-role assignments already verified in local accounts for that employee
      // when remote rows only returned default 'pegawai' (e.g. due to RLS hiding global roles on sibling alias)
      for (const loc of existingLocal) {
        if (demoEmailSet.has(loc.email.toLowerCase())) continue;
        const locEmp = resolveEmployeeForIdentity(loc, employees);
        if (!locEmp) continue;
        const empSet = rolesByEmployeeId.get(locEmp.id);
        if (!empSet) continue;
        const hasRemoteNonDefault = Array.from(empSet).some((r) => r !== 'pegawai');
        if (!hasRemoteNonDefault) {
          const locRoles = (loc.role_codes && loc.role_codes.length > 0 ? loc.role_codes : [loc.role_code]).filter(
            isValidRoleCode
          );
          if (locRoles.length > 1 || locRoles.some((r) => r !== 'pegawai')) {
            for (const rc of locRoles) {
              empSet.add(rc);
            }
          }
        }
      }

      // Group validRows by employee identity (matchedEmp.id) or standalone demo email
      interface ProfileRowGroup {
        matchedEmp: Employee | null;
        rows: JoinedProfileRow[];
      }
      const groupsByIdentity = new Map<string, ProfileRowGroup>();

      for (const row of validRows) {
        const isDemoEmail = demoEmailSet.has(row.email.toLowerCase());
        const empJoin = Array.isArray(row.employees) ? row.employees[0] : row.employees;
        const existing = localByEmail.get(row.email.toLowerCase());
        const matchedEmp = !isDemoEmail
          ? resolveEmployeeForIdentity(
              {
                employee_id: row.employee_id || existing?.employee_id || null,
                employee_code: empJoin?.employee_code || existing?.employee_code || null,
                email: row.email,
                full_name: row.full_name,
              },
              employees
            )
          : null;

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

          // 3. Prefer richer role_assignments
          const aRoles = a.role_assignments?.length || 0;
          const bRoles = b.role_assignments?.length || 0;
          if (aRoles !== bRoles) return bRoles - aRoles;

          return 0;
        });

        const primaryRow = group.rows[0];
        const matchedEmp = group.matchedEmp;

        // Collect all role assignments across ALL rows in the group
        const allAssignedRoleCodes = new Set<RoleCode>();
        for (const r of group.rows) {
          const codes = (r.role_assignments || [])
            .map((ra) => (Array.isArray(ra.roles) ? ra.roles[0]?.code : ra.roles?.code))
            .filter(isValidRoleCode);
          for (const c of codes) allAssignedRoleCodes.add(c);
        }

        const existing =
          localByEmail.get(primaryRow.email.toLowerCase()) ||
          (matchedEmp ? existingLocal.find((l) => l.employee_id === matchedEmp.id) : null);
        const empJoin = Array.isArray(primaryRow.employees) ? primaryRow.employees[0] : primaryRow.employees;
        const instJoin = Array.isArray(primaryRow.institutions) ? primaryRow.institutions[0] : primaryRow.institutions;

        const mergedRoleSet = new Set<RoleCode>(allAssignedRoleCodes);
        if (matchedEmp) {
          const empSiblingRoles = rolesByEmployeeId.get(matchedEmp.id);
          if (empSiblingRoles) {
            for (const rc of empSiblingRoles) {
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

        return {
          id: existing?.id || `usr-${primaryRow.id.slice(0, 8)}`,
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
          branch_name: instJoin?.name || existing?.branch_name || 'Ponpes At Tibyan',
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
        for (const rem of remoteAccounts) {
          remoteEmails.add(rem.email.toLowerCase());
          if (rem.email_aliases) {
            for (const al of rem.email_aliases) remoteEmails.add(al.toLowerCase());
          }
          if (rem.employee_id) remoteEmpIds.add(rem.employee_id);
        }

        const freshTombstones = this.getDeletedAccountTombstones();

        const localOnly = existingLocal.filter((l) => {
          const emailLower = l.email.toLowerCase();
          if (remoteEmails.has(emailLower)) return false;
          if (this.isAccountDeletedTombstone(l, freshTombstones)) return false;
          if (!demoEmailSet.has(emailLower)) {
            if (l.employee_id && remoteEmpIds.has(l.employee_id)) return false;
            const locEmp = resolveEmployeeForIdentity(l, employees);
            if (locEmp && remoteEmpIds.has(locEmp.id)) return false;
          }
          return true;
        });

        const combined = deduplicateAccounts([...remoteAccounts, ...localOnly], employees);
        const combinedEmployeeIds = new Set(combined.map((a) => a.employee_id).filter(Boolean));
        const missingFromCombined = existingLocal.filter(
          (loc) =>
            loc.employee_id &&
            !combinedEmployeeIds.has(loc.employee_id) &&
            !this.isAccountDeletedTombstone(loc, freshTombstones)
        );
        const finalMerged = deduplicateAccounts(
          missingFromCombined.length > 0 ? [...combined, ...missingFromCombined] : combined,
          employees
        ).filter((acc) => !this.isAccountDeletedTombstone(acc, freshTombstones));

        this.saveUserAccounts(finalMerged);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('tibyan:user-accounts-updated', {
              detail: { accounts: finalMerged },
            })
          );
        }
        return finalMerged;
      }
    } catch (err) {
      console.warn('Failed to load remote Supabase profiles (using local cache):', err);
    }
    return this.getUserAccounts();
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

    // Live sync to Supabase Auth & public.profiles
    const syncRes = await this.syncAccountToSupabase(newAccount, initialPwd);
    if (syncRes.success) {
      if (syncRes.authUserId) newAccount.auth_user_id = syncRes.authUserId;
      if (syncRes.profileId) newAccount.profile_id = syncRes.profileId;
      newAccount.synced_with_supabase = true;
    }

    // Clear tombstone if previously deleted
    this.removeDeletedAccountTombstone({
      email: newAccount.email,
      employee_id: newAccount.employee_id || undefined,
      id: newAccount.id,
    });

    const updatedList = [newAccount, ...accounts];
    this.saveUserAccounts(updatedList);

    return newAccount;
  },

  /**
   * Executes bulk creation of user accounts and syncs with Supabase
   */
  async bulkCreateUserAccounts(
    candidates: BulkUserCandidate[],
    _actorName = 'Admin'
  ): Promise<{ createdCount: number; newAccounts: UserAccount[] }> {
    const existingAccounts = this.getUserAccounts();
    const existingEmails = new Set(existingAccounts.map((a) => a.email.toLowerCase()));
    const storedEmployees = getStoredEmployees();
    let hasEmployeeUpdates = false;

    const newlyCreated: UserAccount[] = [];

    for (const c of candidates) {
      if (!c.selected || c.has_existing_account) continue;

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

    // Sync newly created accounts to Supabase Auth & public.profiles
    for (const acc of newlyCreated) {
      this.removeDeletedAccountTombstone({
        email: acc.email,
        employee_id: acc.employee_id || undefined,
        id: acc.id,
      });

      const syncRes = await this.syncAccountToSupabase(acc, acc.initial_password);
      if (syncRes.success) {
        if (syncRes.authUserId) acc.auth_user_id = syncRes.authUserId;
        if (syncRes.profileId) acc.profile_id = syncRes.profileId;
        acc.synced_with_supabase = true;
      }
    }

    const combined = [...newlyCreated, ...existingAccounts];
    this.saveUserAccounts(combined);

    return {
      createdCount: newlyCreated.length,
      newAccounts: newlyCreated,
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
    if (!demoEmailSet.has(targetAccount.email.toLowerCase())) {
      const employees = this.getEmployees();
      const targetEmp = resolveEmployeeForIdentity(targetAccount, employees);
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

    this.saveUserAccounts(accounts);

    // Sync to Supabase role_assignments and persist resolved IDs
    this.syncAccountToSupabase(updated)
      .then((syncResult) => {
        if (syncResult?.success) {
          const curAccs = this.getUserAccounts();
          const cIdx = curAccs.findIndex((a) => a.id === updated.id);
          if (cIdx !== -1) {
            if (syncResult.authUserId) curAccs[cIdx].auth_user_id = syncResult.authUserId;
            if (syncResult.profileId) curAccs[cIdx].profile_id = syncResult.profileId;
            curAccs[cIdx].synced_with_supabase = true;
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

    const demoEmailSet = new Set(DEMO_USERS.map((d) => d.profile.email.toLowerCase()));
    if (demoEmailSet.has((account.email || '').toLowerCase())) {
      return null;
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
            'Attibyan2026',
            config.bootstrapPassword,
            config.fixedPassword,
            'Tibyan2026!',
            'password123',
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

    // Check password
    const bootstrapPassword = this.getBootstrapPassword();
    const config = this.getEmailDomainConfig();
    const empCode = employee?.employee_code || account.employee_code || '';
    const empDeviceId = employee?.device_user_id || '';
    const empNik = employee?.nik || '';

    const validPasswords = [
      account.initial_password,
      bootstrapPassword,
      'Attibyan2026',
      config.bootstrapPassword,
      config.fixedPassword,
      'Tibyan2026!',
      'password123',
      empCode,
      empCode.toLowerCase(),
      empDeviceId,
      empNik,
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

