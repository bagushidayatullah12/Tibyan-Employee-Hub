import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import * as supabaseModule from '../../lib/supabase';
import { isTestEnv } from '../../utils/uuid';

async function canUseAuthenticatedCloud(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const checker = supabaseModule.hasAuthenticatedSupabaseSession;
    if (typeof checker === 'function') {
      return await checker();
    }
  } catch {
    // Partial test mocks of lib/supabase may omit hasAuthenticatedSupabaseSession
  }
  return true;
}
import type { AuditLog, AuditLogFilter } from '../../types/audit';

export const AUDIT_STORAGE_KEY = 'tibyan_audit_logs';
const LEGACY_MOCK_AUDIT_IDS = new Set([
  'aud-001',
  'aud-002',
  'aud-003',
  'aud-004',
  'aud-005',
  'aud-006',
  'aud-007',
  'aud-008',
]);

const useLiveAuditMode = (): boolean =>
  !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());

interface RawAuditDbRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: Record<string, unknown> | null;
  after_json: Record<string, unknown> | null;
  reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
  } | null;
}

export const INITIAL_AUDIT_LOGS: AuditLog[] = import.meta.env.DEV ? [
  {
    id: 'aud-001',
    action: 'LOGIN_SUCCESS',
    entity_type: 'auth_session',
    entity_id: 'sess-aminal-01',
    actor_id: 'emp-037',
    actor: {
      id: 'emp-037',
      full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
      email: 'aminal.fahri@tibyan.sch.id',
    },
    reason: 'Autentikasi sesi administrator berhasil via portal SSO At-Tibyan',
    before_json: null,
    after_json: {
      user_id: 'emp-037',
      role: 'admin_hr',
      branch: 'ikhwan',
      ip: '192.168.1.10',
    },
    ip_address: '192.168.1.10',
    user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
    created_at: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: 'aud-002',
    action: 'ROLE_ASSIGNMENT_GRANT',
    entity_type: 'role_assignments',
    entity_id: 'ra-multi-01',
    actor_id: 'usr-super-admin',
    actor: {
      id: 'usr-super-admin',
      full_name: 'Super Admin Pesantren',
      email: 'superadmin@tibyan.sch.id',
    },
    reason: 'Penetapan perangkapan peran (Multi-Role): Admin HR, Admin Payroll, dan Admin Rekrutmen',
    before_json: { roles: ['pegawai'] },
    after_json: { roles: ['pegawai', 'admin_hr', 'admin_payroll', 'recruiter'] },
    ip_address: '192.168.1.1',
    created_at: new Date(Date.now() - 7200000).toISOString(),
  },
  {
    id: 'aud-003',
    action: 'INSERT',
    entity_type: 'employees',
    entity_id: 'emp-042',
    actor_id: 'emp-037',
    actor: {
      id: 'emp-037',
      full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
      email: 'aminal.fahri@tibyan.sch.id',
    },
    reason: 'Registrasi data pegawai baru unit MTs/MA Ikhwan',
    before_json: null,
    after_json: {
      full_name: 'ILHAM MAULANA, S.Pd.',
      nip: 'TYB-IKH-202601',
      status: 'tetap',
      division: 'Pendidikan',
    },
    ip_address: '192.168.1.10',
    created_at: new Date(Date.now() - 14400000).toISOString(),
  },
  {
    id: 'aud-004',
    action: 'UPDATE',
    entity_type: 'employees',
    entity_id: 'emp-001',
    actor_id: 'emp-037',
    actor: {
      id: 'emp-037',
      full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
      email: 'aminal.fahri@tibyan.sch.id',
    },
    reason: 'Pembaruan data profil riwayat pendidikan S2 dan rekening BSI',
    before_json: {
      bank_name: 'Bank Muamalat',
      bank_account_no: '1234567890',
      education: 'S1 Pendidikan',
    },
    after_json: {
      bank_name: 'BSI (Bank Syariah Indonesia)',
      bank_account_no: '7123456789',
      education: 'S2 Magister Sosial',
    },
    ip_address: '192.168.1.10',
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'aud-005',
    action: 'PAYCHECK_LOCK',
    entity_type: 'paychecks',
    entity_id: 'pay-2026-10',
    actor_id: 'emp-038',
    actor: {
      id: 'emp-038',
      full_name: 'BENI ISKANDAR, S.Kom.',
      email: 'beni.iskandar@tibyan.sch.id',
    },
    reason: 'Kunci mutasi finalisasi penggajian periode Syawwal 1447 H',
    before_json: { status: 'draft', total_disbursed: 0, is_locked: false },
    after_json: { status: 'locked', total_disbursed: 145000000, is_locked: true },
    ip_address: '192.168.1.15',
    created_at: new Date(Date.now() - 120000000).toISOString(),
  },
  {
    id: 'aud-006',
    action: 'UPDATE',
    entity_type: 'leave_requests',
    entity_id: 'prm-001',
    actor_id: 'usr-kadiv-akademik',
    actor: {
      id: 'usr-kadiv-akademik',
      full_name: 'HASBI ASHSIDIQQI, S.Pd.',
      email: 'hasbi.ashsidiqqi@tibyan.sch.id',
    },
    reason: 'Persetujuan izin dinas koordinasi kurikulum oleh Kepala Divisi',
    before_json: { status: 'pending', approver_id: null },
    after_json: {
      status: 'approved',
      approver_id: 'usr-kadiv-akademik',
      approver_notes: 'Disetujui. Materi tugas didelegasikan.',
    },
    ip_address: '192.168.1.20',
    created_at: new Date(Date.now() - 172800000).toISOString(),
  },
  {
    id: 'aud-007',
    action: 'UPDATE',
    entity_type: 'employee_documents',
    entity_id: 'doc-verif-01',
    actor_id: 'emp-037',
    actor: {
      id: 'emp-037',
      full_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
      email: 'aminal.fahri@tibyan.sch.id',
    },
    reason: 'Verifikasi kelengkapan berkas Ijazah Terlegalisir dan SK Pengangkatan',
    before_json: { verification_status: 'pending' },
    after_json: { verification_status: 'verified', verified_at: '2026-10-24T10:00:00Z' },
    ip_address: '192.168.1.10',
    created_at: new Date(Date.now() - 259200000).toISOString(),
  },
  {
    id: 'aud-008',
    action: 'UPDATE',
    entity_type: 'fingerprint_devices',
    entity_id: 'dev-p208-ikhwan',
    actor_id: 'usr-super-admin',
    actor: {
      id: 'usr-super-admin',
      full_name: 'Super Admin Pesantren',
      email: 'superadmin@tibyan.sch.id',
    },
    reason: 'Sinkronisasi gateway lokal Solution P208 Cabang Ikhwan',
    before_json: { ip_address: '192.168.1.201', heartbeat_status: 'disconnected' },
    after_json: { ip_address: '192.168.1.201', heartbeat_status: 'connected', latency_ms: 12 },
    ip_address: '192.168.1.1',
    created_at: new Date(Date.now() - 345600000).toISOString(),
  },
] : [];

