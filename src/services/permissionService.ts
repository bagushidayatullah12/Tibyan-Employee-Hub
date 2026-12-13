import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../lib/supabase';
import {
  resolveLiveEmployeeUuid,
  isValidUuid,
  getDeterministicEmployeeUuid,
  isTestEnv,
} from '../utils/uuid';
import { isSameEmployeeIdentifier } from '../utils/notificationEngine';
import { notificationService } from './notificationService';
import { cloudSyncService } from './cloudSyncService';
import { offlineMutationQueue } from '../utils/offlineMutationQueue';
import { isDevProxyCircuitOpen } from '../utils/devLocalNetworkGuard';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
import {
  areDivisionsEquivalent,
  reconcileRemoteCloudPermissions,
  serializePermissionListSignature,
} from '../utils/permissionSyncUtils';

export { areDivisionsEquivalent, serializePermissionListSignature };
import type {
  PermissionRequest,
  CreatePermissionPayload,
  ApprovalPermissionPayload,
  PermissionStatus,
} from '../types/permission';
import type { RoleAssignment } from '../types/auth';

export const PERMISSION_STORAGE_KEY = 'tibyan_permission_requests_v1';

// Inisialisasi permohonan izin — Default kosong (seluruh sampel/dummy izin dibersihkan dari sistem)
export const INITIAL_PERMISSION_REQUESTS: PermissionRequest[] = [];

// Fixture sampel izin khusus untuk kebutuhan pengujian unit test/workflow (hanya aktif di DEV/test)
export const TEST_FIXTURE_PERMISSION_REQUESTS: PermissionRequest[] = import.meta.env.DEV
  ? [
  {
    id: 'prm-001',
    employee_id: 'emp-001',
    employee_code: 'TYB-IKH-200001',
    employee_name: 'SUHENDRI, S.Pd.I, M.Sos.',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_id: 'div-dik',
    division_name: 'Pendidikan & Pengajaran',
    unit_id: 'u-dik-kur',
    unit_name: 'Kurikulum & Guru MTs/MA',
    position_name: 'Guru',
    permission_type: 'leave_office',
    date: '2026-10-25',
    start_time: '10:00',
    end_time: '12:30',
    reason: 'Menghadiri Rapat Koordinasi Kurikulum Kemenag dan Musyawarah Guru Mata Pelajaran (MGMP).',
    status: 'approved',
    also_skip_fingerprint: false,
    approver_id: 'usr-kadiv-akademik',
    approver_name: 'HASBI ASHSIDIQQI, S.Pd.',
    approver_role: 'Kepala Divisi',
    approver_division_id: 'div-dik',
    approver_notes: 'Disetujui. Pastikan materi tugas kelas telah didelegasikan kepada guru piket sebelum berangkat.',
    action_at: '2026-10-25T08:15:00Z',
    kadiv_status: 'approved',
    kadiv_approver_name: 'HASBI ASHSIDIQQI, S.Pd.',
    kadiv_action_at: '2026-10-25T08:15:00Z',
    created_at: '2026-10-25T07:45:00Z',
    updated_at: '2026-10-25T08:15:00Z',
  },
  {
    id: 'prm-002',
    employee_id: 'emp-002',
    employee_code: 'TYB-IKH-200002',
    employee_name: 'FAISAL, S.Pd., M.Pd.',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_id: 'div-dik',
    division_name: 'Pendidikan & Pengajaran',
    unit_id: 'u-dik-kur',
    unit_name: 'Kurikulum & Guru MTs/MA',
    position_name: 'Guru',
    permission_type: 'late_fingerprint',
    date: '2026-10-27',
    start_time: null,
    end_time: '08:15',
    reason: 'Kendala ban kendaraan bocor di jalan lintas saat menuju komplek pesantren, estimasi tiba pukul 08:15.',
    status: 'pending',
    also_skip_fingerprint: false,
    approver_id: null,
    approver_name: null,
    approver_role: null,
    approver_division_id: null,
    approver_notes: null,
    action_at: null,
    hr_status: 'pending',
    created_at: '2026-10-27T06:50:00Z',
    updated_at: '2026-10-27T06:50:00Z',
  },
  {
    id: 'prm-003',
    employee_id: 'emp-003',
    employee_code: 'TYB-IKH-200003',
    employee_name: 'AHMAD FAUZI, S.Ag.',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_id: 'div-dik',
    division_name: 'Pendidikan & Pengajaran',
    unit_id: 'u-dik-kur',
    unit_name: 'Kurikulum & Guru MTs/MA',
    position_name: 'Guru',
    permission_type: 'skip_fingerprint',
    date: '2026-10-26',
    start_time: null,
    end_time: null,
    reason: 'Tugas dinas luar mendampingi kontingen santri dalam ajang Musabaqah Tilawatil Quran (MTQ) tingkat provinsi.',
    status: 'approved',
    also_skip_fingerprint: false,
    approver_id: 'emp-037',
    approver_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
    approver_role: 'Admin HR',
    approver_division_id: null,
    approver_notes: 'Disetujui atas tugas dinas resmi yayasan. Presensi Solution P208 disesuaikan sebagai Tugas Luar.',
    action_at: '2026-10-26T07:10:00Z',
    hr_status: 'approved',
    hr_approver_name: 'AMINAL FAHRI HARAHAP, S.Pd.',
    hr_action_at: '2026-10-26T07:10:00Z',
    created_at: '2026-10-25T15:30:00Z',
    updated_at: '2026-10-26T07:10:00Z',
  },
  {
    id: 'prm-004',
    employee_id: 'emp-010',
    employee_code: 'TYB-IKH-200010',
    employee_name: 'MUHAMMAD RIZKI, S.Kom.',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_id: 'div-asrama',
    division_name: 'Kepengasuhan & Asrama',
    unit_id: 'u-asr-musyrif',
    unit_name: 'Musyrif Asrama Putra',
    position_name: 'Musyrif',
    permission_type: 'leave_campus',
    date: '2026-10-27',
    start_time: '14:00',
    end_time: '18:00',
    reason: 'Keperluan takziyah keluarga inti dan pengurusan dokumen kependudukan di luar komplek pesantren.',
    status: 'pending_hr',
    also_skip_fingerprint: true, // User memilih bebas presensi fingerprint
    approver_id: null,
    approver_name: null,
    approver_role: null,
    approver_division_id: null,
    approver_notes: null,
    action_at: null,
    kadiv_status: 'approved',
    kadiv_approver_id: 'usr-kadiv-asrama',
    kadiv_approver_name: 'UST. RIDWAN TAUFIQ',
    kadiv_action_at: '2026-10-27T07:45:00Z',
    kadiv_notes: 'Disetujui. Piket asrama sore didelegasikan kepada Musyrif cadangan.',
    hr_status: 'pending',
    created_at: '2026-10-27T07:30:00Z',
    updated_at: '2026-10-27T07:45:00Z',
  },
]
  : [];

