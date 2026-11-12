import type {
  OrgDivisionNode,
  OrgUnitNode,
  CreateUnitPayload,
  UpdateUnitPayload,
  CreateDivisionPayload,
  UpdateDivisionPayload,
} from '../../types/organization';
import type { Employee, EmployeeAssignment } from '../../types/employee';
import { getStoredEmployees, saveStoredEmployees } from '../employees/initialEmployees';
import { cloudSyncService, isRemoteSyncApplying } from '../../services/cloudSyncService';

const UNIT_CODE_TO_ASSIGNMENT_ID: Record<string, string> = {
  TU_HR: 'u-tu-hr',
  TU_KEU: 'u-tu-keu',
  TU_SEKRET: 'u-tu-surat',
  AKAD_TAHFIDZ: 'u-dik-tahfizh',
  AKAD_UMUM: 'u-dik-kur',
  AKAD_EVAL: 'u-dik-op',
  PND_ASRAMA: 'u-asuh-asrama',
  PND_DISIPLIN: 'u-asuh-bahasa',
  PND_BK: 'u-asuh-bakat',
  HUM_MEDIA: 'u-tu-humas',
  HUM_WALI: 'u-tu-humas',
  SAR_DAPUR: 'u-kam-satpam',
  SAR_MAINT: 'u-sar-inv',
  SAR_BERSIH: 'u-sar-bersih',
};

const UNIT_ID_TO_ASSIGNMENT_ID: Record<string, string> = {
  'u-101': 'u-tu-hr',
  'u-102': 'u-tu-keu',
  'u-103': 'u-tu-surat',
  'u-201': 'u-dik-tahfizh',
  'u-202': 'u-dik-kur',
  'u-203': 'u-dik-op',
  'u-301': 'u-asuh-asrama',
  'u-302': 'u-asuh-bahasa',
  'u-303': 'u-asuh-bakat',
  'u-401': 'u-tu-humas',
  'u-402': 'u-tu-humas',
  'u-501': 'u-kam-satpam',
  'u-502': 'u-sar-inv',
  'u-503': 'u-sar-bersih',
};

export const ORG_STORAGE_KEY_PREFIX = 'tibyan_org_divisions_real_v4_';

export interface StandardUnitTemplate {
  name: string;
  code: string;
  headName?: string;
  description?: string;
}