export function getStoredAuditLogs(): AuditLog[] {
  const liveMode = useLiveAuditMode();
  if (typeof window === 'undefined') return liveMode ? [] : [...INITIAL_AUDIT_LOGS];
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) {
      if (liveMode || !import.meta.env.DEV) return [];
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(INITIAL_AUDIT_LOGS));
      return [...INITIAL_AUDIT_LOGS];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      if (liveMode) {
        const cleaned = parsed.filter(
          (l: AuditLog) => l && l.id && !LEGACY_MOCK_AUDIT_IDS.has(String(l.id).toLowerCase())
        );
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      }
      if (parsed.length > 0) {
        return parsed;
      }
    }
    if (liveMode || !import.meta.env.DEV) return [];
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(INITIAL_AUDIT_LOGS));
    return [...INITIAL_AUDIT_LOGS];
  } catch {
    return liveMode || !import.meta.env.DEV ? [] : [...INITIAL_AUDIT_LOGS];
  }
}

export function saveStoredAuditLogs(logs: AuditLog[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(logs));
  } catch (e) {
    console.error('Failed to save audit logs to localStorage:', e);
  }
}

function filterAndSortLocalLogs(logs: AuditLog[], filter: AuditLogFilter = {}): AuditLog[] {
  let allLogs = [...logs];
  if (filter.actorId) {
    allLogs = allLogs.filter((l) => l.actor_id === filter.actorId);
  }
  if (filter.action) {
    allLogs = allLogs.filter((l) => l.action.toLowerCase() === filter.action!.toLowerCase());
  }
  if (filter.entityType) {
    allLogs = allLogs.filter((l) => l.entity_type.toLowerCase() === filter.entityType!.toLowerCase());
  }
  if (filter.startDate) {
    allLogs = allLogs.filter((l) => l.created_at >= filter.startDate!);
  }
  if (filter.endDate) {
    const endIso = filter.endDate.length === 10 ? `${filter.endDate}T23:59:59.999Z` : filter.endDate;
    allLogs = allLogs.filter((l) => l.created_at <= endIso);
  }
  if (filter.search) {
    const q = filter.search.toLowerCase().trim();
    allLogs = allLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.entity_type.toLowerCase().includes(q) ||
        (l.reason && l.reason.toLowerCase().includes(q)) ||
        (l.actor?.full_name && l.actor.full_name.toLowerCase().includes(q)) ||
        (l.actor?.email && l.actor.email.toLowerCase().includes(q)) ||
        l.entity_id.toLowerCase().includes(q)
    );
  }
  if (filter.limit && allLogs.length > filter.limit) {
    allLogs = allLogs.slice(0, filter.limit);
  }
  return allLogs;
}

