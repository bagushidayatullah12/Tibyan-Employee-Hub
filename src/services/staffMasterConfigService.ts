import { organizationService } from '../modules/organization/organizationService';
import { cloudSyncService, isRemoteSyncApplying } from './cloudSyncService';
import type { OrgDivisionNode, OrgUnitNode } from '../types/organization';
import type { EmploymentStatus } from '../types/employee';

export interface MasterPositionItem {
  id: string;
  name: string;
  code: string;
  category?: string;
  description?: string;
  active: boolean;
  isStandard?: boolean;
}

export interface MasterPersonnelStatusItem {
  id: string;
  name: string;
  code: string;
  description?: string;
  active: boolean;
  isStandard?: boolean;
}

export interface MasterEmploymentStatusItem {
  id: string;
  code: EmploymentStatus | string;
  labelId: string;
  labelAr: string;
  description?: string;
  active: boolean;
  isStandard?: boolean;
}

// Storage keys
export const STORAGE_POSITIONS_KEY = 'tibyan_master_positions_v1';
export const STORAGE_PERSONNEL_STATUS_KEY = 'tibyan_master_personnel_status_v1';
export const STORAGE_EMPLOYMENT_STATUS_KEY = 'tibyan_master_employment_status_v1';
export const STAFF_CONFIG_UPDATED_EVENT = 'tibyan:staff-master-config-updated';

// Canonical Seeds: Master Jabatan Resmi Ponpes At Tibyan
export const CANONICAL_POSITIONS: MasterPositionItem[] = [
  {
    id: 'pos-1',
    name: 'Guru Diniyah / Asatidz',
    code: 'GUR_DIN',
    category: 'Pendidik',
    description: 'Pengajar mata pelajaran kepesantrenan, tauhid, fiqih, dan hadits',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-2',
    name: "Guru Tahfidz Al-Qur'an",
    code: 'GUR_THFZ',
    category: 'Pendidik',
    description: "Pengampu halaqah hafalan dan tahsin Al-Qur'an santri",
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-3',
    name: 'Guru Bahasa Arab',
    code: 'GUR_ARB',
    category: 'Pendidik',
    description: 'Pengajar nahwu, shorof, dan muhadatsah bahasa Arab',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-4',
    name: 'Guru Mapel Umum (MTs / MA)',
    code: 'GUR_UMM',
    category: 'Pendidik',
    description: 'Guru mata pelajaran kurikulum nasional Kemenag / Kemendikbud',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-5',
    name: 'Musyrif / Musyrifah Asrama',
    code: 'MSR_ASR',
    category: 'Kepengasuhan',
    description: 'Pembina asrama, akhlak, dan pendamping kehidupan santri 24 jam',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-6',
    name: 'Wali Kelas',
    code: 'WLI_KLS',
    category: 'Pendidik',
    description: 'Penanggung jawab pembinaan kelas dan komunikasi dengan wali santri',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-7',
    name: 'Kepala Unit / Koordinator',
    code: 'KA_UNIT',
    category: 'Struktural',
    description: 'Penanggung jawab teknis operasional unit kepegawaian yayasan',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-8',
    name: 'Kepala Bagian / Kepala Divisi',
    code: 'KA_DIV',
    category: 'Struktural',
    description: 'Pimpinan divisi tingkat yayasan membawahi beberapa unit',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-9',
    name: 'Staf Administrasi & Tata Usaha',
    code: 'STF_TU',
    category: 'Kependidikan',
    description: 'Pengelola administrasi persuratan, buku induk, dan arsip kantor',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-staf',
    name: 'Staf Pelaksana',
    code: 'STAF',
    category: 'Kependidikan',
    description: 'Staf pelaksana operasional pada unit kerja yayasan',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-10',
    name: 'Bendahara / Kasir Keuangan',
    code: 'BND_KEU',
    category: 'Kependidikan',
    description: 'Pengelola kas, pencatatan SPP, dan pembukuan yayasan',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-11',
    name: 'Operator Madrasah (EMIS & Simpatika)',
    code: 'OPR_MDR',
    category: 'Kependidikan',
    description: 'Operator pelaporan data santri dan kepegawaian ke Kemenag',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-12',
    name: 'Staf IT & Media Dokumentasi',
    code: 'STF_IT',
    category: 'Penunjang',
    description: 'Pengelola jaringan, publikasi media sosial, dan sistem informasi',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-13',
    name: 'Staf Sarana, Prasarana & Logistik',
    code: 'STF_SAR',
    category: 'Penunjang',
    description: 'Pengelola fasilitas pondok, pemeliharaan aset, dan logistik',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-14',
    name: 'Petugas Keamanan (Satpam)',
    code: 'SEC_SATPAM',
    category: 'Penunjang',
    description: 'Petugas keamanan gerbang dan ketertiban lingkungan pondok',
    active: true,
    isStandard: true,
  },
  {
    id: 'pos-15',
    name: 'Petugas Dapur & Kebersihan',
    code: 'PEN_DAPUR',
    category: 'Penunjang',
    description: 'Pengolah makanan santri dan pemelihara kebersihan lingkungan',
    active: true,
    isStandard: true,
  },
];