export const DIVISION_STANDARD_UNITS: Record<string, StandardUnitTemplate[]> = {
  // Divisi 1: Administrasi & Tata Usaha
  'div-1': [
    {
      name: 'Unit Kepegawaian & HR',
      code: 'TU_HR',
      headName: 'AMINAL FAHRI HARAHAP, S.Pd.',
      description: 'Staf HR dan data kepegawaian yayasan (Ikhwan & Akhwat)',
    },
    {
      name: 'Unit Keuangan & Kasir',
      code: 'TU_KEU',
      headName: 'M. NASHIRUDDIN AL BANI, S.Sos.',
      description: 'Bendahara pondok dan administrasi keuangan yayasan',
    },
    {
      name: 'Tata Usaha & Sekretariat',
      code: 'TU_SEKRET',
      headName: 'FAROUQ ALFARITSI, S.Pd.',
      description: 'Layanan administrasi persuratan, arsip, dan staf ketatausahaan',
    },
  ],

  // Divisi 2: Akademik & Kurikulum
  'div-2': [
    {
      name: 'Unit Kurikulum Diniyah & Tahfidz',
      code: 'AKAD_TAHFIDZ',
      headName: 'USMANTO, S.Pd.I',
      description: "Markaz Tahfizh Al-Qur'an dan pengampu halaqah tahfizh",
    },
    {
      name: 'Unit Kurikulum Pelajaran Umum',
      code: 'AKAD_UMUM',
      headName: 'IKA BUDI PURNAMA SARAGIH, S.Pd.',
      description: 'Guru dan staf kurikulum MTs & MA Ponpes At Tibyan',
    },
    {
      name: 'Unit Evaluasi & Penilaian (Ujian)',
      code: 'AKAD_EVAL',
      headName: 'RAHMA AZHARI, S.Pd.I',
      description: 'Operator madrasah, perpustakaan, dan evaluasi akademik',
    },
  ],

  // Divisi 3: Pendidikan & Kepengasuhan
  'div-3': [
    {
      name: 'Unit Asrama & Musyrif Harian',
      code: 'PND_ASRAMA',
      headName: 'MUHAMMAD ARSYAD ISZA, S.Pd.',
      description: 'Bagian pengasuhan santri dan pembinaan asrama',
    },
    {
      name: 'Unit Kedisiplinan & Keamanan Santri',
      code: 'PND_DISIPLIN',
      headName: 'MHD FIRDAUS LUBIS, S.Pd.',
      description: 'Ketua bagian pengembangan bahasa dan kegiatan santri',
    },
    {
      name: 'Unit Bimbingan Konseling Santri',
      code: 'PND_BK',
      headName: 'NOVAL FADILAH, S. Sos.',
      description: 'Bagian pengembangan minat dan bakat santri',
    },
  ],

  // Divisi 4: Humas & Dakwah
  'div-4': [
    {
      name: 'Unit Media, Dokumentasi & IT',
      code: 'HUM_MEDIA',
      headName: 'M. YUDI ARMANTA SEMBIRING, S.Sos.',
      description: 'Ketua bagian media sosial dan bagian humas pondok',
    },
    {
      name: 'Unit Layanan Wali Santri & Tamu',
      code: 'HUM_WALI',
      headName: 'SYARIFAH RAHIM',
      description: 'Bagian media dan informasi cabang Akhwat',
    },
  ],

  // Divisi 5: Sarana & Prasarana
  'div-5': [
    {
      name: 'Unit Dapur & Konsumsi Santri',
      code: 'SAR_DAPUR',
      headName: 'SAMSUL BAHRI',
      description: 'Bagian keamanan dan keselamatan lingkungan pondok',
    },
    {
      name: 'Unit Pemeliharaan Gedung & Listrik',
      code: 'SAR_MAINT',
      headName: 'SANDRIA, S.Pd.I',
      description: 'Bagian pemeliharaan inventaris dan perbaikan sarana',
    },
    {
      name: 'Unit Kebersihan & Sanitasi Lingkungan',
      code: 'SAR_BERSIH',
      headName: 'MUHAMMAD HARDI EFENDI',
      description: 'Bagian kebersihan dan rumah tangga pondok (OB)',
    },
  ],
};

export function getStandardUnitsForDivision(
  divisionId: string,
  divisionName?: string
): StandardUnitTemplate[] {
  if (DIVISION_STANDARD_UNITS[divisionId]) {
    return DIVISION_STANDARD_UNITS[divisionId];
  }
  const nameLower = (divisionName || '').toLowerCase();
  if (nameLower.includes('administrasi') || nameLower.includes('tata usaha')) {
    return DIVISION_STANDARD_UNITS['div-1'] || [];
  }
  if (nameLower.includes('akademik') || nameLower.includes('kurikulum')) {
    return DIVISION_STANDARD_UNITS['div-2'] || [];
  }
  if (
    nameLower.includes('pendidikan') ||
    nameLower.includes('kepengasuhan') ||
    nameLower.includes('kesantrian')
  ) {
    return DIVISION_STANDARD_UNITS['div-3'] || [];
  }
  if (
    nameLower.includes('humas') ||
    nameLower.includes('dakwah') ||
    nameLower.includes('publikasi')
  ) {
    return DIVISION_STANDARD_UNITS['div-4'] || [];
  }
  if (
    nameLower.includes('sarana') ||
    nameLower.includes('prasarana') ||
    nameLower.includes('logistik')
  ) {
    return DIVISION_STANDARD_UNITS['div-5'] || [];
  }
  return [];
}

