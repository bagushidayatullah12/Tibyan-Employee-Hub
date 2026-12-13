import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../../lib/supabase';
import { resolveLiveEmployeeUuid, isTestEnv, getDeterministicEmployeeUuid, isValidUuid } from '../../utils/uuid';
import { localDocumentStorage } from '../documents/localDocumentStorage';
import { sanitizeFileName } from '../../utils/documentValidation';
import { unitLeaveQuotaService } from './unitLeaveQuotaService';
import { notificationService } from '../../services/notificationService';
import { getStoredEmployees, isDummyEmployeeRecord } from '../employees/initialEmployees';
import { cloudSyncService } from '../../services/cloudSyncService';
import { offlineMutationQueue } from '../../utils/offlineMutationQueue';
import { isDevProxyCircuitOpen } from '../../utils/devLocalNetworkGuard';
import { isSameEmployeeIdentifier } from '../../utils/notificationEngine';
import {
  organizationService,
  INITIAL_DEFAULT_DIVISIONS,
  DIVISION_STANDARD_UNITS,
  isMatchingOrgPersonName,
} from '../organization/organizationService';
import { DEMO_USERS } from '../auth/demoUsers';
import {
  userManagementService,
  detectRoleFromPosition,
} from '../../services/userManagementService';
import { useAuthStore } from '../../stores/useAuthStore';
import type {
  LeaveType,
  LeaveBalance,
  LeaveRequest,
  LeaveRequestStatus,
  ApprovalInstance,
  ApprovalInstanceStep,
  ApproverDelegation,
  InAppNotification,
  CreateLeaveRequestPayload,
  ApprovalActionPayload,
  EmployeeLeaveOverride,
  SetEmployeeLeaveOverridePayload,
  LeaveQuotaReturnItem,
} from '../../types/leave';
import {
  encodeQuotaReturnedReason,
  getEffectiveConsumedLeaveDays,
  isLeaveRequestReturned,
  normalizeReturnedLeaveFields,
} from '../../utils/leaveAdminViewUtils';
import {
  calculateLeaveDuration,
  validateRetroactiveLeave,
  resolveApprovalChain,
  validateSequentialStepTransition,
  doesActorMatchApproverRole,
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
const LEAVE_TYPES_CACHE_KEY = 'tibyan_leave_types_cache_v1';
let inMemoryLiveLeaveTypes: LeaveType[] = [];

function readCachedLiveLeaveTypes(): LeaveType[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LEAVE_TYPES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as LeaveType[];
      }
      return [];
    }
  } catch {
    // ignore storage read errors
  }
  return inMemoryLiveLeaveTypes;
}

function cacheLiveLeaveTypes(types: Array<Partial<LeaveType> | null | undefined>): void {
  const valid = types.filter(
    (t): t is LeaveType => Boolean(t && t.id && t.code && t.name)
  );
  if (valid.length === 0) return;

  const existing = readCachedLiveLeaveTypes();
  const byId = new Map<string, LeaveType>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of valid) {
    byId.set(item.id, item);
  }
  const merged = Array.from(byId.values());
  inMemoryLiveLeaveTypes = merged;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEAVE_TYPES_CACHE_KEY, JSON.stringify(merged));
    }
  } catch {
    // ignore quota errors
  }
}

