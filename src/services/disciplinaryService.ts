import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../lib/supabase';
import { isValidUuid, resolveLiveEmployeeUuid, isTestEnv } from '../utils/uuid';
import { isDevProxyCircuitOpen } from '../utils/devLocalNetworkGuard';
import { formatInstitutionDisplayName } from '../utils/institutionFormat';
import type {
  DisciplinaryRecord,
  CreateDisciplinaryPayload,
  DisciplinaryFilterOptions,
} from '../types/disciplinary';

const DISCIPLINARY_STORAGE_KEY = 'tibyan_disciplinary_records';
const LEGACY_MOCK_DISCIPLINARY_IDS = new Set(['disc-001', 'disc-002', 'disc-003', 'disc-004']);

const useLiveDisciplinaryMode = (): boolean =>
  !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());

export const INITIAL_DISCIPLINARY_RECORDS: DisciplinaryRecord[] = import.meta.env.DEV ? [
  {
    id: 'disc-001',
    employee_id: 'emp-ikh-002',
    employee_name: 'Ustadz Zulkifli Harahap, Lc.',
    employee_code: 'TYB-IKH-240002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_name: 'Bidang Kepengasuhan & Asrama',
    unit_name: 'Unit Musyrif Asrama Putra',
    violation_date: '2026-10-15',
    category: 'kedisiplinan_presensi',
    severity: 'teguran_lisan',
    title: 'Keterlambatan Piket Kajian Shubuh',
    description: 'Terlambat mendampingi santri pada jadwal halaqah shubuh sebanyak 2 kali tanpa pemberitahuan izin.',
    action_taken: 'Diberikan teguran lisan langsung dan pembinaan oleh Kepala Unit Asrama.',
    valid_from: '2026-10-15',
    valid_until: '2026-11-15',
    follow_up: 'Pegawai berkomitmen memperbaiki kedisiplinan dan telah hadir tepat waktu.',
    status: 'resolved',
    recorded_by: 'Admin HR Ikhwan',
    created_at: '2026-10-15T08:30:00Z',
    updated_at: '2026-10-20T10:00:00Z',
  },
  {
    id: 'disc-002',
    employee_id: 'emp-ikh-003',
    employee_name: 'Ahmad Fauzan Syafiq',
    employee_code: 'TYB-IKH-240003',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_name: 'Bidang Sarana Prasarana & Logistik',
    unit_name: 'Unit Pemeliharaan Sarana',
    violation_date: '2026-09-28',
    category: 'sop_tugas',
    severity: 'sp_1',
    title: 'Kelalaian Pemeriksaan Kelistrikan Gedung Asrama',
    description: 'Tidak menjalankan checklist inspeksi kelistrikan berkala yang mengakibatkan gangguan listrik di kamar santri.',
    action_taken: 'Diterbitkan Surat Peringatan I (SP 1) berlaku selama 6 bulan.',
    valid_from: '2026-09-28',
    valid_until: '2027-03-28',
    follow_up: 'Wajib menyerahkan laporan harian checklist sarpras ke koordinator divisi.',
    status: 'active',
    document_name: 'SP1-Sarpras-2026-09.pdf',
    recorded_by: 'Admin HR Ikhwan',
    created_at: '2026-09-28T09:15:00Z',
    updated_at: '2026-09-28T09:15:00Z',
  },
  {
    id: 'disc-003',
    employee_id: 'emp-akh-002',
    employee_name: 'Ustadzah Nurul Hidayah, S.Pd.',
    employee_code: 'TYB-AKH-240002',
    institution_id: '22222222-2222-2222-2222-222222222222',
    institution_name: 'Ponpes At Tibyan Akhwat',
    division_name: 'Bidang Kurikulum & Akademik',
    unit_name: 'Unit Madrasah Aliyah Akhwat',
    violation_date: '2026-10-02',
    category: 'administrasi',
    severity: 'teguran_tertulis',
    title: 'Keterlambatan Penyerahan Berkas Penilaian Sumatif',
    description: 'Melewati batas akhir pengunggahan nilai santriwati ke sistem rapor lebih dari 5 hari kerja.',
    action_taken: 'Diberikan surat teguran tertulis administrasi akademik.',
    valid_from: '2026-10-02',
    valid_until: '2026-12-02',
    follow_up: 'Pengunggahan nilai telah diselesaikan pada tanggal 4 Oktober 2026.',
    status: 'resolved',
    recorded_by: 'Admin HR Akhwat',
    created_at: '2026-10-02T11:00:00Z',
    updated_at: '2026-10-05T14:30:00Z',
  },
  {
    id: 'disc-004',
    employee_id: 'emp-ikh-004',
    employee_name: 'Dodi Supriatna',
    employee_code: 'TYB-IKH-240004',
    institution_id: '11111111-1111-1111-1111-111111111111',
    institution_name: 'Ponpes At Tibyan Ikhwan',
    division_name: 'Bidang Keamanan & Ketertiban',
    unit_name: 'Unit Pos Jaga Gerbang Utama',
    violation_date: '2026-08-10',
    category: 'kedisiplinan_presensi',
    severity: 'sp_2',
    title: 'Meninggalkan Pos Keamanan Tanpa Izin & Presensi Anomali',
    description: 'Meninggalkan pos penjagaan saat jam dinas malam dan memanipulasi log kehadiran.',
    action_taken: 'Penerbitan Surat Peringatan II (SP 2) setelah akumulasi SP 1 sebelumnya.',
    valid_from: '2026-08-10',
    valid_until: '2027-02-10',
    follow_up: 'Dipindahkan ke shift siang dan dalam pengawasan langsung Kepala Bagian Keamanan.',
    status: 'active',
    document_name: 'SP2-Keamanan-2026-08.pdf',
    recorded_by: 'Admin HR Ikhwan',
    created_at: '2026-08-10T15:00:00Z',
    updated_at: '2026-08-10T15:00:00Z',
  },
] : [];

