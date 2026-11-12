import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv, getDeterministicEmployeeUuid, isValidUuid } from '../../utils/uuid';
import { localDocumentStorage } from '../documents/localDocumentStorage';
import { sanitizeFileName } from '../../utils/documentValidation';
import { unitLeaveQuotaService } from './unitLeaveQuotaService';
import { notificationService } from '../../services/notificationService';
import { getStoredEmployees } from '../employees/initialEmployees';
import { cloudSyncService } from '../../services/cloudSyncService';
import type {
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  LeaveRequestStatus,
  ApprovalInstance,
  ApproverDelegation,
  InAppNotification,
  CreateLeaveRequestPayload,
  ApprovalActionPayload,
  EmployeeLeaveOverride,
  SetEmployeeLeaveOverridePayload,
} from '../../types/leave';
import {
  calculateLeaveDuration,
  validateRetroactiveLeave,
  resolveApprovalChain,
} from '../../utils/leaveWorkflowEngine';

export const FALLBACK_LEAVE_TYPES: LeaveType[] = [
  { id: 'lt-1', code: 'cuti_tahunan', name: 'Cuti Tahunan', default_quota: 12, requires_attachment: false, min_notice_days: 3, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-sakit-pendek', code: 'cuti_sakit_jangka_pendek', name: 'Cuti Sakit Jangka Pendek', description: 'Izin sakit 1-2 hari tanpa kewajiban lampiran surat dokter', default_quota: 14, requires_attachment: false, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 3, is_paid: true, active: true },
  { id: 'lt-sakit-panjang', code: 'cuti_sakit_berkepanjangan', name: 'Cuti Sakit Berkepanjangan', description: 'Izin sakit berkepanjangan/rawat inap hingga 3 bulan di luar cuti tahunan wajib surat dokter (PDF / JPG)', default_quota: 90, requires_attachment: true, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 3, is_paid: true, active: true },
  { id: 'lt-menikah', code: 'cuti_menikah', name: 'Cuti Menikah (7 Hari)', description: 'Hak cuti pernikahan pegawai selama 7 hari di luar cuti tahunan', default_quota: 7, requires_attachment: false, min_notice_days: 14, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-menikahkan-anak', code: 'cuti_menikahkan_anak', name: 'Cuti Menikahkan Anak (2 Hari)', description: 'Hak cuti mendampingi pernikahan anak selama 2 hari di luar cuti tahunan', default_quota: 2, requires_attachment: false, min_notice_days: 7, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-haji', code: 'cuti_haji', name: 'Cuti Haji (45 Hari)', description: 'Cuti ibadah haji selama 45 hari di luar cuti tahunan wajib lampiran resmi', default_quota: 45, requires_attachment: true, min_notice_days: 30, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-umrah', code: 'cuti_umrah', name: 'Cuti Umrah (18 Hari)', description: 'Cuti ibadah umrah selama 18 hari di luar cuti tahunan wajib lampiran resmi', default_quota: 18, requires_attachment: true, min_notice_days: 14, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-5', code: 'cuti_melahirkan', name: 'Cuti Melahirkan', description: 'Cuti persalinan ustadzah/pegawai wanita selama 1 bulan (30 hari) di luar cuti tahunan', default_quota: 30, requires_attachment: true, min_notice_days: 14, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-istri-melahirkan', code: 'cuti_istri_melahirkan', name: 'Cuti Istri Melahirkan (2 Hari)', description: 'Hak cuti mendampingi istri melahirkan selama 2 hari di luar cuti tahunan', default_quota: 2, requires_attachment: false, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 2, is_paid: true, active: true },
  { id: 'lt-saudara-meninggal', code: 'cuti_saudara_meninggal', name: 'Cuti Saudara Kandung Meninggal (3 Hari)', description: 'Hak cuti duka cita atas wafatnya saudara kandung selama 3 hari di luar cuti tahunan', default_quota: 3, requires_attachment: false, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 3, is_paid: true, active: true },
  { id: 'lt-khitanan-anak', code: 'cuti_khitanan_anak', name: 'Cuti Khitanan Anak (2 Hari)', description: 'Hak cuti mendampingi prosesi khitanan anak selama 2 hari di luar cuti tahunan', default_quota: 2, requires_attachment: false, min_notice_days: 3, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
  { id: 'lt-3', code: 'izin_keperluan_mendesak', name: 'Izin Keperluan Mendesak', default_quota: 3, requires_attachment: false, min_notice_days: 0, allows_retroactive: true, max_retroactive_days: 2, is_paid: true, active: true },
  { id: 'lt-6', code: 'cuti_khusus_asrama', name: 'Cuti Pengganti Piket Asrama', default_quota: 6, requires_attachment: false, min_notice_days: 2, allows_retroactive: false, max_retroactive_days: 0, is_paid: true, active: true },
];

export function harmonizeLeaveTypes(types: LeaveType[]): LeaveType[] {
  const result: LeaveType[] = [];
  const existingCodes = new Set<string>();

  for (const t of types) {
    if (t.code === 'cuti_sakit_berkepanjangan') {
      existingCodes.add('cuti_sakit_berkepanjangan');
      result.push({
        ...t,
        name: 'Cuti Sakit Berkepanjangan',
        default_quota: 90,
        requires_attachment: true,
        description: t.description || 'Izin sakit berkepanjangan/rawat inap hingga 3 bulan di luar cuti tahunan wajib surat dokter (PDF / JPG)',
      });
    } else if (t.code === 'cuti_melahirkan') {
      existingCodes.add('cuti_melahirkan');
      result.push({
        ...t,
        name: 'Cuti Melahirkan',
        default_quota: 30,
        requires_attachment: true,
        description: t.description || 'Cuti persalinan ustadzah/pegawai wanita selama 1 bulan di luar cuti tahunan',
      });
    } else if (t.code === 'cuti_ibadah_umrah_haji') {
      // Split legacy combined umrah/haji into specific umrah (18d) & haji (45d) if not already present
      existingCodes.add('cuti_ibadah_umrah_haji');
      if (!types.some((x) => x.code === 'cuti_umrah')) {
        existingCodes.add('cuti_umrah');
        result.push({
          id: `${t.id}_umrah`,
          code: 'cuti_umrah',
          name: 'Cuti Umrah (18 Hari)',
          description: 'Cuti ibadah umrah selama 18 hari di luar cuti tahunan wajib lampiran resmi',
          default_quota: 18,
          requires_attachment: true,
          min_notice_days: 14,
          allows_retroactive: false,
          max_retroactive_days: 0,
          is_paid: true,
          active: true,
        });
      }
      if (!types.some((x) => x.code === 'cuti_haji')) {
        existingCodes.add('cuti_haji');
        result.push({
          id: `${t.id}_haji`,
          code: 'cuti_haji',
          name: 'Cuti Haji (45 Hari)',
          description: 'Cuti ibadah haji selama 45 hari di luar cuti tahunan wajib lampiran resmi',
          default_quota: 45,
          requires_attachment: true,
          min_notice_days: 30,
          allows_retroactive: false,
          max_retroactive_days: 0,
          is_paid: true,
          active: true,
        });
      }
    } else if (t.code === 'izin_sakit' || t.name.toLowerCase() === 'izin sakit') {
      if (!existingCodes.has('cuti_sakit_jangka_pendek')) {
        existingCodes.add('cuti_sakit_jangka_pendek');
        result.push({
          ...t,
          id: `${t.id}_short`,
          code: 'cuti_sakit_jangka_pendek',
          name: 'Cuti Sakit Jangka Pendek',
          description: 'Izin sakit 1-2 hari tanpa kewajiban lampiran surat dokter',
          default_quota: 14,
          requires_attachment: false,
        });
      }
      if (!existingCodes.has('cuti_sakit_berkepanjangan')) {
        existingCodes.add('cuti_sakit_berkepanjangan');
        result.push({
          ...t,
          id: `${t.id}_long`,
          code: 'cuti_sakit_berkepanjangan',
          name: 'Cuti Sakit Berkepanjangan',
          description: 'Izin sakit berkepanjangan/rawat inap hingga 3 bulan di luar cuti tahunan wajib surat dokter (PDF / JPG)',
          default_quota: 90,
          requires_attachment: true,
        });
      }
    } else {
      existingCodes.add(t.code);
      result.push(t);
    }
  }

  // Ensure all standard fallback leave types exist in result
  for (const fallback of FALLBACK_LEAVE_TYPES) {
    if (!existingCodes.has(fallback.code)) {
      existingCodes.add(fallback.code);
      result.push(fallback);
    }
  }

  return result;
}

const LEAVE_STORAGE_KEY = 'tibyan_leave_requests';

function getStoredLeaveRequests(): LeaveRequest[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LEAVE_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveStoredLeaveRequests(requests: LeaveRequest[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LEAVE_STORAGE_KEY, JSON.stringify(requests));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function enrichLeaveRequest(raw: Partial<LeaveRequest>): LeaveRequest {
  const allTypes = harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
  const foundType =
    allTypes.find(
      (t) =>
        t.id === raw.leave_type_id ||
        t.code === raw.leave_type?.code ||
        t.name.toLowerCase() === raw.leave_type?.name?.toLowerCase()
    ) ||
    raw.leave_type ||
    allTypes[0];

  const employees = getStoredEmployees();
  const empId = raw.employee_id || raw.employee?.id || '';
  const matchedEmp = employees.find(
    (e) =>
      e.id === empId ||
      e.employee_code?.toLowerCase() === empId.toLowerCase() ||
      (raw.employee?.employee_code && e.employee_code?.toLowerCase() === raw.employee.employee_code.toLowerCase()) ||
      (raw.employee?.full_name && e.full_name?.toLowerCase() === raw.employee.full_name.toLowerCase()) ||
      (e.id && empId && getDeterministicEmployeeUuid(e.id) === empId)
  );

  const duration = raw.duration_days || calculateLeaveDuration(raw.start_date || '', raw.end_date || '') || 1;

  let approvalInstance = raw.approval_instance;
  if (!approvalInstance) {
    const stepsDef = resolveApprovalChain({
      durationDays: duration,
      leaveTypeCode: foundType.code,
      requiresAttachment: foundType.requires_attachment,
      hasAttachment: !!raw.attachment_id || !!raw.attachment_url,
    });
    approvalInstance = {
      id: `appr-${raw.id || Date.now()}`,
      entity_type: 'leave_request',
      entity_id: raw.id || '',
      current_step: raw.status === 'approved' ? stepsDef.length : 1,
      total_steps: stepsDef.length,
      status: raw.status === 'approved' ? 'approved' : raw.status === 'rejected' ? 'rejected' : 'pending',
      steps: stepsDef.map((s) => ({
        id: `step-${s.step_number}-${raw.id || Date.now()}`,
        instance_id: `appr-${raw.id || Date.now()}`,
        step_number: s.step_number,
        step_label: s.step_label,
        approver_role: s.approver_role,
        status: raw.status === 'approved' ? 'approved' : raw.status === 'rejected' ? 'rejected' : 'pending',
      })),
    };
  }

  return {
    id: raw.id || `leave-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    employee_id: empId,
    institution_id: raw.institution_id || matchedEmp?.institution_id || '11111111-1111-1111-1111-111111111111',
    leave_type_id: foundType.id,
    start_date: raw.start_date || new Date().toISOString().split('T')[0],
    end_date: raw.end_date || new Date().toISOString().split('T')[0],
    duration_days: duration,
    reason: (raw.reason || '').trim(),
    status: raw.status || 'submitted',
    attachment_id: raw.attachment_id || null,
    attachment_url: raw.attachment_url || null,
    is_retroactive: !!raw.is_retroactive,
    cancelled_at: raw.cancelled_at || null,
    cancelled_reason: raw.cancelled_reason || null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || raw.created_at || new Date().toISOString(),
    employee: raw.employee || {
      id: matchedEmp?.id || empId,
      full_name: matchedEmp?.full_name || 'Pegawai Yayasan',
      employee_code: matchedEmp?.employee_code || '',
    },
    leave_type: foundType,
    approval_instance: approvalInstance,
  };
}

export function mergeLeaveRequests(primary: LeaveRequest[], secondary: LeaveRequest[]): LeaveRequest[] {
  const map = new Map<string, LeaveRequest>();
  for (const item of primary) {
    if (item && item.id) {
      map.set(item.id, item);
    }
  }
  for (const item of secondary) {
    if (item && item.id) {
      if (!map.has(item.id)) {
        map.set(item.id, item);
      } else {
        const existing = map.get(item.id)!;
        const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
        const incomingTime = new Date(item.updated_at || item.created_at || 0).getTime();
        if (incomingTime > existingTime) {
          map.set(item.id, item);
        }
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export const leaveService = {
  /**
   * Get all active leave types
   */
  async getLeaveTypes(): Promise<LeaveType[]> {
    if (!isSupabaseConfigured()) {
      return harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
    }

    try {
    const { data, error } = await supabase
        .from('leave_types')
        .select('*')
        .eq('active', true)
        .order('name');

      if (error) return harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
      const raw = (data as LeaveType[]) || [];
      return harmonizeLeaveTypes(raw.length > 0 ? raw : FALLBACK_LEAVE_TYPES);
    } catch {
      return harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
    }
  },

  /**
   * Upload leave attachment document (surat dokter / berkas bukti izin).
   * Validates strictly for PDF and JPG/JPEG format up to 5MB.
   */
  async uploadLeaveAttachment(
    file: File,
    employeeId: string,
    institutionId = '11111111-1111-1111-1111-111111111111'
  ): Promise<{ url: string; path: string; name: string }> {
    if (!file) {
      throw new Error('File lampiran tidak ditemukan.');
    }

    // 1. Strict format check: strictly PDF and JPG/JPEG
    const extMatch = file.name.match(/\.[^.]+$/);
    const ext = extMatch ? extMatch[0].toLowerCase() : '';
    const isPdf = ext === '.pdf' || file.type === 'application/pdf';
    const isJpg =
      ext === '.jpg' ||
      ext === '.jpeg' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/pjpeg';

    if (!isPdf && !isJpg) {
      throw new Error('Format file tidak didukung. Harap unggah berkas bertipe PDF atau JPG/JPEG.');
    }

    // 2. Strict size check: max 5 MB
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      throw new Error(`Ukuran file melebihi batas 5 MB (ukuran file Anda: ${sizeMb} MB).`);
    }

    const cleanName = sanitizeFileName(file.name);
    const storagePath = `leave-attachments/${institutionId}/${employeeId}/${Date.now()}_${cleanName}`;

    // 3. Attempt Supabase Storage upload when configured
    if (isSupabaseConfigured()) {
      try {
        const { error: uploadError } = await supabase.storage
          .from('employee-documents')
          .upload(storagePath, file, {
            contentType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
            upsert: true,
          });

        if (!uploadError) {
          const { data: publicData } = supabase.storage
            .from('employee-documents')
            .getPublicUrl(storagePath);

          return {
            url: publicData.publicUrl,
            path: storagePath,
            name: cleanName,
          };
        }
      } catch (err) {
        console.warn('Supabase storage upload failed, falling back to local storage:', err);
      }
    }

    // 4. Offline / Local fallback: store in IndexedDB and generate preview URL
    try {
      await localDocumentStorage.saveFile(storagePath, file);
    } catch {
      // ignore
    }

    const localUrl =
      typeof window !== 'undefined' && window.URL && typeof window.URL.createObjectURL === 'function'
        ? window.URL.createObjectURL(file)
        : `/documents/local/${encodeURIComponent(cleanName)}`;

    return {
      url: localUrl,
      path: storagePath,
      name: cleanName,
    };
  },

  /**
   * Get leave balances for an employee in a given year
   */
  async getLeaveBalances(
    employeeId: string,
    year = new Date().getFullYear()
  ): Promise<LeaveBalance[]> {
    const override = unitLeaveQuotaService.getEmployeeLeaveOverride(employeeId, year);

    const fallbackBalances: LeaveBalance[] = [
      {
        id: `bal-${employeeId}-1`,
        employee_id: employeeId,
        leave_type_id: 'lt-1',
        year,
        entitlement: override ? override.annual_leave_quota : 12,
        used: override?.used_leave_adjustment !== undefined ? override.used_leave_adjustment : 0,
        pending: 0,
        remaining: override
          ? Math.max(0, override.annual_leave_quota - (override.used_leave_adjustment || 0))
          : 12,
        leave_type: FALLBACK_LEAVE_TYPES[0],
      },
      {
        id: `bal-${employeeId}-2-short`,
        employee_id: employeeId,
        leave_type_id: 'lt-sakit-pendek',
        year,
        entitlement: 14,
        used: 0,
        pending: 0,
        remaining: 14,
        leave_type: FALLBACK_LEAVE_TYPES[1],
      },
      {
        id: `bal-${employeeId}-2-long`,
        employee_id: employeeId,
        leave_type_id: 'lt-sakit-panjang',
        year,
        entitlement: 14,
        used: 0,
        pending: 0,
        remaining: 14,
        leave_type: FALLBACK_LEAVE_TYPES[2],
      },
      {
        id: `bal-${employeeId}-3`,
        employee_id: employeeId,
        leave_type_id: 'lt-3',
        year,
        entitlement: 3,
        used: 0,
        pending: 0,
        remaining: 3,
        leave_type: FALLBACK_LEAVE_TYPES[3],
      },
    ];

    if (!isSupabaseConfigured()) {
      return fallbackBalances;
    }

    try {
      const targetUuid = await resolveLiveEmployeeUuid(employeeId);
      if (!targetUuid && !isTestEnv()) {
        return fallbackBalances;
      }
      const effectiveId = targetUuid || employeeId;

    const { data, error } = await supabase
        .from('leave_balances')
        .select(`
          *,
          leave_types (*)
        `)
        .eq('employee_id', effectiveId)
        .eq('year', year);

      if (error) return fallbackBalances;

      const rows = (data as unknown as Array<LeaveBalance & { leave_types?: LeaveType }>) || [];
      if (rows.length === 0) {
        return fallbackBalances;
      }

      return rows.map((r) => {
        let ent = r.entitlement;
        let used = r.used;
        if (override && (r.leave_types?.code === 'cuti_tahunan' || r.leave_type_id === 'lt-1')) {
          ent = override.annual_leave_quota;
          if (override.used_leave_adjustment !== undefined) {
            used = override.used_leave_adjustment;
          }
        }
        return {
          ...r,
          entitlement: ent,
          used,
          leave_type: r.leave_types,
          remaining: Math.max(0, ent - used - (r.pending || 0)),
        };
      });
    } catch {
      return fallbackBalances;
    }
  },

  /**
   * Override kuota dan jatah cuti seorang pegawai (Khusus Admin HR & Super Admin)
   */
  async overrideEmployeeLeave(
    payload: SetEmployeeLeaveOverridePayload,
    actorProfile?: { id: string; full_name: string; role?: string }
  ): Promise<EmployeeLeaveOverride> {
    const updatedBy = actorProfile?.full_name || payload.updated_by || 'Admin HR';
    const override = unitLeaveQuotaService.setEmployeeLeaveOverride({
      ...payload,
      updated_by: updatedBy,
      updated_by_profile_id: actorProfile?.id || payload.updated_by_profile_id,
    });

    // Supabase Live sync when available
    if (isSupabaseConfigured()) {
      try {
        const targetUuid = await resolveLiveEmployeeUuid(payload.employee_id);
        const year = Number(payload.year) || new Date().getFullYear();

        await supabase.from('employee_leave_quota_overrides').upsert({
          employee_id: targetUuid || payload.employee_id,
          institution_id: payload.institution_id || null,
          year,
          annual_leave_quota: override.annual_leave_quota,
          used_leave_adjustment: override.used_leave_adjustment || 0,
          notes: override.reason,
          created_by: actorProfile?.id || null,
          created_by_name: updatedBy,
          updated_at: new Date().toISOString(),
        });

        const { data: ltData } = await supabase
          .from('leave_types')
          .select('id')
          .eq('code', 'cuti_tahunan')
          .maybeSingle();

        if (ltData?.id) {
          await supabase.from('leave_balances').upsert({
            employee_id: targetUuid || payload.employee_id,
            leave_type_id: ltData.id,
            year,
            entitlement: override.annual_leave_quota,
            ...(override.used_leave_adjustment !== undefined ? { used: override.used_leave_adjustment } : {}),
            updated_at: new Date().toISOString(),
          });
        }
      } catch (err) {
        console.warn('[leaveService] Supabase override sync fallback:', err);
      }
    }

    // Audit trail logging
    try {
      const { auditService } = await import('../audit/auditService');
      await auditService.logAudit({
        actor_id: actorProfile?.id || 'admin-hr-profile',
        action: 'LEAVE_QUOTA_OVERRIDDEN',
        entity_type: 'leave_balances',
        entity_id: payload.employee_id,
        reason: override.reason,
        after_json: {
          employee_id: payload.employee_id,
          employee_name: payload.employee_name,
          new_quota: override.annual_leave_quota,
          standard_quota: override.standard_unit_quota,
          used_leave_adjustment: override.used_leave_adjustment ?? 0,
          remaining_quota: Math.max(
            0,
            override.annual_leave_quota - (override.used_leave_adjustment || 0)
          ),
          reason: override.reason,
          year: override.year,
        },
      });
    } catch {
      // Non-blocking
    }

    return override;
  },

  /**
   * Menghapus override cuti pegawai dan mengembalikannya ke kuota standar unit
   */
  async deleteEmployeeLeaveOverride(
    employeeId: string,
    year = new Date().getFullYear(),
    actorProfile?: { id: string; full_name: string }
  ): Promise<boolean> {
    const success = unitLeaveQuotaService.removeEmployeeLeaveOverride(employeeId, year);

    if (isSupabaseConfigured()) {
      try {
        const targetUuid = await resolveLiveEmployeeUuid(employeeId);
        await supabase
          .from('employee_leave_quota_overrides')
          .delete()
          .eq('employee_id', targetUuid || employeeId)
          .eq('year', year);
      } catch {
        // Fallback
      }
    }

    try {
      const { auditService } = await import('../audit/auditService');
      await auditService.logAudit({
        actor_id: actorProfile?.id || 'admin-hr-profile',
        action: 'LEAVE_QUOTA_OVERRIDE_RESET',
        entity_type: 'leave_balances',
        entity_id: employeeId,
        reason: 'Reset kuota cuti pegawai ke standar unit',
        after_json: { employee_id: employeeId, year },
      });
    } catch {
      // Non-blocking
    }

    return success;
  },

  /**
   * Get leave requests with joined employee, leave type, and approval instance
   * Resilient hybrid query merging Supabase Live, CloudSync, and Local Storage.
   */
  async getLeaveRequests(filter: {
    employeeId?: string;
    institutionId?: string;
    status?: LeaveRequestStatus;
  } = {}): Promise<LeaveRequest[]> {
    // 1. Fetch from Local Storage and Cloud Config
    const localStored = getStoredLeaveRequests();
    let cloudStored: LeaveRequest[];
    try {
      cloudStored = await cloudSyncService.getCloudConfig<LeaveRequest[]>('shared_leave_requests_v1', []);
    } catch {
      cloudStored = [];
    }

    let combined = mergeLeaveRequests(localStored, Array.isArray(cloudStored) ? cloudStored : []);

    // 2. Fetch from Supabase Live if configured (Without PGRST200 join bug)
    if (isSupabaseConfigured() && supabase) {
      try {
        let query = supabase
          .from('leave_requests')
          .select(`
            *,
            employees (
              id,
              full_name,
              employee_code
            ),
            leave_types (*)
          `)
          .order('created_at', { ascending: false });

        if (filter.employeeId) {
          const targetUuid = await resolveLiveEmployeeUuid(filter.employeeId);
          if (targetUuid) {
            query = query.eq('employee_id', targetUuid);
          }
        }
        if (filter.institutionId && filter.institutionId !== 'all') {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }

        const { data: dbRows, error: dbErr } = await query;
        if (!dbErr && Array.isArray(dbRows) && dbRows.length > 0) {
          const leaveIds = dbRows.map((r) => r.id);
          const instanceMap = new Map<string, ApprovalInstance>();

          try {
            const { data: instData } = await supabase
              .from('approval_instances')
              .select(`
                *,
                approval_instance_steps (
                  id,
                  step_number,
                  step_label,
                  approver_role,
                  assigned_profile_id,
                  effective_approver_id,
                  status,
                  action_date,
                  notes
                )
              `)
              .eq('entity_type', 'leave_request')
              .in('entity_id', leaveIds);

            if (Array.isArray(instData)) {
              for (const inst of instData) {
                instanceMap.set(inst.entity_id, {
                  ...inst,
                  steps: inst.approval_instance_steps || [],
                });
              }
            }
          } catch {
            // ignore instance lookup error
          }

          const remoteMapped: LeaveRequest[] = dbRows.map((row) => {
            let leaveType = row.leave_types || undefined;
            if (leaveType && (leaveType.code === 'izin_sakit' || leaveType.name.toLowerCase().includes('izin sakit'))) {
              if (row.reason?.includes('[Cuti Sakit Jangka Pendek]')) {
                leaveType = {
                  ...leaveType,
                  name: 'Cuti Sakit Jangka Pendek',
                  code: 'cuti_sakit_jangka_pendek',
                  requires_attachment: false,
                };
              } else if (row.reason?.includes('[Cuti Sakit Berkepanjangan]') || row.attachment_url) {
                leaveType = {
                  ...leaveType,
                  name: 'Cuti Sakit Berkepanjangan',
                  code: 'cuti_sakit_berkepanjangan',
                  requires_attachment: true,
                };
              }
            }
            return {
              ...row,
              employee: row.employees || undefined,
              leave_type: leaveType,
              approval_instance: instanceMap.get(row.id),
            };
          });

          combined = mergeLeaveRequests(remoteMapped, combined);
        }
      } catch {
        // Fallback to combined local + cloud
      }
    }

    // 3. Enrich all records with proper metadata, employee info, and approval steps
    const enrichedList = combined.map(enrichLeaveRequest);

    // Save back to local storage and sync to cloud config
    saveStoredLeaveRequests(enrichedList);

    // 4. Multi-identity filtering
    let result = enrichedList;

    if (filter.employeeId) {
      const targetEmpId = filter.employeeId.trim();
      const targetDetUuid = getDeterministicEmployeeUuid(targetEmpId);
      const employees = getStoredEmployees();
      const targetEmp = employees.find(
        (e) =>
          e.id === targetEmpId ||
          e.employee_code?.toLowerCase() === targetEmpId.toLowerCase() ||
          (targetDetUuid && getDeterministicEmployeeUuid(e.id) === targetDetUuid)
      );

      result = result.filter((r) => {
        const rowEmpId = r.employee_id || r.employee?.id || '';
        const rowDetUuid = getDeterministicEmployeeUuid(rowEmpId);

        if (rowEmpId === targetEmpId) return true;
        if (targetDetUuid && rowDetUuid && targetDetUuid === rowDetUuid) return true;
        if (targetEmp?.employee_code && r.employee?.employee_code?.toLowerCase() === targetEmp.employee_code.toLowerCase()) return true;
        if (targetEmp?.full_name && r.employee?.full_name?.toLowerCase() === targetEmp.full_name.toLowerCase()) return true;
        return false;
      });
    }

    if (filter.institutionId && filter.institutionId !== 'all') {
      result = result.filter((r) => r.institution_id === filter.institutionId);
    }

    if (filter.status) {
      result = result.filter((r) => r.status === filter.status);
    }

    return result;
  },

  /**
   * Get single leave request with full steps
   */
  async getLeaveRequestById(id: string): Promise<LeaveRequest> {
    const list = await this.getLeaveRequests();
    const found = list.find((r) => r.id === id);
    if (found) return found;

    const stored = getStoredLeaveRequests();
    const localFound = stored.find((r) => r.id === id);
    if (localFound) return enrichLeaveRequest(localFound);

    return enrichLeaveRequest({
      id,
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      leave_type_id: 'lt-1',
      start_date: '2026-10-01',
      end_date: '2026-10-03',
      duration_days: 3,
      reason: 'Keperluan Keluarga',
      status: 'submitted',
    });
  },

  /**
   * Submit a new leave request with validation and dynamic approval chain
   * Persists immediately to local storage, CloudSync, and Supabase Live.
   */
  async createLeaveRequest(
    payload: CreateLeaveRequestPayload,
    _actorProfileId?: string
  ): Promise<LeaveRequest> {
    // 1. Calculate duration
    const duration = calculateLeaveDuration(payload.start_date, payload.end_date);
    if (duration <= 0) {
      throw new Error('Tanggal berakhir cuti tidak boleh lebih awal dari tanggal mulai.');
    }

    const isShortSickness =
      payload.leave_type_id.includes('short') ||
      payload.leave_type_id === 'lt-sakit-pendek';
    const isLongSickness =
      payload.leave_type_id.includes('long') ||
      payload.leave_type_id === 'lt-sakit-panjang';

    const allTypes = harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
    const leaveType =
      allTypes.find(
        (t) =>
          t.id === payload.leave_type_id ||
          (isShortSickness && t.code === 'cuti_sakit_jangka_pendek') ||
          (isLongSickness && t.code === 'cuti_sakit_berkepanjangan') ||
          t.code === payload.leave_type_id
      ) || allTypes[0];

    // 2. Validate attachment requirement
    if (leaveType.requires_attachment && !payload.attachment_id && !payload.attachment_url) {
      throw new Error(
        `Jenis cuti ${leaveType.name} mewajibkan lampiran bukti dokumen berformat PDF atau JPG (surat dokter / keterangan).`
      );
    }

    // 3. Validate retroactive request
    const retroVal = validateRetroactiveLeave(
      payload.start_date,
      leaveType.allows_retroactive,
      leaveType.max_retroactive_days
    );
    if (!retroVal.valid) {
      throw new Error(retroVal.error || 'Pengajuan tanggal lampau tidak valid.');
    }

    let enrichedReason = payload.reason.trim();
    if (isShortSickness && !enrichedReason.includes('[Cuti Sakit Jangka Pendek]')) {
      enrichedReason = `[Cuti Sakit Jangka Pendek] ${enrichedReason}`;
    } else if (isLongSickness && !enrichedReason.includes('[Cuti Sakit Berkepanjangan]')) {
      enrichedReason = `[Cuti Sakit Berkepanjangan] ${enrichedReason}`;
    }

    // 4. Resolve approval chain
    const stepsDef = resolveApprovalChain({
      durationDays: duration,
      leaveTypeCode: leaveType.code,
      requiresAttachment: leaveType.requires_attachment,
      hasAttachment: !!payload.attachment_id || !!payload.attachment_url,
    });

    const now = new Date().toISOString();
    const tempId = `leave-loc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // 5. Build enriched leave request
    const newReq = enrichLeaveRequest({
      id: tempId,
      employee_id: payload.employee_id,
      institution_id: payload.institution_id || '11111111-1111-1111-1111-111111111111',
      leave_type_id: leaveType.id,
      start_date: payload.start_date,
      end_date: payload.end_date,
      duration_days: duration,
      reason: enrichedReason,
      attachment_id: payload.attachment_id || null,
      attachment_url: payload.attachment_url || null,
      is_retroactive: retroVal.isRetroactive,
      status: 'submitted',
      created_at: now,
      updated_at: now,
      leave_type: leaveType,
      approval_instance: {
        id: `appr-${tempId}`,
        entity_type: 'leave_request',
        entity_id: tempId,
        current_step: 1,
        total_steps: stepsDef.length,
        status: 'pending',
        steps: stepsDef.map((s) => ({
          id: `step-${s.step_number}-${Date.now()}`,
          instance_id: `appr-${tempId}`,
          step_number: s.step_number,
          step_label: s.step_label,
          approver_role: s.approver_role,
          status: 'pending',
        })),
      },
    });

    // 6. Persist IMMEDIATELY to Local Storage and Cloud Config (Resilient Hybrid)
    const currentStored = getStoredLeaveRequests();
    const updatedStored = [newReq, ...currentStored.filter((r) => r.id !== newReq.id)];
    saveStoredLeaveRequests(updatedStored);
    cloudSyncService.setCloudConfig('shared_leave_requests_v1', updatedStored.slice(0, 200)).catch(() => {});

    // 7. Attempt Live Supabase Synchronization if configured
    if (isSupabaseConfigured() && supabase) {
      try {
        let dbLeaveTypeId = payload.leave_type_id;
        if (!isValidUuid(dbLeaveTypeId)) {
          const { data: matchedLt } = await supabase
            .from('leave_types')
            .select('id')
            .eq('code', leaveType.code)
            .maybeSingle();
          if (matchedLt?.id) {
            dbLeaveTypeId = matchedLt.id;
          } else {
            dbLeaveTypeId = '50000000-0000-0000-0000-000000000001';
          }
        }

        const targetUuid = await resolveLiveEmployeeUuid(payload.employee_id);
        const effectiveEmpUuid = targetUuid || payload.employee_id;
        const effectiveInstUuid = isValidUuid(payload.institution_id)
          ? payload.institution_id
          : '11111111-1111-1111-1111-111111111111';

        const { data: insertedDb, error: insertErr } = await supabase
          .from('leave_requests')
          .insert([
            {
              employee_id: effectiveEmpUuid,
              institution_id: effectiveInstUuid,
              leave_type_id: dbLeaveTypeId,
              start_date: payload.start_date,
              end_date: payload.end_date,
              duration_days: duration,
              reason: enrichedReason,
              attachment_id: isValidUuid(payload.attachment_id) ? payload.attachment_id : null,
              attachment_url: payload.attachment_url || null,
              is_retroactive: retroVal.isRetroactive,
              status: 'submitted',
            },
          ])
          .select()
          .maybeSingle();

        if (!insertErr && insertedDb?.id) {
          const remoteId = insertedDb.id;
          newReq.id = remoteId;

          // Insert approval instance
          const { data: instData } = await supabase
            .from('approval_instances')
            .insert([
              {
                entity_type: 'leave_request',
                entity_id: remoteId,
                current_step: 1,
                total_steps: stepsDef.length,
                status: 'pending',
                institution_id: effectiveInstUuid,
              },
            ])
            .select()
            .maybeSingle();

          if (instData?.id) {
            const stepsToInsert = stepsDef.map((s) => ({
              instance_id: instData.id,
              step_number: s.step_number,
              step_label: s.step_label,
              approver_role: s.approver_role,
              status: 'pending',
            }));
            await supabase.from('approval_instance_steps').insert(stepsToInsert);
          }

          // Update local list with the newly confirmed remote ID
          const latestStored = getStoredLeaveRequests();
          const syncedList = [newReq, ...latestStored.filter((r) => r.id !== tempId && r.id !== remoteId)];
          saveStoredLeaveRequests(syncedList);
          cloudSyncService.setCloudConfig('shared_leave_requests_v1', syncedList.slice(0, 200)).catch(() => {});
        }
      } catch (err) {
        console.warn('[leaveService] Supabase live insert failed, preserved locally:', err);
      }
    }

    // 8. Dispatch PWA Push & In-App notifications (Approver & Applicant)
    const firstStepRole = stepsDef[0]?.approver_role || 'kepala_unit';

    notificationService.dispatchNotification({
      recipient_id: `role:${firstStepRole}`,
      target_role: firstStepRole,
      institution_id: payload.institution_id,
      event_type: 'leave.submitted',
      title: 'Pengajuan Cuti Baru',
      body: `Pengajuan ${leaveType.name} selama ${duration} hari diajukan untuk ditinjau.`,
      entity_id: newReq.id,
      entity_type: 'leave_requests',
      action_url: '/leave',
      channel: 'both',
      priority: 'high',
    }).catch(() => {});

    notificationService.dispatchNotification({
      recipient_id: payload.employee_id,
      employee_id: payload.employee_id,
      institution_id: payload.institution_id,
      event_type: 'leave.submitted',
      title: 'Permohonan Cuti Terkirim',
      body: `Pengajuan ${leaveType.name} Anda selama ${duration} hari berhasil dikirim dan menunggu persetujuan.`,
      entity_id: newReq.id,
      entity_type: 'leave_requests',
      action_url: '/leave',
      channel: 'both',
      priority: 'normal',
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
    }

    return newReq;
  },

  /**
   * Process approval step (Approve or Reject with mandatory reason)
   */
  async processApprovalStep(payload: ApprovalActionPayload): Promise<LeaveRequest> {
    const request = await this.getLeaveRequestById(payload.request_id);

    // Offline / Mock fallback
    if (!isSupabaseConfigured()) {
      const stored = getStoredLeaveRequests();
      const idx = stored.findIndex((r) => r.id === request.id);
      const isReject = payload.action === 'reject';
      const updatedStatus: LeaveRequestStatus = isReject ? 'rejected' : 'approved';
      const updatedReq: LeaveRequest = {
        ...request,
        status: updatedStatus,
        updated_at: new Date().toISOString(),
      };
      if (idx !== -1) {
        stored[idx] = updatedReq;
        saveStoredLeaveRequests(stored);
      }

      if (isReject) {
        await notificationService.dispatchNotification({
          recipient_id: request.employee_id,
          employee_id: request.employee_id,
          institution_id: request.institution_id,
          event_type: 'leave.rejected',
          title: 'Pengajuan Cuti Ditolak',
          body: `Pengajuan cuti Anda tidak disetujui: ${payload.notes?.trim() || 'Alasan penolakan diberikan'}`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'high',
        }).catch(() => {});
      } else {
        await notificationService.dispatchNotification({
          recipient_id: request.employee_id,
          employee_id: request.employee_id,
          institution_id: request.institution_id,
          event_type: 'leave.approved',
          title: 'Pengajuan Cuti Disetujui',
          body: `Pengajuan cuti Anda selama ${request.duration_days} hari telah disetujui penuh.`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'high',
        }).catch(() => {});
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      }

      return updatedReq;
    }

    if (!request.approval_instance) {
      throw new Error('Alur persetujuan tidak ditemukan untuk pengajuan ini.');
    }

    const instance = request.approval_instance;
    const currentStepNum = instance.current_step;
    const currentStep = instance.steps?.find((s) => s.step_number === currentStepNum);

    if (!currentStep || currentStep.status !== 'pending') {
      throw new Error('Tahap persetujuan saat ini tidak aktif atau sudah diproses.');
    }

    // 1. REJECT FLOW
    if (payload.action === 'reject') {
      if (!payload.notes || payload.notes.trim() === '') {
        throw new Error('Alasan penolakan pengajuan cuti wajib diisi.');
      }

      // Update step status
      await supabase
        .from('approval_instance_steps')
        .update({
          status: 'rejected',
          action_date: new Date().toISOString(),
          notes: payload.notes.trim(),
          effective_approver_id: payload.actor_profile_id,
        })
        .eq('id', currentStep.id);

      // Update instance status
      await supabase
        .from('approval_instances')
        .update({
          status: 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      // Update request status
      const { data: updatedReq, error: reqErr } = await supabase
        .from('leave_requests')
        .update({
          status: 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      if (reqErr) throw reqErr;

      // Update local storage and cloudSync
      const localList = getStoredLeaveRequests();
      const idx = localList.findIndex((r) => r.id === request.id);
      if (idx !== -1) {
        localList[idx] = {
          ...localList[idx],
          status: 'rejected',
          updated_at: new Date().toISOString(),
        };
        saveStoredLeaveRequests(localList);
        cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
      }

      // Release pending balance
      const currentYear = new Date(request.start_date).getFullYear();
      const { data: bal } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('employee_id', request.employee_id)
        .eq('leave_type_id', request.leave_type_id)
        .eq('year', currentYear)
        .maybeSingle();

      if (bal) {
        await supabase
          .from('leave_balances')
          .update({
            pending: Math.max(0, bal.pending - request.duration_days),
            updated_at: new Date().toISOString(),
          })
          .eq('id', bal.id);
      }

      notificationService.dispatchNotification({
        recipient_id: request.employee_id,
        employee_id: request.employee_id,
        institution_id: request.institution_id,
        event_type: 'leave.rejected',
        title: 'Pengajuan Cuti Ditolak',
        body: `Pengajuan cuti Anda tidak disetujui: ${payload.notes.trim()}`,
        entity_id: request.id,
        entity_type: 'leave_requests',
        action_url: '/leave',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      }

      return updatedReq as LeaveRequest;
    }

    // 2. APPROVE FLOW
    // Mark current step as approved
    await supabase
      .from('approval_instance_steps')
      .update({
        status: 'approved',
        action_date: new Date().toISOString(),
        notes: payload.notes?.trim() || null,
        effective_approver_id: payload.actor_profile_id,
      })
      .eq('id', currentStep.id);

    const isFinalStep = currentStepNum >= instance.total_steps;

    if (isFinalStep) {
      // Final approval
      await supabase
        .from('approval_instances')
        .update({
          status: 'approved',
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      const { data: updatedReq, error: reqErr } = await supabase
        .from('leave_requests')
        .update({
          status: 'approved',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      if (reqErr) throw reqErr;

      // Update local storage and cloudSync
      const localList = getStoredLeaveRequests();
      const idx = localList.findIndex((r) => r.id === request.id);
      if (idx !== -1) {
        localList[idx] = {
          ...localList[idx],
          status: 'approved',
          updated_at: new Date().toISOString(),
        };
        saveStoredLeaveRequests(localList);
        cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
      }

      // Transfer from pending to used
      const currentYear = new Date(request.start_date).getFullYear();
      const { data: bal } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('employee_id', request.employee_id)
        .eq('leave_type_id', request.leave_type_id)
        .eq('year', currentYear)
        .maybeSingle();

      if (bal) {
        await supabase
          .from('leave_balances')
          .update({
            pending: Math.max(0, bal.pending - request.duration_days),
            used: bal.used + request.duration_days,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bal.id);
      }

      notificationService.dispatchNotification({
        recipient_id: request.employee_id,
        employee_id: request.employee_id,
        institution_id: request.institution_id,
        event_type: 'leave.approved',
        title: 'Pengajuan Cuti Disetujui',
        body: `Pengajuan cuti Anda selama ${request.duration_days} hari telah disetujui penuh.`,
        entity_id: request.id,
        entity_type: 'leave_requests',
        action_url: '/leave',
        channel: 'both',
        priority: 'high',
      }).catch(() => {});

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      }

      return updatedReq as LeaveRequest;
    } else {
      // Advance to next step
      await supabase
        .from('approval_instances')
        .update({
          current_step: currentStepNum + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', instance.id);

      const { data: updatedReq } = await supabase
        .from('leave_requests')
        .update({
          status: 'in_review',
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)
        .select()
        .single();

      const localList = getStoredLeaveRequests();
      const idx = localList.findIndex((r) => r.id === request.id);
      if (idx !== -1) {
        localList[idx] = {
          ...localList[idx],
          status: 'in_review',
          updated_at: new Date().toISOString(),
        };
        saveStoredLeaveRequests(localList);
        cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
      }

      notificationService.dispatchNotification({
        recipient_id: request.employee_id,
        employee_id: request.employee_id,
        institution_id: request.institution_id,
        event_type: 'leave.approved',
        title: `Cuti Disetujui Tahap ${currentStepNum}`,
        body: `Pengajuan cuti Anda telah disetujui pada tahap ini dan dilanjutkan ke tahap berikutnya.`,
        entity_id: request.id,
        entity_type: 'leave_requests',
        action_url: '/leave',
        channel: 'both',
        priority: 'normal',
      }).catch(() => {});

      const nextStep = instance.steps?.find((s) => s.step_number === currentStepNum + 1);
      if (nextStep) {
        const localList = getStoredLeaveRequests();
      const idx = localList.findIndex((r) => r.id === request.id);
      if (idx !== -1) {
        localList[idx] = {
          ...localList[idx],
          status: 'in_review',
          updated_at: new Date().toISOString(),
        };
        saveStoredLeaveRequests(localList);
        cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
      }

      notificationService.dispatchNotification({
          recipient_id: `role:${nextStep.approver_role}`,
          target_role: nextStep.approver_role,
          institution_id: request.institution_id,
          event_type: 'leave.submitted',
          title: 'Antrean Persetujuan Cuti',
          body: `Pengajuan cuti memerlukan persetujuan Anda (${nextStep.step_label}).`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'high',
        }).catch(() => {});
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      }

      return updatedReq as LeaveRequest;
    }
  },

  /**
   * Cancel leave request before it is finalized
   */
  async cancelLeaveRequest(
    requestId: string,
    reason?: string
  ): Promise<LeaveRequest> {
    const request = await this.getLeaveRequestById(requestId);
    if (!['submitted', 'in_review'].includes(request.status)) {
      throw new Error('Hanya pengajuan cuti yang masih dalam proses yang dapat dibatalkan.');
    }

    // Update local storage and cloudSync
    const localList = getStoredLeaveRequests();
    const idx = localList.findIndex((r) => r.id === requestId);
    if (idx !== -1) {
      localList[idx] = {
        ...localList[idx],
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_reason: reason?.trim() || 'Dibatalkan oleh pemohon',
        updated_at: new Date().toISOString(),
      };
      saveStoredLeaveRequests(localList);
      cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
    }

    if (!isSupabaseConfigured() || !supabase) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
      }
      return localList[idx] || request;
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_reason: reason?.trim() || 'Dibatalkan oleh pemohon',
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .select()
      .single();

    if (error) throw error;

    // Release pending balance
    const currentYear = new Date(request.start_date).getFullYear();
    const { data: bal } = await supabase
      .from('leave_balances')
      .select('*')
      .eq('employee_id', request.employee_id)
      .eq('leave_type_id', request.leave_type_id)
      .eq('year', currentYear)
      .maybeSingle();

    if (bal) {
      await supabase
        .from('leave_balances')
        .update({
          pending: Math.max(0, bal.pending - request.duration_days),
          updated_at: new Date().toISOString(),
        })
        .eq('id', bal.id);
    }

    return data as LeaveRequest;
  },

  /**
   * Get approver delegations
   */
  async getDelegations(filter: {
    institutionId?: string;
    profileId?: string;
  } = {}): Promise<ApproverDelegation[]> {
    if (!isSupabaseConfigured()) {
      return [];
    }

    let query = supabase
      .from('approver_delegations')
      .select(`
        *,
        delegator:delegator_id (id, full_name),
        delegate:delegate_id (id, full_name)
      `)
      .order('created_at', { ascending: false });

    if (filter.institutionId) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.profileId) {
      query = query.or(`delegator_id.eq.${filter.profileId},delegate_id.eq.${filter.profileId}`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data as ApproverDelegation[]) || [];
  },

  /**
   * Create an approver delegation
   */
  async createDelegation(payload: {
    delegator_id: string;
    delegate_id: string;
    institution_id: string;
    start_date: string;
    end_date: string;
    reason: string;
  }): Promise<ApproverDelegation> {
    if (payload.start_date > payload.end_date) {
      throw new Error('Tanggal berakhir delegasi tidak boleh lebih awal dari tanggal mulai.');
    }
    if (payload.delegator_id === payload.delegate_id) {
      throw new Error('Penerima delegasi harus orang yang berbeda.');
    }

    const { data, error } = await supabase
      .from('approver_delegations')
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    return data as ApproverDelegation;
  },

  /**
   * Get in-app notifications
   */
  async getNotifications(profileId: string): Promise<InAppNotification[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', profileId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;
    return (data as InAppNotification[]) || [];
  },

  /**
   * Mark notification as read
   */
  async markNotificationRead(id: string): Promise<void> {
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
  },
};
