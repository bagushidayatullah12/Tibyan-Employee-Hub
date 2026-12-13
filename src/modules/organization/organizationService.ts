import type {
  OrgDivisionNode,
  OrgUnitNode,
  CreateUnitPayload,
  UpdateUnitPayload,
  CreateDivisionPayload,
  UpdateDivisionPayload,
} from '../../types/organization';
import type { Employee, EmployeeAssignment } from '../../types/employee';
import {
  getStoredEmployees,
  getStoredEmployeesReadonly,
  saveStoredEmployees,
} from '../employees/initialEmployees';
import { cloudSyncService, isRemoteSyncApplying } from '../../services/cloudSyncService';
import { getDeterministicEmployeeUuid } from '../../utils/uuid';

export interface ResolvedEmployeeOrgPlacement {
  divisionId: string;
  divisionName: string;
  divisionHeadName?: string;
  divisionHeadEmployeeId?: string;
  unitId?: string;
  unitName?: string;
  unitCode?: string;
  unitHeadName?: string;
  unitHeadEmployeeId?: string;
  positionId: string;
  positionName: string;
  positionCode: string;
  personnelStatus: string;
  secondaryPositions?: string[];
  isDivisionHead: boolean;
  isUnitHead: boolean;
  isUnitMember: boolean;
  primaryAssignment: EmployeeAssignment;
}

const ORG_UNASSIGNED_NAMES = new Set([
  '',
  '-',
  'n/a',
  'belum ditunjuk',
  'belum ada',
  'belum dikonfigurasi',
]);