// Canonical Seeds: Master Status Personel (Excel/Historis)
export const CANONICAL_PERSONNEL_STATUSES: MasterPersonnelStatusItem[] = [
  {
    id: 'per-1',
    name: 'Guru / Tenaga Pendidik',
    code: 'Guru',
    description: 'Pendidik asatidz di kelas diniyah, tahfidz, atau mata pelajaran umum',
    active: true,
    isStandard: true,
  },
  {
    id: 'per-2',
    name: 'Pegawai / Staf',
    code: 'Pegawai',
    description: 'Pegawai kantor, pelaksana administrasi, dan staf manajemen harian',
    active: true,
    isStandard: true,
  },
  {
    id: 'per-3',
    name: 'Tenaga Kependidikan',
    code: 'Tenaga Kependidikan',
    description: 'Staf perpustakaan, operator EMIS, laboran, dan staf ketatausahaan',
    active: true,
    isStandard: true,
  },
  {
    id: 'per-4',
    name: 'Tenaga Struktural Yayasan',
    code: 'Tenaga Struktural',
    description: 'Pimpinan pesantren, kepala divisi, mudir, dan kepala unit operasional',
    active: true,
    isStandard: true,
  },
  {
    id: 'per-5',
    name: 'Tenaga Penunjang / Logistik',
    code: 'Tenaga Penunjang',
    description: 'Staf keamanan, supir, tim pemeliharaan gedung, dan tim dapur',
    active: true,
    isStandard: true,
  },
];

// Canonical Seeds: Master Status Kepegawaian (Ikatan Kerja Hukum)
export const CANONICAL_EMPLOYMENT_STATUSES: MasterEmploymentStatusItem[] = [
  {
    id: 'emp-stat-1',
    code: 'permanent',
    labelId: 'Pegawai Tetap (PNS / Tetap Yayasan)',
    labelAr: 'موظف دائم',
    description: 'Pegawai dengan Surat Keputusan (SK) pengangkatan tetap yayasan',
    active: true,
    isStandard: true,
  },
  {
    id: 'emp-stat-2',
    code: 'contract',
    labelId: 'Pegawai Kontrak (PKWT)',
    labelAr: 'موظف بعقد محدد',
    description: 'Pegawai dengan ikatan perjanjian kerja waktu tertentu (tahunan)',
    active: true,
    isStandard: true,
  },
  {
    id: 'emp-stat-3',
    code: 'probation',
    labelId: 'Masa Percobaan (Probasi)',
    labelAr: 'فترة التجربة',
    description: 'Pegawai baru yang sedang dalam evaluasi kerja masa 3 - 6 bulan',
    active: true,
    isStandard: true,
  },
  {
    id: 'emp-stat-4',
    code: 'honorary',
    labelId: 'Guru Honorer / Pengajar Lepas',
    labelAr: 'معلم بنظام المكافأة',
    description: 'Tenaga pendidik honorer dengan kompensasi berbasis jam mengajar',
    active: true,
    isStandard: true,
  },
  {
    id: 'emp-stat-5',
    code: 'intern',
    labelId: 'Magang / Asisten Khidmat',
    labelAr: 'متدرب / خدمة',
    description: 'Santri pengabdian atau peserta program magang kepegawaian',
    active: true,
    isStandard: true,
  },
];