export function isDummyPermissionRequest(req: Partial<PermissionRequest>): boolean {
  if (!req) return false;
  const dummyIds = ['prm-001', 'prm-002', 'prm-003', 'prm-004'];
  if (req.id && dummyIds.includes(req.id)) return true;
  if (
    req.reason &&
    (req.reason.includes('MGMP') ||
      req.reason.includes('Kendala ban kendaraan bocor') ||
      req.reason.includes('Musabaqah Tilawatil Quran') ||
      req.reason.includes('Keperluan takziyah keluarga inti dan pengurusan dokumen kependudukan'))
  ) {
    return true;
  }
  return false;
}

function buildPermissionSemanticSignature(req: PermissionRequest): string {
  const empKey = (req.employee_code || req.employee_id || req.employee_name || '')
    .trim()
    .toLowerCase();
  const reasonKey = (req.reason || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return [
    empKey,
    (req.date || '').trim(),
    (req.permission_type || '').trim(),
    (req.start_time || '').trim(),
    (req.end_time || '').trim(),
    reasonKey,
  ].join('|');
}

function isSamePermissionSemantic(a: PermissionRequest, b: PermissionRequest): boolean {
  if ((a.date || '') !== (b.date || '')) return false;
  if ((a.permission_type || '') !== (b.permission_type || '')) return false;
  if ((a.start_time || '') !== (b.start_time || '')) return false;
  if ((a.end_time || '') !== (b.end_time || '')) return false;
  const reasonA = (a.reason || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const reasonB = (b.reason || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (reasonA !== reasonB) return false;

  const sameId =
    a.employee_id === b.employee_id ||
    isSameEmployeeIdentifier(a.employee_id, b.employee_id);
  const sameCode =
    Boolean(a.employee_code && b.employee_code) &&
    a.employee_code!.trim().toLowerCase() === b.employee_code!.trim().toLowerCase();
  return sameId || sameCode;
}

/**
 * Deduplicate permission rows across local `prm-...`, cloud config, and Postgres UUID rows.
 * Postgres UUID rows always supersede matching optimistic `prm-...` entries so the same
 * request is never displayed twice (e.g. local copy + cloud UUID copy).
 */
export function dedupePermissionRequests(list: PermissionRequest[]): PermissionRequest[] {
  const byId = new Map<string, PermissionRequest>();
  for (const item of list) {
    if (!item || !item.id || isDummyPermissionRequest(item)) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      const prevTime = new Date(prev.updated_at || prev.created_at || 0).getTime();
      const nextTime = new Date(item.updated_at || item.created_at || 0).getTime();
      if (nextTime >= prevTime) {
        byId.set(item.id, item);
      }
    }
  }

  const all = Array.from(byId.values());
  const dbRows = all.filter((r) => isValidUuid(r.id));
  const result: PermissionRequest[] = [...dbRows];

  for (const candidate of all) {
    if (isValidUuid(candidate.id)) continue;
    // Drop temp prm-... entry if an authoritative DB UUID row matches the same submission
    const supersededByDb = dbRows.some((dbRow) => isSamePermissionSemantic(dbRow, candidate));
    if (supersededByDb) continue;

    // Also avoid duplicate temp entries with identical semantic signature
    const sig = buildPermissionSemanticSignature(candidate);
    const existingTempIdx = result.findIndex(
      (r) => !isValidUuid(r.id) && buildPermissionSemanticSignature(r) === sig
    );
    if (existingTempIdx === -1) {
      result.push(candidate);
    } else {
      const existingTemp = result[existingTempIdx];
      const existingTime = new Date(existingTemp.updated_at || existingTemp.created_at || 0).getTime();
      const candidateTime = new Date(candidate.updated_at || candidate.created_at || 0).getTime();
      if (candidateTime > existingTime) {
        result[existingTempIdx] = candidate;
      }
    }
  }

  return result.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

const PENDING_CLOUD_PERM_IDS_KEY = 'tibyan_pending_cloud_permission_ids_v1';

function readPendingCloudPermissionIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PENDING_CLOUD_PERM_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String).filter(Boolean)) : new Set();
  } catch {
    return new Set();
  }
}

function writePendingCloudPermissionIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    if (ids.size === 0) {
      localStorage.removeItem(PENDING_CLOUD_PERM_IDS_KEY);
    } else {
      localStorage.setItem(PENDING_CLOUD_PERM_IDS_KEY, JSON.stringify(Array.from(ids)));
    }
  } catch {
    // ignore storage quota errors
  }
}

function markPendingCloudPermissionIds(addIds: string[], removeIds: string[] = []): void {
  const next = readPendingCloudPermissionIds();
  for (const id of removeIds) {
    if (id) next.delete(id);
  }
  for (const id of addIds) {
    if (id) next.add(id);
  }
  writePendingCloudPermissionIds(next);
}

async function fetchDirectSharedPermissionCloudList(fallback: PermissionRequest[]): Promise<PermissionRequest[]> {
  if (!isSupabaseConfigured() || !supabase || isDevProxyCircuitOpen()) {
    return fallback;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return fallback;
  }
  try {
    const { data, error } = await supabase
      .from('app_master_configs')
      .select('value')
      .eq('key', 'shared_permission_requests_v1')
      .maybeSingle();

    if (!error && data && Array.isArray(data.value)) {
      return data.value as PermissionRequest[];
    }
  } catch {
    // fallback to local cloud cache
  }
  return fallback;
}