export function normalizeOrgPersonName(rawName?: string | null): string {
  if (!rawName) return '';
  let clean = rawName.trim().toLowerCase();
  if (ORG_UNASSIGNED_NAMES.has(clean)) return '';
  // Strip academic/degree suffixes after comma (e.g. ", S.Pd.", ", S.Sos.")
  clean = clean.replace(/,.*$/g, '');
  // Strip honorific prefixes repeatedly
  let prev = '';
  while (prev !== clean) {
    prev = clean;
    clean = clean
      .replace(/^(ustadzah|ustadz|ust\.|prof\.|dr\.|drs\.|dra\.|ir\.|h\.|hj\.)\s+/i, '')
      .trim();
  }
  return clean.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isMatchingOrgPersonName(
  empName?: string | null,
  targetName?: string | null
): boolean {
  const rawA = (empName || '').trim().toLowerCase();
  const rawB = (targetName || '').trim().toLowerCase();
  if (!rawA || !rawB || ORG_UNASSIGNED_NAMES.has(rawA) || ORG_UNASSIGNED_NAMES.has(rawB)) {
    return false;
  }
  if (rawA === rawB) return true;
  const normA = normalizeOrgPersonName(rawA);
  const normB = normalizeOrgPersonName(rawB);
  if (!normA || !normB || normA.length < 4 || normB.length < 4) return false;
  return normA === normB;
}

function inferCanonicalPositionForOrgPlacement(params: {
  isDivisionHead: boolean;
  isUnitHead: boolean;
  unit?: OrgUnitNode | null;
  division?: OrgDivisionNode | null;
  existingPositionName?: string | null;
  existingPositionId?: string | null;
  existingPositionCode?: string | null;
  existingPersonnelStatus?: string | null;
}): {
  positionId: string;
  positionName: string;
  positionCode: string;
  personnelStatus: string;
  secondaryPosition?: string;
} {
  const existingPos = (params.existingPositionName || '').trim();
  const existingPosLower = existingPos.toLowerCase();
  const existingCodeUpper = (params.existingPositionCode || '').trim().toUpperCase();
  const isStaleDivHeadPos =
    !params.isDivisionHead &&
    (existingCodeUpper === 'KA_DIV' ||
      existingPosLower.includes('kepala divisi') ||
      existingPosLower.includes('kepala bagian'));
  const isStaleUnitHeadPos =
    !params.isUnitHead &&
    (existingCodeUpper === 'KA_UNIT' ||
      existingPosLower.includes('kepala unit') ||
      existingPosLower.includes('kepala bidang'));
  const hasSpecificExistingPos =
    existingPos.length > 0 &&
    !isStaleDivHeadPos &&
    !isStaleUnitHeadPos &&
    existingPosLower !== 'pegawai' &&
    existingPosLower !== 'pegawai / staf' &&
    existingPosLower !== 'pegawai yayasan' &&
    existingPosLower !== 'staf' &&
    existingPosLower !== '-';

  const cleanPersonnelStatus =
    !params.isDivisionHead &&
    !params.isUnitHead &&
    (isStaleDivHeadPos || isStaleUnitHeadPos) &&
    (params.existingPersonnelStatus || '').trim().toLowerCase().includes('struktural')
      ? ''
      : params.existingPersonnelStatus?.trim() || '';

  const rawHeadPersonnel = params.existingPersonnelStatus?.trim() || '';
  const headPersonnelStatus =
    !rawHeadPersonnel ||
    rawHeadPersonnel.toLowerCase() === 'pegawai' ||
    rawHeadPersonnel.toLowerCase() === 'pegawai / staf'
      ? 'Tenaga Struktural'
      : rawHeadPersonnel;

  if (params.isDivisionHead) {
    return {
      positionId: 'pos-8',
      positionName: 'Kepala Bagian / Kepala Divisi',
      positionCode: 'KA_DIV',
      personnelStatus: headPersonnelStatus,
      ...(params.isUnitHead ? { secondaryPosition: 'Kepala Unit / Koordinator' } : {}),
    };
  }

  if (params.isUnitHead) {
    return {
      positionId: 'pos-7',
      positionName: 'Kepala Unit / Koordinator',
      positionCode: 'KA_UNIT',
      personnelStatus: headPersonnelStatus,
    };
  }

  if (hasSpecificExistingPos) {
    const isStafPelaksana = existingPosLower === 'staf pelaksana';
    return {
      positionId: params.existingPositionId || (isStafPelaksana ? 'pos-staf' : 'pos-9'),
      positionName: existingPos,
      positionCode:
        params.existingPositionCode ||
        (isStafPelaksana
          ? 'STAF'
          : existingPos.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'STAF'),
      personnelStatus: cleanPersonnelStatus || 'Pegawai',
    };
  }

  const unitCode = (params.unit?.code || '').trim().toUpperCase();
  const unitNameLower = (params.unit?.name || '').trim().toLowerCase();
  const divNameLower = (params.division?.name || '').trim().toLowerCase();

  if (unitCode === 'PD_PS' || unitNameLower === 'pengasuhan') {
    return {
      positionId: 'pos-staf',
      positionName: 'Staf Pelaksana',
      positionCode: 'STAF',
      personnelStatus: cleanPersonnelStatus || 'Pegawai',
    };
  }

  if (unitCode === 'TU_KEU' || unitNameLower.includes('keuangan') || unitNameLower.includes('kasir')) {
    return {
      positionId: 'pos-10',
      positionName: 'Bendahara / Kasir Keuangan',
      positionCode: 'BND_KEU',
      personnelStatus: cleanPersonnelStatus || 'Pegawai',
    };
  }
  if (
    unitCode === 'HUM_MEDIA' ||
    unitCode === 'HUM_WALI' ||
    unitCode === 'ADM IT' ||
    unitNameLower.includes('operator') ||
    unitNameLower.includes('media') ||
    unitNameLower.includes(' it')
  ) {
    return {
      positionId: 'pos-12',
      positionName: 'Staf IT & Media Dokumentasi',
      positionCode: 'STF_IT',
      personnelStatus: cleanPersonnelStatus || 'Tenaga Kependidikan',
    };
  }
  if (
    unitCode === 'TU_HR' ||
    unitCode === 'TU_SEKRET' ||
    unitNameLower.includes('kepegawaian') ||
    unitNameLower.includes('tata usaha') ||
    divNameLower.includes('administrasi')
  ) {
    return {
      positionId: 'pos-9',
      positionName: 'Staf Administrasi & Tata Usaha',
      positionCode: 'STF_TU',
      personnelStatus: cleanPersonnelStatus || 'Pegawai',
    };
  }
  if (unitCode === 'AKAD_TAHFIDZ' || unitNameLower.includes('tahfidz') || unitNameLower.includes('tahfizh')) {
    return {
      positionId: 'pos-2',
      positionName: "Guru Tahfidz Al-Qur'an",
      positionCode: 'GUR_THFZ',
      personnelStatus: cleanPersonnelStatus || 'Guru',
    };
  }
  if (unitCode === 'AKAD_UMUM' || unitNameLower.includes('kurikulum') || divNameLower.includes('akademik')) {
    return {
      positionId: 'pos-4',
      positionName: 'Guru Mapel Umum (MTs / MA)',
      positionCode: 'GUR_UMM',
      personnelStatus: cleanPersonnelStatus || 'Guru',
    };
  }
  if (unitCode === 'AKAD_EVAL' || unitNameLower.includes('evaluasi')) {
    return {
      positionId: 'pos-11',
      positionName: 'Operator Madrasah (EMIS & Simpatika)',
      positionCode: 'OPR_MDR',
      personnelStatus: cleanPersonnelStatus || 'Tenaga Kependidikan',
    };
  }
  if (
    unitCode.startsWith('PND_') ||
    unitNameLower.includes('asrama') ||
    unitNameLower.includes('kepengasuhan') ||
    unitNameLower.includes('santri')
  ) {
    return {
      positionId: 'pos-5',
      positionName: 'Musyrif / Musyrifah Asrama',
      positionCode: 'MSR_ASR',
      personnelStatus: cleanPersonnelStatus || 'Guru',
    };
  }
  if (unitCode === 'SAR_DAPUR' || unitCode === 'SAR_BERSIH' || unitNameLower.includes('dapur') || unitNameLower.includes('kebersihan')) {
    return {
      positionId: 'pos-15',
      positionName: 'Petugas Dapur & Kebersihan',
      positionCode: 'PEN_DAPUR',
      personnelStatus: cleanPersonnelStatus || 'Tenaga Penunjang',
    };
  }
  if (unitCode.startsWith('SAR_') || divNameLower.includes('sarana')) {
    return {
      positionId: 'pos-13',
      positionName: 'Staf Sarana, Prasarana & Logistik',
      positionCode: 'STF_SAR',
      personnelStatus: cleanPersonnelStatus || 'Tenaga Penunjang',
    };
  }

  return {
    positionId: 'pos-9',
    positionName: 'Staf Administrasi & Tata Usaha',
    positionCode: 'STF_TU',
    personnelStatus: cleanPersonnelStatus || 'Pegawai',
  };
}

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
    name: '2. Divisi Akademik',
    description: 'Penyusunan kurikulum MTs/MA, markaz tahfizh, dan operator pendidikan',
    headName: 'IKA BUDI PURNAMA SARAGIH, S.Pd.',
    units: [],
  },
  {
    id: 'div-3',
    name: '3. Divisi Pendidikan & Kepengasuhan',
    description: 'Pembinaan karakter, pengasuhan santri, bahasa, serta minat dan bakat',
    headName: 'HASBI ASIDDIK SIREGAR, S.Pd., M.Pd., Gr.',
    units: [],
  },
  {
    id: 'div-4',
    name: '4. Divisi Humas & Dakwah',
    description: 'Hubungan masyarakat, media sosial, publikasi, dan taswiq pondok',
    headName: 'FAISAL, S.Pd., M.Pd.',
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

function normalizeOrgBranchSlug(branchIdOrSlug?: string): string {
  const raw = (branchIdOrSlug || 'ikhwan').trim().toLowerCase();
  if (raw.includes('akhwat') || raw.includes('22222222')) return 'akhwat';
  if (raw.includes('ikhwan') || raw.includes('11111111')) return 'ikhwan';
  return raw.replace(/[^a-z0-9]/g, '_');
}

function getStorageKey(branchIdOrSlug?: string): string {
  return `${ORG_STORAGE_KEY_PREFIX}${normalizeOrgBranchSlug(branchIdOrSlug)}`;
}

interface OrgDivisionsCacheEntry {
  rawSig: string;
  divisions: OrgDivisionNode[];
}

interface OrgConfiguredCacheEntry {
  rawSig: string;
  configured: boolean;
}

const legacyCleanedBranches = new Set<string>();
const divisionsReadCache = new Map<string, OrgDivisionsCacheEntry>();
const configuredStorageCache = new Map<string, OrgConfiguredCacheEntry>();
const INITIAL_DEFAULT_DIVISIONS_SERIALIZED = JSON.stringify(INITIAL_DEFAULT_DIVISIONS);

function readDivisionsCached(branchIdOrSlug?: string): OrgDivisionNode[] {
  if (typeof window === 'undefined') {
    return INITIAL_DEFAULT_DIVISIONS;
  }
  const norm = normalizeOrgBranchSlug(branchIdOrSlug);
  const key = getStorageKey(branchIdOrSlug);
  const branchNorm = norm === 'akhwat' ? 'akhwat' : 'ikhwan';
  const cloudKey = `tibyan_cloud_config_org_divisions_${branchNorm}`;

  try {
    if (!legacyCleanedBranches.has(norm)) {
      legacyCleanedBranches.add(norm);
      ['tibyan_org_divisions_real_v3_', 'tibyan_org_divisions_real_v2_', 'tibyan_org_divisions_real_v1_'].forEach((p) => {
        try {
          localStorage.removeItem(`${p}${norm}`);
        } catch {
          // Ignore legacy cleanup errors
        }
      });
    }

    const raw = localStorage.getItem(key);
    const cloudCachedRaw = localStorage.getItem(cloudKey);
    const rawSig = `${raw || ''}||${cloudCachedRaw || ''}`;

    const cached = divisionsReadCache.get(norm);
    if (cached && cached.rawSig === rawSig) {
      return cached.divisions;
    }

    let resolved: OrgDivisionNode[] = INITIAL_DEFAULT_DIVISIONS;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        resolved = parsed;
      }
    } else if (cloudCachedRaw) {
      const parsed = JSON.parse(cloudCachedRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        resolved = parsed;
      }
    }

    divisionsReadCache.set(norm, { rawSig, divisions: resolved });
    return resolved;
  } catch {
    return INITIAL_DEFAULT_DIVISIONS;
  }
}