export const INITIAL_DEFAULT_DIVISIONS: OrgDivisionNode[] = [
  {
    id: 'div-1',
    name: '1. Divisi Administrasi & Tata Usaha',
    description: 'Pengelolaan kepegawaian, surat-menyurat, arsip, dan keuangan ponpes',
    headName: 'MUHAMMAD IKHSAN, S.Sos.',
    units: [],
  },
  {
    id: 'div-2',
    name: '2. Divisi Akademik & Kurikulum',
    description: 'Penyusunan kurikulum MTs/MA, markaz tahfizh, dan operator pendidikan',
    headName: 'HASBI ASHSIDIQQI, S.Pd.',
    units: [],
  },
  {
    id: 'div-3',
    name: '3. Divisi Pendidikan & Kepengasuhan',
    description: 'Pembinaan karakter, pengasuhan santri, bahasa, serta minat dan bakat',
    headName: 'MUHAMMAD HAFIZ YUDI ASA, S.Pd.',
    units: [],
  },
  {
    id: 'div-4',
    name: '4. Divisi Humas & Dakwah',
    description: 'Hubungan masyarakat, media sosial, publikasi, dan taswiq pondok',
    headName: 'M. YUDI ARMANTA SEMBIRING, S.Sos.',
    units: [],
  },
  {
    id: 'div-5',
    name: '5. Divisi Sarana & Prasarana',
    description: 'Pemeliharaan inventaris, perbaikan, kebersihan, dan keamanan pondok',
    headName: 'MUHAMMAD AIDIL AZHARI PURBA, S.Pd.',
    units: [],
  },
];

function getStorageKey(branchIdOrSlug?: string): string {
  const normalized = (branchIdOrSlug || 'ikhwan')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
  return `${ORG_STORAGE_KEY_PREFIX}${normalized}`;
}