async function syncSharedPermissionCloudConfig(
  items: PermissionRequest[],
  prioritizedIds: string[] = []
): Promise<boolean> {
  if (prioritizedIds.length > 0) {
    markPendingCloudPermissionIds(prioritizedIds);
  }

  let cachedCloud: PermissionRequest[] = [];
  if (typeof window !== 'undefined') {
    try {
      const rawCached = localStorage.getItem('tibyan_cloud_config_shared_permission_requests_v1');
      if (rawCached) {
        const parsed = JSON.parse(rawCached);
        if (Array.isArray(parsed)) cachedCloud = parsed;
      }
    } catch {
      // ignore corrupted cache
    }
  }

  const buildMerged = (cloudList: PermissionRequest[]) =>
    dedupePermissionRequests(
      reconcileRemoteCloudPermissions({
        remote: items,
        cloud: cloudList,
        activeOutbox: [],
        isDummy: isDummyPermissionRequest,
      })
    ).slice(0, 200);

  const initialMerged = buildMerged(cachedCloud);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(
        'tibyan_cloud_config_shared_permission_requests_v1',
        JSON.stringify(initialMerged)
      );
    } catch {
      // ignore storage quota errors
    }
  }

  if (isTestEnv()) {
    const ok = await cloudSyncService.setCloudConfig('shared_permission_requests_v1', initialMerged);
    if (ok && prioritizedIds.length > 0) {
      markPendingCloudPermissionIds([], prioritizedIds);
    }
    return ok;
  }

  // Live production mode persists strictly to RLS-protected public.permission_requests table
  // (retired shared_permission_requests_v1 blob in app_master_configs to prevent cross-branch PII exposure & Egress waste).
  if (isSupabaseConfigured()) {
    markPendingCloudPermissionIds([], [...prioritizedIds, ...items.map((i) => i.id)]);
    return true;
  }

  try {
    const freshCloud = await fetchDirectSharedPermissionCloudList(cachedCloud);
    const liveMerged = buildMerged(freshCloud);
    const ok = await cloudSyncService.setCloudConfig('shared_permission_requests_v1', liveMerged);
    if (ok) {
      markPendingCloudPermissionIds([], [...prioritizedIds, ...items.map((i) => i.id)]);
    }
    return ok;
  } catch {
    return false;
  }
}

async function syncPermissionUpdateToCloud(updated: PermissionRequest): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const payload: Record<string, unknown> = {
    status: updated.status,
    kadiv_status: updated.kadiv_status,
    kadiv_approver_id: isValidUuid(updated.kadiv_approver_id) ? updated.kadiv_approver_id : null,
    kadiv_approver_name: updated.kadiv_approver_name,
    kadiv_action_at: updated.kadiv_action_at,
    kadiv_notes: updated.kadiv_notes,
    hr_status: updated.hr_status,
    hr_approver_id: isValidUuid(updated.hr_approver_id) ? updated.hr_approver_id : null,
    hr_approver_name: updated.hr_approver_name,
    hr_action_at: updated.hr_action_at,
    hr_notes: updated.hr_notes,
    approver_id: isValidUuid(updated.approver_id) ? updated.approver_id : null,
    approver_name: updated.approver_name,
    approver_role: updated.approver_role,
    approver_notes: updated.approver_notes,
    action_at: updated.action_at,
    updated_at: updated.updated_at,
  };

  try {
    if (isValidUuid(updated.id)) {
      const { error } = await supabase
        .from('permission_requests')
        .update(payload)
        .eq('id', updated.id);
      if (error) {
        console.warn('syncPermissionUpdateToCloud update warning:', error.message);
      }
      return;
    }

    const empUuid = await resolveLiveEmployeeUuid(updated.employee_id).catch(() => null);
    let query = supabase
      .from('permission_requests')
      .update(payload)
      .eq('date', updated.date)
      .eq('permission_type', updated.permission_type);

    if (empUuid) {
      query = query.eq('employee_id', empUuid);
    } else if (updated.employee_code) {
      query = query.eq('employee_code', updated.employee_code);
    }
    await query;
  } catch {
    // Non-blocking fallback when offline or row not yet in cloud DB
  }
}

class PermissionService {
  private getStoredRequests(): PermissionRequest[] {
    try {
      const raw = localStorage.getItem(PERMISSION_STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as PermissionRequest[];
      if (Array.isArray(parsed)) {
        // Otomatis bersihkan dummy request lama yang tersimpan di localStorage browser
        const clean = parsed.filter((r) => !isDummyPermissionRequest(r));
        if (clean.length !== parsed.length) {
          this.saveRequests(clean);
        }
        return clean;
      }
      return [];
    } catch {
      return [];
    }
  }

  private saveRequests(requests: PermissionRequest[]): void {
    try {
      localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify(requests));
    } catch (e) {
      console.error('Failed to save permissions to localStorage:', e);
    }
  }

  /**
   * Menarik data permohonan izin dari Supabase Cloud, Cloud Config, dan Cache Lokal
   * secara non-destruktif sehingga data tidak pernah hilang saat refresh.
   */
  private syncInFlightPromise: Promise<PermissionRequest[]> | null = null;

  public async syncFromRemote(options?: { force?: boolean }): Promise<PermissionRequest[]> {
    if (!options?.force && this.syncInFlightPromise) {
      return this.syncInFlightPromise;
    }

    const runner = this.performSyncFromRemote().finally(() => {
      if (this.syncInFlightPromise === runner) {
        this.syncInFlightPromise = null;
      }
    });
    this.syncInFlightPromise = runner;
    return runner;
  }

  private async performSyncFromRemote(): Promise<PermissionRequest[]> {
    const local = this.getStoredRequests();
    const beforeSignature = serializePermissionListSignature(local);
    const hasLiveSession = await hasAuthenticatedSupabaseSession();
    let cloud: PermissionRequest[] = [];
    // Only pull legacy shared_permission_requests_v1 mirror in test/offline-demo mode;
    // live production reads strictly from RLS-protected public.permission_requests (saves Egress & protects PII).
    if (hasLiveSession && isTestEnv()) {
      try {
        cloud = await cloudSyncService.getCloudConfig<PermissionRequest[]>(
          'shared_permission_requests_v1',
          [],
          { force: false }
        );
      } catch {
        // ignore
      }
    }

    let remote: PermissionRequest[] = [];
    let remoteSucceeded = false;
    if (
      hasLiveSession &&
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      try {
        const { data, error } = await supabase
          .from('permission_requests')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          remoteSucceeded = true;
          remote = data.map((d) => ({
            ...d,
            employee_id: d.employee_id || d.employee_code || d.id,
          })) as PermissionRequest[];
        }
      } catch {
        // offline fallback
      }
    }