function getKnownLeaveTypes(): LeaveType[] {
  const cached = readCachedLiveLeaveTypes();
  const base = harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
  if (cached.length === 0) return base;

  const byId = new Map<string, LeaveType>();
  for (const item of cached) {
    byId.set(item.id, item);
  }
  for (const item of base) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

function resolveLeaveTypeFromKnownSources(
  rawTypeId?: string | null,
  rawTypeObj?: Partial<LeaveType> | null,
  reason?: string | null,
  durationDays?: number,
  hasAttachment?: boolean
): LeaveType {
  const harmonizedFallbacks = harmonizeLeaveTypes(FALLBACK_LEAVE_TYPES);
  const allKnown = getKnownLeaveTypes();
  const reasonStr = reason || '';

  // 1. Explicit sickness marker in reason always identifies subtype cleanly
  if (reasonStr.includes('[Cuti Sakit Jangka Pendek]')) {
    return (
      allKnown.find((t) => t.code === 'cuti_sakit_jangka_pendek') ||
      harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_jangka_pendek') ||
      harmonizedFallbacks[1]
    );
  }
  if (reasonStr.includes('[Cuti Sakit Berkepanjangan]')) {
    return (
      allKnown.find((t) => t.code === 'cuti_sakit_berkepanjangan') ||
      harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_berkepanjangan') ||
      harmonizedFallbacks[2]
    );
  }

  // 2. Match cached DB leave types (UUID or lt-*) & harmonized fallbacks
  const typeId = (rawTypeId || '').trim();
  const rawCode = (rawTypeObj?.code || '').trim().toLowerCase();
  const rawName = (rawTypeObj?.name || '').trim().toLowerCase();

  let matched =
    (typeId ? allKnown.find((t) => t.id === typeId) : undefined) ||
    (rawCode ? allKnown.find((t) => t.code.toLowerCase() === rawCode) : undefined) ||
    (rawName ? allKnown.find((t) => t.name.toLowerCase() === rawName) : undefined);

  if (!matched && typeId) {
    const isShortHint = typeId.includes('short') || typeId === 'lt-sakit-pendek';
    const isLongHint = typeId.includes('long') || typeId === 'lt-sakit-panjang';
    if (isShortHint) {
      matched = harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_jangka_pendek');
    } else if (isLongHint) {
      matched = harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_berkepanjangan');
    } else if (!isValidUuid(typeId)) {
      matched = harmonizedFallbacks.find((t) => t.code === typeId);
    }
  }

  const resolvedCandidate =
    matched || (rawTypeObj?.code || rawTypeObj?.name ? (rawTypeObj as LeaveType) : undefined);

  if (
    resolvedCandidate &&
    (resolvedCandidate.code === 'izin_sakit' ||
      resolvedCandidate.name?.toLowerCase() === 'izin sakit')
  ) {
    if (hasAttachment || (durationDays && durationDays >= 3)) {
      return (
        harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_berkepanjangan') ||
        harmonizedFallbacks[2]
      );
    }
    return (
      harmonizedFallbacks.find((t) => t.code === 'cuti_sakit_jangka_pendek') ||
      harmonizedFallbacks[1]
    );
  }

  if (resolvedCandidate) {
    return resolvedCandidate;
  }

  if (rawTypeObj && rawTypeObj.name && rawTypeObj.code) {
    return rawTypeObj as LeaveType;
  }

  return harmonizedFallbacks[0];
}

function isDeletedOrDummyLeaveRequest(req: Partial<LeaveRequest> | null | undefined): boolean {
  if (!req) return true;
  const empId = req.employee_id || req.employee?.id || '';
  const empCode = req.employee?.employee_code || '';
  const empName = req.employee?.full_name || '';

  if (
    isDummyEmployeeRecord({
      id: empId,
      employee_code: empCode,
      full_name: empName,
    })
  ) {
    return true;
  }

  if (
    (empId && cloudSyncService.isEmployeeDeleted(empId)) ||
    (empCode && cloudSyncService.isEmployeeDeleted(empCode))
  ) {
    return true;
  }

  return false;
}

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

const UNIFIED_ANNUAL_POOL_CODES = new Set([
  'cuti_tahunan',
  'izin_sakit',
  'cuti_sakit_jangka_pendek',
  'izin_keperluan_mendesak',
]);

function normalizePersonName(name?: string | null): string {
  return (name || '')
    .toLowerCase()
    .replace(/,.*$/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ApplicantHierarchyInfo {
  employeeId: string;
  applicantPositionCode?: string;
  applicantRoleCode?: string;
  applicantRoles: string[];
  applicantIsUnitHead: boolean;
  applicantIsDivisionHead: boolean;
  applicantIsBranchHead: boolean;
  applicantIsAdminHR: boolean;
  unitId?: string;
  unitCode?: string;
  unitName?: string;
  unitHeadName?: string;
  unitHeadEmployeeId?: string;
  divisionId?: string;
  divisionName?: string;
  divisionHeadName?: string;
  divisionHeadEmployeeId?: string;
}

const RETRY_RECONCILED_REMOTE_IDS = new Set<string>();

function collectNormalizedRoleCodes(source: unknown): string[] {
  const result: string[] = [];
  if (!Array.isArray(source)) return result;
  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { roles?: { code?: string | null } | Array<{ code?: string | null }> | null; role_code?: string | null };
    if (row.role_code) {
      result.push(String(row.role_code).trim().toLowerCase());
    }
    if (Array.isArray(row.roles)) {
      for (const r of row.roles) {
        if (r?.code) result.push(String(r.code).trim().toLowerCase());
      }
    } else if (row.roles && typeof row.roles === 'object' && row.roles.code) {
      result.push(String(row.roles.code).trim().toLowerCase());
    }
  }
  return result.filter(Boolean);
}

/**
 * Resolves an applicant's hierarchical roles and leadership assignments
 * (Staff, Kepala Unit, Kepala Divisi, Admin HR, Pimpinan Pesantren)
 * across employees master data, organization structure, user accounts, and active session.
 */
export function resolveApplicantHierarchyInfo(
  employeeId?: string,
  explicitRoles?: string[],
  explicitPosition?: string,
  explicitName?: string
): ApplicantHierarchyInfo {
  const employees = getStoredEmployees();
  const cleanEmpId = (employeeId || '').trim();
  const targetDetUuid = cleanEmpId ? getDeterministicEmployeeUuid(cleanEmpId) : '';
  const cleanNameLower = (explicitName || '').trim().toLowerCase();
  const cleanNameNorm = normalizePersonName(explicitName);

  const matchedEmp = employees.find(
    (e) =>
      (cleanEmpId &&
        (e.id === cleanEmpId ||
          e.employee_code?.toLowerCase() === cleanEmpId.toLowerCase() ||
          (targetDetUuid && getDeterministicEmployeeUuid(e.id) === targetDetUuid) ||
          isSameEmployeeIdentifier(e.id, cleanEmpId))) ||
      (cleanNameLower && e.full_name?.toLowerCase() === cleanNameLower) ||
      (cleanNameNorm.length >= 6 && normalizePersonName(e.full_name) === cleanNameNorm)
  );

  const roleSet = new Set<string>(
    (explicitRoles || []).map((r) => r.trim().toLowerCase()).filter(Boolean)
  );

  try {
    const authState = useAuthStore.getState();
    const p = authState.profile;
    const pDetUuid = p?.employee_id ? getDeterministicEmployeeUuid(p.employee_id) : '';
    const pNameNorm = normalizePersonName(p?.full_name);
    const empNameNorm = normalizePersonName(matchedEmp?.full_name);

    const matchesAuthProfile =
      p &&
      ((cleanEmpId &&
        p.employee_id &&
        (p.employee_id === cleanEmpId ||
          isSameEmployeeIdentifier(p.employee_id, cleanEmpId) ||
          (targetDetUuid && pDetUuid && targetDetUuid === pDetUuid) ||
          (matchedEmp && p.employee_id === matchedEmp.id))) ||
        (matchedEmp?.email &&
          p.email &&
          matchedEmp.email.trim().toLowerCase() === p.email.trim().toLowerCase()) ||
        (empNameNorm.length >= 6 && pNameNorm === empNameNorm) ||
        (cleanNameLower && p.full_name?.toLowerCase() === cleanNameLower) ||
        (cleanNameNorm.length >= 6 && pNameNorm === cleanNameNorm));

    if (matchesAuthProfile) {
      for (const ra of [...(authState.assignedRoles || []), ...(authState.roles || [])]) {
        if (ra?.role_code) roleSet.add(String(ra.role_code).trim().toLowerCase());
      }
    }
  } catch {
    // ignore store read issues
  }

  try {
    const accounts = userManagementService.getUserAccounts();
    const empNameNorm = normalizePersonName(matchedEmp?.full_name);
    const matchedAccounts = accounts.filter(
      (a) =>
        (cleanEmpId &&
          ((a.employee_id &&
            (a.employee_id === cleanEmpId ||
              isSameEmployeeIdentifier(a.employee_id, cleanEmpId) ||
              (targetDetUuid && getDeterministicEmployeeUuid(a.employee_id) === targetDetUuid))) ||
            (matchedEmp && a.employee_id === matchedEmp.id) ||
            (matchedEmp?.email && a.email?.toLowerCase() === matchedEmp.email.toLowerCase()) ||
            (matchedEmp?.employee_code &&
              a.employee_code?.toLowerCase() === matchedEmp.employee_code.toLowerCase()))) ||
        (matchedEmp?.full_name &&
          a.full_name?.toLowerCase() === matchedEmp.full_name.toLowerCase()) ||
        (empNameNorm.length >= 6 && normalizePersonName(a.full_name) === empNameNorm) ||
        (cleanNameNorm.length >= 6 && normalizePersonName(a.full_name) === cleanNameNorm)
    );
    for (const acc of matchedAccounts) {
      if (acc.role_code) roleSet.add(String(acc.role_code).trim().toLowerCase());
      for (const rc of acc.role_codes || []) {
        if (rc) roleSet.add(String(rc).trim().toLowerCase());
      }
    }
  } catch {
    // ignore storage read issues
  }

  for (const demo of DEMO_USERS) {
    const matchesDemo =
      (cleanEmpId &&
        demo.profile.employee_id &&
        (demo.profile.employee_id === cleanEmpId ||
          isSameEmployeeIdentifier(demo.profile.employee_id, cleanEmpId))) ||
      (matchedEmp?.full_name &&
        demo.profile.full_name.toLowerCase() === matchedEmp.full_name.toLowerCase());
    if (matchesDemo) {
      if (demo.roleCode) roleSet.add(demo.roleCode.toLowerCase());
      for (const r of demo.roles || []) {
        if (r.role_code) roleSet.add(r.role_code.toLowerCase());
      }
    }
  }

  const positionCandidates = [
    explicitPosition || '',
    matchedEmp?.primary_assignment?.position?.name || '',
    ...(matchedEmp?.secondary_positions || []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const positionName = positionCandidates[0] || '';
  for (const posCandidate of positionCandidates) {
    const detected = detectRoleFromPosition(posCandidate);
    if (detected && detected !== 'pegawai') {
      roleSet.add(detected);
    }
  }

  const fullName = matchedEmp?.full_name || explicitName || '';
  const fullNorm = normalizePersonName(fullName);
  let isDivisionHeadByOrg = false;
  let isUnitHeadByOrg = false;

  const hasConfiguredOrg =
    typeof organizationService.hasConfiguredOrgStorage === 'function'
      ? organizationService.hasConfiguredOrgStorage()
      : false;

  const placement =
    typeof organizationService.resolveEmployeeOrgPlacement === 'function'
      ? organizationService.resolveEmployeeOrgPlacement(
          matchedEmp || {
            id: cleanEmpId,
            full_name: fullName,
          },
          {
            employeesList: employees,
            includeDefaultDivisionHeads: true,
          }
        )
      : null;

  if (placement) {
    if (placement.isDivisionHead) isDivisionHeadByOrg = true;
    if (placement.isUnitHead) isUnitHeadByOrg = true;
  }

  if (fullName.trim()) {
    const matchesHead = (headName?: string): boolean => {
      if (!headName) return false;
      if (isMatchingOrgPersonName(fullName, headName)) return true;
      return fullNorm.length >= 6 && normalizePersonName(headName) === fullNorm;
    };

    const orgDivs = [
      ...organizationService.getDivisions('ikhwan'),
      ...organizationService.getDivisions('akhwat'),
      ...INITIAL_DEFAULT_DIVISIONS,
    ];
    for (const div of orgDivs) {
      if (matchesHead(div.headName)) {
        isDivisionHeadByOrg = true;
      }
      for (const u of div.units || []) {
        if (matchesHead(u.headName)) {
          isUnitHeadByOrg = true;
        }
      }
    }
    if (!hasConfiguredOrg) {
      for (const stdUnits of Object.values(DIVISION_STANDARD_UNITS)) {
        for (const u of stdUnits) {
          if (matchesHead(u.headName)) {
            isUnitHeadByOrg = true;
          }
        }
      }
    }
  }

  const combinedPosLower = positionCandidates.join(' | ').toLowerCase();
  const applicantIsAdminHR =
    roleSet.has('admin_hr') ||
    combinedPosLower.includes('admin hr') ||
    combinedPosLower.includes('kepegawaian') ||
    combinedPosLower.includes('sdm');
  const applicantIsBranchHead =
    roleSet.has('pimpinan_pesantren') ||
    roleSet.has('kepala_cabang') ||
    combinedPosLower.includes('pimpinan') ||
    combinedPosLower.includes('mudir') ||
    combinedPosLower.includes('kepala cabang');
  const applicantIsDivisionHead =
    isDivisionHeadByOrg ||
    roleSet.has('kepala_divisi') ||
    combinedPosLower.includes('kepala divisi') ||
    combinedPosLower.includes('kepala bagian');
  const applicantIsUnitHead =
    isUnitHeadByOrg ||
    roleSet.has('kepala_unit') ||
    combinedPosLower.includes('kepala unit');

  const rolesList = Array.from(roleSet);
  return {
    employeeId: matchedEmp?.id || cleanEmpId,
    applicantPositionCode: positionName || placement?.positionName || undefined,
    applicantRoleCode: rolesList[0],
    applicantRoles: rolesList,
    applicantIsUnitHead,
    applicantIsDivisionHead,
    applicantIsBranchHead,
    applicantIsAdminHR,
    unitId: placement?.unitId || matchedEmp?.primary_assignment?.unit?.id || matchedEmp?.primary_assignment?.unit_id || undefined,
    unitCode: placement?.unitCode || (matchedEmp?.primary_assignment?.unit?.code as string | undefined) || undefined,
    unitName: placement?.unitName || matchedEmp?.primary_assignment?.unit?.name || undefined,
    unitHeadName: placement?.unitHeadName,
    unitHeadEmployeeId: placement?.unitHeadEmployeeId,
    divisionId: placement?.divisionId || matchedEmp?.primary_assignment?.division?.id || undefined,
    divisionName: placement?.divisionName || matchedEmp?.primary_assignment?.division?.name || undefined,
    divisionHeadName: placement?.divisionHeadName,
    divisionHeadEmployeeId: placement?.divisionHeadEmployeeId,
  };
}

async function fetchLiveRoleCodesForApplicant(
  employeeId: string,
  explicitEmail?: string | null,
  explicitName?: string | null
): Promise<string[]> {
  if (!isSupabaseConfigured() || !supabase) return [];
  try {
    const liveUuid = await resolveLiveEmployeeUuid(employeeId);
    const detUuid = getDeterministicEmployeeUuid(employeeId);
    const empIds = Array.from(
      new Set([employeeId, liveUuid, detUuid].filter((id): id is string => isValidUuid(id)))
    );

    const roleSet = new Set<string>();
    const profileTable = supabase.from('profiles');
    if (profileTable && typeof profileTable.select === 'function') {
      if (empIds.length > 0) {
        const { data: pRows } = await profileTable
          .select('id, employee_id, email, full_name, role_assignments(roles(code))')
          .in('employee_id', empIds);
        if (Array.isArray(pRows)) {
          for (const pRow of pRows) {
            for (const c of collectNormalizedRoleCodes(pRow?.role_assignments)) {
              roleSet.add(c);
            }
          }
        }
      }

      if (explicitEmail && explicitEmail.trim()) {
        const { data: emailRows } = await profileTable
          .select('id, employee_id, email, role_assignments(roles(code))')
          .ilike('email', explicitEmail.trim());
        if (Array.isArray(emailRows)) {
          for (const eRow of emailRows) {
            for (const c of collectNormalizedRoleCodes(eRow?.role_assignments)) {
              roleSet.add(c);
            }
          }
        }
      }

      if (roleSet.size === 0 && explicitName && explicitName.trim()) {
        const { data: nameRows } = await profileTable
          .select('id, employee_id, full_name, role_assignments(roles(code))')
          .ilike('full_name', explicitName.trim());
        if (Array.isArray(nameRows)) {
          for (const nRow of nameRows) {
            for (const c of collectNormalizedRoleCodes(nRow?.role_assignments)) {
              roleSet.add(c);
            }
          }
        }
      }
    }

    return Array.from(roleSet);
  } catch {
    return [];
  }
}

async function fetchLiveRoleMapForEmployees(
  employeeIds: string[]
): Promise<Map<string, string[]>> {
  const roleMap = new Map<string, string[]>();
  if (!isSupabaseConfigured() || !supabase || employeeIds.length === 0) {
    return roleMap;
  }
  try {
    const validUuids = Array.from(
      new Set(
        employeeIds
          .flatMap((id) => [id, getDeterministicEmployeeUuid(id)])
          .filter((id): id is string => isValidUuid(id))
      )
    );
    if (validUuids.length === 0) return roleMap;

    const profileTable = supabase.from('profiles');
    if (!profileTable || typeof profileTable.select !== 'function') {
      return roleMap;
    }

    const { data: pRows } = await profileTable
      .select('id, employee_id, role_assignments(roles(code))')
      .in('employee_id', validUuids);

    if (Array.isArray(pRows)) {
      for (const row of pRows) {
        const empUuid = String(row?.employee_id || '').trim();
        if (!empUuid) continue;
        const codes = collectNormalizedRoleCodes(row?.role_assignments);
        if (codes.length > 0) {
          const prev = roleMap.get(empUuid) || [];
          roleMap.set(empUuid, Array.from(new Set([...prev, ...codes])));
        }
      }
    }
  } catch {
    // Non-blocking fallback when mock or offline
  }
  return roleMap;
}

function reconcileSelfHeldManagerialStepsOnRequest(
  req: LeaveRequest,
  hierarchy: ApplicantHierarchyInfo
): { request: LeaveRequest; reconciled: boolean } {
  const instance = req.approval_instance;
  if (!instance || !Array.isArray(instance.steps) || instance.steps.length === 0) {
    return { request: req, reconciled: false };
  }
  if (!['submitted', 'in_review'].includes(req.status)) {
    return { request: req, reconciled: false };
  }
  if (!hierarchy.applicantIsUnitHead && !hierarchy.applicantIsDivisionHead && !hierarchy.applicantIsBranchHead) {
    return { request: req, reconciled: false };
  }

  const autoApproveUnitStep =
    hierarchy.applicantIsUnitHead || hierarchy.applicantIsDivisionHead || hierarchy.applicantIsBranchHead;
  const autoApproveDivStep =
    hierarchy.applicantIsDivisionHead || hierarchy.applicantIsBranchHead;

  const sorted = [...instance.steps].sort((a, b) => a.step_number - b.step_number);
  let changed = false;
  const autoStamp = req.updated_at || req.created_at || new Date().toISOString();

  const updatedSteps = sorted.map((s) => {
    if (s.status !== 'pending') return s;
    const role = (s.approver_role || '').toLowerCase();
    if (role === 'kepala_unit' && autoApproveUnitStep) {
      changed = true;
      return {
        ...s,
        status: 'approved' as const,
        action_date: s.action_date || autoStamp,
        notes: s.notes || 'Disetujui otomatis (pemohon merangkap peran Kepala Unit)',
      };
    }
    if (role === 'kepala_divisi' && autoApproveDivStep) {
      changed = true;
      return {
        ...s,
        status: 'approved' as const,
        action_date: s.action_date || autoStamp,
        notes: s.notes || 'Disetujui otomatis (pemohon merangkap peran Kepala Divisi)',
      };
    }
    return s;
  });

  if (!changed) {
    return { request: req, reconciled: false };
  }

  const nextPending = updatedSteps.find((s) => s.status === 'pending');
  const nextCurrentStep = nextPending
    ? nextPending.step_number
    : updatedSteps[updatedSteps.length - 1]?.step_number || instance.current_step;

  // Never finalize overall leave as 'approved' automatically without Admin HR final step
  const nextStatus: LeaveRequestStatus =
    nextPending && updatedSteps.some((s) => s.status === 'approved') ? 'in_review' : req.status;

  return {
    reconciled: true,
    request: {
      ...req,
      status: nextStatus,
      approval_instance: {
        ...instance,
        current_step: nextCurrentStep,
        steps: updatedSteps,
      },
    },
  };
}

function resolveActorContextForApproval(payload: ApprovalActionPayload): {
  roles: string[];
  employeeId?: string;
  fullName?: string;
  email?: string;
} {
  const roleSet = new Set<string>(
    [...(payload.actor_roles || []), payload.actor_role || '']
      .map((r) => r.trim().toLowerCase())
      .filter(Boolean)
  );
  let employeeId: string | undefined;
  let fullName: string | undefined;
  let email: string | undefined;
  let matchedIdentity = payload.actor_roles !== undefined || Boolean(payload.actor_role);

  try {
    const authState = useAuthStore.getState();
    if (
      authState.profile &&
      (authState.profile.id === payload.actor_profile_id ||
        authState.profile.auth_user_id === payload.actor_profile_id)
    ) {
      matchedIdentity = true;
      if (authState.profile.employee_id) {
        employeeId = authState.profile.employee_id;
      }
      if (authState.profile.full_name) {
        fullName = authState.profile.full_name;
      }
      if (authState.profile.email) {
        email = authState.profile.email;
      }
      if (roleSet.size === 0) {
        const sessionRoles =
          authState.roles && authState.roles.length > 0
            ? authState.roles
            : authState.assignedRoles || [];
        for (const ra of sessionRoles) {
          if (ra?.role_code) roleSet.add(ra.role_code.toLowerCase());
        }
      }
    }
  } catch {
    // ignore
  }

  if (roleSet.size === 0 || !employeeId || !fullName) {
    try {
      const accounts = userManagementService.getUserAccounts();
      const matchedAcc = accounts.find(
        (a) =>
          a.profile_id === payload.actor_profile_id ||
          a.auth_user_id === payload.actor_profile_id ||
          a.id === payload.actor_profile_id
      );
      if (matchedAcc) {
        matchedIdentity = true;
        if (!employeeId && matchedAcc.employee_id) employeeId = matchedAcc.employee_id;
        if (!fullName && matchedAcc.full_name) fullName = matchedAcc.full_name;
        if (!email && matchedAcc.email) email = matchedAcc.email;
        if (roleSet.size === 0) {
          if (matchedAcc.role_code) roleSet.add(matchedAcc.role_code.toLowerCase());
          for (const rc of matchedAcc.role_codes || []) {
            if (rc) roleSet.add(rc.toLowerCase());
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (roleSet.size === 0 || !employeeId || !fullName) {
    for (const demo of DEMO_USERS) {
      if (
        demo.profile.id === payload.actor_profile_id ||
        demo.profile.auth_user_id === payload.actor_profile_id
      ) {
        matchedIdentity = true;
        if (!employeeId && demo.profile.employee_id) employeeId = demo.profile.employee_id;
        if (!fullName && demo.profile.full_name) fullName = demo.profile.full_name;
        if (!email && demo.profile.email) email = demo.profile.email;
        if (roleSet.size === 0) {
          if (demo.roleCode) roleSet.add(demo.roleCode.toLowerCase());
          for (const r of demo.roles || []) {
            if (r.role_code) roleSet.add(r.role_code.toLowerCase());
          }
        }
      }
    }
  }

  if (matchedIdentity && roleSet.size === 0) {
    roleSet.add('pegawai');
  }

  return { roles: Array.from(roleSet), employeeId, fullName, email };
}

function summarizeLocalLeaveUsageByCode(
  employeeId: string,
  year: number
): {
  approvedByCode: Record<string, number>;
  pendingByCode: Record<string, number>;
  returnedByCode: Record<string, number>;
} {
  const approvedByCode: Record<string, number> = {};
  const pendingByCode: Record<string, number> = {};
  const returnedByCode: Record<string, number> = {};
  const requests = getStoredLeaveRequests();
  const detUuid = getDeterministicEmployeeUuid(employeeId);

  for (const rawReq of requests) {
    const r = normalizeReturnedLeaveFields(rawReq);
    const rEmpId = r.employee_id || r.employee?.id || '';
    const sameEmployee =
      rEmpId === employeeId ||
      isSameEmployeeIdentifier(rEmpId, employeeId) ||
      (detUuid && getDeterministicEmployeeUuid(rEmpId) === detUuid);
    if (!sameEmployee) continue;

    const reqYear = new Date(r.start_date).getFullYear();
    if (!Number.isNaN(reqYear) && reqYear !== year) continue;

    const code = r.leave_type?.code || (r.leave_type_id === 'lt-1' ? 'cuti_tahunan' : '');
    if (!code) continue;

    const days = r.duration_days || 0;
    if (r.status === 'approved') {
      approvedByCode[code] = (approvedByCode[code] || 0) + days;
    } else if (r.status === 'returned') {
      const effectiveConsumed = getEffectiveConsumedLeaveDays(r);
      const refundedDays = Math.max(0, days - effectiveConsumed);
      if (effectiveConsumed > 0) {
        approvedByCode[code] = (approvedByCode[code] || 0) + effectiveConsumed;
      }
      if (refundedDays > 0) {
        returnedByCode[code] = (returnedByCode[code] || 0) + refundedDays;
      }
    } else if (r.status === 'submitted' || r.status === 'in_review') {
      pendingByCode[code] = (pendingByCode[code] || 0) + days;
    }
  }

  return { approvedByCode, pendingByCode, returnedByCode };
}

async function syncSupabaseLeaveBalanceOnAction(
  request: LeaveRequest,
  mode: 'approve_final' | 'reject_or_cancel' | 'return_quota',
  overrideDays?: number
): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    const currentYear = new Date(request.start_date).getFullYear();
    const resolvedEmpUuid = (await resolveLiveEmployeeUuid(request.employee_id)) || request.employee_id;
    let resolvedTypeUuid = request.leave_type_id;

    if (!isValidUuid(resolvedTypeUuid)) {
      const targetCode = request.leave_type?.code || 'cuti_tahunan';
      const { data: ltRow } = await supabase
        .from('leave_types')
        .select('id')
        .eq('code', targetCode)
        .maybeSingle();
      if (ltRow?.id) {
        resolvedTypeUuid = ltRow.id;
      } else if (UNIFIED_ANNUAL_POOL_CODES.has(targetCode)) {
        const { data: annualLt } = await supabase
          .from('leave_types')
          .select('id')
          .eq('code', 'cuti_tahunan')
          .maybeSingle();
        if (annualLt?.id) resolvedTypeUuid = annualLt.id;
      }
    }

    if (!isValidUuid(resolvedEmpUuid) || !isValidUuid(resolvedTypeUuid)) {
      return;
    }

    const { data: bal } = await supabase
      .from('leave_balances')
      .select('*')
      .eq('employee_id', resolvedEmpUuid)
      .eq('leave_type_id', resolvedTypeUuid)
      .eq('year', currentYear)
      .maybeSingle();

    if (mode === 'approve_final') {
      if (bal) {
        await supabase
          .from('leave_balances')
          .update({
            pending: Math.max(0, (bal.pending || 0) - request.duration_days),
            used: (bal.used || 0) + request.duration_days,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bal.id);
      } else {
        const emp = getStoredEmployees().find(
          (e) => e.id === request.employee_id || getDeterministicEmployeeUuid(e.id) === resolvedEmpUuid
        );
        const unitName = emp?.primary_assignment?.unit?.name || '';
        const divName = emp?.primary_assignment?.division?.name || '';
        const isAnnualPool = UNIFIED_ANNUAL_POOL_CODES.has(request.leave_type?.code || '');
        const entitlement = isAnnualPool
          ? unitLeaveQuotaService.getQuotaForEmployee(request.employee_id, unitName, divName)
          : request.leave_type?.default_quota || 12;

        await supabase.from('leave_balances').upsert({
          employee_id: resolvedEmpUuid,
          leave_type_id: resolvedTypeUuid,
          year: currentYear,
          entitlement,
          used: request.duration_days,
          pending: 0,
          updated_at: new Date().toISOString(),
        });
      }
    } else if (mode === 'return_quota' && bal) {
      const refundDays = Math.max(1, Math.round(overrideDays ?? request.duration_days ?? 1));
      await supabase
        .from('leave_balances')
        .update({
          used: Math.max(0, (bal.used || 0) - refundDays),
          updated_at: new Date().toISOString(),
        })
        .eq('id', bal.id);
    } else if (bal) {
      await supabase
        .from('leave_balances')
        .update({
          pending: Math.max(0, (bal.pending || 0) - request.duration_days),
          updated_at: new Date().toISOString(),
        })
        .eq('id', bal.id);
    }
  } catch {
    // Non-blocking fallback when offline or mock client omits leave_balances
  }
}

export function enrichLeaveRequest(
  raw: Partial<LeaveRequest>,
  explicitRolesOverride?: string[]
): LeaveRequest {
  const employees = getStoredEmployees();
  const empId = raw.employee_id || raw.employee?.id || '';
  const empDetUuid = empId ? getDeterministicEmployeeUuid(empId) : '';
  const matchedEmp = employees.find(
    (e) =>
      e.id === empId ||
      e.employee_code?.toLowerCase() === empId.toLowerCase() ||
      (raw.employee?.employee_code && e.employee_code?.toLowerCase() === raw.employee.employee_code.toLowerCase()) ||
      (raw.employee?.full_name && e.full_name?.toLowerCase() === raw.employee.full_name.toLowerCase()) ||
      (e.id && empId && getDeterministicEmployeeUuid(e.id) === empId) ||
      (e.id && empDetUuid && getDeterministicEmployeeUuid(e.id) === empDetUuid)
  );

  const duration = raw.duration_days || calculateLeaveDuration(raw.start_date || '', raw.end_date || '') || 1;
  const foundType = resolveLeaveTypeFromKnownSources(
    raw.leave_type_id,
    raw.leave_type,
    raw.reason,
    duration,
    Boolean(raw.attachment_id || raw.attachment_url)
  );

  const hierarchy = resolveApplicantHierarchyInfo(
    matchedEmp?.id || empId,
    explicitRolesOverride,
    matchedEmp?.primary_assignment?.position?.name,
    raw.employee?.full_name || matchedEmp?.full_name
  );

  let approvalInstance = raw.approval_instance;
  if (!approvalInstance) {
    const stepsDef = resolveApprovalChain({
      applicantPositionCode: hierarchy.applicantPositionCode,
      applicantRoleCode: hierarchy.applicantRoleCode,
      applicantRoles: hierarchy.applicantRoles,
      applicantIsUnitHead: hierarchy.applicantIsUnitHead,
      applicantIsDivisionHead: hierarchy.applicantIsDivisionHead,
      applicantIsBranchHead: hierarchy.applicantIsBranchHead,
      applicantIsAdminHR: hierarchy.applicantIsAdminHR,
      unitId: hierarchy.unitId,
      unitName: hierarchy.unitName,
      unitHeadName: hierarchy.unitHeadName,
      unitHeadEmployeeId: hierarchy.unitHeadEmployeeId,
      divisionId: hierarchy.divisionId,
      divisionName: hierarchy.divisionName,
      divisionHeadName: hierarchy.divisionHeadName,
      divisionHeadEmployeeId: hierarchy.divisionHeadEmployeeId,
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
        ...(s.target_unit_id ? { target_unit_id: s.target_unit_id } : {}),
        ...(s.target_unit_name ? { target_unit_name: s.target_unit_name } : {}),
        ...(s.target_division_id ? { target_division_id: s.target_division_id } : {}),
        ...(s.target_division_name ? { target_division_name: s.target_division_name } : {}),
        ...(s.approver_name ? { approver_name: s.approver_name } : {}),
        ...(s.approver_employee_id ? { approver_employee_id: s.approver_employee_id } : {}),
        status: raw.status === 'approved' ? 'approved' : raw.status === 'rejected' ? 'rejected' : 'pending',
      })),
    };
  } else if (Array.isArray(approvalInstance.steps) && approvalInstance.steps.length > 0) {
    approvalInstance = {
      ...approvalInstance,
      steps: [...approvalInstance.steps]
        .sort((a, b) => a.step_number - b.step_number)
        .map((st) => {
          if (st.approver_role === 'kepala_unit') {
            return {
              ...st,
              target_unit_id: st.target_unit_id || hierarchy.unitId,
              target_unit_name: st.target_unit_name || hierarchy.unitName,
              target_division_id: st.target_division_id || hierarchy.divisionId,
              target_division_name: st.target_division_name || hierarchy.divisionName,
              approver_name: st.approver_name || hierarchy.unitHeadName,
              approver_employee_id: st.approver_employee_id || hierarchy.unitHeadEmployeeId,
            };
          }
          if (st.approver_role === 'kepala_divisi') {
            return {
              ...st,
              target_division_id: st.target_division_id || hierarchy.divisionId,
              target_division_name: st.target_division_name || hierarchy.divisionName,
              approver_name: st.approver_name || hierarchy.divisionHeadName,
              approver_employee_id: st.approver_employee_id || hierarchy.divisionHeadEmployeeId,
            };
          }
          return st;
        }),
    };
  }

  const resolvedUnitName =
    raw.employee?.unit_name ||
    hierarchy.unitName ||
    matchedEmp?.primary_assignment?.unit?.name ||
    undefined;
  const resolvedDivisionName =
    raw.employee?.division_name ||
    hierarchy.divisionName ||
    matchedEmp?.primary_assignment?.division?.name ||
    undefined;

  const enrichedEmployee =
    raw.employee &&
    raw.employee.full_name &&
    raw.employee.full_name.trim().toLowerCase() !== 'pegawai yayasan'
      ? {
          ...raw.employee,
          employee_code: raw.employee.employee_code || matchedEmp?.employee_code || '',
          ...(resolvedUnitName ? { unit_name: resolvedUnitName } : {}),
          ...(resolvedDivisionName ? { division_name: resolvedDivisionName } : {}),
        }
      : {
          id: matchedEmp?.id || raw.employee?.id || empId,
          full_name: matchedEmp?.full_name || raw.employee?.full_name || 'Pegawai Yayasan',
          employee_code: matchedEmp?.employee_code || raw.employee?.employee_code || '',
          ...(resolvedUnitName ? { unit_name: resolvedUnitName } : {}),
          ...(resolvedDivisionName ? { division_name: resolvedDivisionName } : {}),
        };

  const normalizedRaw = normalizeReturnedLeaveFields(raw);
  const enriched: LeaveRequest = {
    id: normalizedRaw.id || `leave-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    employee_id: empId,
    institution_id: normalizedRaw.institution_id || matchedEmp?.institution_id || '11111111-1111-1111-1111-111111111111',
    leave_type_id:
      normalizedRaw.leave_type_id && isValidUuid(normalizedRaw.leave_type_id) ? normalizedRaw.leave_type_id : foundType.id,
    start_date: normalizedRaw.start_date || new Date().toISOString().split('T')[0],
    end_date: normalizedRaw.end_date || new Date().toISOString().split('T')[0],
    duration_days: duration,
    reason: (normalizedRaw.reason || '').trim(),
    status: normalizedRaw.status || 'submitted',
    attachment_id: normalizedRaw.attachment_id || null,
    attachment_url: normalizedRaw.attachment_url || null,
    is_retroactive: !!normalizedRaw.is_retroactive,
    cancelled_at: normalizedRaw.cancelled_at || null,
    cancelled_reason: normalizedRaw.cancelled_reason || null,
    returned_at: normalizedRaw.returned_at || null,
    returned_reason: normalizedRaw.returned_reason || null,
    returned_days: normalizedRaw.returned_days ?? null,
    returned_by: normalizedRaw.returned_by || null,
    returned_by_name: normalizedRaw.returned_by_name || null,
    created_at: normalizedRaw.created_at || new Date().toISOString(),
    updated_at: normalizedRaw.updated_at || normalizedRaw.created_at || new Date().toISOString(),
    employee: enrichedEmployee,
    leave_type: foundType,
    approval_instance: approvalInstance,
  };

  return reconcileSelfHeldManagerialStepsOnRequest(enriched, hierarchy).request;
}

const LEAVE_STATUS_RANK: Record<string, number> = {
  draft: 0,
  submitted: 1,
  in_review: 2,
  approved: 3,
  rejected: 3,
  cancelled: 4,
  returned: 5,
};

function getLeaveStatusRank(status?: string | null): number {
  if (!status) return 0;
  return LEAVE_STATUS_RANK[status] ?? 0;
}

function getCompletedStepCount(instance?: ApprovalInstance | null): number {
  if (!instance || !Array.isArray(instance.steps)) return 0;
  return instance.steps.filter((s) => s.status === 'approved' || s.status === 'rejected').length;
}

function isPlaceholderEmployee(emp?: LeaveRequest['employee'] | null): boolean {
  if (!emp || !emp.full_name) return true;
  const clean = emp.full_name.trim().toLowerCase();
  return clean === '' || clean === 'pegawai yayasan';
}

function pickBestLeaveType(a: LeaveRequest, b: LeaveRequest): LeaveType | undefined {
  const ltA = a.leave_type;
  const ltB = b.leave_type;
  if (!ltA && !ltB) return undefined;
  if (!ltA) return ltB;
  if (!ltB) return ltA;

  const aIsGenericAnnual = ltA.code === 'cuti_tahunan';
  const bIsGenericAnnual = ltB.code === 'cuti_tahunan';
  if (aIsGenericAnnual && !bIsGenericAnnual && a.leave_type_id && a.leave_type_id !== 'lt-1') {
    return ltB;
  }
  if (bIsGenericAnnual && !aIsGenericAnnual && b.leave_type_id && b.leave_type_id !== 'lt-1') {
    return ltA;
  }
  return ltA.id && isValidUuid(ltA.id) ? ltA : ltB.id && isValidUuid(ltB.id) ? ltB : ltA;
}

function pickMoreProgressedApprovalInstance(
  instA?: ApprovalInstance,
  instB?: ApprovalInstance
): ApprovalInstance | undefined {
  if (!instA) return instB;
  if (!instB) return instA;

  const doneA = getCompletedStepCount(instA);
  const doneB = getCompletedStepCount(instB);
  const stepA = instA.current_step || 1;
  const stepB = instB.current_step || 1;
  const rankA = instA.status === 'approved' || instA.status === 'rejected' ? 2 : instA.status === 'pending' ? 1 : 0;
  const rankB = instB.status === 'approved' || instB.status === 'rejected' ? 2 : instB.status === 'pending' ? 1 : 0;

  let primaryInst = instA;
  let secondaryInst = instB;
  if (
    doneB > doneA ||
    (doneB === doneA && (stepB > stepA || (stepB === stepA && rankB > rankA)))
  ) {
    primaryInst = instB;
    secondaryInst = instA;
  }

  const secSteps = secondaryInst.steps || [];
  const mergedSteps = (primaryInst.steps || []).map((st) => {
    if (isValidUuid(st.id)) return st;
    const match = secSteps.find((ss) => ss.step_number === st.step_number);
    return match && isValidUuid(match.id)
      ? { ...st, id: match.id, instance_id: match.instance_id || st.instance_id }
      : st;
  });

  return {
    ...primaryInst,
    id: isValidUuid(primaryInst.id)
      ? primaryInst.id
      : isValidUuid(secondaryInst.id)
        ? secondaryInst.id
        : primaryInst.id,
    steps: mergedSteps.length > 0 ? mergedSteps : secSteps,
  };
}

function pickAuthoritativeLeaveRequest(
  existing: LeaveRequest,
  incoming: LeaveRequest,
  preferIncomingOnTie = false
): LeaveRequest {
  const existingRank = getLeaveStatusRank(existing.status);
  const incomingRank = getLeaveStatusRank(incoming.status);
  const existingDone = getCompletedStepCount(existing.approval_instance);
  const incomingDone = getCompletedStepCount(incoming.approval_instance);
  const existingStep = existing.approval_instance?.current_step || 1;
  const incomingStep = incoming.approval_instance?.current_step || 1;
  const existingTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
  const incomingTime = new Date(incoming.updated_at || incoming.created_at || 0).getTime();

  let winner = existing;
  let loser = incoming;

  if (incomingRank !== existingRank) {
    if (incomingRank > existingRank) {
      winner = incoming;
      loser = existing;
    }
  } else if (incomingDone !== existingDone) {
    if (incomingDone > existingDone) {
      winner = incoming;
      loser = existing;
    }
  } else if (incomingStep !== existingStep) {
    if (incomingStep > existingStep) {
      winner = incoming;
      loser = existing;
    }
  } else if (incomingTime !== existingTime) {
    if (incomingTime > existingTime) {
      winner = incoming;
      loser = existing;
    }
  } else if (preferIncomingOnTie) {
    winner = incoming;
    loser = existing;
  }

  const preferredId = isValidUuid(winner.id)
    ? winner.id
    : isValidUuid(loser.id)
      ? loser.id
      : winner.id;

  const mergedEmployee = !isPlaceholderEmployee(winner.employee)
    ? {
        ...winner.employee!,
        employee_code: winner.employee?.employee_code || loser.employee?.employee_code || '',
      }
    : !isPlaceholderEmployee(loser.employee)
      ? loser.employee
      : winner.employee || loser.employee;

  return {
    ...loser,
    ...winner,
    id: preferredId,
    employee: mergedEmployee,
    leave_type: pickBestLeaveType(winner, loser),
    approval_instance: pickMoreProgressedApprovalInstance(
      winner.approval_instance,
      loser.approval_instance
    ),
  };
}

function isSameLeaveSemantic(a: LeaveRequest, b: LeaveRequest): boolean {
  if ((a.start_date || '') !== (b.start_date || '')) return false;
  if ((a.end_date || '') !== (b.end_date || '')) return false;
  if ((a.reason || '').trim().toLowerCase() !== (b.reason || '').trim().toLowerCase()) {
    return false;
  }
  const empA = a.employee_id || a.employee?.id || '';
  const empB = b.employee_id || b.employee?.id || '';
  if (empA && empB && (empA === empB || isSameEmployeeIdentifier(empA, empB))) {
    return true;
  }
  const codeA = a.employee?.employee_code?.toLowerCase();
  const codeB = b.employee?.employee_code?.toLowerCase();
  return Boolean(codeA && codeB && codeA === codeB);
}

export function mergeLeaveRequests(primary: LeaveRequest[], secondary: LeaveRequest[]): LeaveRequest[] {
  const byId = new Map<string, LeaveRequest>();
  const ingest = (item: LeaveRequest, preferOnTie: boolean) => {
    if (!item || !item.id) return;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      byId.set(item.id, pickAuthoritativeLeaveRequest(prev, item, preferOnTie));
    }
  };

  for (const item of primary) ingest(item, false);
  for (const item of secondary) ingest(item, false);

  const all = Array.from(byId.values());
  const dbRows = all.filter((r) => isValidUuid(r.id));
  const reconciled: LeaveRequest[] = [...dbRows];

  for (const candidate of all) {
    if (isValidUuid(candidate.id)) continue;
    const dbMatchIdx = reconciled.findIndex(
      (dbRow) => isValidUuid(dbRow.id) && isSameLeaveSemantic(dbRow, candidate)
    );
    if (dbMatchIdx !== -1) {
      reconciled[dbMatchIdx] = pickAuthoritativeLeaveRequest(
        reconciled[dbMatchIdx],
        candidate,
        false
      );
      continue;
    }
    reconciled.push(candidate);
  }

  return reconciled.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function filterLeaveRequests(
  enrichedList: LeaveRequest[],
  filter: {
    employeeId?: string;
    institutionId?: string;
    status?: LeaveRequestStatus;
  } = {}
): LeaveRequest[] {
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
      if (isSameEmployeeIdentifier(rowEmpId, targetEmpId)) return true;
      if (targetDetUuid && rowDetUuid && targetDetUuid === rowDetUuid) return true;
      if (
        targetEmp?.employee_code &&
        r.employee?.employee_code?.toLowerCase() === targetEmp.employee_code.toLowerCase()
      ) {
        return true;
      }
      if (
        targetEmp?.full_name &&
        r.employee?.full_name?.toLowerCase() === targetEmp.full_name.toLowerCase()
      ) {
        return true;
      }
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
}

function normalizeOrgLabelKey(raw?: string | null): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^sub\s*bagian\s+/i, 'unit ')
    .replace(/\s+/g, ' ');
}

export interface ApproverOrgScope {
  actorEmployeeId?: string;
  actorFullName?: string;
  managedUnitIds: Set<string>;
  managedUnitCodes: Set<string>;
  managedUnitNames: Set<string>;
  managedDivisionIds: Set<string>;
  managedDivisionNames: Set<string>;
  managedDivisionChildUnitIds: Set<string>;
  managedDivisionChildUnitCodes: Set<string>;
  managedDivisionChildUnitNames: Set<string>;
  hasUnitScope: boolean;
  hasDivisionScope: boolean;
}

export function resolveApproverOrgScope(actor: {
  employeeId?: string;
  profileId?: string;
  fullName?: string;
  email?: string;
  roles?: string[];
  activeRoleCode?: string | null;
}): ApproverOrgScope {
  const employees = getStoredEmployees();
  const cleanEmpId = (actor.employeeId || '').trim();
  const cleanEmail = (actor.email || '').trim().toLowerCase();
  const cleanName = (actor.fullName || '').trim();
  const detEmpUuid = cleanEmpId ? getDeterministicEmployeeUuid(cleanEmpId) : '';

  let matchedActorEmp = employees.find(
    (e) =>
      (cleanEmpId &&
        (e.id === cleanEmpId ||
          e.employee_code?.toLowerCase() === cleanEmpId.toLowerCase() ||
          isSameEmployeeIdentifier(e.id, cleanEmpId) ||
          (detEmpUuid && getDeterministicEmployeeUuid(e.id) === detEmpUuid))) ||
      (cleanEmail && e.email?.trim().toLowerCase() === cleanEmail) ||
      (cleanName && isMatchingOrgPersonName(e.full_name, cleanName))
  );

  if (!matchedActorEmp && actor.profileId) {
    try {
      const acc = userManagementService.getUserAccounts().find(
        (a) =>
          a.profile_id === actor.profileId ||
          a.auth_user_id === actor.profileId ||
          a.id === actor.profileId
      );
      if (acc) {
        matchedActorEmp = employees.find(
          (e) =>
            (acc.employee_id && e.id === acc.employee_id) ||
            (acc.email && e.email?.toLowerCase() === acc.email.toLowerCase()) ||
            (acc.full_name && isMatchingOrgPersonName(e.full_name, acc.full_name))
        );
      }
    } catch {
      // ignore storage errors
    }
  }

  const effectiveFullName = matchedActorEmp?.full_name || cleanName;
  const effectiveEmpId = matchedActorEmp?.id || cleanEmpId;

  const managedUnitIds = new Set<string>();
  const managedUnitCodes = new Set<string>();
  const managedUnitNames = new Set<string>();
  const managedDivisionIds = new Set<string>();
  const managedDivisionNames = new Set<string>();
  const managedDivisionChildUnitIds = new Set<string>();
  const managedDivisionChildUnitCodes = new Set<string>();
  const managedDivisionChildUnitNames = new Set<string>();

  const hasConfiguredOrg =
    typeof organizationService.hasConfiguredOrgStorage === 'function'
      ? organizationService.hasConfiguredOrgStorage()
      : false;

  const orgTrees = [
    ...organizationService.getDivisions('ikhwan'),
    ...organizationService.getDivisions('akhwat'),
  ];

  const actorPlacement =
    typeof organizationService.resolveEmployeeOrgPlacement === 'function' && (matchedActorEmp || effectiveFullName)
      ? organizationService.resolveEmployeeOrgPlacement(
          matchedActorEmp || {
            id: effectiveEmpId,
            full_name: effectiveFullName,
          },
          {
            employeesList: employees,
            includeDefaultDivisionHeads: hasConfiguredOrg,
          }
        )
      : null;

  for (const div of orgTrees) {
    const isDivHead =
      Boolean(effectiveFullName) && isMatchingOrgPersonName(effectiveFullName, div.headName);
    if (isDivHead) {
      if (div.id) managedDivisionIds.add(div.id.trim().toLowerCase());
      const divNorm = normalizeOrgLabelKey(div.name);
      if (divNorm) managedDivisionNames.add(divNorm);
      for (const u of div.units || []) {
        if (u.id) managedDivisionChildUnitIds.add(u.id.trim().toLowerCase());
        if (u.code) managedDivisionChildUnitCodes.add(u.code.trim().toLowerCase());
        const uNorm = normalizeOrgLabelKey(u.name);
        if (uNorm) managedDivisionChildUnitNames.add(uNorm);
      }
    }
    for (const u of div.units || []) {
      const isUnitHead =
        Boolean(effectiveFullName) && isMatchingOrgPersonName(effectiveFullName, u.headName);
      if (isUnitHead) {
        if (u.id) managedUnitIds.add(u.id.trim().toLowerCase());
        if (u.code) managedUnitCodes.add(u.code.trim().toLowerCase());
        const uNorm = normalizeOrgLabelKey(u.name);
        if (uNorm) managedUnitNames.add(uNorm);
      }
    }
  }

  const actorAsg = matchedActorEmp?.primary_assignment;
  const actorPosLower = (actorAsg?.position?.name || '').trim().toLowerCase();
  const normalizedActorRoles = (actor.roles || []).map((r) => r.trim().toLowerCase());
  const holdsUnitRole =
    normalizedActorRoles.includes('kepala_unit') ||
    actor.activeRoleCode === 'kepala_unit' ||
    actorPosLower.includes('kepala unit') ||
    Boolean(actorPlacement?.isUnitHead);
  const holdsDivRole =
    normalizedActorRoles.includes('kepala_divisi') ||
    actor.activeRoleCode === 'kepala_divisi' ||
    actorPosLower.includes('kepala divisi') ||
    actorPosLower.includes('kepala bagian') ||
    Boolean(actorPlacement?.isDivisionHead);

  if (holdsUnitRole && managedUnitIds.size === 0 && managedUnitNames.size === 0) {
    const unitId = actorPlacement?.unitId || actorAsg?.unit?.id || actorAsg?.unit_id;
    const unitCode = actorPlacement?.unitCode || (actorAsg?.unit?.code as string | undefined);
    const unitName = actorPlacement?.unitName || actorAsg?.unit?.name;
    if (unitId) managedUnitIds.add(unitId.trim().toLowerCase());
    if (unitCode) managedUnitCodes.add(unitCode.trim().toLowerCase());
    const uNorm = normalizeOrgLabelKey(unitName);
    if (uNorm) managedUnitNames.add(uNorm);
  }

  if (holdsDivRole && managedDivisionIds.size === 0 && managedDivisionNames.size === 0) {
    const divId = actorPlacement?.divisionId || actorAsg?.division?.id;
    const divName = actorPlacement?.divisionName || actorAsg?.division?.name;
    if (divId) managedDivisionIds.add(divId.trim().toLowerCase());
    const divNorm = normalizeOrgLabelKey(divName);
    if (divNorm) managedDivisionNames.add(divNorm);

    for (const div of orgTrees) {
      const idMatch = divId && div.id.trim().toLowerCase() === divId.trim().toLowerCase();
      const nameMatch = divNorm && normalizeOrgLabelKey(div.name) === divNorm;
      if (idMatch || nameMatch) {
        for (const u of div.units || []) {
          if (u.id) managedDivisionChildUnitIds.add(u.id.trim().toLowerCase());
          if (u.code) managedDivisionChildUnitCodes.add(u.code.trim().toLowerCase());
          const uNorm = normalizeOrgLabelKey(u.name);
          if (uNorm) managedDivisionChildUnitNames.add(uNorm);
        }
      }
    }
  }

  return {
    actorEmployeeId: effectiveEmpId || undefined,
    actorFullName: effectiveFullName || undefined,
    managedUnitIds,
    managedUnitCodes,
    managedUnitNames,
    managedDivisionIds,
    managedDivisionNames,
    managedDivisionChildUnitIds,
    managedDivisionChildUnitCodes,
    managedDivisionChildUnitNames,
    hasUnitScope:
      managedUnitIds.size > 0 || managedUnitCodes.size > 0 || managedUnitNames.size > 0,
    hasDivisionScope:
      managedDivisionIds.size > 0 ||
      managedDivisionNames.size > 0 ||
      managedDivisionChildUnitIds.size > 0 ||
      managedDivisionChildUnitNames.size > 0,
  };
}

export function doesApproverMatchApplicantOrgScope(
  req: LeaveRequest,
  targetRole: string,
  actor: {
    employeeId?: string;
    profileId?: string;
    fullName?: string;
    email?: string;
    roles?: string[];
    activeRoleCode?: string | null;
    isDelegated?: boolean;
  }
): { allowed: boolean; reason?: string; applicantHierarchy: ApplicantHierarchyInfo } {
  const applicantHierarchy = resolveApplicantHierarchyInfo(
    req.employee_id || req.employee?.id || '',
    undefined,
    undefined,
    req.employee?.full_name
  );

  const normRole = (targetRole || '').trim().toLowerCase();
  const actorRolesNorm = (actor.roles || []).map((r) => r.trim().toLowerCase()).filter(Boolean);

  if (actor.isDelegated || actorRolesNorm.includes('super_admin')) {
    return { allowed: true, applicantHierarchy };
  }

  if (normRole !== 'kepala_unit' && normRole !== 'kepala_divisi') {
    return { allowed: true, applicantHierarchy };
  }

  const actorScope = resolveApproverOrgScope(actor);
  const hasConfiguredOrg =
    typeof organizationService.hasConfiguredOrgStorage === 'function'
      ? organizationService.hasConfiguredOrgStorage()
      : false;

  const activeStepMeta = req.approval_instance?.steps?.find(
    (s) => s.approver_role?.toLowerCase() === normRole
  );

  const actorEmpId = (actorScope.actorEmployeeId || actor.employeeId || '').trim();
  const actorEmpDet = actorEmpId ? getDeterministicEmployeeUuid(actorEmpId) : '';
  const actorFullName = (actorScope.actorFullName || actor.fullName || '').trim();

  const matchesEmpId = (targetEmpId?: string | null): boolean => {
    const clean = (targetEmpId || '').trim();
    if (!clean || !actorEmpId) return false;
    if (clean === actorEmpId || isSameEmployeeIdentifier(clean, actorEmpId)) return true;
    const det = getDeterministicEmployeeUuid(clean);
    return Boolean(actorEmpDet && det && actorEmpDet === det);
  };

  if (normRole === 'kepala_unit') {
    const targetUnitId = (
      applicantHierarchy.unitId ||
      activeStepMeta?.target_unit_id ||
      ''
    )
      .trim()
      .toLowerCase();
    const targetUnitCode = (applicantHierarchy.unitCode || '').trim().toLowerCase();
    const targetUnitName = normalizeOrgLabelKey(
      applicantHierarchy.unitName || req.employee?.unit_name || activeStepMeta?.target_unit_name
    );
    const targetUnitHeadId =
      applicantHierarchy.unitHeadEmployeeId || activeStepMeta?.approver_employee_id;
    const targetUnitHeadName =
      applicantHierarchy.unitHeadName || activeStepMeta?.approver_name;

    const applicantHasExplicitHead = Boolean(targetUnitHeadId || targetUnitHeadName);
    const isMatched =
      matchesEmpId(targetUnitHeadId) ||
      Boolean(targetUnitHeadName && actorFullName && isMatchingOrgPersonName(actorFullName, targetUnitHeadName)) ||
      (targetUnitId ? actorScope.managedUnitIds.has(targetUnitId) : false) ||
      (targetUnitCode ? actorScope.managedUnitCodes.has(targetUnitCode) : false) ||
      (targetUnitName ? actorScope.managedUnitNames.has(targetUnitName) : false);

    if (isMatched) {
      return { allowed: true, applicantHierarchy };
    }

    if (!actorScope.hasUnitScope && !applicantHasExplicitHead && !hasConfiguredOrg) {
      return { allowed: true, applicantHierarchy };
    }

    const displayUnit =
      applicantHierarchy.unitName || req.employee?.unit_name || activeStepMeta?.target_unit_name;
    const reason = displayUnit
      ? targetUnitHeadName
        ? `Permohonan cuti ini berasal dari ${displayUnit} dan hanya dapat diproses oleh Kepala Unit terkait (${targetUnitHeadName}).`
        : `Permohonan cuti ini berasal dari ${displayUnit}, bukan unit kerja yang Anda pimpin.`
      : 'Pemohon tidak terdaftar pada unit kerja yang Anda pimpin di Struktur Organisasi Yayasan.';

    return { allowed: false, reason, applicantHierarchy };
  }

  // normRole === 'kepala_divisi'
  const targetDivisionId = (
    applicantHierarchy.divisionId ||
    activeStepMeta?.target_division_id ||
    ''
  )
    .trim()
    .toLowerCase();
  const targetDivisionName = normalizeOrgLabelKey(
    applicantHierarchy.divisionName ||
      req.employee?.division_name ||
      activeStepMeta?.target_division_name
  );
  const targetUnitId = (
    applicantHierarchy.unitId ||
    activeStepMeta?.target_unit_id ||
    ''
  )
    .trim()
    .toLowerCase();
  const targetUnitCode = (applicantHierarchy.unitCode || '').trim().toLowerCase();
  const targetUnitName = normalizeOrgLabelKey(
    applicantHierarchy.unitName || req.employee?.unit_name || activeStepMeta?.target_unit_name
  );
  const targetDivHeadId =
    applicantHierarchy.divisionHeadEmployeeId || activeStepMeta?.approver_employee_id;
  const targetDivHeadName =
    applicantHierarchy.divisionHeadName || activeStepMeta?.approver_name;

  const applicantHasExplicitHead = Boolean(targetDivHeadId || targetDivHeadName);
  const isMatched =
    matchesEmpId(targetDivHeadId) ||
    Boolean(targetDivHeadName && actorFullName && isMatchingOrgPersonName(actorFullName, targetDivHeadName)) ||
    (targetDivisionId ? actorScope.managedDivisionIds.has(targetDivisionId) : false) ||
    (targetDivisionName ? actorScope.managedDivisionNames.has(targetDivisionName) : false) ||
    (targetUnitId ? actorScope.managedDivisionChildUnitIds.has(targetUnitId) : false) ||
    (targetUnitCode ? actorScope.managedDivisionChildUnitCodes.has(targetUnitCode) : false) ||
    (targetUnitName ? actorScope.managedDivisionChildUnitNames.has(targetUnitName) : false);

  if (isMatched) {
    return { allowed: true, applicantHierarchy };
  }

  if (!actorScope.hasDivisionScope && !applicantHasExplicitHead && !hasConfiguredOrg) {
    return { allowed: true, applicantHierarchy };
  }

  const displayDiv =
    applicantHierarchy.divisionName ||
    req.employee?.division_name ||
    activeStepMeta?.target_division_name;
  const reason = displayDiv
    ? targetDivHeadName
      ? `Permohonan cuti ini berasal dari ${displayDiv} dan hanya dapat diproses oleh Kepala Divisi terkait (${targetDivHeadName}).`
      : `Permohonan cuti ini berasal dari ${displayDiv}, bukan divisi yang Anda pimpin.`
    : 'Pemohon tidak terdaftar pada divisi atau unit di bawah naungan Anda di Struktur Organisasi Yayasan.';

  return { allowed: false, reason, applicantHierarchy };
}

export function isRequestVisibleInApproverQueue(
  req: LeaveRequest,
  actor: {
    employeeId?: string;
    profileId?: string;
    fullName?: string;
    email?: string;
    activeRoles?: string[];
    assignedRoles?: string[];
    activeRoleCode?: string | null;
    delegations?: ApproverDelegation[];
  }
): boolean {
  const effectiveRoles =
    actor.activeRoles && actor.activeRoles.length > 0
      ? actor.activeRoles
      : actor.activeRoleCode
        ? [actor.activeRoleCode]
        : actor.assignedRoles || [];
  const normRoles = effectiveRoles.map((r) => r.trim().toLowerCase()).filter(Boolean);

  if (
    normRoles.some((r) =>
      ['super_admin', 'pembina_yayasan', 'pimpinan_pesantren', 'kepala_cabang', 'admin_hr'].includes(r)
    )
  ) {
    return true;
  }

  // Applicant's own leave request
  if (actor.employeeId && req.employee_id) {
    const actorDet = getDeterministicEmployeeUuid(actor.employeeId);
    const reqDet = getDeterministicEmployeeUuid(req.employee_id);
    if (
      actor.employeeId === req.employee_id ||
      isSameEmployeeIdentifier(actor.employeeId, req.employee_id) ||
      (actorDet && reqDet && actorDet === reqDet)
    ) {
      return true;
    }
  }

  // Active delegation targeting actor for the current step
  if (actor.profileId && Array.isArray(actor.delegations) && actor.delegations.length > 0) {
    const todayIso = new Date().toISOString().split('T')[0];
    const currentStep = req.approval_instance?.steps?.find(
      (s) => s.step_number === req.approval_instance?.current_step
    );
    const activeDels = actor.delegations.filter(
      (d) =>
        d.active &&
        d.delegate_id === actor.profileId &&
        d.start_date <= todayIso &&
        d.end_date >= todayIso
    );
    if (activeDels.length > 0 && currentStep) {
      const accounts = userManagementService.getUserAccounts();
      for (const d of activeDels) {
        const delAcc = accounts.find(
          (a) => a.profile_id === d.delegator_id || a.auth_user_id === d.delegator_id
        );
        const delRoles = [delAcc?.role_code || '', ...(delAcc?.role_codes || [])].filter(Boolean);
        if (
          delRoles.length === 0 ||
          doesActorMatchApproverRole(currentStep.approver_role, delRoles, {
            allowSuperAdmin: false,
          })
        ) {
          return true;
        }
      }
    }
  }

  const holdsDiv = normRoles.includes('kepala_divisi');
  const holdsUnit = normRoles.includes('kepala_unit');

  if (holdsDiv) {
    const divCheck = doesApproverMatchApplicantOrgScope(req, 'kepala_divisi', {
      employeeId: actor.employeeId,
      profileId: actor.profileId,
      fullName: actor.fullName,
      email: actor.email,
      roles: normRoles,
      activeRoleCode: actor.activeRoleCode,
    });
    if (divCheck.allowed) return true;
  }

  if (holdsUnit) {
    const unitCheck = doesApproverMatchApplicantOrgScope(req, 'kepala_unit', {
      employeeId: actor.employeeId,
      profileId: actor.profileId,
      fullName: actor.fullName,
      email: actor.email,
      roles: normRoles,
      activeRoleCode: actor.activeRoleCode,
    });
    if (unitCheck.allowed) return true;
  }

  if (!holdsDiv && !holdsUnit) {
    return true;
  }

  return false;
}

export const leaveService = {
  /**
   * Synchronously read locally cached leave requests (local + cloud cache) so UI renders immediately without 0-count/spinner flicker.
   */
  getCachedLeaveRequests(
    filter: {
      employeeId?: string;
      institutionId?: string;
      status?: LeaveRequestStatus;
    } = {}
  ): LeaveRequest[] {
    const localStored = getStoredLeaveRequests().filter((r) => !isDeletedOrDummyLeaveRequest(r));
    let cloudStored: LeaveRequest[] = [];
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('tibyan_cloud_config_shared_leave_requests_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            cloudStored = (parsed as LeaveRequest[]).filter(
              (r) => !isDeletedOrDummyLeaveRequest(r)
            );
          }
        }
      }
    } catch {
      cloudStored = [];
    }
    const combined = mergeLeaveRequests(localStored, cloudStored).map((r) => enrichLeaveRequest(r));
    return filterLeaveRequests(combined, filter);
  },

  /**
   * Get all active leave types
   */
  async getLeaveTypes(): Promise<LeaveType[]> {
    if (!isSupabaseConfigured() || !(await hasAuthenticatedSupabaseSession())) {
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
      const harmonized = harmonizeLeaveTypes(raw.length > 0 ? raw : FALLBACK_LEAVE_TYPES);
      cacheLiveLeaveTypes([...raw, ...harmonized]);
      return harmonized;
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
    const storagePath = `${institutionId}/${employeeId}/leave-attachments/${Date.now()}_${cleanName}`;

    // 3. Attempt Supabase Storage upload when configured with an active authenticated session
    if (isSupabaseConfigured() && (await hasAuthenticatedSupabaseSession())) {
      try {
        const { error: uploadError } = await supabase.storage
          .from('employee-documents')
          .upload(storagePath, file, {
            contentType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
            upsert: true,
          });

        if (!uploadError) {
          const storageBucket = supabase.storage.from('employee-documents');
          const { data: signedData } = await storageBucket.createSignedUrl(storagePath, 3600);
          if (signedData?.signedUrl) {
            return {
              url: signedData.signedUrl,
              path: storagePath,
              name: cleanName,
            };
          }
          // Only fall back to getPublicUrl under isolated test mocks; private bucket URLs must be signed in production.
          if (isTestEnv()) {
            const { data: publicData } = storageBucket.getPublicUrl(storagePath);
            return {
              url: publicData.publicUrl,
              path: storagePath,
              name: cleanName,
            };
          }
          throw new Error('Gagal membuat signed URL aman untuk dokumen lampiran.');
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
    const { approvedByCode, pendingByCode, returnedByCode } = summarizeLocalLeaveUsageByCode(
      employeeId,
      year
    );

    const annualEnt = override ? override.annual_leave_quota : 12;
    const annualAdj =
      override?.used_leave_adjustment !== undefined ? override.used_leave_adjustment : 0;
    const annualApproved = approvedByCode['cuti_tahunan'] || 0;
    const annualPending = pendingByCode['cuti_tahunan'] || 0;
    const annualUsed = Math.max(0, annualAdj + annualApproved);

    const sickShortApproved = approvedByCode['cuti_sakit_jangka_pendek'] || 0;
    const sickShortPending = pendingByCode['cuti_sakit_jangka_pendek'] || 0;
    const sickLongApproved = approvedByCode['cuti_sakit_berkepanjangan'] || 0;
    const sickLongPending = pendingByCode['cuti_sakit_berkepanjangan'] || 0;
    const urgentApproved = approvedByCode['izin_keperluan_mendesak'] || 0;
    const urgentPending = pendingByCode['izin_keperluan_mendesak'] || 0;

    const fallbackBalances: LeaveBalance[] = [
      {
        id: `bal-${employeeId}-1`,
        employee_id: employeeId,
        leave_type_id: 'lt-1',
        year,
        entitlement: annualEnt,
        used: annualUsed,
        pending: annualPending,
        remaining: Math.max(0, annualEnt - annualUsed - annualPending),
        leave_type: FALLBACK_LEAVE_TYPES[0],
      },
      {
        id: `bal-${employeeId}-2-short`,
        employee_id: employeeId,
        leave_type_id: 'lt-sakit-pendek',
        year,
        entitlement: 14,
        used: sickShortApproved,
        pending: sickShortPending,
        remaining: Math.max(0, 14 - sickShortApproved - sickShortPending),
        leave_type: FALLBACK_LEAVE_TYPES[1],
      },
      {
        id: `bal-${employeeId}-2-long`,
        employee_id: employeeId,
        leave_type_id: 'lt-sakit-panjang',
        year,
        entitlement: 14,
        used: sickLongApproved,
        pending: sickLongPending,
        remaining: Math.max(0, 14 - sickLongApproved - sickLongPending),
        leave_type: FALLBACK_LEAVE_TYPES[2],
      },
      {
        id: `bal-${employeeId}-3`,
        employee_id: employeeId,
        leave_type_id: 'lt-3',
        year,
        entitlement: 3,
        used: urgentApproved,
        pending: urgentPending,
        remaining: Math.max(0, 3 - urgentApproved - urgentPending),
        leave_type: FALLBACK_LEAVE_TYPES[3],
      },
    ];

    if (!isSupabaseConfigured() || !(await hasAuthenticatedSupabaseSession())) {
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
        const typeCode = r.leave_types?.code || '';
        const localApprovedForCode = typeCode ? approvedByCode[typeCode] || 0 : 0;
        const localPendingForCode = typeCode ? pendingByCode[typeCode] || 0 : 0;
        const localReturnedForCode = typeCode ? returnedByCode[typeCode] || 0 : 0;
        let ent = r.entitlement;
        let used =
          localReturnedForCode > 0
            ? localApprovedForCode
            : Math.max(r.used || 0, localApprovedForCode);
        const pending = Math.max(r.pending || 0, localPendingForCode);
        if (override && (typeCode === 'cuti_tahunan' || r.leave_type_id === 'lt-1')) {
          ent = override.annual_leave_quota;
          if (override.used_leave_adjustment !== undefined) {
            const baseAnnualUsed =
              localReturnedForCode > 0 ? annualApproved : Math.max(r.used || 0, annualApproved);
            used = Math.max(0, override.used_leave_adjustment + baseAnnualUsed);
          }
        }
        return {
          ...r,
          entitlement: ent,
          used,
          pending,
          leave_type: r.leave_types,
          remaining: Math.max(0, ent - used - pending),
        };
      });
    } catch {
      return fallbackBalances;
    }
  },

  /**
   * Mengembalikan jatah cuti untuk satu atau beberapa pengajuan cuti yang sudah disetujui final
   * oleh Admin HR / Super Admin, mengubah status pengajuan menjadi 'returned' ("Dikembalikan")
   * secara idempoten (anti pengembalian ganda), menyinkronkan ke Supabase PostgreSQL & leave_balances,
   * serta mencatat jejak audit.
   */
  async returnApprovedLeaveRequests(
    items: LeaveQuotaReturnItem[],
    actorProfile?: { id: string; full_name: string; role?: string }
  ): Promise<{ returnedRequests: LeaveRequest[]; skippedAlreadyReturnedIds: string[] }> {
    if (!Array.isArray(items) || items.length === 0) {
      return { returnedRequests: [], skippedAlreadyReturnedIds: [] };
    }

    const nowIso = new Date().toISOString();
    const actorName = actorProfile?.full_name || 'Admin HR';
    const actorId = actorProfile?.id || null;
    const cachedStored = getStoredLeaveRequests().map((r) => normalizeReturnedLeaveFields(r));
    const cachedMerged = this.getCachedLeaveRequests().map((r) => normalizeReturnedLeaveFields(r));
    const returnedRequests: LeaveRequest[] = [];
    const skippedAlreadyReturnedIds: string[] = [];

    for (const item of items) {
      if (!item?.request_id) continue;
      const existing =
        cachedStored.find((r) => r.id === item.request_id) ||
        cachedMerged.find((r) => r.id === item.request_id) ||
        (item.request_snapshot ? normalizeReturnedLeaveFields(item.request_snapshot) : undefined);
      if (!existing) continue;

      // Strict anti-double-refund guard: never process a request already marked returned
      if (isLeaveRequestReturned(existing) || existing.status !== 'approved') {
        if (isLeaveRequestReturned(existing)) {
          skippedAlreadyReturnedIds.push(existing.id);
        }
        continue;
      }

      const duration = Math.max(1, Math.round(existing.duration_days || 1));
      const safeReturnedDays = Math.max(1, Math.min(duration, Math.round(item.returned_days || duration)));
      const cleanReason =
        (item.reason || '').trim() || 'Pengembalian jatah cuti oleh Admin HR';
      const encodedReason = encodeQuotaReturnedReason(
        cleanReason,
        safeReturnedDays,
        item.mode === 'half' ? 'half' : 'full',
        actorName
      );

      if (isSupabaseConfigured() && supabase && isValidUuid(existing.id)) {
        let remoteSyncedViaRpc = false;

        // Layer 1 (Post-Migration 060): Atomic SECURITY DEFINER RPC
        try {
          if (typeof supabase.rpc === 'function') {
            const { error: rpcErr } = await supabase.rpc('return_approved_leave_request_quota', {
              p_request_id: existing.id,
              p_returned_days: safeReturnedDays,
              p_reason: cleanReason,
            });
            if (!rpcErr) {
              remoteSyncedViaRpc = true;
            }
          }
        } catch {
          remoteSyncedViaRpc = false;
        }

        // Layer 2: Direct UPDATE with native 'returned' columns, falling back to
        // existing cancelled_at/cancelled_reason marker column before Migration 060 is applied.
        if (!remoteSyncedViaRpc) {
          let nativeUpdateOk = false;
          try {
            const { error: nativeErr } = await supabase
              .from('leave_requests')
              .update({
                status: 'returned',
                returned_at: nowIso,
                returned_reason: cleanReason,
                returned_days: safeReturnedDays,
                returned_by: isValidUuid(actorId) ? actorId : null,
                returned_by_name: actorName,
                updated_at: nowIso,
              })
              .eq('id', existing.id);
            if (!nativeErr) {
              nativeUpdateOk = true;
            }
          } catch {
            nativeUpdateOk = false;
          }

          if (!nativeUpdateOk) {
            try {
              await supabase
                .from('leave_requests')
                .update({
                  cancelled_at: nowIso,
                  cancelled_reason: encodedReason,
                  updated_at: nowIso,
                })
                .eq('id', existing.id);
            } catch {
              // Non-blocking fallback when offline
            }
          }

          await syncSupabaseLeaveBalanceOnAction(existing, 'return_quota', safeReturnedDays);
        }
      }

      const updatedRequest: LeaveRequest = {
        ...existing,
        status: 'returned',
        cancelled_at: nowIso,
        cancelled_reason: encodedReason,
        returned_at: nowIso,
        returned_reason: cleanReason,
        returned_days: safeReturnedDays,
        returned_by: actorId,
        returned_by_name: actorName,
        updated_at: nowIso,
      };

      returnedRequests.push(updatedRequest);

      // Append-only audit trail
      try {
        const { auditService } = await import('../audit/auditService');
        await auditService.logAudit({
          actor_id: actorId || 'admin-hr-profile',
          action: 'LEAVE_QUOTA_RETURNED',
          entity_type: 'leave_requests',
          entity_id: existing.id,
          reason: cleanReason,
          before_json: {
            status: existing.status,
            duration_days: existing.duration_days,
            employee_id: existing.employee_id,
          },
          after_json: {
            status: 'returned',
            returned_days: safeReturnedDays,
            returned_at: nowIso,
            returned_by_name: actorName,
            employee_id: existing.employee_id,
          },
        });
      } catch {
        // Non-blocking
      }
    }

    if (returnedRequests.length > 0) {
      const syncedList = mergeLeaveRequests(returnedRequests, this.getCachedLeaveRequests());
      saveStoredLeaveRequests(syncedList);
      if (!isSupabaseConfigured() || isTestEnv()) {
        cloudSyncService
          .setCloudConfig('shared_leave_requests_v1', syncedList.slice(0, 200))
          .catch(() => {});
      }
    }

    return { returnedRequests, skippedAlreadyReturnedIds };
  },

  /**
   * Override kuota dan jatah cuti seorang pegawai (Khusus Admin HR & Super Admin)
   */
  async overrideEmployeeLeave(
    payload: SetEmployeeLeaveOverridePayload,
    actorProfile?: { id: string; full_name: string; role?: string }
  ): Promise<EmployeeLeaveOverride> {
    const updatedBy = actorProfile?.full_name || payload.updated_by || 'Admin HR';

    // 1. Transition any selected approved leave requests to 'returned' ("Dikembalikan") FIRST
    //    so status & leave_balances stay 100% synchronized and protected from double-refund.
    if (Array.isArray(payload.returned_requests) && payload.returned_requests.length > 0) {
      await this.returnApprovedLeaveRequests(
        payload.returned_requests.map((item) => ({
          ...item,
          reason: item.reason || payload.reason,
        })),
        actorProfile
      );
    }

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

        await supabase.from('employee_leave_quota_overrides').upsert(
          {
            employee_id: targetUuid || payload.employee_id,
            institution_id: payload.institution_id || null,
            year,
            annual_leave_quota: override.annual_leave_quota,
            used_leave_adjustment: override.used_leave_adjustment || 0,
            notes: override.reason,
            created_by: actorProfile?.id || null,
            created_by_name: updatedBy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'employee_id,year' }
        );

        const { data: ltData } = await supabase
          .from('leave_types')
          .select('id')
          .eq('code', 'cuti_tahunan')
          .maybeSingle();

        if (ltData?.id) {
          // Simpan hanya entitlement pada leave_balances agar used sistem (cuti disetujui final) tetap utuh
          // sementara kredit pengembalian (-) / penyesuaian manual (+) dihitung akurat dari used_leave_adjustment.
          await supabase.from('leave_balances').upsert(
            {
              employee_id: targetUuid || payload.employee_id,
              leave_type_id: ltData.id,
              year,
              entitlement: override.annual_leave_quota,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'employee_id,leave_type_id,year' }
          );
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
    // 1. Fetch from Local Storage and Cloud Config (non-destructive baseline)
    const localStored = getStoredLeaveRequests().filter((r) => !isDeletedOrDummyLeaveRequest(r));
    let cloudStored: LeaveRequest[] = [];
    // Live production reads strictly from RLS-protected public.leave_requests (retired shared_leave_requests_v1 blob)
    if (!isSupabaseConfigured() || isTestEnv()) {
      try {
        cloudStored = await cloudSyncService.getCloudConfig<LeaveRequest[]>('shared_leave_requests_v1', []);
      } catch {
        cloudStored = [];
      }
    }
    const cleanCloud = Array.isArray(cloudStored)
      ? cloudStored.filter((r) => !isDeletedOrDummyLeaveRequest(r))
      : [];

    let combined = mergeLeaveRequests(localStored, cleanCloud);

    // 2. Fetch from Supabase Live if configured & transport reachable (Without PGRST200 join bug)
    if (
      isSupabaseConfigured() &&
      supabase &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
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
        if (filter.institutionId && filter.institutionId !== 'all' && isValidUuid(filter.institutionId)) {
          query = query.eq('institution_id', filter.institutionId);
        }
        if (filter.status) {
          query = query.eq('status', filter.status);
        }

        const { data: dbRows, error: dbErr } = await query;
        if (!dbErr && Array.isArray(dbRows)) {
          const leaveIds = dbRows.map((r) => r.id);
          const instanceMap = new Map<string, ApprovalInstance>();

          if (leaveIds.length > 0) {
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
            return normalizeReturnedLeaveFields({
              ...row,
              employee: row.employees || undefined,
              leave_type: leaveType,
              approval_instance: instanceMap.get(row.id),
            });
          });

          // Cache live UUID leave_types returned from Postgres so UUID lookups stay consistent
          cacheLiveLeaveTypes(remoteMapped.map((r) => r.leave_type));

          // Non-destructive merge across ALL query modes: never let an empty RLS-filtered
          // Postgres response wipe valid shared cloud or cached leave requests (e.g., for Kepala Divisi / Kepala Unit).
          const cleanRemote = remoteMapped.filter((r) => !isDeletedOrDummyLeaveRequest(r));
          combined = mergeLeaveRequests(cleanRemote, combined).filter(
            (r) => !isDeletedOrDummyLeaveRequest(r)
          );
        }
      } catch {
        // Fallback to combined local + cloud
      }
    }

    // 3. Batch-fetch live Supabase roles for applicants of active pending requests so dual-role Kepala Unit / Kepala Divisi are recognized even on fresh devices
    const pendingApplicantIds = Array.from(
      new Set(
        combined
          .filter((r) => r.status === 'submitted' || r.status === 'in_review')
          .map((r) => r.employee_id || r.employee?.id || '')
          .filter(Boolean)
      )
    );
    const liveRoleMap = await fetchLiveRoleMapForEmployees(pendingApplicantIds);

    // 4. Enrich all records and auto-reconcile any redundant self-held Kepala Unit / Kepala Divisi steps
    const enrichedList = combined.map((raw) => {
      const empKey = raw.employee_id || raw.employee?.id || '';
      const detKey = empKey ? getDeterministicEmployeeUuid(empKey) : null;
      const liveRoles =
        liveRoleMap.get(empKey) ||
        (detKey ? liveRoleMap.get(detKey) : undefined) ||
        undefined;
      const beforePendingCount = (raw.approval_instance?.steps || []).filter(
        (s) => s.status === 'pending'
      ).length;
      const enriched = enrichLeaveRequest(raw, liveRoles);
      const afterPendingCount = (enriched.approval_instance?.steps || []).filter(
        (s) => s.status === 'pending'
      ).length;

      if (
        isSupabaseConfigured() &&
        supabase &&
        isValidUuid(enriched.id) &&
        afterPendingCount < beforePendingCount &&
        !RETRY_RECONCILED_REMOTE_IDS.has(enriched.id)
      ) {
        RETRY_RECONCILED_REMOTE_IDS.add(enriched.id);
        Promise.resolve(
          supabase.rpc('reconcile_self_held_leave_steps', {
            p_leave_request_id: enriched.id,
          })
        ).catch(() => {});
      }

      return enriched;
    });

    // Save back to local storage only when serialized content changed
    const prevRaw =
      typeof localStorage !== 'undefined' ? localStorage.getItem(LEAVE_STORAGE_KEY) : null;
    const nextSerialized = JSON.stringify(enrichedList);
    if (prevRaw !== nextSerialized) {
      saveStoredLeaveRequests(enrichedList);
    }

    // 5. Multi-identity filtering
    return filterLeaveRequests(enrichedList, filter);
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

    if (
      isValidUuid(payload.leave_type_id) &&
      !readCachedLiveLeaveTypes().some((t) => t.id === payload.leave_type_id) &&
      isSupabaseConfigured() &&
      supabase &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      try {
        const { data: matchedTypeRow } = await supabase
          .from('leave_types')
          .select('*')
          .eq('id', payload.leave_type_id)
          .maybeSingle();
        if (matchedTypeRow) {
          cacheLiveLeaveTypes([matchedTypeRow as LeaveType]);
        }
      } catch {
        // Non-blocking fallback when leave_types lookup unavailable
      }
    }

    const leaveType = resolveLeaveTypeFromKnownSources(
      payload.leave_type_id,
      null,
      payload.reason,
      duration,
      Boolean(payload.attachment_id || payload.attachment_url)
    );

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
    if (
      (isShortSickness || leaveType.code === 'cuti_sakit_jangka_pendek') &&
      !enrichedReason.includes('[Cuti Sakit Jangka Pendek]')
    ) {
      enrichedReason = `[Cuti Sakit Jangka Pendek] ${enrichedReason}`;
    } else if (
      (isLongSickness || leaveType.code === 'cuti_sakit_berkepanjangan') &&
      !enrichedReason.includes('[Cuti Sakit Berkepanjangan]')
    ) {
      enrichedReason = `[Cuti Sakit Berkepanjangan] ${enrichedReason}`;
    }

    // 4. Resolve hierarchical approval chain based on applicant position + live/session multi-role assignments
    const matchedApplicantEmp = getStoredEmployees().find(
      (e) =>
        e.id === payload.employee_id ||
        e.employee_code?.toLowerCase() === payload.employee_id.toLowerCase() ||
        getDeterministicEmployeeUuid(e.id) === payload.employee_id ||
        isSameEmployeeIdentifier(e.id, payload.employee_id)
    );
    const liveApplicantRoles = await fetchLiveRoleCodesForApplicant(
      payload.employee_id,
      matchedApplicantEmp?.email,
      matchedApplicantEmp?.full_name
    );
    const applicantHierarchy = resolveApplicantHierarchyInfo(
      payload.employee_id,
      liveApplicantRoles.length > 0 ? liveApplicantRoles : undefined,
      matchedApplicantEmp?.primary_assignment?.position?.name,
      matchedApplicantEmp?.full_name
    );
    const stepsDef = resolveApprovalChain({
      applicantPositionCode: applicantHierarchy.applicantPositionCode,
      applicantRoleCode: applicantHierarchy.applicantRoleCode,
      applicantRoles: applicantHierarchy.applicantRoles,
      applicantIsUnitHead: applicantHierarchy.applicantIsUnitHead,
      applicantIsDivisionHead: applicantHierarchy.applicantIsDivisionHead,
      applicantIsBranchHead: applicantHierarchy.applicantIsBranchHead,
      applicantIsAdminHR: applicantHierarchy.applicantIsAdminHR,
      unitId: applicantHierarchy.unitId,
      unitName: applicantHierarchy.unitName,
      unitHeadName: applicantHierarchy.unitHeadName,
      unitHeadEmployeeId: applicantHierarchy.unitHeadEmployeeId,
      divisionId: applicantHierarchy.divisionId,
      divisionName: applicantHierarchy.divisionName,
      divisionHeadName: applicantHierarchy.divisionHeadName,
      divisionHeadEmployeeId: applicantHierarchy.divisionHeadEmployeeId,
      durationDays: duration,
      leaveTypeCode: leaveType.code,
      requiresAttachment: leaveType.requires_attachment,
      hasAttachment: !!payload.attachment_id || !!payload.attachment_url,
    });

    const now = new Date().toISOString();
    const tempId = `leave-loc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // 5. Build enriched leave request
    const newReq = enrichLeaveRequest(
      {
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
            ...(s.target_unit_id ? { target_unit_id: s.target_unit_id } : {}),
            ...(s.target_unit_name ? { target_unit_name: s.target_unit_name } : {}),
            ...(s.target_division_id ? { target_division_id: s.target_division_id } : {}),
            ...(s.target_division_name ? { target_division_name: s.target_division_name } : {}),
            ...(s.approver_name ? { approver_name: s.approver_name } : {}),
            ...(s.approver_employee_id ? { approver_employee_id: s.approver_employee_id } : {}),
            status: 'pending',
          })),
        },
      },
      applicantHierarchy.applicantRoles
    );

    // 6. Persist IMMEDIATELY to Local Storage and Cloud Config (Resilient Hybrid)
    const currentStored = getStoredLeaveRequests();
    const updatedStored = [newReq, ...currentStored.filter((r) => r.id !== newReq.id)];
    saveStoredLeaveRequests(updatedStored);
    if (!isSupabaseConfigured() || isTestEnv()) {
      cloudSyncService.setCloudConfig('shared_leave_requests_v1', updatedStored.slice(0, 200)).catch(() => {});
    }

    // 7. Attempt Live Supabase Synchronization if configured; queue to offline outbox if offline/failed
    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isSupabaseConfigured() && supabase) {
      let dbLeaveTypeId = payload.leave_type_id;
      const effectiveInstUuid = isValidUuid(payload.institution_id)
        ? payload.institution_id
        : '11111111-1111-1111-1111-111111111111';

      if (isBrowserOffline) {
        await offlineMutationQueue.enqueue({
          kind: 'leave.create',
          idempotencyKey: `leave:${tempId}`,
          summary: `Pengajuan ${leaveType.name} (${payload.start_date} s.d. ${payload.end_date})`,
          payload: {
            localId: tempId,
            employee_id: payload.employee_id,
            institution_id: effectiveInstUuid,
            leave_type_id: dbLeaveTypeId,
            leave_type_code: leaveType.code,
            start_date: payload.start_date,
            end_date: payload.end_date,
            duration_days: duration,
            reason: enrichedReason,
            attachment_id: isValidUuid(payload.attachment_id) ? payload.attachment_id : null,
            attachment_url: payload.attachment_url || null,
            is_retroactive: retroVal.isRetroactive,
            steps: stepsDef,
          },
        });
      } else {
        try {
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
              const { data: insertedSteps } = await supabase
                .from('approval_instance_steps')
                .insert(stepsToInsert)
                .select();

              if (newReq.approval_instance) {
                const dbSteps = Array.isArray(insertedSteps)
                  ? (insertedSteps as ApprovalInstanceStep[])
                  : [];
                newReq.approval_instance = {
                  ...newReq.approval_instance,
                  id: instData.id,
                  entity_id: remoteId,
                  steps:
                    dbSteps.length > 0
                      ? [...dbSteps].sort((a, b) => a.step_number - b.step_number)
                      : (newReq.approval_instance.steps || []).map((st) => ({
                          ...st,
                          instance_id: instData.id,
                        })),
                };
              }
            }

            // Update local list with the newly confirmed remote ID
            const latestStored = getStoredLeaveRequests();
            const syncedList = [newReq, ...latestStored.filter((r) => r.id !== tempId && r.id !== remoteId)];
            saveStoredLeaveRequests(syncedList);
            if (!isSupabaseConfigured() || isTestEnv()) {
              cloudSyncService.setCloudConfig('shared_leave_requests_v1', syncedList.slice(0, 200)).catch(() => {});
            }
          } else if (insertErr) {
            throw insertErr;
          }
        } catch (err) {
          console.warn('[leaveService] Supabase live insert failed, queued in offline outbox:', err);
          await offlineMutationQueue.enqueue({
            kind: 'leave.create',
            idempotencyKey: `leave:${tempId}`,
            summary: `Pengajuan ${leaveType.name} (${payload.start_date} s.d. ${payload.end_date})`,
            payload: {
              localId: tempId,
              employee_id: payload.employee_id,
              institution_id: effectiveInstUuid,
              leave_type_id: dbLeaveTypeId,
              leave_type_code: leaveType.code,
              start_date: payload.start_date,
              end_date: payload.end_date,
              duration_days: duration,
              reason: enrichedReason,
              attachment_id: isValidUuid(payload.attachment_id) ? payload.attachment_id : null,
              attachment_url: payload.attachment_url || null,
              is_retroactive: retroVal.isRetroactive,
              steps: stepsDef,
            },
          });
        }
      }
    } else if (isBrowserOffline) {
      await offlineMutationQueue.enqueue({
        kind: 'leave.create',
        idempotencyKey: `leave:${tempId}`,
        summary: `Pengajuan ${leaveType.name} (${payload.start_date} s.d. ${payload.end_date})`,
        payload: {
          localId: tempId,
          employee_id: payload.employee_id,
          institution_id: payload.institution_id,
          leave_type_id: payload.leave_type_id,
          leave_type_code: leaveType.code,
          start_date: payload.start_date,
          end_date: payload.end_date,
          duration_days: duration,
          reason: enrichedReason,
          attachment_id: payload.attachment_id || null,
          attachment_url: payload.attachment_url || null,
          is_retroactive: retroVal.isRetroactive,
          steps: stepsDef,
        },
      });
    }

    // 8. Dispatch PWA Push & In-App notifications (Approver & Applicant)
    const firstStep = stepsDef[0];
    const firstStepRole = firstStep?.approver_role || 'kepala_unit';
    const firstStepScopeLabel =
      firstStepRole === 'kepala_unit' && applicantHierarchy.unitName
        ? ` (${applicantHierarchy.unitName})`
        : firstStepRole === 'kepala_divisi' && applicantHierarchy.divisionName
          ? ` (${applicantHierarchy.divisionName})`
          : '';

    notificationService.dispatchNotification({
      recipient_id: firstStep?.approver_employee_id || `role:${firstStepRole}`,
      ...(firstStep?.approver_employee_id ? { employee_id: firstStep.approver_employee_id } : {}),
      target_role: firstStepRole,
      institution_id: payload.institution_id,
      event_type: 'leave.submitted',
      title: 'Pengajuan Cuti Baru',
      body: `Pengajuan ${leaveType.name} selama ${duration} hari${firstStepScopeLabel} diajukan untuk ditinjau.`,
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

    if (!request.approval_instance) {
      throw new Error('Alur persetujuan tidak ditemukan untuk pengajuan ini.');
    }
    if (['approved', 'rejected', 'cancelled'].includes(request.status)) {
      throw new Error('Pengajuan cuti ini sudah selesai diproses.');
    }

    const instance = request.approval_instance;
    const sortedSteps = [...(instance.steps || [])].sort(
      (a, b) => a.step_number - b.step_number
    );
    const totalSteps = Math.max(instance.total_steps || 0, sortedSteps.length);
    const currentStepNum = instance.current_step;
    const currentStep = sortedSteps.find((s) => s.step_number === currentStepNum);

    if (!currentStep || currentStep.status !== 'pending') {
      throw new Error('Tahap persetujuan saat ini tidak aktif atau sudah diproses.');
    }

    const actorCtx = resolveActorContextForApproval(payload);
    let effectiveActorRoles = [...actorCtx.roles];
    let isDelegatedStep = false;

    if (
      effectiveActorRoles.length > 0 &&
      !doesActorMatchApproverRole(currentStep.approver_role, effectiveActorRoles) &&
      isSupabaseConfigured() &&
      supabase &&
      isValidUuid(payload.actor_profile_id)
    ) {
      try {
        const today = new Date().toISOString().split('T')[0];
        const { data: delegations } = await supabase
          .from('approver_delegations')
          .select('delegator_id, start_date, end_date, active')
          .eq('delegate_id', payload.actor_profile_id)
          .eq('active', true)
          .lte('start_date', today)
          .gte('end_date', today);

        if (Array.isArray(delegations) && delegations.length > 0) {
          const delegatorIds = delegations.map((d) => d.delegator_id).filter(Boolean);
          const { data: delegatorRoles } = await supabase
            .from('role_assignments')
            .select('roles(code)')
            .in('profile_id', delegatorIds);

          const delegatedCodes = collectNormalizedRoleCodes(delegatorRoles);

          if (
            doesActorMatchApproverRole(currentStep.approver_role, delegatedCodes, {
              allowSuperAdmin: false,
            })
          ) {
            isDelegatedStep = true;
            effectiveActorRoles = Array.from(
              new Set([...effectiveActorRoles, currentStep.approver_role.toLowerCase()])
            );
          }
        }
      } catch {
        // Fallback smoothly if offline or mock client omits delegation tables
      }
    }

    const seqValidation = validateSequentialStepTransition(
      sortedSteps,
      currentStepNum,
      effectiveActorRoles.length > 0 ? effectiveActorRoles : undefined
    );
    if (!seqValidation.valid) {
      throw new Error(
        seqValidation.error || 'Alur persetujuan berjenjang tidak boleh dilompati.'
      );
    }

    const orgScopeCheck = doesApproverMatchApplicantOrgScope(request, currentStep.approver_role, {
      employeeId: actorCtx.employeeId,
      profileId: payload.actor_profile_id,
      fullName: actorCtx.fullName,
      email: actorCtx.email,
      roles: effectiveActorRoles,
      isDelegated: isDelegatedStep,
    });
    if (!orgScopeCheck.allowed) {
      throw new Error(
        orgScopeCheck.reason ||
          'Permohonan cuti ini berasal dari unit atau divisi di luar wewenang Anda.'
      );
    }

    const isReject = payload.action === 'reject';
    if (isReject && (!payload.notes || payload.notes.trim() === '')) {
      throw new Error('Alasan penolakan pengajuan cuti wajib diisi.');
    }

    const isFinalStep = currentStepNum >= totalSteps;
    const allPreviousApproved = sortedSteps
      .filter((s) => s.step_number < currentStepNum)
      .every((s) => s.status === 'approved');
    const isFinalAdminHrStep =
      currentStep.approver_role === 'admin_hr' && isFinalStep && allPreviousApproved;

    const actorEmpDetUuid = actorCtx.employeeId
      ? getDeterministicEmployeeUuid(actorCtx.employeeId)
      : '';
    const reqEmpDetUuid = getDeterministicEmployeeUuid(request.employee_id || '');
    const isSelfRequest = Boolean(
      actorCtx.employeeId &&
        (actorCtx.employeeId === request.employee_id ||
          isSameEmployeeIdentifier(actorCtx.employeeId, request.employee_id) ||
          (actorEmpDetUuid && reqEmpDetUuid && actorEmpDetUuid === reqEmpDetUuid))
    );

    if (isSelfRequest && (!isFinalAdminHrStep || isReject)) {
      throw new Error(
        'Tidak diperbolehkan menyetujui atau menolak pengajuan cuti milik sendiri sebelum seluruh persetujuan atasan selesai.'
      );
    }

    const nowIso = new Date().toISOString();
    const effectiveActorProfileId = isValidUuid(payload.actor_profile_id)
      ? payload.actor_profile_id
      : null;

    const updatedSteps: ApprovalInstanceStep[] = sortedSteps.map((s) =>
      s.step_number === currentStepNum
        ? {
            ...s,
            status: isReject ? 'rejected' : 'approved',
            action_date: nowIso,
            notes: payload.notes?.trim() || undefined,
            effective_approver_id: payload.actor_profile_id,
          }
        : s
    );

    const nextInstanceStatus: ApprovalInstance['status'] = isReject
      ? 'rejected'
      : isFinalStep
        ? 'approved'
        : 'pending';
    const nextRequestStatus: LeaveRequestStatus = isReject
      ? 'rejected'
      : isFinalStep
        ? 'approved'
        : 'in_review';
    const nextCurrentStep = isReject || isFinalStep ? currentStepNum : currentStepNum + 1;

    const updatedInstance: ApprovalInstance = {
      ...instance,
      current_step: nextCurrentStep,
      total_steps: totalSteps,
      status: nextInstanceStatus,
      steps: updatedSteps,
    };

    let updatedReq: Record<string, unknown> = {
      ...request,
      status: nextRequestStatus,
      updated_at: nowIso,
      approval_instance: updatedInstance,
    };

    const isStrictWorkflowGuardError = (err: unknown): boolean => {
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'message' in err
            ? String((err as { message?: unknown }).message || '')
            : String(err || '');
      const upper = msg.toUpperCase();
      return (
        upper.includes('SEQUENTIAL_APPROVAL_REQUIRED') ||
        upper.includes('FORBIDDEN_SELF_APPROVAL') ||
        upper.includes('INVALID_EMPLOYEE')
      );
    };

    if (isSupabaseConfigured() && supabase) {
      let remoteBlockedByRls = false;

      if (isValidUuid(currentStep.id)) {
        const { error: stepErr } = await supabase
          .from('approval_instance_steps')
          .update({
            status: isReject ? 'rejected' : 'approved',
            action_date: nowIso,
            notes: payload.notes?.trim() || null,
            effective_approver_id: effectiveActorProfileId,
          })
          .eq('id', currentStep.id);
        if (stepErr) {
          if (isStrictWorkflowGuardError(stepErr) || isTestEnv()) {
            throw stepErr;
          }
          remoteBlockedByRls = true;
          console.warn('[leaveService] Step update deferred/RLS fallback:', stepErr.message);
        }
      }

      if (!remoteBlockedByRls && isValidUuid(instance.id)) {
        const instPayload = isReject
          ? { status: 'rejected', updated_at: nowIso }
          : isFinalStep
            ? { status: 'approved', updated_at: nowIso }
            : { current_step: nextCurrentStep, updated_at: nowIso };

        const { error: instErr } = await supabase
          .from('approval_instances')
          .update(instPayload)
          .eq('id', instance.id);
        if (instErr) {
          if (isStrictWorkflowGuardError(instErr) || isTestEnv()) {
            throw instErr;
          }
          remoteBlockedByRls = true;
          console.warn('[leaveService] Instance update deferred/RLS fallback:', instErr.message);
        }
      }

      if (!remoteBlockedByRls && isValidUuid(request.id)) {
        const { data: dbUpdated, error: reqErr } = await supabase
          .from('leave_requests')
          .update({
            status: nextRequestStatus,
            updated_at: nowIso,
          })
          .eq('id', request.id)
          .select()
          .maybeSingle();

        if (reqErr) {
          if (isStrictWorkflowGuardError(reqErr) || isTestEnv()) {
            throw reqErr;
          }
          remoteBlockedByRls = true;
          console.warn('[leaveService] Request update deferred/RLS fallback:', reqErr.message);
        } else if (dbUpdated) {
          updatedReq = {
            ...(dbUpdated as Record<string, unknown>),
            approval_instance: updatedInstance,
          };
        }
      }

      if (!remoteBlockedByRls) {
        if (isReject) {
          await syncSupabaseLeaveBalanceOnAction(request, 'reject_or_cancel');
        } else if (isFinalStep) {
          // Deduct leave balance ONLY when Admin HR approves the final step
          await syncSupabaseLeaveBalanceOnAction(request, 'approve_final');
        }
      }
    }

    const finalUpdatedReq: LeaveRequest = {
      ...request,
      ...(updatedReq as Partial<LeaveRequest>),
      status: nextRequestStatus,
      updated_at: nowIso,
      approval_instance: updatedInstance,
    };

    const syncedList = mergeLeaveRequests([finalUpdatedReq], this.getCachedLeaveRequests());
    saveStoredLeaveRequests(syncedList);
    if (!isSupabaseConfigured() || isTestEnv()) {
      cloudSyncService
        .setCloudConfig('shared_leave_requests_v1', syncedList.slice(0, 200))
        .catch(() => {});
    }

    if (isReject) {
      await notificationService
        .dispatchNotification({
          recipient_id: request.employee_id,
          employee_id: request.employee_id,
          institution_id: request.institution_id,
          event_type: 'leave.rejected',
          deduplication_key: `leave.rejected:${request.id}:step-${currentStepNum}:${request.employee_id}:${nowIso.slice(0, 16)}`,
          title: 'Pengajuan Cuti Ditolak',
          body: `Pengajuan cuti Anda tidak disetujui pada ${currentStep.step_label}: ${payload.notes?.trim() || 'Alasan penolakan diberikan'}`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'high',
        })
        .catch(() => {});
    } else if (isFinalStep) {
      await notificationService
        .dispatchNotification({
          recipient_id: request.employee_id,
          employee_id: request.employee_id,
          institution_id: request.institution_id,
          event_type: 'leave.approved',
          deduplication_key: `leave.approved:${request.id}:final:${request.employee_id}`,
          title: 'Pengajuan Cuti Disetujui',
          body: `Pengajuan cuti Anda selama ${request.duration_days} hari telah disetujui penuh pada Tahap ${currentStepNum} (${currentStep.step_label}).`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'high',
        })
        .catch(() => {});
    } else {
      await notificationService
        .dispatchNotification({
          recipient_id: request.employee_id,
          employee_id: request.employee_id,
          institution_id: request.institution_id,
          event_type: 'leave.approved',
          deduplication_key: `leave.approved:${request.id}:step-${currentStepNum}:${request.employee_id}`,
          title: `Cuti Disetujui Tahap ${currentStepNum}`,
          body: `Pengajuan cuti Anda disetujui (${currentStep.step_label}) dan dilanjutkan ke tahap berikutnya.`,
          entity_id: request.id,
          entity_type: 'leave_requests',
          action_url: '/leave',
          channel: 'both',
          priority: 'normal',
        })
        .catch(() => {});

      const nextStep = updatedSteps.find((s) => s.step_number === nextCurrentStep);
      if (nextStep) {
        const nextScopeLabel =
          nextStep.approver_role === 'kepala_divisi' && (nextStep.target_division_name || request.employee?.division_name)
            ? ` — ${nextStep.target_division_name || request.employee?.division_name}`
            : nextStep.approver_role === 'kepala_unit' && (nextStep.target_unit_name || request.employee?.unit_name)
              ? ` — ${nextStep.target_unit_name || request.employee?.unit_name}`
              : '';
        await notificationService
          .dispatchNotification({
            recipient_id: nextStep.approver_employee_id || `role:${nextStep.approver_role}`,
            ...(nextStep.approver_employee_id ? { employee_id: nextStep.approver_employee_id } : {}),
            target_role: nextStep.approver_role,
            institution_id: request.institution_id,
            event_type: 'leave.submitted',
            deduplication_key: `leave.submitted:${request.id}:step-${nextCurrentStep}:${nextStep.approver_role}`,
            title: 'Antrean Persetujuan Cuti',
            body: `Pengajuan cuti memerlukan persetujuan Anda (${nextStep.step_label}${nextScopeLabel}).`,
            entity_id: request.id,
            entity_type: 'leave_requests',
            action_url: '/leave',
            channel: 'both',
            priority: 'high',
          })
          .catch(() => {});
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
    }

    return finalUpdatedReq;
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
      if (!isSupabaseConfigured() || isTestEnv()) {
        cloudSyncService.setCloudConfig('shared_leave_requests_v1', localList.slice(0, 200)).catch(() => {});
      }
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

    await syncSupabaseLeaveBalanceOnAction(request, 'reject_or_cancel');

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tibyan:leaves-updated'));
    }

    return data as LeaveRequest;
  },

  resolveApplicantHierarchy(
    employeeId: string,
    roleCodeOrList?: string | string[],
    positionName?: string,
    fullName?: string
  ) {
    const normalizedRoles = Array.isArray(roleCodeOrList)
      ? roleCodeOrList
      : roleCodeOrList
        ? [roleCodeOrList]
        : undefined;
    return resolveApplicantHierarchyInfo(employeeId, normalizedRoles, positionName, fullName);
  },

  fetchLiveApplicantRoles(
    employeeId: string,
    explicitEmail?: string | null,
    explicitName?: string | null
  ): Promise<string[]> {
    return fetchLiveRoleCodesForApplicant(employeeId, explicitEmail, explicitName);
  },

  resolveApproverOrgScope(actor: Parameters<typeof resolveApproverOrgScope>[0]) {
    return resolveApproverOrgScope(actor);
  },

  doesApproverMatchApplicantOrgScope(
    req: LeaveRequest,
    targetRole: string,
    actor: Parameters<typeof doesApproverMatchApplicantOrgScope>[2]
  ) {
    return doesApproverMatchApplicantOrgScope(req, targetRole, actor);
  },

  isRequestVisibleInApproverQueue(
    req: LeaveRequest,
    actor: Parameters<typeof isRequestVisibleInApproverQueue>[1]
  ) {
    return isRequestVisibleInApproverQueue(req, actor);
  },

  /**
   * Get approver delegations
   */
  async getDelegations(filter: {
    institutionId?: string;
    profileId?: string;
  } = {}): Promise<ApproverDelegation[]> {
    if (!isSupabaseConfigured() || !(await hasAuthenticatedSupabaseSession())) {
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

    if (filter.institutionId && isValidUuid(filter.institutionId)) {
      query = query.eq('institution_id', filter.institutionId);
    }
    if (filter.profileId && isValidUuid(filter.profileId)) {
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
    if (!isSupabaseConfigured() || !(await hasAuthenticatedSupabaseSession())) {
      return [];
    }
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