export const organizationService = {
  /**
   * Mengambil seluruh data divisi dan unit organisasi untuk cabang tertentu
   */
  getDivisions(branchIdOrSlug?: string): OrgDivisionNode[] {
    return readDivisionsCached(branchIdOrSlug).map((d) => ({
      ...d,
      units: Array.isArray(d.units) ? [...d.units] : [],
    }));
  },

  /**
   * Memeriksa apakah struktur organisasi sudah dikonfigurasi di storage (lokal atau cloud cache)
   */
  hasConfiguredOrgStorage(branchIdOrSlug?: string): boolean {
    if (typeof window === 'undefined') return false;
    const targets = branchIdOrSlug ? [branchIdOrSlug] : ['ikhwan', 'akhwat'];
    for (const target of targets) {
      const norm = normalizeOrgBranchSlug(target);
      const branchNorm = norm === 'akhwat' ? 'akhwat' : 'ikhwan';
      const localKey = getStorageKey(target);
      const cloudKey = `tibyan_cloud_config_org_divisions_${branchNorm}`;
      try {
        const localRaw = localStorage.getItem(localKey);
        const cloudRaw = localStorage.getItem(cloudKey);
        const rawSig = `${localRaw || ''}||${cloudRaw || ''}`;
        const cached = configuredStorageCache.get(norm);
        if (cached && cached.rawSig === rawSig) {
          if (cached.configured) return true;
          continue;
        }

        let isConfigured = false;
        for (const raw of [localRaw, cloudRaw]) {
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              if (parsed.some((d: OrgDivisionNode) => Array.isArray(d.units) && d.units.length > 0)) {
                isConfigured = true;
                break;
              }
              if (JSON.stringify(parsed) !== INITIAL_DEFAULT_DIVISIONS_SERIALIZED) {
                isConfigured = true;
                break;
              }
            }
          } catch {
            // ignore invalid JSON
          }
        }
        configuredStorageCache.set(norm, { rawSig, configured: isConfigured });
        if (isConfigured) return true;
      } catch {
        // ignore storage errors
      }
    }
    return false;
  },

  /**
   * Menyimpan daftar struktur divisi & unit ke storage lokal
   */
  saveDivisions(
    divisions: OrgDivisionNode[],
    branchIdOrSlug?: string,
    options?: { skipEmployeeSync?: boolean }
  ): void {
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

      if (!options?.skipEmployeeSync && divisions.some((d) => Array.isArray(d.units) && d.units.length > 0)) {
        this.syncOrganizationToEmployees(branchIdOrSlug, {
          divisionsOverride: divisions,
          persistRemote: false,
        });
      }

      if (!isRemoteSyncApplying()) {
        const branchNorm = normalizeOrgBranchSlug(branchIdOrSlug) === 'akhwat'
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
    if (!isRemoteSyncApplying()) {
      void this.syncOrganizationToEmployees(branchIdOrSlug, {
        divisionsOverride: updated,
        persistRemote: true,
        includeDefaultDivisionHeads: true,
        overwriteHeadPosition: true,
      });
    }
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
      if (!isRemoteSyncApplying()) {
        void this.syncOrganizationToEmployees(branchIdOrSlug, {
          divisionsOverride: newList,
          persistRemote: true,
          includeDefaultDivisionHeads: true,
          overwriteHeadPosition: true,
        });
      }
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
      if (!isRemoteSyncApplying()) {
        void this.syncOrganizationToEmployees(branchIdOrSlug, {
          divisionsOverride: updatedList,
          persistRemote: true,
          includeDefaultDivisionHeads: true,
          overwriteHeadPosition: true,
        });
      }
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
    if (!isRemoteSyncApplying()) {
      void this.syncOrganizationToEmployees(branchIdOrSlug, {
        divisionsOverride: updated,
        persistRemote: true,
        includeDefaultDivisionHeads: true,
        overwriteHeadPosition: true,
      });
    }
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
      if (!isRemoteSyncApplying()) {
        void this.syncOrganizationToEmployees(branchIdOrSlug, {
          divisionsOverride: updated,
          persistRemote: true,
          includeDefaultDivisionHeads: true,
          overwriteHeadPosition: true,
        });
      }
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
  getUnitMembers(unit: OrgUnitNode, employees?: readonly Employee[]): Employee[] {
    const allEmployees = employees || getStoredEmployeesReadonly();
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

  /**
   * Memetakan penempatan divisi, unit, jabatan utama, dan atasan penilai seorang pegawai
   * berdasarkan bagan resmi Struktur Organisasi Yayasan.
   */
  resolveEmployeeOrgPlacement(
    employee: {
      id?: string;
      full_name?: string;
      employee_code?: string;
      nip?: string | null;
      institution_id?: string;
      joined_date?: string;
      created_at?: string;
      personnel_status?: string;
      secondary_positions?: string[];
      primary_assignment?: EmployeeAssignment | null;
    },
    options?: {
      branchIdOrSlug?: string;
      divisionsOverride?: OrgDivisionNode[];
      employeesList?: readonly Employee[];
      includeDefaultDivisionHeads?: boolean;
    }
  ): ResolvedEmployeeOrgPlacement | null {
    const empName = (employee.full_name || '').trim();
    const empIdLower = (employee.id || '').trim().toLowerCase();
    const empDetUuid = (employee.id ? getDeterministicEmployeeUuid(employee.id) : null)?.toLowerCase() || '';
    const empCodeLower = (employee.employee_code || '').trim().toLowerCase();

    const primaryBranch: 'ikhwan' | 'akhwat' = options?.branchIdOrSlug
      ? normalizeOrgBranchSlug(options.branchIdOrSlug) === 'akhwat'
        ? 'akhwat'
        : 'ikhwan'
      : employee.institution_id === '22222222-2222-2222-2222-222222222222'
        ? 'akhwat'
        : 'ikhwan';
    const secondaryBranch: 'ikhwan' | 'akhwat' =
      primaryBranch === 'ikhwan' ? 'akhwat' : 'ikhwan';

    const primaryIsConfigured =
      Boolean(options?.divisionsOverride && options.divisionsOverride.length > 0) ||
      this.hasConfiguredOrgStorage(primaryBranch);
    const secondaryIsConfigured = this.hasConfiguredOrgStorage(secondaryBranch);

    const branchTrees: Array<{
      branch: 'ikhwan' | 'akhwat';
      divisions: OrgDivisionNode[];
      isConfigured: boolean;
    }> = [
      {
        branch: primaryBranch,
        divisions: options?.divisionsOverride || readDivisionsCached(primaryBranch),
        isConfigured: primaryIsConfigured,
      },
    ];
    if (secondaryIsConfigured) {
      branchTrees.push({
        branch: secondaryBranch,
        divisions: readDivisionsCached(secondaryBranch),
        isConfigured: true,
      });
    }

    const matchesEmpIdentifier = (candidateId: string): boolean => {
      const clean = candidateId.trim().toLowerCase();
      if (!clean) return false;
      if (clean === empIdLower || (empCodeLower && clean === empCodeLower)) return true;
      if (empDetUuid) {
        const candDet = getDeterministicEmployeeUuid(candidateId)?.toLowerCase() || '';
        if (candDet && candDet === empDetUuid) return true;
      }
      return false;
    };

    const isExcluded = (unit: OrgUnitNode): boolean => {
      if (!empIdLower || !Array.isArray(unit.excludedMemberIds)) return false;
      return unit.excludedMemberIds.some(matchesEmpIdentifier);
    };

    const isExplicitMember = (unit: OrgUnitNode): boolean => {
      if (isExcluded(unit) || !Array.isArray(unit.memberIds)) return false;
      return unit.memberIds.some(matchesEmpIdentifier);
    };

    const allowDefaultHeads = options?.includeDefaultDivisionHeads !== false;

    let matchedDivisionAsHead: { division: OrgDivisionNode; branch: 'ikhwan' | 'akhwat' } | null = null;
    const matchedUnitsAsHead: Array<{
      division: OrgDivisionNode;
      unit: OrgUnitNode;
      branch: 'ikhwan' | 'akhwat';
    }> = [];
    const matchedUnitsAsMember: Array<{
      division: OrgDivisionNode;
      unit: OrgUnitNode;
      branch: 'ikhwan' | 'akhwat';
    }> = [];

    for (const tree of branchTrees) {
      const canMatchDivHead = tree.isConfigured && allowDefaultHeads;
      for (const div of tree.divisions) {
        if (
          !matchedDivisionAsHead &&
          canMatchDivHead &&
          isMatchingOrgPersonName(empName, div.headName)
        ) {
          matchedDivisionAsHead = { division: div, branch: tree.branch };
        }
        for (const unit of div.units || []) {
          if (!isExcluded(unit) && isMatchingOrgPersonName(empName, unit.headName)) {
            matchedUnitsAsHead.push({ division: div, unit, branch: tree.branch });
          }
          if (isExplicitMember(unit)) {
            matchedUnitsAsMember.push({ division: div, unit, branch: tree.branch });
          }
        }
      }
    }

    // Fallback: match via getUnitMembers (e.g. legacy standard TU_HR fallback)
    if (matchedUnitsAsHead.length === 0 && matchedUnitsAsMember.length === 0) {
      const candidateEmp = {
        ...employee,
        id: employee.id || empCodeLower || empName,
        institution_id:
          employee.institution_id ||
          (primaryBranch === 'akhwat'
            ? '22222222-2222-2222-2222-222222222222'
            : '11111111-1111-1111-1111-111111111111'),
        employee_code: employee.employee_code || '',
        full_name: empName,
        gender: 'L',
        email: '',
        employment_status: 'permanent',
        joined_date: employee.joined_date || '',
        active: true,
        created_at: employee.created_at || '',
        updated_at: employee.created_at || '',
      } as Employee;

      for (const tree of branchTrees) {
        if (!tree.isConfigured) continue;
        for (const div of tree.divisions) {
          for (const unit of div.units || []) {
            if (isExcluded(unit)) continue;
            if (empIdLower && candidateEmp.full_name) {
              const found = this.getUnitMembers(unit, [candidateEmp]);
              if (found.length > 0) {
                matchedUnitsAsMember.push({ division: div, unit, branch: tree.branch });
                break;
              }
            }
          }
          if (matchedUnitsAsMember.length > 0) break;
        }
        if (matchedUnitsAsMember.length > 0) break;
      }
    }

    // Fallback: match existing primary_assignment division/unit ONLY when no authoritative org match exists
    const existingAsg = employee.primary_assignment;
    let existingDivMatch: { division: OrgDivisionNode; branch: 'ikhwan' | 'akhwat' } | null = null;
    if (
      !matchedDivisionAsHead &&
      matchedUnitsAsHead.length === 0 &&
      matchedUnitsAsMember.length === 0 &&
      existingAsg
    ) {
      const asgUnitId = (existingAsg.unit_id || existingAsg.unit?.id || '').trim().toLowerCase();
      const asgUnitName = (existingAsg.unit?.name || '').trim().toLowerCase();
      const asgDivId = (existingAsg.division?.id || '').trim().toLowerCase();
      const asgDivName = (existingAsg.division?.name || '').trim().toLowerCase();

      for (const tree of branchTrees) {
        for (const div of tree.divisions) {
          const divMatches =
            (asgDivId && div.id.toLowerCase() === asgDivId) ||
            (asgDivName &&
              (div.name.toLowerCase() === asgDivName ||
                div.name.toLowerCase().includes(asgDivName) ||
                asgDivName.includes(div.name.toLowerCase())));
          if (!existingDivMatch && divMatches) {
            existingDivMatch = { division: div, branch: tree.branch };
          }
          for (const unit of div.units || []) {
            if (isExcluded(unit)) continue;
            const unitMatches =
              (asgUnitId && unit.id.toLowerCase() === asgUnitId) ||
              (asgUnitName &&
                (unit.name.toLowerCase() === asgUnitName ||
                  unit.code.toLowerCase() === asgUnitName));
            if (unitMatches) {
              matchedUnitsAsMember.push({ division: div, unit, branch: tree.branch });
              break;
            }
          }
          if (matchedUnitsAsMember.length > 0) break;
        }
        if (matchedUnitsAsMember.length > 0) break;
      }
    }

    const pickPrimaryUnitEntry = <
      T extends { division: OrgDivisionNode; unit: OrgUnitNode; branch: 'ikhwan' | 'akhwat' },
    >(
      entries: T[]
    ): T | undefined => {
      if (entries.length === 0) return undefined;
      if (entries.length === 1) return entries[0];
      const sorted = [...entries].sort((a, b) => {
        const countA = Math.max(a.unit.memberIds?.length || 0, a.unit.employeeCount || 0);
        const countB = Math.max(b.unit.memberIds?.length || 0, b.unit.employeeCount || 0);
        if (countA !== countB) return countB - countA;
        return 0;
      });
      return sorted[0];
    };

    const headUnitsInDiv = matchedDivisionAsHead
      ? matchedUnitsAsHead.filter((u) => u.division.id === matchedDivisionAsHead!.division.id)
      : matchedUnitsAsHead;
    const matchedUnitAsHead = pickPrimaryUnitEntry(headUnitsInDiv);

    const memberUnitsInScope = matchedDivisionAsHead
      ? matchedUnitsAsMember.filter((u) => u.division.id === matchedDivisionAsHead!.division.id)
      : matchedUnitsAsMember;
    const matchedUnitAsMember = pickPrimaryUnitEntry(memberUnitsInScope);

    const effectiveUnitNode = matchedUnitAsHead?.unit || matchedUnitAsMember?.unit;
    const effectiveDivisionNode =
      matchedDivisionAsHead?.division ||
      matchedUnitAsHead?.division ||
      matchedUnitAsMember?.division ||
      existingDivMatch?.division;

    if (!effectiveDivisionNode && !effectiveUnitNode) {
      return null;
    }

    const allEmps = options?.employeesList || getStoredEmployeesReadonly();
    const divHeadNameRaw = effectiveDivisionNode?.headName?.trim();
    const unitHeadNameRaw = effectiveUnitNode?.headName?.trim();
    const validDivHeadName =
      divHeadNameRaw && !ORG_UNASSIGNED_NAMES.has(divHeadNameRaw.toLowerCase())
        ? divHeadNameRaw
        : undefined;
    const validUnitHeadName =
      unitHeadNameRaw && !ORG_UNASSIGNED_NAMES.has(unitHeadNameRaw.toLowerCase())
        ? unitHeadNameRaw
        : undefined;

    const divHeadEmp = validDivHeadName
      ? allEmps.find((e) => isMatchingOrgPersonName(e.full_name, validDivHeadName))
      : undefined;
    const unitHeadEmp = validUnitHeadName
      ? allEmps.find((e) => isMatchingOrgPersonName(e.full_name, validUnitHeadName))
      : undefined;

    const inferred = inferCanonicalPositionForOrgPlacement({
      isDivisionHead: Boolean(matchedDivisionAsHead),
      isUnitHead: Boolean(matchedUnitAsHead),
      unit: effectiveUnitNode,
      division: effectiveDivisionNode,
      existingPositionName: existingAsg?.position?.name,
      existingPositionId: existingAsg?.position_id,
      existingPositionCode: existingAsg?.position?.code,
      existingPersonnelStatus: employee.personnel_status,
    });

    const resolvedDivisionId =
      effectiveDivisionNode?.id || existingAsg?.division?.id || 'div-1';
    const resolvedDivisionName =
      effectiveDivisionNode?.name || String(existingAsg?.division?.name || '');
    const instId =
      employee.institution_id ||
      (primaryBranch === 'akhwat'
        ? '22222222-2222-2222-2222-222222222222'
        : '11111111-1111-1111-1111-111111111111');

    const nowIso = new Date().toISOString();
    const todayStr = nowIso.split('T')[0];

    const canReuseExistingUnit = Boolean(
      existingAsg?.unit &&
        effectiveDivisionNode?.units?.some(
          (u) =>
            u.id === existingAsg.unit?.id ||
            (u.name &&
              existingAsg.unit?.name &&
              u.name.trim().toLowerCase() === existingAsg.unit.name.trim().toLowerCase())
        )
    );

    const primaryAssignment: EmployeeAssignment = {
      id: existingAsg?.id || `asg-${employee.id || Date.now()}`,
      employee_id: employee.id || '',
      institution_id: instId,
      unit_id: effectiveUnitNode?.id || (canReuseExistingUnit ? existingAsg?.unit_id || '' : ''),
      position_id: inferred.positionId,
      manager_id:
        !matchedDivisionAsHead && matchedUnitAsHead
          ? divHeadEmp?.id || existingAsg?.manager_id || null
          : !matchedUnitAsHead
            ? unitHeadEmp?.id || divHeadEmp?.id || existingAsg?.manager_id || null
            : null,
      is_primary: true,
      effective_from: existingAsg?.effective_from || employee.joined_date || todayStr,
      created_at: existingAsg?.created_at || employee.created_at || nowIso,
      division: {
        id: resolvedDivisionId,
        name: resolvedDivisionName,
      },
      ...(effectiveUnitNode
        ? {
            unit: {
              id: effectiveUnitNode.id,
              name: effectiveUnitNode.name,
              code: effectiveUnitNode.code,
            },
          }
        : canReuseExistingUnit && existingAsg?.unit
          ? { unit: existingAsg.unit }
          : {}),
      position: {
        id: inferred.positionId,
        name: inferred.positionName,
        code: inferred.positionCode,
      },
    };

    const rawExistingSecondary = Array.isArray(employee.secondary_positions)
      ? employee.secondary_positions
      : [];
    const filteredExistingSecondary = rawExistingSecondary.filter((item) => {
      const lower = item.trim().toLowerCase();
      if (!matchedDivisionAsHead && lower === 'kepala unit / koordinator') {
        return false;
      }
      if (!matchedDivisionAsHead && matchedUnitsAsHead.length === 0 && lower.startsWith('kepala unit')) {
        return false;
      }
      return true;
    });
    const extraSecondaryLabels: string[] = [];
    if (inferred.secondaryPosition) {
      extraSecondaryLabels.push(inferred.secondaryPosition);
    }
    for (const u of matchedUnitsAsHead) {
      if (!matchedUnitAsHead || u.unit.id !== matchedUnitAsHead.unit.id) {
        extraSecondaryLabels.push(`Kepala Unit ${u.unit.name}`);
      }
    }
    const mergedSecondary = [...filteredExistingSecondary];
    for (const label of extraSecondaryLabels) {
      if (!mergedSecondary.some((s) => s.trim().toLowerCase() === label.toLowerCase())) {
        mergedSecondary.push(label);
      }
    }

    return {
      divisionId: resolvedDivisionId,
      divisionName: resolvedDivisionName,
      divisionHeadName: validDivHeadName,
      divisionHeadEmployeeId: divHeadEmp?.id,
      unitId: effectiveUnitNode?.id || (canReuseExistingUnit ? existingAsg?.unit?.id || existingAsg?.unit_id : undefined),
      unitName: effectiveUnitNode?.name || (canReuseExistingUnit ? existingAsg?.unit?.name : undefined),
      unitCode: effectiveUnitNode?.code || (canReuseExistingUnit ? (existingAsg?.unit?.code as string | undefined) : undefined),
      unitHeadName: validUnitHeadName,
      unitHeadEmployeeId: unitHeadEmp?.id,
      positionId: inferred.positionId,
      positionName: inferred.positionName,
      positionCode: inferred.positionCode,
      personnelStatus: inferred.personnelStatus,
      secondaryPositions: mergedSecondary.length > 0 ? mergedSecondary : undefined,
      isDivisionHead: Boolean(matchedDivisionAsHead),
      isUnitHead: Boolean(matchedUnitAsHead),
      isUnitMember: Boolean(matchedUnitAsMember),
      primaryAssignment,
    };
  },

  /**
   * Mengisi otomatis kolom kepegawaian (Divisi, Unit, Jabatan Utama, Status Personel)
   * dari Struktur Organisasi Yayasan bila data pegawai masih kosong atau belum selaras.
   */
  enrichEmployeeWithOrgPlacement(
    employee: Employee,
    options?: {
      branchIdOrSlug?: string;
      divisionsOverride?: OrgDivisionNode[];
      employeesList?: readonly Employee[];
      includeDefaultDivisionHeads?: boolean;
      overwriteHeadPosition?: boolean;
    }
  ): Employee {
    const placement = this.resolveEmployeeOrgPlacement(employee, options);
    if (!placement) return employee;

    const currentDivName = (employee.primary_assignment?.division?.name || '').trim();
    const currentUnitName = (employee.primary_assignment?.unit?.name || '').trim();
    const currentPosName = (employee.primary_assignment?.position?.name || '').trim();
    const currentPosCode = (employee.primary_assignment?.position?.code || '').trim().toUpperCase();
    const currentPersonnel = (employee.personnel_status || '').trim();

    const currentPosLower = currentPosName.toLowerCase();
    const isStaleDivHeadPos =
      !placement.isDivisionHead &&
      (currentPosCode === 'KA_DIV' ||
        currentPosLower.includes('kepala divisi') ||
        currentPosLower.includes('kepala bagian'));
    const isStaleUnitHeadPos =
      !placement.isUnitHead &&
      (currentPosCode === 'KA_UNIT' ||
        currentPosLower.includes('kepala unit') ||
        currentPosLower.includes('kepala bidang'));

    const shouldUpdateDiv =
      !currentDivName ||
      isStaleDivHeadPos ||
      placement.isDivisionHead ||
      placement.isUnitHead ||
      placement.isUnitMember;
    const shouldUpdateUnit =
      (Boolean(placement.unitName) &&
        (!currentUnitName || isStaleDivHeadPos || placement.isUnitHead || placement.isUnitMember)) ||
      (placement.isDivisionHead && !placement.unitName && Boolean(currentUnitName));

    const isGenericPos =
      !currentPosName ||
      currentPosLower === 'pegawai' ||
      currentPosLower === 'pegawai / staf' ||
      currentPosLower === 'pegawai yayasan' ||
      currentPosLower === 'staf' ||
      currentPosLower === '-';
    const isUpgradingUnitHeadToDivHead =
      placement.isDivisionHead && currentPosLower.includes('kepala unit');
    const isUpgradingStaffToHead =
      (placement.isDivisionHead || placement.isUnitHead) &&
      (currentPosLower === 'staf pelaksana' || currentPosCode === 'STAF');
    const isDemotingMemberFromHeadPos =
      !placement.isDivisionHead &&
      !placement.isUnitHead &&
      (currentPosCode === 'KA_DIV' || currentPosCode === 'KA_UNIT');
    const shouldUpdatePos =
      isGenericPos ||
      isStaleDivHeadPos ||
      isStaleUnitHeadPos ||
      isUpgradingUnitHeadToDivHead ||
      isUpgradingStaffToHead ||
      isDemotingMemberFromHeadPos ||
      Boolean(options?.overwriteHeadPosition && (placement.isDivisionHead || placement.isUnitHead));

    const shouldUpdatePersonnel =
      !currentPersonnel ||
      ((isStaleDivHeadPos || isStaleUnitHeadPos || isDemotingMemberFromHeadPos) &&
        currentPersonnel.toLowerCase().includes('struktural')) ||
      ((placement.isDivisionHead || placement.isUnitHead) &&
        (currentPersonnel.toLowerCase() === 'pegawai' ||
          currentPersonnel.toLowerCase() === 'pegawai / staf'));

    const nextDivision = shouldUpdateDiv
      ? placement.primaryAssignment.division
      : employee.primary_assignment?.division;
    const nextUnit = shouldUpdateUnit
      ? placement.primaryAssignment.unit
      : employee.primary_assignment?.unit;
    const nextPosition = shouldUpdatePos
      ? placement.primaryAssignment.position
      : employee.primary_assignment?.position;

    return {
      ...employee,
      personnel_status: shouldUpdatePersonnel ? placement.personnelStatus : currentPersonnel,
      secondary_positions: placement.secondaryPositions,
      primary_assignment: {
        ...placement.primaryAssignment,
        ...(employee.primary_assignment || {}),
        id: employee.primary_assignment?.id || placement.primaryAssignment.id,
        unit_id: shouldUpdateUnit
          ? placement.unitId || ''
          : employee.primary_assignment?.unit_id || placement.unitId || '',
        position_id: shouldUpdatePos
          ? placement.positionId
          : employee.primary_assignment?.position_id || placement.positionId,
        division: nextDivision,
        unit: nextUnit,
        position: nextPosition,
      },
    };
  },

  /**
   * Menyelaraskan seluruh penempatan di Struktur Organisasi Yayasan ke data master pegawai
   * (baik cache lokal maupun Supabase Cloud ketika persistRemote aktif).
   */
  syncOrganizationToEmployees(
    branchIdOrSlug?: string,
    options?: {
      divisionsOverride?: OrgDivisionNode[];
      persistRemote?: boolean;
      includeDefaultDivisionHeads?: boolean;
      overwriteHeadPosition?: boolean;
    }
  ): Employee[] {
    const allEmployees = getStoredEmployeesReadonly();
    if (allEmployees.length === 0) return [];

    // Pre-warm branch division caches once before iterating across employees
    readDivisionsCached('ikhwan');
    readDivisionsCached('akhwat');

    const includeDefaultHeads =
      options?.includeDefaultDivisionHeads !== undefined
        ? options.includeDefaultDivisionHeads
        : this.hasConfiguredOrgStorage(branchIdOrSlug);

    let hasChanges = false;
    const changedEmployees: Employee[] = [];

    const syncedEmployees = allEmployees.map((emp) => {
      const updated = this.enrichEmployeeWithOrgPlacement(emp, {
        branchIdOrSlug,
        divisionsOverride: options?.divisionsOverride,
        employeesList: allEmployees,
        includeDefaultDivisionHeads: includeDefaultHeads,
        overwriteHeadPosition: options?.overwriteHeadPosition,
      });

      const changed =
        (updated.primary_assignment?.division?.name || '') !== (emp.primary_assignment?.division?.name || '') ||
        (updated.primary_assignment?.unit?.name || '') !== (emp.primary_assignment?.unit?.name || '') ||
        (updated.primary_assignment?.unit_id || '') !== (emp.primary_assignment?.unit_id || '') ||
        (updated.primary_assignment?.position?.name || '') !== (emp.primary_assignment?.position?.name || '') ||
        (updated.personnel_status || '') !== (emp.personnel_status || '') ||
        (updated.secondary_positions || []).join('|') !== (emp.secondary_positions || []).join('|');

      if (changed) {
        hasChanges = true;
        changedEmployees.push(updated);
      }
      return changed ? updated : { ...emp };
    });

    if (hasChanges) {
      saveStoredEmployees(syncedEmployees);

      if (options?.persistRemote && changedEmployees.length > 0) {
        void (async () => {
          try {
            const { employeeService } = await import('../employees/employeeService');
            for (const changedEmp of changedEmployees) {
              await employeeService
                .updateEmployee(
                  changedEmp.id,
                  {
                    primary_assignment: changedEmp.primary_assignment,
                    personnel_status: changedEmp.personnel_status,
                    secondary_positions: changedEmp.secondary_positions,
                  },
                  'Sinkronisasi otomatis penempatan dari Struktur Organisasi Yayasan'
                )
                .catch(() => {});
            }
          } catch {
            // Non-blocking fallback when offline or in pure local tests
          }
        })();
      }
    }

    return syncedEmployees;
  },

  /**
   * Menyelaraskan perubahan penugasan dari formulir Data Pegawai kembali ke Struktur Organisasi Yayasan.
   */
  syncEmployeeAssignmentToOrganization(employee: Employee, branchIdOrSlug?: string): void {
    const asg = employee.primary_assignment;
    if (!asg) return;

    const branch = branchIdOrSlug || (employee.institution_id === '22222222-2222-2222-2222-222222222222' ? 'akhwat' : 'ikhwan');
    const list = this.getDivisions(branch);
    if (!Array.isArray(list) || list.length === 0) return;

    const asgDivId = (asg.division?.id || '').trim().toLowerCase();
    const asgDivName = (asg.division?.name || '').trim().toLowerCase();
    const asgUnitId = (asg.unit_id || asg.unit?.id || '').trim().toLowerCase();
    const asgUnitName = (asg.unit?.name || '').trim().toLowerCase();
    const posNameLower = (asg.position?.name || '').trim().toLowerCase();
    const posCodeUpper = (asg.position?.code || '').trim().toUpperCase();

    const isDivHeadPos =
      posCodeUpper === 'KA_DIV' ||
      posNameLower.includes('kepala divisi') ||
      posNameLower.includes('kepala bagian');
    const isUnitHeadPos =
      posCodeUpper === 'KA_UNIT' || posNameLower.includes('kepala unit');

    const empIdLower = employee.id.trim().toLowerCase();
    const readonlyEmployees = getStoredEmployeesReadonly();
    let changed = false;

    const updated = list.map((div) => {
      const divMatches =
        (asgDivId && div.id.toLowerCase() === asgDivId) ||
        (asgDivName &&
          (div.name.toLowerCase() === asgDivName ||
            div.name.toLowerCase().includes(asgDivName) ||
            asgDivName.includes(div.name.toLowerCase())));

      let nextHeadName = div.headName;
      if (divMatches && isDivHeadPos && !isMatchingOrgPersonName(div.headName, employee.full_name)) {
        nextHeadName = employee.full_name;
        changed = true;
      }

      const nextUnits = (div.units || []).map((u) => {
        const unitMatches =
          (asgUnitId && u.id.toLowerCase() === asgUnitId) ||
          (asgUnitName &&
            (u.name.toLowerCase() === asgUnitName || u.code.toLowerCase() === asgUnitName));

        if (unitMatches) {
          let nextUnitHead = u.headName;
          if (isUnitHeadPos && !isMatchingOrgPersonName(u.headName, employee.full_name)) {
            nextUnitHead = employee.full_name;
            changed = true;
          }
          const isUnitHeadInUnit =
            isUnitHeadPos || isMatchingOrgPersonName(nextUnitHead, employee.full_name);
          const currentMembers = u.memberIds || [];
          const alreadyMember = currentMembers.some((id) => id.trim().toLowerCase() === empIdLower);
          const currentExcluded = u.excludedMemberIds || [];
          const wasExcluded = currentExcluded.some((id) => id.trim().toLowerCase() === empIdLower);

          let nextMemberIds = currentMembers;
          if (isUnitHeadInUnit) {
            // Kepala Unit is already recorded in u.headName and must NOT be duplicated in u.memberIds
            if (alreadyMember) {
              nextMemberIds = currentMembers.filter((id) => id.trim().toLowerCase() !== empIdLower);
              changed = true;
            }
          } else {
            if (!alreadyMember || wasExcluded) {
              changed = true;
            }
            nextMemberIds = alreadyMember ? currentMembers : [...currentMembers, employee.id];
          }
          const nextExcluded = wasExcluded
            ? currentExcluded.filter((id) => id.trim().toLowerCase() !== empIdLower)
            : currentExcluded;

          const tempUnit: OrgUnitNode = {
            ...u,
            headName: nextUnitHead,
            memberIds: nextMemberIds,
            excludedMemberIds: nextExcluded,
          };
          return {
            ...tempUnit,
            employeeCount: this.getUnitMembers(tempUnit, readonlyEmployees).length,
          };
        }

        if (u.memberIds && u.memberIds.some((id) => id.trim().toLowerCase() === empIdLower)) {
          changed = true;
          const filtered = u.memberIds.filter((id) => id.trim().toLowerCase() !== empIdLower);
          const tempUnit = { ...u, memberIds: filtered };
          return {
            ...tempUnit,
            employeeCount: this.getUnitMembers(tempUnit, readonlyEmployees).length,
          };
        }
        return u;
      });

      return {
        ...div,
        headName: nextHeadName,
        units: nextUnits,
      };
    });

    if (changed) {
      this.saveDivisions(updated, branch, { skipEmployeeSync: true });
    }
  },
};