export const auditService = {
  filterAndSortLocalLogs,

  /**
   * Fetch immutable audit logs with filter & sorting.
   * Resilient to offline / local dev mode with graceful fallback to stored logs.
   */
  async getAuditLogs(filter: AuditLogFilter = {}): Promise<AuditLog[]> {
    if (!(await canUseAuthenticatedCloud())) {
      const localLogs = getStoredAuditLogs();
      return filterAndSortLocalLogs(localLogs, filter);
    }

    let cloudLogs: AuditLog[] | null = null;

    try {
      let query = supabase
        .from('audit_logs')
        .select(`
          *,
          profiles:actor_id (
            id,
            full_name,
            email
          )
        `)
        .order('created_at', { ascending: false });

      if (filter.actorId) {
        query = query.eq('actor_id', filter.actorId);
      }
      if (filter.action) {
        query = query.eq('action', filter.action);
      }
      if (filter.entityType) {
        query = query.eq('entity_type', filter.entityType);
      }
      if (filter.startDate) {
        query = query.gte('created_at', filter.startDate);
      }
      if (filter.endDate) {
        query = query.lte('created_at', filter.endDate);
      }
      if (filter.limit) {
        query = query.limit(filter.limit);
      } else {
        query = query.limit(300);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        const raw = data as unknown as RawAuditDbRow[];
        cloudLogs = raw.map((r) => ({
          ...r,
          actor: r.profiles || null,
        }));
      }
    } catch {
      cloudLogs = null;
    }

    // In live/production mode, empty Supabase result is valid (0 rows) and must never fall back to mock logs
    const useCloudEmpty = cloudLogs !== null && (cloudLogs.length > 0 || useLiveAuditMode());
    let allLogs = useCloudEmpty ? (cloudLogs as AuditLog[]) : getStoredAuditLogs();

    // If local fallback was used, apply filters in-memory
    if (!useCloudEmpty) {
      if (filter.actorId) {
        allLogs = allLogs.filter((l) => l.actor_id === filter.actorId);
      }
      if (filter.action) {
        allLogs = allLogs.filter((l) => l.action.toLowerCase() === filter.action!.toLowerCase());
      }
      if (filter.entityType) {
        allLogs = allLogs.filter((l) => l.entity_type.toLowerCase() === filter.entityType!.toLowerCase());
      }
      if (filter.startDate) {
        allLogs = allLogs.filter((l) => l.created_at >= filter.startDate!);
      }
      if (filter.endDate) {
        const endIso = filter.endDate.length === 10 ? `${filter.endDate}T23:59:59.999Z` : filter.endDate;
        allLogs = allLogs.filter((l) => l.created_at <= endIso);
      }
    }

    // Search query filter (applies across action, entity, reason, actor name, email, entity id)
    if (filter.search) {
      const q = filter.search.toLowerCase().trim();
      allLogs = allLogs.filter(
        (l) =>
          l.action.toLowerCase().includes(q) ||
          l.entity_type.toLowerCase().includes(q) ||
          (l.reason && l.reason.toLowerCase().includes(q)) ||
          (l.actor?.full_name && l.actor.full_name.toLowerCase().includes(q)) ||
          (l.actor?.email && l.actor.email.toLowerCase().includes(q)) ||
          l.entity_id.toLowerCase().includes(q)
      );
    }

    if (filter.limit && allLogs.length > filter.limit) {
      allLogs = allLogs.slice(0, filter.limit);
    }

    return allLogs;
  },

  /**
   * Get single audit log record by ID
   */
  async getAuditLogById(id: string): Promise<AuditLog | null> {
    if (!(await canUseAuthenticatedCloud())) {
      const localLogs = getStoredAuditLogs();
      return localLogs.find((l) => l.id === id) || null;
    }

    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select(`
          *,
          profiles:actor_id (
            id,
            full_name,
            email
          )
        `)
        .eq('id', id)
        .maybeSingle();

      if (!error && data) {
        const r = data as unknown as RawAuditDbRow;
        return {
          ...r,
          actor: r.profiles || null,
        };
      }
    } catch {
      // Fallback to local
    }

    const localLogs = getStoredAuditLogs();
    return localLogs.find((l) => l.id === id) || null;
  },

  /**
   * Append an audit log entry immutably (both local storage and cloud if reachable)
   */
  async logAudit(entry: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    const validUuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const generatedId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newLog: AuditLog = {
      ...entry,
      id: generatedId,
      created_at: new Date().toISOString(),
    };

    // 1. Save locally (immutable append-only)
    const current = getStoredAuditLogs();
    saveStoredAuditLogs([newLog, ...current]);

    // 2. Sync to Supabase in background without throwing
    if (await canUseAuthenticatedCloud()) {
      try {
        const actorUuid =
          newLog.actor_id && validUuidRegex.test(newLog.actor_id) ? newLog.actor_id : null;
        const entityUuid =
          newLog.entity_id && validUuidRegex.test(newLog.entity_id) ? newLog.entity_id : null;

        await supabase.from('audit_logs').insert([
          {
            id: validUuidRegex.test(newLog.id) ? newLog.id : undefined,
            actor_id: actorUuid,
            action: newLog.action,
            entity_type: newLog.entity_type,
            entity_id: entityUuid,
            before_json: newLog.before_json,
            after_json: newLog.after_json,
            reason: newLog.reason,
            ip_address: newLog.ip_address,
            user_agent: newLog.user_agent,
            created_at: newLog.created_at,
          },
        ]);
      } catch {
        // Offline fallback: already persisted locally
      }
    }

    return newLog;
  },

  /**
   * Format diff comparison between before_json and after_json
   */
  formatAuditDiff(
    before?: Record<string, unknown> | null,
    after?: Record<string, unknown> | null
  ): Array<{ key: string; oldVal: unknown; newVal: unknown }> {
    const diffs: Array<{ key: string; oldVal: unknown; newVal: unknown }> = [];
    const allKeys = new Set<string>([
      ...Object.keys(before || {}),
      ...Object.keys(after || {}),
    ]);

    for (const key of allKeys) {
      // Ignore noisy timestamp fields in diff
      if (key === 'updated_at' || key === 'created_at') continue;

      const oldVal = before ? before[key] : undefined;
      const newVal = after ? after[key] : undefined;

      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diffs.push({ key, oldVal, newVal });
      }
    }

    return diffs;
  },
};