export const organizationService = {
  /**
   * Mengambil seluruh data divisi dan unit organisasi untuk cabang tertentu
   */
  getDivisions(branchIdOrSlug?: string): OrgDivisionNode[] {
    if (typeof window === 'undefined') {
      return INITIAL_DEFAULT_DIVISIONS.map((d) => ({ ...d, units: [...d.units] }));
    }
    try {
      // Clean up previous storage keys if present
      const norm = (branchIdOrSlug || 'ikhwan').toLowerCase().replace(/[^a-z0-9]/g, '_');
      ['tibyan_org_divisions_real_v3_', 'tibyan_org_divisions_real_v2_', 'tibyan_org_divisions_real_v1_'].forEach((p) => {
        try {
          localStorage.removeItem(`${p}${norm}`);
        } catch {
          // Ignore legacy cleanup errors
        }
      });

      const key = getStorageKey(branchIdOrSlug);
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }

      // Check local cache of cloud config
      const branchNorm = (branchIdOrSlug || 'ikhwan').toLowerCase().includes('akhwat')
        ? 'akhwat'
        : 'ikhwan';
      const cloudCachedRaw = localStorage.getItem(`tibyan_cloud_config_org_divisions_${branchNorm}`);
      if (cloudCachedRaw) {
        const parsed = JSON.parse(cloudCachedRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fallback ke default bila terjadi corrupt JSON
    }
    return INITIAL_DEFAULT_DIVISIONS.map((d) => ({ ...d, units: [...d.units] }));
  },

  /**
   * Menyimpan daftar struktur divisi & unit ke storage lokal
   */
  saveDivisions(divisions: OrgDivisionNode[], branchIdOrSlug?: string): void {
    if (typeof window === 'undefined') return;
    try {
      const key = getStorageKey(branchIdOrSlug);
      localStorage.setItem(key, JSON.stringify(divisions));
      try {
        window.dispatchEvent(
          new CustomEvent('tibyan:org-divisions-updated', {
            detail: { divisions, branchIdOrSlug },
          })
        );
      } catch {
        // ignore in non-browser env
      }

      if (!isRemoteSyncApplying()) {
        const branchNorm = (branchIdOrSlug || 'ikhwan').toLowerCase().includes('akhwat')
          ? 'akhwat'
          : 'ikhwan';
        cloudSyncService
          .setCloudConfig(
            `org_divisions_${branchNorm}`,
            divisions,
            `Struktur Organisasi Divisi & Unit Ponpes At Tibyan (${branchNorm})`
          )
          .catch(() => {});
      }
    } catch {
      // Storage error ignored
    }
  },

  /**
   * Menambahkan unit kerja baru ke dalam divisi tertentu
   */
  addUnit(payload: CreateUnitPayload, branchIdOrSlug?: string): OrgUnitNode {
    const list = this.getDivisions(branchIdOrSlug);
    const newUnit: OrgUnitNode = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: payload.name.trim(),
      code: payload.code.trim().toUpperCase(),
      headName: payload.headName?.trim() || 'Belum Ditunjuk',
      employeeCount: Number(payload.employeeCount) || 0,
      description: payload.description?.trim(),
    };

    let divisionFound = false;
    const updated = list.map((div) => {
      if (div.id === payload.divisionId) {
        divisionFound = true;
        return {
          ...div,
          units: [...div.units, newUnit],
        };
      }
      return div;
    });

    if (!divisionFound && updated.length > 0) {
      // Fallback tambahkan ke divisi pertama jika target divisi tidak ditemukan
      updated[0].units.push(newUnit);
    }

    this.saveDivisions(updated, branchIdOrSlug);
    return newUnit;
  },

  /**
   * Memperbarui informasi unit kerja
   */
  updateUnit(payload: UpdateUnitPayload, branchIdOrSlug?: string): boolean {
    const list = this.getDivisions(branchIdOrSlug);
    let updatedAny = false;

    // Jika target divisi berubah (pindah divisi)
    const currentDivision = list.find((d) => d.units.some((u) => u.id === payload.unitId));
    if (!currentDivision) return false;

    if (currentDivision.id !== payload.divisionId && payload.divisionId) {
      // Pindahkan unit antar divisi
      const unitObj = currentDivision.units.find((u) => u.id === payload.unitId);
      if (!unitObj) return false;

      const modifiedUnit: OrgUnitNode = {
        ...unitObj,
        name: payload.name !== undefined ? payload.name.trim() : unitObj.name,
        code: payload.code !== undefined ? payload.code.trim().toUpperCase() : unitObj.code,
        headName: payload.headName !== undefined ? payload.headName.trim() : unitObj.headName,
        employeeCount:
          payload.employeeCount !== undefined ? Number(payload.employeeCount) || 0 : unitObj.employeeCount,
        description: payload.description !== undefined ? payload.description.trim() : unitObj.description,
      };

      const newList = list.map((div) => {
        if (div.id === currentDivision.id) {
          return {
            ...div,
            units: div.units.filter((u) => u.id !== payload.unitId),
          };
        }
        if (div.id === payload.divisionId) {
          return {
            ...div,
            units: [...div.units, modifiedUnit],
          };
        }
        return div;
      });

      this.saveDivisions(newList, branchIdOrSlug);
      return true;
    }

    // Update di divisi yang sama
    const updatedList = list.map((div) => {
      if (div.id === currentDivision.id) {
        return {
          ...div,
          units: div.units.map((u) => {
            if (u.id === payload.unitId) {
              updatedAny = true;
              return {
                ...u,
                name: payload.name !== undefined ? payload.name.trim() : u.name,
                code: payload.code !== undefined ? payload.code.trim().toUpperCase() : u.code,
                headName: payload.headName !== undefined ? payload.headName.trim() : u.headName,
                employeeCount:
                  payload.employeeCount !== undefined ? Number(payload.employeeCount) || 0 : u.employeeCount,
                description: payload.description !== undefined ? payload.description.trim() : u.description,
              };
            }
            return u;
          }),
        };
      }
      return div;
    });

    if (updatedAny) {
      this.saveDivisions(updatedList, branchIdOrSlug);
    }
    return updatedAny;
  },

  /**
   * Menghapus unit kerja dari divisi
   */
  deleteUnit(divisionId: string, unitId: string, branchIdOrSlug?: string): boolean {
    const list = this.getDivisions(branchIdOrSlug);
    let deleted = false;

    const updated = list.map((div) => {
      if (div.id === divisionId || div.units.some((u) => u.id === unitId)) {
        const initialLen = div.units.length;
        const newUnits = div.units.filter((u) => u.id !== unitId);
        if (newUnits.length !== initialLen) {
          deleted = true;
        }
        return { ...div, units: newUnits };
      }
      return div;
    });

    if (deleted) {
      this.saveDivisions(updated, branchIdOrSlug);
    }
    return deleted;
  },

  /**
   * Menambahkan divisi baru
   */
  addDivision(payload: CreateDivisionPayload, branchIdOrSlug?: string): OrgDivisionNode {
    const list = this.getDivisions(branchIdOrSlug);
    const newDivision: OrgDivisionNode = {
      id: `div-${Date.now()}`,
      name: payload.name.trim(),
      description: payload.description.trim(),
      headName: payload.headName.trim() || 'Belum Ditunjuk',
      units: [],
    };

    const updated = [...list, newDivision];
    this.saveDivisions(updated, branchIdOrSlug);
    return newDivision;
  },

  /**
   * Memperbarui informasi divisi
   */
  updateDivision(payload: UpdateDivisionPayload, branchIdOrSlug?: string): boolean {
    const list = this.getDivisions(branchIdOrSlug);
    let updatedAny = false;

    const updated = list.map((div) => {
      if (div.id === payload.divisionId) {
        updatedAny = true;
        return {
          ...div,
          name: payload.name !== undefined ? payload.name.trim() : div.name,
          description: payload.description !== undefined ? payload.description.trim() : div.description,
          headName: payload.headName !== undefined ? payload.headName.trim() : div.headName,
        };
      }
      return div;
    });

    if (updatedAny) {
      this.saveDivisions(updated, branchIdOrSlug);
    }
    return updatedAny;
  },

  /**
   * Menghapus divisi beserta unit-unitnya
   */
  deleteDivision(divisionId: string, branchIdOrSlug?: string): boolean {
    const list = this.getDivisions(branchIdOrSlug);
    const initialLen = list.length;
    const updated = list.filter((div) => div.id !== divisionId);

    if (updated.length !== initialLen) {
      this.saveDivisions(updated, branchIdOrSlug);
      return true;
    }
    return false;
  },

  /**
   * Reset struktur organisasi ke default bawaan yayasan
   */
  resetToDefaults(branchIdOrSlug?: string): OrgDivisionNode[] {
    const fresh = INITIAL_DEFAULT_DIVISIONS.map((d) => ({ ...d, units: [] }));
    this.saveDivisions(fresh, branchIdOrSlug);
    return fresh;
  },

  /**
   * Mengambil daftar staf/pegawai yang tergabung di dalam sebuah unit
   */
  getUnitMembers(unit: OrgUnitNode, employees?: Employee[]): Employee[] {
    const allEmployees = employees || getStoredEmployees();
    const codeKey = (unit.code || '').trim().toUpperCase();
    const mappedAssignmentId =
      UNIT_ID_TO_ASSIGNMENT_ID[unit.id] || UNIT_CODE_TO_ASSIGNMENT_ID[codeKey];
    const unitNameLower = (unit.name || '').trim().toLowerCase();
    const normalizedTarget = unitNameLower.replace(/^sub\s*bagian\s+/i, 'unit ');
    const headNameLower = (unit.headName || '').trim().toLowerCase();

    const excludedSet = new Set((unit.excludedMemberIds || []).map((id) => id.toLowerCase()));
    const memberSet = new Set((unit.memberIds || []).map((id) => id.toLowerCase()));

    const matched = allEmployees.filter((emp) => {
      const empIdLower = emp.id.toLowerCase();

      // 1. If explicitly excluded from this unit, NEVER match
      if (excludedSet.has(empIdLower)) return false;

      // 2. If explicitly included in unit.memberIds, ALWAYS match
      if (memberSet.has(empIdLower)) return true;

      // 3. Check primary_assignment
      const asgUnitId = emp.primary_assignment?.unit_id;
      const asgUnitName = (emp.primary_assignment?.unit?.name || '').trim().toLowerCase();
      const normalizedAsg = asgUnitName.replace(/^sub\s*bagian\s+/i, 'unit ');

      if (asgUnitId === unit.id) return true;
      if (unitNameLower && asgUnitName === unitNameLower) return true;
      if (normalizedTarget && normalizedAsg === normalizedTarget) return true;

      // If employee was explicitly unassigned, do not match legacy fallbacks
      if (asgUnitId === '' || asgUnitId === 'unassigned') return false;

      // If employee is explicitly assigned to another unit, do not match legacy fallbacks
      if (asgUnitId && asgUnitId !== unit.id && asgUnitId !== mappedAssignmentId) {
        return false;
      }

      if (mappedAssignmentId && asgUnitId === mappedAssignmentId) {
        if (unit.id === 'u-401' || codeKey === 'HUM_MEDIA') {
          return emp.gender === 'L';
        }
        if (unit.id === 'u-402' || codeKey === 'HUM_WALI') {
          return emp.gender === 'P';
        }
        return true;
      }

      // Fallback matching for standard unit staff from master employees dataset
      if (
        codeKey === 'TU_HR' ||
        mappedAssignmentId === 'u-tu-hr' ||
        normalizedTarget === 'unit kepegawaian & hr'
      ) {
        const empName = emp.full_name.toLowerCase();
        if (empName.includes('aminal fahri harahap') || empName.includes('ummi aliyah')) {
          return true;
        }
      }

      return false;
    });

    // Sort so unit head and active employees appear first
    return [...matched].sort((a, b) => {
      const aIsHead =
        headNameLower &&
        (a.full_name.toLowerCase().includes(headNameLower) ||
          headNameLower.includes(a.full_name.toLowerCase()));
      const bIsHead =
        headNameLower &&
        (b.full_name.toLowerCase().includes(headNameLower) ||
          headNameLower.includes(b.full_name.toLowerCase()));
      if (aIsHead && !bIsHead) return -1;
      if (!aIsHead && bIsHead) return 1;
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.full_name.localeCompare(b.full_name);
    });
  },

  /**
   * Menambahkan / menugaskan staf ke unit kerja
   */
  async addStaffToUnit(
    unitId: string,
    employeeId: string,
    options?: {
      positionName?: string;
      divisionId?: string;
      branchIdOrSlug?: string;
    }
  ): Promise<{ employee: Employee; unit: OrgUnitNode }> {
    const branch = options?.branchIdOrSlug || 'ikhwan';
    const list = this.getDivisions(branch);
    let targetDivision = list.find((d) => d.units.some((u) => u.id === unitId));
    let targetUnit = targetDivision?.units.find((u) => u.id === unitId);

    if (!targetUnit && options?.divisionId) {
      targetDivision = list.find((d) => d.id === options.divisionId);
      targetUnit = targetDivision?.units.find((u) => u.id === unitId);
    }

    if (!targetUnit) {
      throw new Error('Unit kerja tidak ditemukan dalam struktur organisasi.');
    }

    // 1. Fetch current employee
    const allEmployees = getStoredEmployees();
    const employee = allEmployees.find(
      (e) =>
        e.id === employeeId ||
        (e.nip && e.nip === employeeId) ||
        (e.employee_code && e.employee_code === employeeId)
    );
    if (!employee) {
      throw new Error('Data pegawai tidak ditemukan.');
    }

    const effectivePositionName =
      options?.positionName?.trim() ||
      employee.primary_assignment?.position?.name ||
      'Staf Pelaksana';

    const nowIso = new Date().toISOString();
    const todayStr = nowIso.split('T')[0];

    const newAssignment: EmployeeAssignment = {
      id: employee.primary_assignment?.id || `asg-${employee.id}`,
      employee_id: employee.id,
      institution_id:
        employee.institution_id ||
        (branch.toLowerCase().includes('akhwat')
          ? '22222222-2222-2222-2222-222222222222'
          : '11111111-1111-1111-1111-111111111111'),
      unit_id: targetUnit.id,
      unit: {
        id: targetUnit.id,
        name: targetUnit.name,
        code: targetUnit.code,
      },
      division: targetDivision
        ? { id: targetDivision.id, name: targetDivision.name }
        : null,
      position_id: employee.primary_assignment?.position_id || 'pos-staf',
      position: {
        id: employee.primary_assignment?.position?.id || 'pos-staf',
        name: effectivePositionName,
        code: employee.primary_assignment?.position?.code || 'STAF',
      },
      is_primary: true,
      effective_from: employee.primary_assignment?.effective_from || todayStr,
      created_at: employee.primary_assignment?.created_at || nowIso,
    };

    // 2. Persist employee update via employeeService
    let updatedEmployee: Employee = {
      ...employee,
      primary_assignment: newAssignment,
    };

    try {
      const { employeeService } = await import('../employees/employeeService');
      updatedEmployee = await employeeService.updateEmployee(
        employee.id,
        { primary_assignment: newAssignment },
        `Penetapan staf ke unit kerja ${targetUnit.name}`
      );
    } catch {
      // Fallback update local storage directly
      const idx = allEmployees.findIndex((e) => e.id === employee.id);
      if (idx !== -1) {
        allEmployees[idx] = updatedEmployee;
        saveStoredEmployees(allEmployees);
      }
    }

    // 3. Update unit memberIds and excludedMemberIds in divisions structure
    const updatedList = list.map((div) => ({
      ...div,
      units: div.units.map((u) => {
        if (u.id === targetUnit!.id) {
          const currentMembers = new Set(u.memberIds || []);
          currentMembers.add(employee.id);
          const currentExcluded = new Set(u.excludedMemberIds || []);
          currentExcluded.delete(employee.id);
          const nextMemberIds = Array.from(currentMembers);
          const nextExcludedIds = Array.from(currentExcluded);

          const tempUnit = {
            ...u,
            memberIds: nextMemberIds,
            excludedMemberIds: nextExcludedIds,
          };
          const count = this.getUnitMembers(tempUnit, getStoredEmployees()).length;
          return {
            ...tempUnit,
            employeeCount: count,
          };
        }
        // Remove employee from other units' memberIds if they were there
        if (u.memberIds && u.memberIds.includes(employee.id)) {
          const filtered = u.memberIds.filter((id) => id !== employee.id);
          const tempUnit = { ...u, memberIds: filtered };
          return {
            ...tempUnit,
            employeeCount: this.getUnitMembers(tempUnit, getStoredEmployees()).length,
          };
        }
        return u;
      }),
    }));

    this.saveDivisions(updatedList, branch);
    targetUnit = updatedList
      .flatMap((d) => d.units)
      .find((u) => u.id === targetUnit!.id)!;

    return { employee: updatedEmployee, unit: targetUnit };
  },

  /**
   * Mengeluarkan / menghapus penugasan staf dari unit kerja
   */
  async removeStaffFromUnit(
    unitId: string,
    employeeId: string,
    branchIdOrSlug?: string
  ): Promise<{ employee: Employee; unit: OrgUnitNode }> {
    const branch = branchIdOrSlug || 'ikhwan';
    const list = this.getDivisions(branch);
    const targetDivision = list.find((d) => d.units.some((u) => u.id === unitId));
    let targetUnit = targetDivision?.units.find((u) => u.id === unitId);

    if (!targetUnit) {
      throw new Error('Unit kerja tidak ditemukan dalam struktur organisasi.');
    }

    // 1. Fetch current employee
    const allEmployees = getStoredEmployees();
    const employee = allEmployees.find(
      (e) =>
        e.id === employeeId ||
        (e.nip && e.nip === employeeId) ||
        (e.employee_code && e.employee_code === employeeId)
    );
    if (!employee) {
      throw new Error('Data pegawai tidak ditemukan.');
    }

    const clearedAssignment = employee.primary_assignment
      ? {
          ...employee.primary_assignment,
          unit_id: '',
          unit: null,
          division: null,
        }
      : null;

    let updatedEmployee: Employee = {
      ...employee,
      primary_assignment: clearedAssignment,
    };

    // 2. Persist employee update via employeeService
    try {
      const { employeeService } = await import('../employees/employeeService');
      updatedEmployee = await employeeService.updateEmployee(
        employee.id,
        { primary_assignment: clearedAssignment },
        `Pelepasan staf dari unit kerja ${targetUnit.name}`
      );
    } catch {
      // Fallback update local storage directly
      const idx = allEmployees.findIndex((e) => e.id === employee.id);
      if (idx !== -1) {
        allEmployees[idx] = updatedEmployee;
        saveStoredEmployees(allEmployees);
      }
    }

    // 3. Update unit memberIds and excludedMemberIds in divisions structure
    const updatedList = list.map((div) => ({
      ...div,
      units: div.units.map((u) => {
        if (u.id === targetUnit!.id) {
          const currentMembers = new Set(u.memberIds || []);
          currentMembers.delete(employee.id);
          const currentExcluded = new Set(u.excludedMemberIds || []);
          currentExcluded.add(employee.id);
          const nextMemberIds = Array.from(currentMembers);
          const nextExcludedIds = Array.from(currentExcluded);

          const tempUnit = {
            ...u,
            memberIds: nextMemberIds,
            excludedMemberIds: nextExcludedIds,
          };
          const count = this.getUnitMembers(tempUnit, getStoredEmployees()).length;
          return {
            ...tempUnit,
            employeeCount: count,
          };
        }
        return u;
      }),
    }));

    this.saveDivisions(updatedList, branch);
    targetUnit = updatedList
      .flatMap((d) => d.units)
      .find((u) => u.id === targetUnit!.id)!;

    return { employee: updatedEmployee, unit: targetUnit };
  },
};