class StaffMasterConfigService {
  private dispatchChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STAFF_CONFIG_UPDATED_EVENT));
    }
  }

  // =========================================================================
  // 1. DIVISI INDUK & 2. UNIT KERJA (DELEGATED TO / INTEGRATED WITH ORG SERVICE)
  // =========================================================================
  getDivisions(branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): OrgDivisionNode[] {
    return organizationService.getDivisions(branchKey);
  }

  addDivision(
    payload: { name: string; description?: string; headName?: string },
    branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'
  ): OrgDivisionNode {
    const res = organizationService.addDivision(
      {
        name: payload.name,
        description: payload.description || '',
        headName: payload.headName || '',
      },
      branchKey
    );
    this.dispatchChange();
    return res;
  }

  updateDivision(
    divisionId: string,
    updates: { name?: string; description?: string; headName?: string },
    branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'
  ): boolean {
    const ok = organizationService.updateDivision(
      {
        divisionId,
        ...updates,
      },
      branchKey
    );
    if (ok) this.dispatchChange();
    return ok;
  }

  deleteDivision(divisionId: string, branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): boolean {
    const ok = organizationService.deleteDivision(divisionId, branchKey);
    if (ok) this.dispatchChange();
    return ok;
  }

  getUnits(branchKey: 'ikhwan' | 'akhwat' = 'ikhwan', divisionFilter?: string): OrgUnitNode[] {
    const divisions = this.getDivisions(branchKey);
    if (divisionFilter) {
      const match = divisions.find(
        (d) =>
          d.id === divisionFilter ||
          d.name.toLowerCase() === divisionFilter.toLowerCase()
      );
      return match ? match.units : [];
    }
    return divisions.flatMap((d) => d.units);
  }

  addUnit(
    payload: {
      divisionId: string;
      name: string;
      code: string;
      headName?: string;
      description?: string;
      employeeCount?: number;
    },
    branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'
  ): OrgUnitNode {
    const res = organizationService.addUnit(
      {
        divisionId: payload.divisionId,
        name: payload.name,
        code: payload.code,
        headName: payload.headName || '',
        description: payload.description || '',
        employeeCount: payload.employeeCount || 0,
      },
      branchKey
    );
    this.dispatchChange();
    return res;
  }

  updateUnit(
    divisionId: string,
    unitId: string,
    updates: {
      name?: string;
      code?: string;
      headName?: string;
      description?: string;
    },
    branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'
  ): boolean {
    const ok = organizationService.updateUnit(
      {
        divisionId,
        unitId,
        ...updates,
      },
      branchKey
    );
    if (ok) this.dispatchChange();
    return ok;
  }

  deleteUnit(divisionId: string, unitId: string, branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): boolean {
    const ok = organizationService.deleteUnit(divisionId, unitId, branchKey);
    if (ok) this.dispatchChange();
    return ok;
  }

  // =========================================================================
  // 3. JABATAN UTAMA (MASTER POSITIONS)
  // =========================================================================
  getPositions(): MasterPositionItem[] {
    if (typeof window === 'undefined') return [...CANONICAL_POSITIONS];
    try {
      const raw = localStorage.getItem(STORAGE_POSITIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const list = [...(parsed as MasterPositionItem[])];
          const hasStafPelaksana = list.some(
            (p) =>
              p.id === 'pos-staf' ||
              p.code?.trim().toUpperCase() === 'STAF' ||
              p.name?.trim().toLowerCase() === 'staf pelaksana'
          );
          const hasStandardTu = list.some((p) => p.id === 'pos-9');
          if (hasStandardTu && !hasStafPelaksana) {
            const stafCanonical = CANONICAL_POSITIONS.find((p) => p.id === 'pos-staf');
            if (stafCanonical) {
              const tuIdx = list.findIndex((p) => p.id === 'pos-9');
              list.splice(tuIdx >= 0 ? tuIdx + 1 : list.length, 0, stafCanonical);
            }
          }
          return list;
        }
      }
      localStorage.setItem(STORAGE_POSITIONS_KEY, JSON.stringify(CANONICAL_POSITIONS));
    } catch {
      // Fallback
    }
    return [...CANONICAL_POSITIONS];
  }

  savePositions(list: MasterPositionItem[]): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_POSITIONS_KEY, JSON.stringify(list));
    this.dispatchChange();
    if (!isRemoteSyncApplying()) {
      cloudSyncService
        .setCloudConfig('master_positions', list, 'Master Data Jabatan Ponpes At Tibyan')
        .catch(() => {});
    }
  }

  addPosition(payload: {
    name: string;
    code?: string;
    category?: string;
    description?: string;
  }): MasterPositionItem {
    const positions = this.getPositions();
    const cleanName = payload.name.trim();
    if (!cleanName) throw new Error('Nama jabatan tidak boleh kosong');

    // Auto-generate code if empty
    const code =
      payload.code?.trim().toUpperCase() ||
      cleanName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 8)
        .toUpperCase() ||
      'JAB';

    const newItem: MasterPositionItem = {
      id: `pos-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      code,
      category: payload.category?.trim() || 'Umum',
      description: payload.description?.trim() || '',
      active: true,
      isStandard: false,
    };

    positions.push(newItem);
    this.savePositions(positions);
    return newItem;
  }

  updatePosition(id: string, updates: Partial<Omit<MasterPositionItem, 'id'>>): boolean {
    const positions = this.getPositions();
    const idx = positions.findIndex((p) => p.id === id);
    if (idx === -1) return false;

    positions[idx] = {
      ...positions[idx],
      ...updates,
      name: updates.name ? updates.name.trim() : positions[idx].name,
    };
    this.savePositions(positions);
    return true;
  }

  deletePosition(id: string): boolean {
    const positions = this.getPositions();
    const filtered = positions.filter((p) => p.id !== id);
    if (filtered.length === positions.length) return false;
    this.savePositions(filtered);
    return true;
  }

  resetPositions(): void {
    this.savePositions([...CANONICAL_POSITIONS]);
  }

  // =========================================================================
  // 4. STATUS PERSONEL (MASTER PERSONEL CLASSIFICATION)
  // =========================================================================
  getPersonnelStatuses(): MasterPersonnelStatusItem[] {
    if (typeof window === 'undefined') return [...CANONICAL_PERSONNEL_STATUSES];
    try {
      const raw = localStorage.getItem(STORAGE_PERSONNEL_STATUS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      localStorage.setItem(STORAGE_PERSONNEL_STATUS_KEY, JSON.stringify(CANONICAL_PERSONNEL_STATUSES));
    } catch {
      // Fallback
    }
    return [...CANONICAL_PERSONNEL_STATUSES];
  }

  savePersonnelStatuses(list: MasterPersonnelStatusItem[]): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_PERSONNEL_STATUS_KEY, JSON.stringify(list));
    this.dispatchChange();
    if (!isRemoteSyncApplying()) {
      cloudSyncService
        .setCloudConfig('master_personnel_statuses', list, 'Master Status Personel Pegawai')
        .catch(() => {});
    }
  }

  addPersonnelStatus(payload: {
    name: string;
    code?: string;
    description?: string;
  }): MasterPersonnelStatusItem {
    const list = this.getPersonnelStatuses();
    const cleanName = payload.name.trim();
    if (!cleanName) throw new Error('Nama status personel tidak boleh kosong');

    const code = payload.code?.trim() || cleanName;

    const newItem: MasterPersonnelStatusItem = {
      id: `per-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      code,
      description: payload.description?.trim() || '',
      active: true,
      isStandard: false,
    };

    list.push(newItem);
    this.savePersonnelStatuses(list);
    return newItem;
  }

  updatePersonnelStatus(
    id: string,
    updates: Partial<Omit<MasterPersonnelStatusItem, 'id'>>
  ): boolean {
    const list = this.getPersonnelStatuses();
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return false;

    list[idx] = {
      ...list[idx],
      ...updates,
      name: updates.name ? updates.name.trim() : list[idx].name,
      code: updates.code ? updates.code.trim() : list[idx].code,
    };
    this.savePersonnelStatuses(list);
    return true;
  }

  deletePersonnelStatus(id: string): boolean {
    const list = this.getPersonnelStatuses();
    const filtered = list.filter((p) => p.id !== id);
    if (filtered.length === list.length) return false;
    this.savePersonnelStatuses(filtered);
    return true;
  }

  resetPersonnelStatuses(): void {
    this.savePersonnelStatuses([...CANONICAL_PERSONNEL_STATUSES]);
  }

  // =========================================================================
  // 5. STATUS KEPEGAWAIAN (MASTER EMPLOYMENT STATUS)
  // =========================================================================
  getEmploymentStatuses(): MasterEmploymentStatusItem[] {
    if (typeof window === 'undefined') return [...CANONICAL_EMPLOYMENT_STATUSES];
    try {
      const raw = localStorage.getItem(STORAGE_EMPLOYMENT_STATUS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      localStorage.setItem(STORAGE_EMPLOYMENT_STATUS_KEY, JSON.stringify(CANONICAL_EMPLOYMENT_STATUSES));
    } catch {
      // Fallback
    }
    return [...CANONICAL_EMPLOYMENT_STATUSES];
  }

  saveEmploymentStatuses(list: MasterEmploymentStatusItem[]): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_EMPLOYMENT_STATUS_KEY, JSON.stringify(list));
    this.dispatchChange();
    if (!isRemoteSyncApplying()) {
      cloudSyncService
        .setCloudConfig('master_employment_statuses', list, 'Master Status Kepegawaian')
        .catch(() => {});
    }
  }

  addEmploymentStatus(payload: {
    code: string;
    labelId: string;
    labelAr?: string;
    description?: string;
  }): MasterEmploymentStatusItem {
    const list = this.getEmploymentStatuses();
    const cleanCode = payload.code.trim().toLowerCase();
    const cleanLabel = payload.labelId.trim();
    if (!cleanLabel) throw new Error('Label status kepegawaian tidak boleh kosong');

    const newItem: MasterEmploymentStatusItem = {
      id: `emp-stat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      code: cleanCode || `custom_${Date.now()}`,
      labelId: cleanLabel,
      labelAr: payload.labelAr?.trim() || cleanLabel,
      description: payload.description?.trim() || '',
      active: true,
      isStandard: false,
    };

    list.push(newItem);
    this.saveEmploymentStatuses(list);
    return newItem;
  }

  updateEmploymentStatus(
    id: string,
    updates: Partial<Omit<MasterEmploymentStatusItem, 'id'>>
  ): boolean {
    const list = this.getEmploymentStatuses();
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return false;

    list[idx] = {
      ...list[idx],
      ...updates,
      labelId: updates.labelId ? updates.labelId.trim() : list[idx].labelId,
    };
    this.saveEmploymentStatuses(list);
    return true;
  }

  deleteEmploymentStatus(id: string): boolean {
    const list = this.getEmploymentStatuses();
    const filtered = list.filter((p) => p.id !== id);
    if (filtered.length === list.length) return false;
    this.saveEmploymentStatuses(filtered);
    return true;
  }

  resetEmploymentStatuses(): void {
    this.saveEmploymentStatuses([...CANONICAL_EMPLOYMENT_STATUSES]);
  }

  // =========================================================================
  // HELPER FORMATTERS & LOOKUP UTILITIES FOR ALL 5 COLUMNS ACROSS THE SYSTEM
  // =========================================================================
  getEmploymentStatusLabel(code: string | undefined | null, locale: 'id' | 'ar' = 'id'): string {
    if (!code) return locale === 'ar' ? 'غير محدد' : '-';
    const cleanCode = String(code).trim().toLowerCase();
    const list = this.getEmploymentStatuses();
    const match = list.find((item) => item.code.toLowerCase() === cleanCode);
    if (match) {
      return locale === 'ar' ? (match.labelAr || match.labelId) : match.labelId;
    }
    // Standard canonical fallbacks
    const fallbackMapId: Record<string, string> = {
      permanent: 'Pegawai Tetap (PNS / Tetap Yayasan)',
      contract: 'Pegawai Kontrak (PKWT)',
      probation: 'Masa Percobaan (Probasi)',
      honorary: 'Guru Honorer / Pengajar Lepas',
      intern: 'Magang / Asisten Khidmat',
      resigned: 'Telah Resign / Berhenti',
      terminated: 'Diberhentikan (PHK)',
    };
    const fallbackMapAr: Record<string, string> = {
      permanent: 'موظف دائم',
      contract: 'موظف بعقد محدد',
      probation: 'فترة التجربة',
      honorary: 'معلم بنظام المكافأة',
      intern: 'متدرب / خدمة',
      resigned: 'استقال',
      terminated: 'تم إنهاء الخدمة',
    };
    if (locale === 'ar' && fallbackMapAr[cleanCode]) return fallbackMapAr[cleanCode];
    if (fallbackMapId[cleanCode]) return fallbackMapId[cleanCode];
    return String(code);
  }

  getPersonnelStatusLabel(codeOrName: string | undefined | null): string {
    if (!codeOrName) return '-';
    const clean = String(codeOrName).trim().toLowerCase();
    const list = this.getPersonnelStatuses();
    const match = list.find(
      (item) => item.code.toLowerCase() === clean || item.name.toLowerCase() === clean
    );
    return match ? match.name : String(codeOrName);
  }

  getPositionName(idOrNameOrCode: string | undefined | null): string {
    if (!idOrNameOrCode) return '-';
    const clean = String(idOrNameOrCode).trim().toLowerCase();
    const list = this.getPositions();
    const match = list.find(
      (p) =>
        p.id === idOrNameOrCode ||
        p.code.toLowerCase() === clean ||
        p.name.toLowerCase() === clean
    );
    return match ? match.name : String(idOrNameOrCode);
  }

  getDivisionName(idOrName: string | undefined | null, branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): string {
    if (!idOrName) return '-';
    const clean = String(idOrName).trim().toLowerCase();
    const list = this.getDivisions(branchKey);
    const match = list.find((d) => d.id === idOrName || d.name.toLowerCase() === clean);
    return match ? match.name : String(idOrName);
  }

  getUnitName(idOrName: string | undefined | null, branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): string {
    if (!idOrName) return '-';
    const clean = String(idOrName).trim().toLowerCase();
    const list = this.getUnits(branchKey);
    const match = list.find(
      (u) => u.id === idOrName || u.name.toLowerCase() === clean || u.code.toLowerCase() === clean
    );
    return match ? match.name : String(idOrName);
  }

  getPositionOptions(): { value: string; label: string; category?: string }[] {
    return this.getPositions()
      .filter((p) => p.active !== false)
      .map((p) => ({
        value: p.name,
        label: p.name,
        category: p.category,
      }));
  }

  getPositionCategories(): string[] {
    const list = this.getPositions().filter((p) => p.active !== false);
    const categories = new Set<string>();
    list.forEach((p) => {
      if (p.category) categories.add(p.category);
    });
    return Array.from(categories);
  }

  getPersonnelStatusOptions(): { value: string; label: string }[] {
    return this.getPersonnelStatuses()
      .filter((p) => p.active !== false)
      .map((p) => ({
        value: p.name,
        label: p.name,
      }));
  }

  getEmploymentStatusOptions(locale: 'id' | 'ar' = 'id'): { value: string; label: string }[] {
    return this.getEmploymentStatuses()
      .filter((p) => p.active !== false)
      .map((p) => ({
        value: String(p.code),
        label: locale === 'ar' ? (p.labelAr || p.labelId) : p.labelId,
      }));
  }

  getDivisionOptions(branchKey?: 'ikhwan' | 'akhwat'): { value: string; label: string; branchKey: string }[] {
    const branches: ('ikhwan' | 'akhwat')[] = branchKey ? [branchKey] : ['ikhwan', 'akhwat'];
    const options: { value: string; label: string; branchKey: string }[] = [];
    const seen = new Set<string>();

    branches.forEach((b) => {
      const divs = this.getDivisions(b);
      divs.forEach((d) => {
        const key = `${b}:${d.name}`;
        if (!seen.has(key)) {
          seen.add(key);
          options.push({
            value: d.id,
            label: branchKey ? d.name : `${d.name} (${b === 'ikhwan' ? 'Ikhwan' : 'Akhwat'})`,
            branchKey: b,
          });
        }
      });
    });

    return options;
  }

  getUnitOptions(
    branchKey?: 'ikhwan' | 'akhwat',
    divisionFilter?: string
  ): { value: string; label: string; divisionId: string; divisionName: string }[] {
    const branches: ('ikhwan' | 'akhwat')[] = branchKey ? [branchKey] : ['ikhwan', 'akhwat'];
    const options: { value: string; label: string; divisionId: string; divisionName: string }[] = [];
    const seen = new Set<string>();

    branches.forEach((b) => {
      const divs = this.getDivisions(b);
      divs.forEach((d) => {
        if (divisionFilter && d.id !== divisionFilter && d.name !== divisionFilter) return;
        d.units.forEach((u) => {
          const key = `${b}:${u.name}`;
          if (!seen.has(key)) {
            seen.add(key);
            options.push({
              value: u.id,
              label: branchKey ? u.name : `${u.name} (${b === 'ikhwan' ? 'Ikhwan' : 'Akhwat'})`,
              divisionId: d.id,
              divisionName: d.name,
            });
          }
        });
      });
    });

    return options;
  }

  /**
   * Canonical branch resolver shared across Admin & Employee portals so
   * institution UUID, slug, name, or branch_type always resolves consistently.
   */
  resolveBranchKey(
    institutionOrBranch?:
      | string
      | { id?: string; branch_type?: string; slug?: string; name?: string }
      | null
  ): 'ikhwan' | 'akhwat' {
    if (!institutionOrBranch) return 'ikhwan';
    if (typeof institutionOrBranch === 'string') {
      const lower = institutionOrBranch.toLowerCase();
      return lower.includes('akhwat') || lower.includes('2222') ? 'akhwat' : 'ikhwan';
    }
    if (institutionOrBranch.branch_type === 'akhwat') return 'akhwat';
    if (institutionOrBranch.branch_type === 'ikhwan') return 'ikhwan';
    const joined = `${institutionOrBranch.id || ''} ${institutionOrBranch.slug || ''} ${
      institutionOrBranch.name || ''
    }`.toLowerCase();
    return joined.includes('akhwat') || joined.includes('2222') ? 'akhwat' : 'ikhwan';
  }

  resolveDivisionNode(
    divisions: OrgDivisionNode[],
    value?: string | null
  ): OrgDivisionNode | undefined {
    const query = (value || '').trim();
    if (!query) return undefined;
    const lower = query.toLowerCase();
    return (
      divisions.find((d) => d.id === query) ||
      divisions.find((d) => d.name.trim().toLowerCase() === lower) ||
      divisions.find(
        (d) =>
          d.name.trim().toLowerCase().includes(lower) ||
          lower.includes(d.name.trim().toLowerCase())
      )
    );
  }

  resolveUnitNode(
    divisions: OrgDivisionNode[],
    unitValue?: string | null,
    divisionFilter?: OrgDivisionNode
  ): { division: OrgDivisionNode; unit: OrgUnitNode } | undefined {
    const query = (unitValue || '').trim();
    if (!query) return undefined;
    const lower = query.toLowerCase();
    const searchDivs = divisionFilter ? [divisionFilter] : divisions;

    const findExact = (divs: OrgDivisionNode[]) => {
      for (const d of divs) {
        const match = d.units?.find(
          (u) =>
            u.id === query ||
            (u.code && u.code.trim().toLowerCase() === lower) ||
            u.name.trim().toLowerCase() === lower
        );
        if (match) return { division: d, unit: match };
      }
      return undefined;
    };

    const findFuzzy = (divs: OrgDivisionNode[]) => {
      for (const d of divs) {
        const match = d.units?.find(
          (u) =>
            u.name.trim().toLowerCase().includes(lower) ||
            lower.includes(u.name.trim().toLowerCase())
        );
        if (match) return { division: d, unit: match };
      }
      return undefined;
    };

    return (
      findExact(searchDivs) ||
      (divisionFilter ? findExact(divisions) : undefined) ||
      findFuzzy(searchDivs) ||
      (divisionFilter ? findFuzzy(divisions) : undefined)
    );
  }

  resolvePositionItem(
    positions: MasterPositionItem[],
    value?: string | null
  ): MasterPositionItem | undefined {
    const query = (value || '').trim();
    if (!query) return undefined;
    const lower = query.toLowerCase();
    return (
      positions.find((p) => p.id === query) ||
      positions.find((p) => p.name.trim().toLowerCase() === lower) ||
      positions.find((p) => p.code.trim().toLowerCase() === lower)
    );
  }

  resolvePersonnelStatusCode(
    statuses: MasterPersonnelStatusItem[],
    value?: string | null
  ): string {
    const query = (value || '').trim();
    if (!query) return '';
    const lower = query.toLowerCase();
    const match = statuses.find(
      (s) => s.code.trim().toLowerCase() === lower || s.name.trim().toLowerCase() === lower
    );
    return match ? match.code : query;
  }

  resolveEmploymentStatusCode(
    statuses: MasterEmploymentStatusItem[],
    value?: string | null
  ): string {
    const query = (value || '').trim();
    if (!query) return '';
    const lower = query.toLowerCase();
    const match = statuses.find(
      (s) =>
        s.code.trim().toLowerCase() === lower ||
        s.labelId.trim().toLowerCase() === lower ||
        s.labelAr.trim().toLowerCase() === lower
    );
    return match ? String(match.code) : query;
  }

  subscribe(listener: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = () => listener();
    window.addEventListener(STAFF_CONFIG_UPDATED_EVENT, handler);
    window.addEventListener('tibyan:org-divisions-updated', handler);
    window.addEventListener('tibyan:cloud-sync', handler);
    window.addEventListener('tibyan:cloud-config-updated', handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(STAFF_CONFIG_UPDATED_EVENT, handler);
      window.removeEventListener('tibyan:org-divisions-updated', handler);
      window.removeEventListener('tibyan:cloud-sync', handler);
      window.removeEventListener('tibyan:cloud-config-updated', handler);
      window.removeEventListener('storage', handler);
    };
  }

  // =========================================================================
  // RESET ALL 5 TO FACTORY DEFAULTS
  // =========================================================================
  resetAll(branchKey: 'ikhwan' | 'akhwat' = 'ikhwan'): void {
    organizationService.resetToDefaults(branchKey);
    this.resetPositions();
    this.resetPersonnelStatuses();
    this.resetEmploymentStatuses();
  }
}

export const staffMasterConfigService = new StaffMasterConfigService();