function getStoredRecords(): DisciplinaryRecord[] {
  const liveMode = useLiveDisciplinaryMode();
  try {
    if (typeof localStorage === 'undefined') {
      return liveMode ? [] : INITIAL_DISCIPLINARY_RECORDS;
    }
    const raw = localStorage.getItem(DISCIPLINARY_STORAGE_KEY);
    if (!raw) {
      if (liveMode || !import.meta.env.DEV) {
        return [];
      }
      localStorage.setItem(DISCIPLINARY_STORAGE_KEY, JSON.stringify(INITIAL_DISCIPLINARY_RECORDS));
      return INITIAL_DISCIPLINARY_RECORDS;
    }
    const parsed = JSON.parse(raw) as DisciplinaryRecord[];
    if (liveMode && Array.isArray(parsed)) {
      const cleaned = parsed.filter(
        (r) => r && r.id && !LEGACY_MOCK_DISCIPLINARY_IDS.has(String(r.id).toLowerCase())
      );
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(DISCIPLINARY_STORAGE_KEY, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return parsed;
  } catch {
    return liveMode || !import.meta.env.DEV ? [] : INITIAL_DISCIPLINARY_RECORDS;
  }
}

function saveStoredRecords(records: DisciplinaryRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DISCIPLINARY_STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    console.error('Failed to save disciplinary records:', e);
  }
}

export const disciplinaryService = {
  /**
   * Mengambil daftar data pelanggaran dengan filter dinamis
   */
  async getDisciplinaryRecords(filter: DisciplinaryFilterOptions = {}): Promise<DisciplinaryRecord[]> {
    if (
      !isSupabaseConfigured() ||
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      isDevProxyCircuitOpen() ||
      !(await hasAuthenticatedSupabaseSession())
    ) {
      let records = getStoredRecords();

      if (filter.employeeId) {
        records = records.filter((r) => r.employee_id === filter.employeeId);
      }
      if (filter.institutionId && filter.institutionId !== 'all') {
        records = records.filter((r) => r.institution_id === filter.institutionId);
      }
      if (filter.category && filter.category !== 'all') {
        records = records.filter((r) => r.category === filter.category);
      }
      if (filter.severity && filter.severity !== 'all') {
        records = records.filter((r) => r.severity === filter.severity);
      }
      if (filter.status && filter.status !== 'all') {
        records = records.filter((r) => r.status === filter.status);
      }
      if (filter.search) {
        const q = filter.search.toLowerCase().trim();
        records = records.filter(
          (r) =>
            r.employee_name.toLowerCase().includes(q) ||
            r.employee_code.toLowerCase().includes(q) ||
            r.title.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q)
        );
      }

      return [...records].sort(
        (a, b) => new Date(b.violation_date).getTime() - new Date(a.violation_date).getTime()
      );
    }

    try {
      let query = supabase
        .from('disciplinary_records')
        .select(`
          *,
          employees:employee_id (
            id,
            full_name,
            employee_code
          ),
          institutions:institution_id (
            id,
            name
          )
        `)
        .order('violation_date', { ascending: false });

      if (filter.employeeId) {
        const targetUuid = await resolveLiveEmployeeUuid(filter.employeeId);
        if (targetUuid) {
          query = query.eq('employee_id', targetUuid);
        }
      }
      if (filter.institutionId && filter.institutionId !== 'all' && isValidUuid(filter.institutionId)) {
        query = query.eq('institution_id', filter.institutionId);
      }
      if (filter.category && filter.category !== 'all') {
        query = query.eq('category', filter.category);
      }
      if (filter.severity && filter.severity !== 'all') {
        query = query.eq('severity', filter.severity);
      }
      if (filter.status && filter.status !== 'all') {
        query = query.eq('status', filter.status);
      }

      const { data, error } = await query;
      if (error || !data) {
        return getStoredRecords();
      }

      type DisciplinaryRow = DisciplinaryRecord & {
        employees?: { full_name?: string; employee_code?: string } | null;
        institutions?: { name?: string } | null;
      };

      const mapped = (data as DisciplinaryRow[]).map((d) => ({
        ...d,
        employee_name: d.employees?.full_name || d.employee_name || 'Pegawai',
        employee_code: d.employees?.employee_code || d.employee_code || '-',
        institution_name:
          formatInstitutionDisplayName(d.institutions?.name || d.institution_name) || undefined,
      }));

      if (!filter.employeeId && !filter.category && !filter.severity && !filter.status && !filter.search) {
        saveStoredRecords(mapped);
      }

      return mapped;
    } catch {
      return getStoredRecords();
    }
  },

  /**
   * Mencatat data pelanggaran baru
   */
  async createDisciplinaryRecord(payload: CreateDisciplinaryPayload): Promise<DisciplinaryRecord> {
    const now = new Date().toISOString();
    const newRecord: DisciplinaryRecord = {
      id: `disc-${Date.now()}`,
      employee_id: payload.employee_id,
      employee_name: payload.employee_name || 'Pegawai',
      employee_code: payload.employee_code || '-',
      institution_id: payload.institution_id,
      institution_name: payload.institution_name,
      division_name: payload.division_name,
      unit_name: payload.unit_name,
      violation_date: payload.violation_date,
      category: payload.category,
      severity: payload.severity,
      title: payload.title.trim(),
      description: payload.description.trim(),
      action_taken: payload.action_taken?.trim() || undefined,
      valid_from: payload.valid_from || payload.violation_date,
      valid_until: payload.valid_until || null,
      follow_up: payload.follow_up?.trim() || null,
      status: payload.status || 'active',
      document_url: payload.document_url || null,
      document_name: payload.document_name || null,
      recorded_by: payload.recorded_by || 'Admin HR',
      created_at: now,
      updated_at: now,
    };

    if (!isSupabaseConfigured()) {
      const records = getStoredRecords();
      const updated = [newRecord, ...records];
      saveStoredRecords(updated);
      return newRecord;
    }

    try {
      const resolvedEmpUuid = await resolveLiveEmployeeUuid(payload.employee_id);
      const { data, error } = await supabase
        .from('disciplinary_records')
        .insert({
          employee_id: resolvedEmpUuid || payload.employee_id,
          institution_id: payload.institution_id,
          violation_date: payload.violation_date,
          category: payload.category,
          severity: payload.severity,
          title: payload.title.trim(),
          description: payload.description.trim(),
          action_taken: payload.action_taken?.trim() || null,
          valid_from: payload.valid_from,
          valid_until: payload.valid_until || null,
          follow_up: payload.follow_up?.trim() || null,
          status: payload.status || 'active',
          document_url: payload.document_url || null,
          document_name: payload.document_name || null,
        })
        .select()
        .single();

      if (error || !data) {
        const records = getStoredRecords();
        saveStoredRecords([newRecord, ...records]);
        return newRecord;
      }

      return {
        ...newRecord,
        id: data.id,
      };
    } catch {
      const records = getStoredRecords();
      saveStoredRecords([newRecord, ...records]);
      return newRecord;
    }
  },

  /**
   * Memperbarui data pelanggaran / status pembinaan
   */
  async updateDisciplinaryRecord(
    id: string,
    updates: Partial<DisciplinaryRecord>
  ): Promise<DisciplinaryRecord> {
    const records = getStoredRecords();
    const index = records.findIndex((r) => r.id === id);

    if (index === -1) {
      throw new Error(`Record pelanggaran dengan id ${id} tidak ditemukan.`);
    }

    const updatedRecord: DisciplinaryRecord = {
      ...records[index],
      ...updates,
      updated_at: new Date().toISOString(),
    };

    records[index] = updatedRecord;
    saveStoredRecords(records);

    if (isSupabaseConfigured()) {
      try {
        await supabase
          .from('disciplinary_records')
          .update({
            category: updates.category,
            severity: updates.severity,
            title: updates.title,
            description: updates.description,
            action_taken: updates.action_taken,
            valid_until: updates.valid_until,
            follow_up: updates.follow_up,
            status: updates.status,
            updated_at: updatedRecord.updated_at,
          })
          .eq('id', id);
      } catch (e) {
        console.warn('Supabase sync error on update, local fallback kept:', e);
      }
    }

    return updatedRecord;
  },

  /**
   * Menghapus catatan pelanggaran
   */
  async deleteDisciplinaryRecord(id: string): Promise<boolean> {
    const records = getStoredRecords();
    const filtered = records.filter((r) => r.id !== id);
    saveStoredRecords(filtered);

    if (isSupabaseConfigured()) {
      try {
        await supabase.from('disciplinary_records').delete().eq('id', id);
      } catch (e) {
        console.warn('Supabase delete error, local deletion preserved:', e);
      }
    }

    return true;
  },

  /**
   * Menghitung statistik ringkasan kartu KPI kedisiplinan
   */
  getDisciplinaryStats(records: DisciplinaryRecord[]) {
    const total = records.length;
    const activeWarnings = records.filter(
      (r) => r.status === 'active' && ['sp_1', 'sp_2', 'sp_3'].includes(r.severity)
    ).length;
    const verbalWarnings = records.filter(
      (r) => ['teguran_lisan', 'teguran_tertulis'].includes(r.severity)
    ).length;
    const resolved = records.filter((r) => r.status === 'resolved').length;

    return {
      total,
      activeWarnings,
      verbalWarnings,
      resolved,
    };
  },
};