    if (remoteSucceeded) {
      // Reconcile Postgres rows + shared_permission_requests_v1 + un-flushed local outbox.
      // Preserving valid cloud-config entries prevents RLS-filtered [] responses for Kadiv
      // from wiping visible division requests, while still dropping local-only orphans.
      const pendingQueue = offlineMutationQueue
        .getSnapshot()
        .filter((item) => item.kind === 'permission.create');
      const pendingLocalIds = new Set(
        pendingQueue.map((item) => {
          const payload = item.payload as { local_id?: string; id?: string };
          return String(payload?.local_id || payload?.id || '');
        })
      );

      const pendingCloudIds = readPendingCloudPermissionIds();
      const activeLocalOutbox = local.filter(
        (item) =>
          !isDummyPermissionRequest(item) &&
          (pendingCloudIds.has(item.id) ||
            pendingLocalIds.has(item.id) ||
            pendingQueue.some((q) => q.idempotencyKey === `permission:${item.id}`))
      );

      const reconciled = reconcileRemoteCloudPermissions({
        remote,
        cloud: Array.isArray(cloud) ? cloud : [],
        activeOutbox: activeLocalOutbox,
        isDummy: isDummyPermissionRequest,
      });
      const merged = dedupePermissionRequests(reconciled);
      if (pendingCloudIds.size > 0) {
        void syncSharedPermissionCloudConfig(merged, Array.from(pendingCloudIds));
      }
      if (serializePermissionListSignature(merged) !== beforeSignature) {
        this.saveRequests(merged);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('tibyan:permissions-updated', {
              detail: { source: 'syncFromRemote', count: merged.length },
            })
          );
        }
      }
      return merged;
    }

    // Fallback when Supabase DB query is offline/unavailable (e.g. unit test or offline mobile)
    const map = new Map<string, PermissionRequest>();

    for (const item of Array.isArray(cloud) ? cloud : []) {
      if (item && item.id && !isDummyPermissionRequest(item)) {
        map.set(item.id, item);
      }
    }

    for (const item of local) {
      if (item && item.id && !isDummyPermissionRequest(item)) {
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, item);
        } else {
          const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
          const localTime = new Date(item.updated_at || item.created_at || 0).getTime();
          if (localTime >= existingTime) {
            map.set(item.id, item);
          }
        }
      }
    }

    const merged = dedupePermissionRequests(Array.from(map.values()));
    if (serializePermissionListSignature(merged) !== beforeSignature) {
      this.saveRequests(merged);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('tibyan:permissions-updated', {
            detail: { source: 'syncFromRemote', count: merged.length },
          })
        );
      }
    }
    return merged;
  }

  public getPermissions(filter?: {
    employeeId?: string;
    divisionId?: string;
    divisionName?: string;
    institutionId?: string;
    status?: PermissionStatus;
  }): PermissionRequest[] {
    let list = dedupePermissionRequests(this.getStoredRequests());

    if (filter?.employeeId) {
      const targetId = filter.employeeId.trim().toLowerCase();
      const targetUuid = getDeterministicEmployeeUuid(targetId);
      const storedEmployees = getStoredEmployees();
      const matchedEmp = storedEmployees.find(
        (e) =>
          e.id.toLowerCase() === targetId ||
          (e.employee_code && e.employee_code.toLowerCase() === targetId) ||
          (e.full_name && e.full_name.toLowerCase() === targetId) ||
          isSameEmployeeIdentifier(e.id, filter.employeeId!) ||
          (targetUuid && isSameEmployeeIdentifier(e.id, targetUuid))
      );

      list = list.filter((r) => {
        const reqEmpId = (r.employee_id || '').toLowerCase();
        const reqCode = (r.employee_code || '').toLowerCase();
        const reqName = (r.employee_name || '').toLowerCase();

        if (reqEmpId === targetId) return true;
        if (isSameEmployeeIdentifier(r.employee_id, filter.employeeId!)) return true;
        if (targetUuid && (reqEmpId === targetUuid.toLowerCase() || isSameEmployeeIdentifier(r.employee_id, targetUuid))) return true;
        if (matchedEmp) {
          if (reqEmpId === matchedEmp.id.toLowerCase() || isSameEmployeeIdentifier(r.employee_id, matchedEmp.id)) return true;
          if (reqCode && matchedEmp.employee_code && reqCode === matchedEmp.employee_code.toLowerCase()) return true;
          if (reqName && matchedEmp.full_name && reqName === matchedEmp.full_name.toLowerCase()) return true;
          const empUuid = getDeterministicEmployeeUuid(matchedEmp.id);
          if (empUuid && (reqEmpId === empUuid.toLowerCase() || isSameEmployeeIdentifier(r.employee_id, empUuid))) return true;
        }
        return false;
      });
    }

    if (filter?.divisionId) {
      list = list.filter((r) => r.division_id === filter.divisionId);
    }

    if (filter?.divisionName) {
      const lower = filter.divisionName.toLowerCase();
      list = list.filter((r) => r.division_name.toLowerCase().includes(lower));
    }

    if (filter?.institutionId && filter.institutionId !== 'all') {
      list = list.filter((r) => r.institution_id === filter.institutionId);
    }

    if (filter?.status) {
      list = list.filter((r) => r.status === filter.status);
    }

    // Sort newest first
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getPermissionById(id: string): PermissionRequest | null {
    const list = this.getStoredRequests();
    return list.find((r) => r.id === id) || null;
  }

  public async createPermission(payload: CreatePermissionPayload): Promise<PermissionRequest> {
    if (!payload.employee_id || !payload.employee_name) {
      throw new Error('Data pegawai pemohon tidak valid.');
    }
    if (!payload.reason || payload.reason.trim().length < 5) {
      throw new Error('Alasan atau keterangan izin wajib diisi minimal 5 karakter.');
    }
    if (!payload.date) {
      throw new Error('Tanggal izin wajib ditentukan.');
    }

    const isCampus = payload.permission_type === 'leave_campus';
    const isFingerprint = payload.permission_type === 'skip_fingerprint' || payload.permission_type === 'late_fingerprint';
    const isOffice = payload.permission_type === 'leave_office';

    const newRequest: PermissionRequest = {
      id: `prm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      employee_id: payload.employee_id,
      employee_code: payload.employee_code,
      employee_name: payload.employee_name,
      institution_id: payload.institution_id,
      institution_name: payload.institution_name,
      division_id: payload.division_id,
      division_name: payload.division_name,
      unit_id: payload.unit_id,
      unit_name: payload.unit_name,
      position_name: payload.position_name,
      permission_type: payload.permission_type,
      date: payload.date,
      start_time: payload.start_time || null,
      end_time: payload.end_time || null,
      reason: payload.reason.trim(),
      status: 'pending',
      also_skip_fingerprint: isCampus ? !!payload.also_skip_fingerprint : false,
      approver_id: null,
      approver_name: null,
      approver_role: null,
      approver_division_id: null,
      approver_notes: null,
      action_at: null,
      kadiv_status: isFingerprint ? null : 'pending',
      kadiv_approver_id: null,
      kadiv_approver_name: null,
      kadiv_action_at: null,
      kadiv_notes: null,
      hr_status: isOffice ? null : 'pending',
      hr_approver_id: null,
      hr_approver_name: null,
      hr_action_at: null,
      hr_notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const tempId = newRequest.id;
    markPendingCloudPermissionIds([tempId]);
    const current = dedupePermissionRequests([newRequest, ...this.getStoredRequests()]);
    this.saveRequests(current);

    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isSupabaseConfigured() && !isBrowserOffline) {
      try {
        const empUuid = await resolveLiveEmployeeUuid(
          payload.employee_id,
          undefined,
          payload.employee_code
        );
        const canonicalEmpUuid =
          empUuid ||
          (isValidUuid(payload.employee_id)
            ? payload.employee_id
            : getDeterministicEmployeeUuid(payload.employee_id)) ||
          null;
        const instUuid = isValidUuid(payload.institution_id)
          ? payload.institution_id
          : '11111111-1111-1111-1111-111111111111';

        const { data, error: insertError } = await supabase
          .from('permission_requests')
          .insert([
            {
              employee_id: canonicalEmpUuid,
              employee_code: newRequest.employee_code,
              employee_name: newRequest.employee_name,
              institution_id: instUuid,
              institution_name: newRequest.institution_name,
              division_id: newRequest.division_id,
              division_name: newRequest.division_name,
              unit_id: newRequest.unit_id,
              unit_name: newRequest.unit_name,
              position_name: newRequest.position_name,
              permission_type: newRequest.permission_type,
              date: newRequest.date,
              start_time: newRequest.start_time,
              end_time: newRequest.end_time,
              reason: newRequest.reason,
              status: newRequest.status,
              also_skip_fingerprint: newRequest.also_skip_fingerprint,
              kadiv_status: newRequest.kadiv_status,
              hr_status: newRequest.hr_status,
              created_at: newRequest.created_at,
              updated_at: newRequest.updated_at,
            },
          ])
          .select()
          .maybeSingle();

        if (insertError) throw insertError;

        if (data?.id) {
          newRequest.id = data.id;
          if (canonicalEmpUuid) {
            newRequest.employee_id = canonicalEmpUuid;
          }
          markPendingCloudPermissionIds([newRequest.id], [tempId]);
          const reconciled = dedupePermissionRequests(
            this.getStoredRequests().map((item) =>
              item.id === tempId ? { ...newRequest } : item
            )
          );
          this.saveRequests(reconciled);
          await syncSharedPermissionCloudConfig(reconciled, [newRequest.id]);
        } else {
          await syncSharedPermissionCloudConfig(current, [tempId]);
        }
      } catch (err) {
        console.warn('[permissionService] Supabase insert failed, queued in offline outbox:', err);
        await offlineMutationQueue.enqueue({
          kind: 'permission.create',
          idempotencyKey: `permission:${tempId}`,
          summary: `Pengajuan Izin (${newRequest.date}) - ${newRequest.reason.slice(0, 40)}`,
          payload: { ...newRequest, local_id: tempId } as unknown as Record<string, unknown>,
        });
        await syncSharedPermissionCloudConfig(current, [tempId]);
      }
    } else {
      if (isBrowserOffline) {
        await offlineMutationQueue.enqueue({
          kind: 'permission.create',
          idempotencyKey: `permission:${tempId}`,
          summary: `Pengajuan Izin (${newRequest.date}) - ${newRequest.reason.slice(0, 40)}`,
          payload: { ...newRequest, local_id: tempId } as unknown as Record<string, unknown>,
        });
      }
      await syncSharedPermissionCloudConfig(current, [tempId]);
    }

    // Dispatch PWA Push & In-App notifications
    if (isOffice || isCampus) {
      await notificationService.dispatchNotification({
        recipient_id: 'role:kepala_divisi',
        target_role: 'kepala_divisi',
        institution_id: newRequest.institution_id,
        target_scope: 'division',
        target_id: newRequest.division_id,
        event_type: 'permission.submitted',
        title: isCampus ? 'Permohonan Izin Komplek Baru' : 'Permohonan Izin Baru',
        body: isCampus
          ? `${newRequest.employee_name} mengajukan izin keluar komplek (${newRequest.reason}).`
          : `${newRequest.employee_name} mengajukan izin (${newRequest.reason}).`,
        entity_id: newRequest.id,
        entity_type: 'permission_requests',
        action_url: '/permissions',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});
    } else if (isFingerprint) {
      await notificationService.dispatchNotification({
        recipient_id: 'role:admin_hr',
        target_role: 'admin_hr',
        institution_id: newRequest.institution_id,
        target_scope: 'institution',
        event_type: 'permission.submitted',
        title: 'Permohonan Izin Baru',
        body: `${newRequest.employee_name} mengajukan izin (${newRequest.reason}).`,
        entity_id: newRequest.id,
        entity_type: 'permission_requests',
        action_url: '/permissions',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});
    }

    await notificationService.dispatchNotification({
      recipient_id: newRequest.employee_id,
      employee_id: newRequest.employee_id,
      institution_id: newRequest.institution_id,
      event_type: 'permission.submitted',
      title: 'Permohonan Izin Terkirim',
      body: `Permohonan izin Anda (${newRequest.reason}) berhasil dikirim dan menunggu persetujuan.`,
      entity_id: newRequest.id,
      entity_type: 'permission_requests',
      action_url: '/permissions',
      channel: 'both',
      priority: 'normal',
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
    }

    return newRequest;
  }

  /**
   * Evaluates if the current actor has authority to approve/reject a permission.
   *
   * STRICT RULES:
   * 1. leave_office: Butuh approval dari kepala/ketua divisi saja!
   * 2. leave_campus: Butuh approval dari kepala divisi DAN admin HR!
   * 3. skip_fingerprint: Butuh approval dari admin HR saja!
   * 4. late_fingerprint: Butuh approval dari admin HR saja!
   */
  public canActorApprove(
    request: PermissionRequest,
    actorRoles: RoleAssignment[],
    actorDivisionId?: string | null,
    actorDivisionName?: string | null
  ): boolean {
    if (!actorRoles || actorRoles.length === 0) return false;
    if (
      request.status === 'approved' ||
      request.status === 'rejected' ||
      request.status === 'cancelled'
    ) {
      return false;
    }

    const isSuper = actorRoles.some((r) => r.role_code === 'super_admin');
    if (isSuper) return true;

    const isAdminHr = actorRoles.some((r) => r.role_code === 'admin_hr');
    const kepalaDivisiRole = actorRoles.find((r) => r.role_code === 'kepala_divisi');

    // Resolve applicant's latest configured division from master employees as fallback alongside request division
    const storedEmployees = getStoredEmployees();
    const matchedApplicant = storedEmployees.find(
      (e) =>
        (request.employee_id && isSameEmployeeIdentifier(e.id, request.employee_id)) ||
        (request.employee_code &&
          e.employee_code &&
          e.employee_code.trim().toLowerCase() === request.employee_code.trim().toLowerCase())
    );
    const applicantAssignmentDiv = matchedApplicant?.primary_assignment?.division;

    const matchesRequestOrApplicantDivision = (
      targetDivId?: string | null,
      targetDivName?: string | null
    ): boolean => {
      if (
        areDivisionsEquivalent(
          request.division_id,
          request.division_name,
          targetDivId,
          targetDivName
        )
      ) {
        return true;
      }
      if (
        applicantAssignmentDiv &&
        (applicantAssignmentDiv.id || applicantAssignmentDiv.name) &&
        areDivisionsEquivalent(
          applicantAssignmentDiv.id,
          applicantAssignmentDiv.name,
          targetDivId,
          targetDivName
        )
      ) {
        return true;
      }
      return false;
    };

    // Helper: is actor the Kepala Divisi for this request's division?
    let isKadivForRequest = false;
    if (kepalaDivisiRole) {
      if (kepalaDivisiRole.scope_type === 'division' && kepalaDivisiRole.scope_id) {
        isKadivForRequest =
          kepalaDivisiRole.scope_id === request.division_id ||
          (Boolean(applicantAssignmentDiv?.id) &&
            kepalaDivisiRole.scope_id === applicantAssignmentDiv?.id) ||
          matchesRequestOrApplicantDivision(kepalaDivisiRole.scope_id, actorDivisionName);
      } else if (
        (actorDivisionId &&
          (actorDivisionId === request.division_id ||
            (Boolean(applicantAssignmentDiv?.id) &&
              actorDivisionId === applicantAssignmentDiv?.id))) ||
        matchesRequestOrApplicantDivision(actorDivisionId, actorDivisionName)
      ) {
        isKadivForRequest = true;
      } else if (
        !actorDivisionId &&
        !actorDivisionName &&
        kepalaDivisiRole.role_code === 'kepala_divisi' &&
        (!kepalaDivisiRole.scope_id || kepalaDivisiRole.scope_type === 'institution')
      ) {
        isKadivForRequest = true;
      }
    }

    // 1. leave_office: Butuh approval dari kepala/ketua divisi saja!
    if (request.permission_type === 'leave_office') {
      return isKadivForRequest;
    }

    // 2. skip_fingerprint: Butuh approval dari admin HR saja!
    if (request.permission_type === 'skip_fingerprint') {
      return isAdminHr;
    }

    // 3. late_fingerprint: Butuh approval dari admin HR saja!
    if (request.permission_type === 'late_fingerprint') {
      return isAdminHr;
    }

    // 4. leave_campus: Butuh approval BERJENJANG Kepala Divisi (Tahap 1) -> Admin HR (Tahap 2)!
    if (request.permission_type === 'leave_campus') {
      // Tahap 1: Kepala Divisi wajib menyetujui terlebih dahulu.
      // Admin HR TIDAK boleh menyetujui/menolak sebelum Kepala Divisi menyetujui.
      if (request.kadiv_status !== 'approved') {
        return isKadivForRequest;
      }
      // Tahap 2: Setelah Kepala Divisi menyetujui, Admin HR dapat menyetujui.
      if (isAdminHr && request.hr_status !== 'approved') {
        return true;
      }
      return false;
    }

    return false;
  }

  public async approvePermission(
    payload: ApprovalPermissionPayload,
    actorRoles: RoleAssignment[],
    actorDivisionId?: string | null,
    actorDivisionName?: string | null
  ): Promise<PermissionRequest> {
    const list = this.getStoredRequests();
    const index = list.findIndex((r) => r.id === payload.request_id);

    if (index === -1) {
      throw new Error('Permohonan izin tidak ditemukan.');
    }

    const request = list[index];

    if (!this.canActorApprove(request, actorRoles, actorDivisionId, actorDivisionName)) {
      if (request.permission_type === 'leave_office') {
        throw new Error(`Akses Ditolak: Izin meninggalkan kantor hanya membutuhkan persetujuan dari Kepala Divisi (${request.division_name}).`);
      }
      if (request.permission_type === 'skip_fingerprint' || request.permission_type === 'late_fingerprint') {
        throw new Error('Akses Ditolak: Izin presensi fingerprint hanya membutuhkan persetujuan dari Admin HR.');
      }
      if (
        request.permission_type === 'leave_campus' &&
        actorRoles.some((r) => r.role_code === 'admin_hr') &&
        request.kadiv_status !== 'approved'
      ) {
        throw new Error(
          'Akses Ditolak: Admin HR tidak dapat memberikan persetujuan Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan persetujuan (Tahap 1).'
        );
      }
      if (request.permission_type === 'leave_campus') {
        throw new Error('Akses Ditolak: Izin meninggalkan komplek pesantren membutuhkan persetujuan berjenjang dari Kepala Divisi dan Admin HR.');
      }
      throw new Error('Akses Ditolak: Anda tidak memiliki wewenang untuk menyetujui izin ini.');
    }

    const isSuper = actorRoles.some((r) => r.role_code === 'super_admin');
    const now = new Date().toISOString();

    let updated: PermissionRequest;

    if (request.permission_type === 'leave_office') {
      // Kepala Divisi saja
      updated = {
        ...request,
        status: 'approved',
        kadiv_status: 'approved',
        kadiv_approver_id: payload.approver_id,
        kadiv_approver_name: payload.approver_name,
        kadiv_action_at: now,
        kadiv_notes: payload.notes?.trim() || 'Disetujui oleh Kepala Divisi.',
        approver_id: payload.approver_id,
        approver_name: payload.approver_name,
        approver_role: 'Kepala Divisi',
        approver_division_id: payload.approver_division_id || request.division_id,
        approver_notes: payload.notes?.trim() || 'Disetujui oleh Kepala Divisi.',
        action_at: now,
        updated_at: now,
      };
    } else if (request.permission_type === 'skip_fingerprint' || request.permission_type === 'late_fingerprint') {
      // Admin HR saja
      updated = {
        ...request,
        status: 'approved',
        hr_status: 'approved',
        hr_approver_id: payload.approver_id,
        hr_approver_name: payload.approver_name,
        hr_action_at: now,
        hr_notes: payload.notes?.trim() || 'Disetujui oleh Admin HR.',
        approver_id: payload.approver_id,
        approver_name: payload.approver_name,
        approver_role: 'Admin HR',
        approver_division_id: null,
        approver_notes: payload.notes?.trim() || 'Disetujui oleh Admin HR.',
        action_at: now,
        updated_at: now,
      };
    } else {
      // leave_campus: Butuh approval berjenjang Kepala Divisi (Tahap 1) -> Admin HR (Tahap 2)!
      if (isSuper) {
        // Super admin can fulfill both (or complete Stage 2 if Kadiv already approved)
        const kadivAlreadyApproved = request.kadiv_status === 'approved';
        updated = {
          ...request,
          status: 'approved',
          kadiv_status: 'approved',
          kadiv_approver_id: kadivAlreadyApproved ? request.kadiv_approver_id : payload.approver_id,
          kadiv_approver_name: kadivAlreadyApproved ? request.kadiv_approver_name : payload.approver_name,
          kadiv_action_at: kadivAlreadyApproved ? request.kadiv_action_at : now,
          kadiv_notes: kadivAlreadyApproved
            ? request.kadiv_notes
            : payload.notes?.trim() || 'Disetujui oleh Super Admin.',
          hr_status: 'approved',
          hr_approver_id: payload.approver_id,
          hr_approver_name: payload.approver_name,
          hr_action_at: now,
          hr_notes: payload.notes?.trim() || 'Disetujui oleh Super Admin.',
          approver_id: payload.approver_id,
          approver_name:
            kadivAlreadyApproved && request.kadiv_approver_name
              ? `${request.kadiv_approver_name} & ${payload.approver_name}`
              : payload.approver_name,
          approver_role: kadivAlreadyApproved ? 'Kepala Divisi & Super Admin' : 'Super Admin',
          approver_notes: payload.notes?.trim() || 'Disetujui penuh oleh Super Admin.',
          action_at: now,
          updated_at: now,
        };
      } else if (request.kadiv_status !== 'approved') {
        // Tahap 1: Persetujuan oleh Kepala Divisi -> diteruskan ke Admin HR (pending_hr)
        updated = {
          ...request,
          status: 'pending_hr',
          kadiv_status: 'approved',
          kadiv_approver_id: payload.approver_id,
          kadiv_approver_name: payload.approver_name,
          kadiv_action_at: now,
          kadiv_notes: payload.notes?.trim() || 'Disetujui oleh Kepala Divisi.',
          hr_status: 'pending',
          approver_id: payload.approver_id,
          approver_name: payload.approver_name,
          approver_role: 'Kepala Divisi',
          approver_notes: payload.notes?.trim() || 'Disetujui oleh Kepala Divisi.',
          action_at: now,
          updated_at: now,
        };
      } else {
        // Tahap 2: Persetujuan oleh Admin HR setelah Kepala Divisi menyetujui (termasuk untuk akun dual-role)
        updated = {
          ...request,
          status: 'approved',
          hr_status: 'approved',
          hr_approver_id: payload.approver_id,
          hr_approver_name: payload.approver_name,
          hr_action_at: now,
          hr_notes: payload.notes?.trim() || 'Disetujui oleh Admin HR.',
          approver_id: payload.approver_id,
          approver_name: request.kadiv_approver_name
            ? `${request.kadiv_approver_name} & ${payload.approver_name}`
            : payload.approver_name,
          approver_role: 'Kepala Divisi & Admin HR',
          approver_notes:
            payload.notes?.trim() || 'Disetujui berjenjang oleh Kepala Divisi dan Admin HR.',
          action_at: now,
          updated_at: now,
        };
      }
    }

    list[index] = updated;
    this.saveRequests(list);
    await syncSharedPermissionCloudConfig(list, [updated.id]);
    await syncPermissionUpdateToCloud(updated);

    // Dispatch PWA Push & In-App notifications with stage-specific deduplication keys
    if (updated.status === 'approved') {
      await notificationService.dispatchNotification({
        recipient_id: updated.employee_id,
        employee_id: updated.employee_id,
        target_id: updated.employee_code || updated.employee_id,
        institution_id: updated.institution_id,
        event_type: 'permission.approved',
        deduplication_key: `permission.approved:${updated.id}:final:${updated.employee_id}`,
        title: 'Permohonan Izin Disetujui',
        body: `Permohonan izin Anda tanggal ${updated.date} telah disetujui penuh oleh ${updated.approver_name}.`,
        entity_id: updated.id,
        entity_type: 'permission_requests',
        action_url: '/permissions',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});
    } else {
      await notificationService.dispatchNotification({
        recipient_id: updated.employee_id,
        employee_id: updated.employee_id,
        target_id: updated.employee_code || updated.employee_id,
        institution_id: updated.institution_id,
        event_type: 'permission.approved',
        deduplication_key: `permission.approved:${updated.id}:${updated.status}:${updated.employee_id}`,
        title: 'Izin Disetujui Tahap Awal',
        body: `Permohonan izin Anda tanggal ${updated.date} telah disetujui pada tahap awal dan berlanjut ke verifikasi berikutnya.`,
        entity_id: updated.id,
        entity_type: 'permission_requests',
        action_url: '/permissions',
        channel: 'both',
        priority: 'normal',
      }).catch(() => {});

      const nextRole = updated.status === 'pending_hr' ? 'admin_hr' : 'kepala_divisi';
      await notificationService.dispatchNotification({
        recipient_id: `role:${nextRole}`,
        target_role: nextRole,
        institution_id: updated.institution_id,
        event_type: 'permission.submitted',
        deduplication_key: `permission.submitted:${updated.id}:next-${nextRole}`,
        title: 'Antrean Persetujuan Izin',
        body: `Permohonan izin ${updated.employee_name} memerlukan persetujuan tahap 2 Anda.`,
        entity_id: updated.id,
        entity_type: 'permission_requests',
        action_url: '/permissions',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
    }

    return updated;
  }

  public async rejectPermission(
    payload: ApprovalPermissionPayload,
    actorRoles: RoleAssignment[],
    actorDivisionId?: string | null,
    actorDivisionName?: string | null
  ): Promise<PermissionRequest> {
    const list = this.getStoredRequests();
    const index = list.findIndex((r) => r.id === payload.request_id);

    if (index === -1) {
      throw new Error('Permohonan izin tidak ditemukan.');
    }

    const request = list[index];

    if (!this.canActorApprove(request, actorRoles, actorDivisionId, actorDivisionName)) {
      if (
        request.permission_type === 'leave_campus' &&
        actorRoles.some((r) => r.role_code === 'admin_hr') &&
        request.kadiv_status !== 'approved'
      ) {
        throw new Error(
          'Akses Ditolak: Admin HR tidak dapat menolak Izin Meninggalkan Komplek Pesantren sebelum Kepala Divisi memberikan persetujuan (Tahap 1).'
        );
      }
      throw new Error('Akses Ditolak: Anda tidak memiliki wewenang untuk menolak izin ini.');
    }

    const isSuper = actorRoles.some((r) => r.role_code === 'super_admin');
    const isAdminHr = actorRoles.some((r) => r.role_code === 'admin_hr');
    const now = new Date().toISOString();

    let stageFields: Partial<PermissionRequest>;
    let defaultRoleLabel: string;

    if (request.permission_type === 'leave_campus') {
      if (request.kadiv_status === 'approved') {
        // Tahap 2: Penolakan oleh Admin HR (atau Super Admin) setelah Kadiv menyetujui Tahap 1
        defaultRoleLabel = payload.approver_role || (isSuper ? 'Super Admin' : 'Admin HR');
        stageFields = {
          kadiv_status: 'approved',
          hr_status: 'rejected',
          hr_approver_id: payload.approver_id,
          hr_approver_name: payload.approver_name,
          hr_action_at: now,
          hr_notes: payload.notes?.trim() || 'Permohonan izin ditolak oleh Admin HR.',
        };
      } else {
        // Tahap 1: Penolakan oleh Kepala Divisi (atau Super Admin)
        defaultRoleLabel = payload.approver_role || (isSuper ? 'Super Admin' : 'Kepala Divisi');
        stageFields = {
          kadiv_status: 'rejected',
          kadiv_approver_id: payload.approver_id,
          kadiv_approver_name: payload.approver_name,
          kadiv_action_at: now,
          kadiv_notes: payload.notes?.trim() || 'Permohonan izin ditolak oleh Kepala Divisi.',
          hr_status: request.hr_status || 'pending',
        };
      }
    } else if (request.permission_type === 'leave_office') {
      defaultRoleLabel = payload.approver_role || (isSuper ? 'Super Admin' : 'Kepala Divisi');
      stageFields = {
        kadiv_status: 'rejected',
        kadiv_approver_id: payload.approver_id,
        kadiv_approver_name: payload.approver_name,
        kadiv_action_at: now,
        kadiv_notes: payload.notes?.trim() || 'Permohonan izin ditolak oleh Kepala Divisi.',
      };
    } else {
      defaultRoleLabel =
        payload.approver_role || (isSuper && !isAdminHr ? 'Super Admin' : 'Admin HR');
      stageFields = {
        hr_status: 'rejected',
        hr_approver_id: payload.approver_id,
        hr_approver_name: payload.approver_name,
        hr_action_at: now,
        hr_notes: payload.notes?.trim() || 'Permohonan izin ditolak oleh Admin HR.',
      };
    }

    const updated: PermissionRequest = {
      ...request,
      status: 'rejected',
      ...stageFields,
      approver_id: payload.approver_id,
      approver_name: payload.approver_name,
      approver_role: defaultRoleLabel,
      approver_division_id: payload.approver_division_id || request.division_id,
      approver_notes: payload.notes?.trim() || 'Permohonan izin ditolak.',
      action_at: now,
      updated_at: now,
    };

    list[index] = updated;
    this.saveRequests(list);
    await syncSharedPermissionCloudConfig(list, [updated.id]);
    await syncPermissionUpdateToCloud(updated);

    // Dispatch PWA Push & In-App notifications
    await notificationService.dispatchNotification({
      recipient_id: updated.employee_id,
      employee_id: updated.employee_id,
      target_id: updated.employee_code || updated.employee_id,
      institution_id: updated.institution_id,
      event_type: 'permission.rejected',
      deduplication_key: `permission.rejected:${updated.id}:${updated.employee_id}:${now.slice(0, 16)}`,
      title: 'Permohonan Izin Ditolak',
      body: `Permohonan izin Anda tanggal ${updated.date} tidak disetujui: ${updated.approver_notes || 'Alasan penolakan diberikan'}`,
      entity_id: updated.id,
      entity_type: 'permission_requests',
      action_url: '/permissions',
      channel: 'both',
      priority: 'high',
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
    }

    return updated;
  }

  public async cancelPermission(requestId: string, employeeId: string): Promise<PermissionRequest> {
    const list = this.getStoredRequests();
    const index = list.findIndex((r) => r.id === requestId);

    if (index === -1) {
      throw new Error('Permohonan izin tidak ditemukan.');
    }

    const request = list[index];

    const targetUuid = getDeterministicEmployeeUuid(employeeId);
    const reqEmpUuid = getDeterministicEmployeeUuid(request.employee_id);
    const isOwner =
      request.employee_id === employeeId ||
      isSameEmployeeIdentifier(request.employee_id, employeeId) ||
      (targetUuid && request.employee_id === targetUuid) ||
      (reqEmpUuid && reqEmpUuid === employeeId) ||
      (targetUuid && reqEmpUuid && targetUuid === reqEmpUuid);

    if (!isOwner) {
      throw new Error('Anda hanya dapat membatalkan permohonan izin milik sendiri.');
    }

    if (request.status !== 'pending' && request.status !== 'pending_hr' && request.status !== 'pending_kadiv') {
      throw new Error('Hanya permohonan yang masih berstatus menunggu persetujuan yang dapat dibatalkan.');
    }

    const updated: PermissionRequest = {
      ...request,
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    };

    list[index] = updated;
    this.saveRequests(list);
    await syncSharedPermissionCloudConfig(list, [updated.id]);
    await syncPermissionUpdateToCloud(updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:permissions-updated'));
    }

    return updated;
  }

  public resetToInitial(): void {
    localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify([]));
  }

  public _seedTestFixtures(): void {
    localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify(TEST_FIXTURE_PERMISSION_REQUESTS));
  }

  public _clearAll(): void {
    localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify([]));
  }
}

export const permissionService = new PermissionService();
