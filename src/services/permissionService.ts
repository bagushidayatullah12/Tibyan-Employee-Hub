import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { resolveLiveEmployeeUuid, isValidUuid, getDeterministicEmployeeUuid } from '../utils/uuid';
import { notificationService } from './notificationService';
import { cloudSyncService } from './cloudSyncService';
import { getStoredEmployees } from '../modules/employees/initialEmployees';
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

// Fixture sampel izin khusus untuk kebutuhan pengujian unit test/workflow
export const TEST_FIXTURE_PERMISSION_REQUESTS: PermissionRequest[] = [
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
];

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

function syncPermissionUpdateToCloud(updated: PermissionRequest): void {
  if (!isSupabaseConfigured()) return;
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

  if (isValidUuid(updated.id)) {
    supabase.from('permission_requests').update(payload).eq('id', updated.id).then(() => {}, () => {});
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
  public async syncFromRemote(): Promise<PermissionRequest[]> {
    const local = this.getStoredRequests();
    let cloud: PermissionRequest[] = [];
    try {
      cloud = await cloudSyncService.getCloudConfig<PermissionRequest[]>('shared_permission_requests_v1', []);
    } catch {
      // ignore
    }

    let remote: PermissionRequest[] = [];
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('permission_requests')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          remote = data.map((d) => ({
            ...d,
            employee_id: d.employee_id || d.employee_code || d.id,
          })) as PermissionRequest[];
        }
      } catch {
        // offline fallback
      }
    }

    const map = new Map<string, PermissionRequest>();

    // 1. Masukkan data dari cloud config
    for (const item of (Array.isArray(cloud) ? cloud : [])) {
      if (item && item.id && !isDummyPermissionRequest(item)) {
        map.set(item.id, item);
      }
    }

    // 2. Masukkan data dari remote Supabase
    for (const item of remote) {
      if (item && item.id && !isDummyPermissionRequest(item)) {
        map.set(item.id, item);
      }
    }

    // 3. Masukkan data dari cache lokal (prioritaskan data lokal jika lebih baru atau belum tersinkron)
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

    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    this.saveRequests(merged);
    return merged;
  }

  public getPermissions(filter?: {
    employeeId?: string;
    divisionId?: string;
    divisionName?: string;
    institutionId?: string;
    status?: PermissionStatus;
  }): PermissionRequest[] {
    let list = this.getStoredRequests();

    if (filter?.employeeId) {
      const targetId = filter.employeeId.trim().toLowerCase();
      const targetUuid = getDeterministicEmployeeUuid(targetId);
      const storedEmployees = getStoredEmployees();
      const matchedEmp = storedEmployees.find(
        (e) =>
          e.id.toLowerCase() === targetId ||
          (e.employee_code && e.employee_code.toLowerCase() === targetId) ||
          (e.full_name && e.full_name.toLowerCase() === targetId) ||
          getDeterministicEmployeeUuid(e.id) === targetId ||
          (targetUuid && getDeterministicEmployeeUuid(e.id) === targetUuid)
      );

      list = list.filter((r) => {
        const reqEmpId = (r.employee_id || '').toLowerCase();
        const reqCode = (r.employee_code || '').toLowerCase();
        const reqName = (r.employee_name || '').toLowerCase();

        if (reqEmpId === targetId) return true;
        if (targetUuid && reqEmpId === targetUuid.toLowerCase()) return true;
        if (matchedEmp) {
          if (reqEmpId === matchedEmp.id.toLowerCase()) return true;
          if (reqCode && matchedEmp.employee_code && reqCode === matchedEmp.employee_code.toLowerCase()) return true;
          if (reqName && matchedEmp.full_name && reqName === matchedEmp.full_name.toLowerCase()) return true;
          const empUuid = getDeterministicEmployeeUuid(matchedEmp.id);
          if (empUuid && reqEmpId === empUuid.toLowerCase()) return true;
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

    const current = this.getStoredRequests();
    current.unshift(newRequest);
    this.saveRequests(current);
    cloudSyncService.setCloudConfig('shared_permission_requests_v1', current.slice(0, 200)).catch(() => {});

    if (isSupabaseConfigured()) {
      try {
        const empUuid = await resolveLiveEmployeeUuid(payload.employee_id);
        const instUuid = isValidUuid(payload.institution_id)
          ? payload.institution_id
          : '11111111-1111-1111-1111-111111111111';

        const { data } = await supabase
          .from('permission_requests')
          .insert([
            {
              employee_id: empUuid || payload.employee_id,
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

        if (data?.id) {
          newRequest.id = data.id;
          this.saveRequests(current);
          cloudSyncService.setCloudConfig('shared_permission_requests_v1', current.slice(0, 200)).catch(() => {});
        }
      } catch (err) {
        console.warn('[permissionService] Supabase insert failed, preserved locally:', err);
      }
    }

    // Dispatch PWA Push & In-App notifications
    const targetApproverRole = isOffice ? 'kepala_divisi' : 'admin_hr';
    await notificationService.dispatchNotification({
      recipient_id: `role:${targetApproverRole}`,
      target_role: targetApproverRole,
      institution_id: newRequest.institution_id,
      target_scope: isOffice ? 'division' : 'institution',
      target_id: isOffice ? newRequest.division_id : undefined,
      event_type: 'permission.submitted',
      title: 'Permohonan Izin Baru',
      body: `${newRequest.employee_name} mengajukan izin (${newRequest.reason}).`,
      entity_id: newRequest.id,
      entity_type: 'permission_requests',
      action_url: '/permissions',
      channel: 'both',
      priority: 'high',
    }).catch(() => {});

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

    const isSuper = actorRoles.some((r) => r.role_code === 'super_admin');
    if (isSuper) return true;

    const isAdminHr = actorRoles.some((r) => r.role_code === 'admin_hr');
    const kepalaDivisiRole = actorRoles.find((r) => r.role_code === 'kepala_divisi');

    // Helper: is actor the Kepala Divisi for this request's division?
    let isKadivForRequest = false;
    if (kepalaDivisiRole) {
      if (kepalaDivisiRole.scope_type === 'division' && kepalaDivisiRole.scope_id) {
        isKadivForRequest = kepalaDivisiRole.scope_id === request.division_id;
      } else if (actorDivisionId && actorDivisionId === request.division_id) {
        isKadivForRequest = true;
      } else if (actorDivisionName && request.division_name) {
        const actorNorm = actorDivisionName.toLowerCase().replace(/divisi\s*/i, '').trim();
        const reqNorm = request.division_name.toLowerCase().replace(/divisi\s*/i, '').trim();
        if (actorNorm.includes(reqNorm) || reqNorm.includes(actorNorm)) {
          isKadivForRequest = true;
        }
      } else if (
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

    // 4. leave_campus: Butuh approval dari kepala divisi DAN admin HR!
    if (request.permission_type === 'leave_campus') {
      // Kadiv can approve if Kadiv hasn't approved yet
      if (isKadivForRequest && request.kadiv_status !== 'approved') {
        return true;
      }
      // HR can approve if HR hasn't approved yet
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
      if (request.permission_type === 'leave_campus') {
        throw new Error('Akses Ditolak: Izin meninggalkan komplek pesantren membutuhkan persetujuan dari Kepala Divisi dan Admin HR.');
      }
      throw new Error('Akses Ditolak: Anda tidak memiliki wewenang untuk menyetujui izin ini.');
    }

    const isSuper = actorRoles.some((r) => r.role_code === 'super_admin');
    const isAdminHr = actorRoles.some((r) => r.role_code === 'admin_hr');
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
      // leave_campus: Butuh approval dari kepala divisi DAN admin HR!
      if (isSuper) {
        // Super admin can fulfill both
        updated = {
          ...request,
          status: 'approved',
          kadiv_status: 'approved',
          kadiv_approver_id: payload.approver_id,
          kadiv_approver_name: payload.approver_name,
          kadiv_action_at: now,
          kadiv_notes: payload.notes?.trim() || 'Disetujui oleh Super Admin.',
          hr_status: 'approved',
          hr_approver_id: payload.approver_id,
          hr_approver_name: payload.approver_name,
          hr_action_at: now,
          hr_notes: payload.notes?.trim() || 'Disetujui oleh Super Admin.',
          approver_id: payload.approver_id,
          approver_name: payload.approver_name,
          approver_role: 'Super Admin',
          approver_notes: payload.notes?.trim() || 'Disetujui penuh oleh Super Admin.',
          action_at: now,
          updated_at: now,
        };
      } else if (isAdminHr && !actorRoles.some((r) => r.role_code === 'kepala_divisi')) {
        // Approved by Admin HR
        const kadivAlreadyApproved = request.kadiv_status === 'approved';
        const finalStatus: PermissionStatus = kadivAlreadyApproved ? 'approved' : 'pending_kadiv';

        updated = {
          ...request,
          status: finalStatus,
          hr_status: 'approved',
          hr_approver_id: payload.approver_id,
          hr_approver_name: payload.approver_name,
          hr_action_at: now,
          hr_notes: payload.notes?.trim() || 'Disetujui oleh Admin HR.',
          approver_id: payload.approver_id,
          approver_name: kadivAlreadyApproved
            ? `${request.kadiv_approver_name} & ${payload.approver_name}`
            : payload.approver_name,
          approver_role: kadivAlreadyApproved ? 'Kepala Divisi & Admin HR' : 'Admin HR',
          approver_notes: payload.notes?.trim() || (kadivAlreadyApproved ? 'Disetujui berjenjang oleh Kepala Divisi dan Admin HR.' : 'Disetujui oleh Admin HR.'),
          action_at: now,
          updated_at: now,
        };
      } else {
        // Approved by Kepala Divisi
        const hrAlreadyApproved = request.hr_status === 'approved';
        const finalStatus: PermissionStatus = hrAlreadyApproved ? 'approved' : 'pending_hr';

        updated = {
          ...request,
          status: finalStatus,
          kadiv_status: 'approved',
          kadiv_approver_id: payload.approver_id,
          kadiv_approver_name: payload.approver_name,
          kadiv_action_at: now,
          kadiv_notes: payload.notes?.trim() || 'Disetujui oleh Kepala Divisi.',
          approver_id: payload.approver_id,
          approver_name: hrAlreadyApproved
            ? `${payload.approver_name} & ${request.hr_approver_name}`
            : payload.approver_name,
          approver_role: hrAlreadyApproved ? 'Kepala Divisi & Admin HR' : 'Kepala Divisi',
          approver_notes: payload.notes?.trim() || (hrAlreadyApproved ? 'Disetujui berjenjang oleh Kepala Divisi dan Admin HR.' : 'Disetujui oleh Kepala Divisi.'),
          action_at: now,
          updated_at: now,
        };
      }
    }

    list[index] = updated;
    this.saveRequests(list);
    cloudSyncService.setCloudConfig('shared_permission_requests_v1', list.slice(0, 200)).catch(() => {});
    syncPermissionUpdateToCloud(updated);

    // Dispatch PWA Push & In-App notifications
    if (updated.status === 'approved') {
      await notificationService.dispatchNotification({
        recipient_id: updated.employee_id,
        employee_id: updated.employee_id,
        institution_id: updated.institution_id,
        event_type: 'permission.approved',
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
        institution_id: updated.institution_id,
        event_type: 'permission.approved',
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
      throw new Error('Akses Ditolak: Anda tidak memiliki wewenang untuk menolak izin ini.');
    }

    const isAdminHr = actorRoles.some((r) => r.role_code === 'admin_hr');
    const now = new Date().toISOString();

    const updated: PermissionRequest = {
      ...request,
      status: 'rejected',
      kadiv_status: request.permission_type === 'leave_office' || request.permission_type === 'leave_campus' ? 'rejected' : request.kadiv_status,
      hr_status: isAdminHr ? 'rejected' : request.hr_status,
      approver_id: payload.approver_id,
      approver_name: payload.approver_name,
      approver_role: payload.approver_role || (isAdminHr ? 'Admin HR' : 'Kepala Divisi'),
      approver_division_id: payload.approver_division_id || request.division_id,
      approver_notes: payload.notes?.trim() || 'Permohonan izin ditolak.',
      action_at: now,
      updated_at: now,
    };

    list[index] = updated;
    this.saveRequests(list);
    cloudSyncService.setCloudConfig('shared_permission_requests_v1', list.slice(0, 200)).catch(() => {});
    syncPermissionUpdateToCloud(updated);

    // Dispatch PWA Push & In-App notifications
    await notificationService.dispatchNotification({
      recipient_id: updated.employee_id,
      employee_id: updated.employee_id,
      institution_id: updated.institution_id,
      event_type: 'permission.rejected',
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
    cloudSyncService.setCloudConfig('shared_permission_requests_v1', list.slice(0, 200)).catch(() => {});
    syncPermissionUpdateToCloud(updated);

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
