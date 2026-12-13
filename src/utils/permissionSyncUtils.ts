import {
  PERMISSION_TYPES_METADATA,
  type PermissionRequest,
  type PermissionStatus,
  type PermissionTypeCode,
} from '../types/permission';
import type { Employee } from '../types/employee';
import type { OrgDivisionNode, OrgUnitNode } from '../types/organization';
import type { Profile, RoleAssignment } from '../types/auth';
import { getDeterministicEmployeeUuid } from './uuid';
import { isSameEmployeeIdentifier } from './notificationEngine';

/**
 * Hanya izin yang melibatkan Kepala Divisi (`kadiv_only` / `kadiv_and_hr`)
 * yang boleh muncul pada menu/antrean/riwayat persetujuan izin Kepala Divisi.
 * Izin khusus Admin HR (`skip_fingerprint`, `late_fingerprint`) harus dikecualikan.
 */
export function isKadivRelevantPermission(permissionType: PermissionTypeCode): boolean {
  const meta = PERMISSION_TYPES_METADATA[permissionType];
  return meta ? meta.approverRequirement !== 'hr_only' : true;
}

export function normalizePersonName(raw?: string | null): { full: string; base: string } {
  if (!raw) return { full: '', base: '' };
  const cleaned = raw
    .toLowerCase()
    .replace(/^(ust\.?|ustadzah|ustadz|dr\.?|prof\.?|h\.?|hj\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned.split(',')[0].replace(/\s+/g, ' ').trim();
  return { full: cleaned, base };
}

export function doPersonNamesMatch(a?: string | null, b?: string | null): boolean {
  const normA = normalizePersonName(a);
  const normB = normalizePersonName(b);
  if (!normA.full || !normB.full) return false;
  if (normA.full === normB.full) return true;
  if (normA.base.length >= 4 && normB.base.length >= 4 && normA.base === normB.base) {
    return true;
  }
  return false;
}

const KNOWN_DIVISION_ALIASES: Array<{ ids: string[]; labelTokens: string[] }> = [
  {
    ids: ['div-dik', 'dik'],
    labelTokens: ['pendidikan & pengajaran', 'pendidikan dan pengajaran'],
  },
  {
    ids: ['div-adm', 'div-tu'],
    labelTokens: ['administrasi & keuangan', 'administrasi & tata usaha', 'tata usaha'],
  },
  {
    ids: ['div-asuh', 'div-kpd', 'div-pes'],
    labelTokens: ['pendidikan & kepengasuhan', 'kepesantrenan', 'kesantrian'],
  },
  {
    ids: ['div-kam'],
    labelTokens: ['keamanan & ketertiban', 'keamanan'],
  },
  {
    ids: ['div-sar'],
    labelTokens: ['sarana & prasarana', 'sarana'],
  },
];

const PERMISSION_STATUS_RANK: Record<PermissionStatus, number> = {
  pending: 0,
  pending_kadiv: 1,
  pending_hr: 2,
  approved: 4,
  rejected: 4,
  cancelled: 5,
};

/**
 * Menormalkan label nama divisi dengan menghapus prefiks nomor urut ("1. ")
 * dan prefiks kata "Divisi " agar pencocokan konsisten antar tabel DB & profil lokal.
 */
export function normalizeDivisionLabel(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/^\d+\s*[.)-]?\s*/, '')
    .replace(/^divisi\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findAliasGroupIndex(divId?: string | null, divName?: string | null): number {
  const idNorm = String(divId || '').trim().toLowerCase();
  const labelNorm = normalizeDivisionLabel(divName);

  for (let i = 0; i < KNOWN_DIVISION_ALIASES.length; i++) {
    const group = KNOWN_DIVISION_ALIASES[i];
    if (idNorm && group.ids.includes(idNorm)) return i;
    if (labelNorm && group.labelTokens.some((tok) => labelNorm === tok || labelNorm.includes(tok))) {
      return i;
    }
  }
  return -1;
}

/**
 * Memeriksa apakah dua referensi divisi (ID dan/atau nama) menunjuk pada divisi yang sama.
 */
export function areDivisionsEquivalent(
  divAId?: string | null,
  divAName?: string | null,
  divBId?: string | null,
  divBName?: string | null
): boolean {
  const idA = String(divAId || '').trim().toLowerCase();
  const idB = String(divBId || '').trim().toLowerCase();
  const nameA = normalizeDivisionLabel(divAName);
  const nameB = normalizeDivisionLabel(divBName);

  if ((!idA && !nameA) || (!idB && !nameB)) {
    return false;
  }

  if (idA && idB && idA === idB) {
    return true;
  }

  if (idA && nameB && idA === nameB) {
    return true;
  }

  if (idB && nameA && idB === nameA) {
    return true;
  }

  if (nameA && nameB) {
    if (nameA === nameB) return true;
    if (nameA.length >= 4 && nameB.length >= 4 && (nameA.includes(nameB) || nameB.includes(nameA))) {
      return true;
    }
  }

  const groupA = findAliasGroupIndex(idA, nameA);
  const groupB = findAliasGroupIndex(idB, nameB);
  if (groupA !== -1 && groupA === groupB) {
    return true;
  }

  return false;
}

export function getPermissionFreshnessMs(req: Partial<PermissionRequest>): number {
  const candidates = [
    req.updated_at,
    req.hr_action_at,
    req.kadiv_action_at,
    req.action_at,
    req.created_at,
  ];
  let maxMs = 0;
  for (const ts of candidates) {
    if (!ts) continue;
    const ms = new Date(ts).getTime();
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs;
}

export function getPermissionStatusRank(status?: string | null): number {
  if (!status) return 0;
  return PERMISSION_STATUS_RANK[status as PermissionStatus] ?? 0;
}

function mergeMetadataWithWinner(winner: PermissionRequest, other: PermissionRequest): PermissionRequest {
  const preferUuidId =
    !winner.id.includes('-') || winner.id.startsWith('prm-')
      ? other.id && !other.id.startsWith('prm-') && other.id.includes('-')
        ? other.id
        : winner.id
      : winner.id;

  return {
    ...winner,
    id: preferUuidId,
    employee_code: winner.employee_code || other.employee_code,
    employee_name: winner.employee_name || other.employee_name,
    division_id: winner.division_id || other.division_id,
    division_name: winner.division_name || other.division_name,
    unit_id: winner.unit_id || other.unit_id,
    unit_name: winner.unit_name || other.unit_name,
    position_name: winner.position_name || other.position_name,
    institution_name: winner.institution_name || other.institution_name,
  };
}

export function pickAuthoritativePermission(
  current: PermissionRequest,
  candidate: PermissionRequest,
  preferCandidateOnTie = false
): PermissionRequest {
  const currMs = getPermissionFreshnessMs(current);
  const candMs = getPermissionFreshnessMs(candidate);

  if (candMs - currMs > 500) {
    return mergeMetadataWithWinner(candidate, current);
  }
  if (currMs - candMs > 500) {
    return mergeMetadataWithWinner(current, candidate);
  }

  const currRank = getPermissionStatusRank(current.status);
  const candRank = getPermissionStatusRank(candidate.status);
  if (candRank > currRank) {
    return mergeMetadataWithWinner(candidate, current);
  }
  if (currRank > candRank) {
    return mergeMetadataWithWinner(current, candidate);
  }

  const winner = preferCandidateOnTie ? candidate : current;
  const loser = preferCandidateOnTie ? current : candidate;
  return mergeMetadataWithWinner(winner, loser);
}

function isMatchingPermissionTuple(a: PermissionRequest, b: PermissionRequest): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  if (!a.date || a.date !== b.date || a.permission_type !== b.permission_type) return false;
  if ((a.start_time || '') !== (b.start_time || '')) return false;

  const sameEmp =
    isSameEmployeeIdentifier(a.employee_id, b.employee_id) ||
    (Boolean(a.employee_code) &&
      Boolean(b.employee_code) &&
      a.employee_code.trim().toUpperCase() === b.employee_code.trim().toUpperCase());

  if (!sameEmp) return false;

  // Gabungkan hanya bila salah satu masih berupa ID lokal prm-... atau alasan sama persis
  const hasLocalAlias = a.id.startsWith('prm-') || b.id.startsWith('prm-');
  const sameReason =
    (a.reason || '').trim().toLowerCase() === (b.reason || '').trim().toLowerCase();
  return hasLocalAlias || sameReason;
}

/**
 * Menggabungkan baris DB PostgreSQL (`remote`), fallback config `shared_permission_requests_v1`
 * (`cloud`), dan antrean offline lokal (`activeOutbox`) tanpa menghapus baris valid yang
 * mungkin terfilter sementara oleh RLS sambil tetap membersihkan yatim lokal yang sudah dihapus.
 */
export function reconcileRemoteCloudPermissions(params: {
  remote: PermissionRequest[];
  cloud: PermissionRequest[];
  activeOutbox: PermissionRequest[];
  isDummy: (req: Partial<PermissionRequest>) => boolean;
}): PermissionRequest[] {
  const { remote, cloud, activeOutbox, isDummy } = params;
  const result: PermissionRequest[] = [];

  const upsertInto = (item: PermissionRequest, preferOnTie: boolean) => {
    if (!item || !item.id || isDummy(item)) return;
    const idx = result.findIndex((existing) => isMatchingPermissionTuple(existing, item));
    if (idx === -1) {
      result.push(item);
    } else {
      result[idx] = pickAuthoritativePermission(result[idx], item, preferOnTie);
    }
  };

  for (const row of remote) {
    upsertInto(row, true);
  }

  for (const cloudRow of cloud) {
    upsertInto(cloudRow, false);
  }

  for (const outboxRow of activeOutbox) {
    upsertInto(outboxRow, false);
  }

  return result.sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime();
    const timeB = new Date(b.created_at || 0).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Menghasilkan tanda tangan deterministik dari daftar izin untuk mencegah
 * pembaruan state / event berulang ketika tidak ada perubahan data nyata.
 */
export function serializePermissionListSignature(list: PermissionRequest[]): string {
  if (!Array.isArray(list) || list.length === 0) return '[]';
  const normalized = [...list]
    .sort((a, b) => {
      const tA = new Date(a.created_at || 0).getTime();
      const tB = new Date(b.created_at || 0).getTime();
      if (tB !== tA) return tB - tA;
      return String(a.id).localeCompare(String(b.id));
    })
    .map((r) => [
      r.id,
      r.employee_id,
      r.division_id,
      r.division_name,
      r.permission_type,
      r.date,
      r.start_time || '',
      r.end_time || '',
      r.reason,
      r.status,
      r.kadiv_status || '',
      r.kadiv_action_at || '',
      r.hr_status || '',
      r.hr_action_at || '',
      r.action_at || '',
      r.approver_name || '',
      r.updated_at || '',
      r.also_skip_fingerprint ? '1' : '0',
    ]);
  return JSON.stringify(normalized);
}

export type UnitMembersResolver = (unit: OrgUnitNode, employees?: Employee[]) => Employee[];

export interface ActorDivisionContext {
  employee: Employee | null;
  divisionId: string;
  divisionName: string;
  unitId: string;
  unitName: string;
  positionName: string;
  kadivDivisionId: string;
  kadivDivisionName: string;
  managedDivisions: OrgDivisionNode[];
  canKadivViewPermissionRequest: (req: PermissionRequest) => boolean;
}

function getAllEmployeeIdentifiers(emp: Employee): string[] {
  const ids: string[] = [];
  if (emp.id) {
    ids.push(emp.id.toLowerCase());
    const det = getDeterministicEmployeeUuid(emp.id);
    if (det) ids.push(det.toLowerCase());
  }
  if (emp.employee_code) ids.push(emp.employee_code.trim().toLowerCase());
  return ids;
}

function doesEmployeeMatchUnit(
  emp: Employee,
  unit: OrgUnitNode,
  getUnitMembers?: UnitMembersResolver
): boolean {
  const excludedIds = unit.excludedMemberIds || [];
  if (excludedIds.some((id) => isSameEmployeeIdentifier(id, emp.id))) {
    return false;
  }

  const explicitIds = unit.memberIds || [];
  if (explicitIds.some((id) => isSameEmployeeIdentifier(id, emp.id))) {
    return true;
  }

  if (unit.headName && doPersonNamesMatch(unit.headName, emp.full_name)) {
    return true;
  }

  if (getUnitMembers && getUnitMembers(unit, [emp]).length > 0) {
    return true;
  }

  const asgUnitId = emp.primary_assignment?.unit_id;
  if (asgUnitId && asgUnitId !== 'unassigned' && asgUnitId === unit.id) {
    return true;
  }

  const asgUnitName = (emp.primary_assignment?.unit?.name || '').trim().toLowerCase();
  const unitNameLower = (unit.name || '').trim().toLowerCase();
  if (asgUnitName && unitNameLower && asgUnitName === unitNameLower) {
    return true;
  }

  return false;
}

function collectDivisionSubordinates(
  divisions: OrgDivisionNode[],
  employees: Employee[],
  getUnitMembers?: UnitMembersResolver
): Map<string, { employee: Employee; division: OrgDivisionNode; unit?: OrgUnitNode }> {
  const byEmpId = new Map<string, { employee: Employee; division: OrgDivisionNode; unit?: OrgUnitNode }>();

  for (const div of divisions) {
    for (const unit of div.units) {
      const unitMembers = getUnitMembers ? getUnitMembers(unit, employees) : [];
      for (const m of unitMembers) {
        if (!byEmpId.has(m.id)) {
          byEmpId.set(m.id, { employee: m, division: div, unit });
        }
      }
      for (const emp of employees) {
        if (!byEmpId.has(emp.id) && doesEmployeeMatchUnit(emp, unit, getUnitMembers)) {
          byEmpId.set(emp.id, { employee: emp, division: div, unit });
        }
      }
    }
  }

  return byEmpId;
}

/**
 * Menemukan data pegawai aktif (dengan pencocokan ID kanonik `emp-XXX` <-> UUID,
 * email, lalu nama) serta menyelesaikan penempatan divisi & unit sesuai
 * Menu Struktur Organisasi (`org_divisions`), `primary_assignment`, dan `role_assignments`.
 */
export function resolveActorEmployeeAndDivision(params: {
  profile: Profile | null | undefined;
  roles: RoleAssignment[];
  employees: Employee[];
  masterDivisions: OrgDivisionNode[];
  getUnitMembers?: UnitMembersResolver;
}): ActorDivisionContext {
  const { profile, roles, employees, masterDivisions, getUnitMembers } = params;

  let employee: Employee | null = null;
  if (profile) {
    if (profile.employee_id) {
      employee =
        employees.find((e) => isSameEmployeeIdentifier(e.id, profile.employee_id)) || null;
    }
    if (!employee && profile.email) {
      const targetEmail = profile.email.trim().toLowerCase();
      employee =
        employees.find((e) => (e.email || '').trim().toLowerCase() === targetEmail) || null;
    }
    if (!employee && profile.full_name) {
      employee =
        employees.find((e) => doPersonNamesMatch(e.full_name, profile.full_name)) || null;
    }
  }

  const actorNameCandidates = [employee?.full_name, profile?.full_name].filter(
    (v): v is string => Boolean(v && v.trim())
  );

  // 1. Cari penempatan staf di unit kerja Struktur Organisasi
  let staffOrgDiv: OrgDivisionNode | null = null;
  let staffOrgUnit: OrgUnitNode | null = null;
  if (employee) {
    for (const div of masterDivisions) {
      const matchedUnit = div.units.find((u) => doesEmployeeMatchUnit(employee!, u, getUnitMembers));
      if (matchedUnit) {
        staffOrgDiv = div;
        staffOrgUnit = matchedUnit;
        break;
      }
    }
  }

  // 2. Cari divisi yang dipimpin sebagai Kepala Divisi pada Struktur Organisasi (`div.headName`)
  const headMatchedDivisions = masterDivisions.filter((div) =>
    actorNameCandidates.some((name) => doPersonNamesMatch(div.headName, name))
  );

  const kadivScopedRole = roles.find(
    (r) => r.role_code === 'kepala_divisi' && r.scope_type === 'division' && Boolean(r.scope_id)
  );
  const roleMatchedDivision = kadivScopedRole?.scope_id
    ? masterDivisions.find((d) =>
        areDivisionsEquivalent(d.id, d.name, kadivScopedRole.scope_id, '')
      ) || null
    : null;

  const isExplicitlyUnassigned =
    !staffOrgDiv &&
    (employee?.primary_assignment?.unit_id === '' ||
      employee?.primary_assignment?.unit_id === 'unassigned');

  const assignmentDivId = isExplicitlyUnassigned
    ? ''
    : employee?.primary_assignment?.division?.id || '';
  const assignmentDivName = isExplicitlyUnassigned
    ? ''
    : employee?.primary_assignment?.division?.name || '';

  const assignmentOrgMatch =
    assignmentDivId || assignmentDivName
      ? masterDivisions.find((d) =>
          areDivisionsEquivalent(d.id, d.name, assignmentDivId, assignmentDivName)
        ) || null
      : null;

  const managedDivisions: OrgDivisionNode[] =
    headMatchedDivisions.length > 0
      ? headMatchedDivisions
      : roleMatchedDivision
      ? [roleMatchedDivision]
      : staffOrgDiv
      ? [staffOrgDiv]
      : assignmentOrgMatch
      ? [assignmentOrgMatch]
      : [];

  // Divisi untuk pengajuan izin pribadi staf
  let divisionId = staffOrgDiv?.id || assignmentDivId;
  let divisionName = staffOrgDiv?.name || assignmentDivName;
  if (!divisionId && managedDivisions.length > 0) {
    divisionId = managedDivisions[0].id;
    divisionName = managedDivisions[0].name;
  } else if (!divisionId && kadivScopedRole?.scope_id) {
    divisionId = kadivScopedRole.scope_id;
  }

  if (divisionId && !divisionName) {
    const matchedDiv = masterDivisions.find((d) =>
      areDivisionsEquivalent(d.id, d.name, divisionId, '')
    );
    if (matchedDiv?.name) divisionName = matchedDiv.name;
  } else if (!divisionId && divisionName) {
    const matchedDiv = masterDivisions.find((d) =>
      areDivisionsEquivalent(d.id, d.name, '', divisionName)
    );
    if (matchedDiv?.id) divisionId = matchedDiv.id;
  }

  const finalDivisionId = divisionId || 'div-dik';
  const finalDivisionName = divisionName || 'Pendidikan & Pengajaran';

  const kadivDivisionId =
    managedDivisions[0]?.id || kadivScopedRole?.scope_id || finalDivisionId;
  const kadivDivisionName = managedDivisions[0]?.name || finalDivisionName;

  const unitId = staffOrgUnit?.id || employee?.primary_assignment?.unit?.id || 'u-dik-kur';
  const unitName = staffOrgUnit?.name || employee?.primary_assignment?.unit?.name || 'Kurikulum & Guru MTs/MA';
  const positionName = employee?.primary_assignment?.position?.name || 'Guru';

  // Bangun indeks keanggotaan staf sesuai Menu Struktur Organisasi
  const unitAssignedMap = collectDivisionSubordinates(masterDivisions, employees, getUnitMembers);
  const orgHasConfiguredUnits = masterDivisions.some((d) =>
    d.units.some(
      (u) =>
        (u.memberIds && u.memberIds.length > 0) ||
        Boolean(u.headName && u.headName !== 'Belum Ditunjuk') ||
        (getUnitMembers ? getUnitMembers(u, employees).length > 0 : false)
    )
  );

  const managedDivIds = new Set(managedDivisions.map((d) => d.id));
  const managedMembers = new Set<string>();
  const otherDivisionMembers = new Set<string>();

  for (const emp of employees) {
    const unitPlacement = unitAssignedMap.get(emp.id);
    let placedInManaged = false;
    let placedInOther = false;

    if (unitPlacement) {
      const inManaged =
        managedDivIds.has(unitPlacement.division.id) ||
        managedDivisions.some((md) =>
          areDivisionsEquivalent(md.id, md.name, unitPlacement.division.id, unitPlacement.division.name)
        );
      if (inManaged) placedInManaged = true;
      else placedInOther = true;
    } else if (
      emp.primary_assignment &&
      emp.primary_assignment.unit_id !== '' &&
      emp.primary_assignment.unit_id !== 'unassigned' &&
      (emp.primary_assignment.division?.id || emp.primary_assignment.division?.name)
    ) {
      const empDivId = emp.primary_assignment.division?.id;
      const empDivName = emp.primary_assignment.division?.name;
      const matchesManaged =
        managedDivisions.length > 0
          ? managedDivisions.some((md) =>
              areDivisionsEquivalent(md.id, md.name, empDivId, empDivName)
            )
          : areDivisionsEquivalent(kadivDivisionId, kadivDivisionName, empDivId, empDivName);
      if (matchesManaged) {
        placedInManaged = true;
      } else if (
        masterDivisions.some((d) => areDivisionsEquivalent(d.id, d.name, empDivId, empDivName))
      ) {
        placedInOther = true;
      }
    }

    if (placedInManaged) {
      for (const ident of getAllEmployeeIdentifiers(emp)) managedMembers.add(ident);
    } else if (placedInOther) {
      for (const ident of getAllEmployeeIdentifiers(emp)) otherDivisionMembers.add(ident);
    }
  }

  const findRequestEmployee = (req: PermissionRequest): Employee | null => {
    return (
      employees.find((emp) => {
        if (req.employee_id && isSameEmployeeIdentifier(emp.id, req.employee_id)) return true;
        if (
          req.employee_code &&
          emp.employee_code &&
          req.employee_code.trim().toLowerCase() === emp.employee_code.trim().toLowerCase()
        ) {
          return true;
        }
        return Boolean(req.employee_name && doPersonNamesMatch(emp.full_name, req.employee_name));
      }) || null
    );
  };

  const canKadivViewPermissionRequest = (req: PermissionRequest): boolean => {
    // 1. Izin khusus Admin HR (fingerprint) tidak pernah masuk menu/antrean Kepala Divisi
    if (!isKadivRelevantPermission(req.permission_type)) {
      return false;
    }

    // 2. Permohonan pribadi Kadiv sendiri tidak dievaluasi pada menu bawahan
    if (
      employee &&
      ((req.employee_id && isSameEmployeeIdentifier(employee.id, req.employee_id)) ||
        (req.employee_code &&
          employee.employee_code &&
          req.employee_code.trim().toLowerCase() === employee.employee_code.trim().toLowerCase()))
    ) {
      return false;
    }

    const reqEmp = findRequestEmployee(req);
    if (reqEmp) {
      const empIdentifiers = getAllEmployeeIdentifiers(reqEmp);
      if (empIdentifiers.some((id) => managedMembers.has(id))) {
        return true;
      }
      if (empIdentifiers.some((id) => otherDivisionMembers.has(id))) {
        return false;
      }
      if (
        reqEmp.primary_assignment?.unit_id === '' ||
        reqEmp.primary_assignment?.unit_id === 'unassigned'
      ) {
        return false;
      }
      // Jika Admin HR sudah mengisi anggota unit di Struktur Organisasi, pegawai yang tidak berada
      // di unit manapun pada divisi Kadiv tidak boleh tampil di menu Kadiv.
      if (orgHasConfiguredUnits) {
        return false;
      }
    }

    if (managedDivisions.length > 0) {
      return managedDivisions.some((md) =>
        areDivisionsEquivalent(req.division_id, req.division_name, md.id, md.name)
      );
    }

    return areDivisionsEquivalent(
      req.division_id,
      req.division_name,
      kadivDivisionId,
      kadivDivisionName
    );
  };

  return {
    employee,
    divisionId: finalDivisionId,
    divisionName: finalDivisionName,
    unitId,
    unitName,
    positionName,
    kadivDivisionId,
    kadivDivisionName,
    managedDivisions,
    canKadivViewPermissionRequest,
  };
}
