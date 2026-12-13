// src/services/kpiService.ts
// Service layer untuk pengelolaan Key Performance Indicators (KPI) Pegawai Yayasan Ponpes At Tibyan
// Mendukung isolasi privasi per pegawai, integrasi Supabase, dan cloud sync

import {
  supabase,
  isSupabaseConfigured,
  hasAuthenticatedSupabaseSession,
} from '../lib/supabase';
import { isValidUuid, resolveLiveEmployeeUuid, isTestEnv } from '../utils/uuid';
import { isDevProxyCircuitOpen } from '../utils/devLocalNetworkGuard';
import { cloudSyncService } from './cloudSyncService';
import type {
  EmployeeKpiRecord,
  CreateKpiPayload,
  KpiFilterOptions,
  KpiStats,
  KpiIndicatorItem,
  KpiGrade,
} from '../types/kpi';

export const KPI_STORAGE_KEY = 'tibyan_employee_kpi_records_v1';
const LEGACY_MOCK_KPI_IDS = new Set(['kpi-001', 'kpi-002', 'kpi-003']);

const useLiveKpiMode = (): boolean =>
  !import.meta.env.DEV || (isSupabaseConfigured() && !isTestEnv());

/**
 * Menghitung capaian skor per indikator dan total skor tertimbang
 */
export function calculateKpiScore(indicators: KpiIndicatorItem[]): {
  totalScore: number;
  grade: KpiGrade;
  indicatorsWithScores: KpiIndicatorItem[];
} {
  if (!indicators || indicators.length === 0) {
    return { totalScore: 0, grade: 'E', indicatorsWithScores: [] };
  }

  let weightedScoreSum = 0;
  const updatedIndicators = indicators.map((ind) => {
    const target = ind.target_value > 0 ? ind.target_value : 1;
    const ratio = Math.min(1.2, Math.max(0, ind.actual_value / target));
    const score = Math.round(ratio * 100);
    const weightFraction = (ind.weight || 0) / 100;
    weightedScoreSum += score * weightFraction;

    return {
      ...ind,
      score,
    };
  });

  const totalScore = Math.min(100, Math.max(0, Math.round(weightedScoreSum * 10) / 10));

  let grade: KpiGrade = 'E';
  if (totalScore >= 90) grade = 'A';
  else if (totalScore >= 80) grade = 'B';
  else if (totalScore >= 70) grade = 'C';
  else if (totalScore >= 60) grade = 'D';

  return {
    totalScore,
    grade,
    indicatorsWithScores: updatedIndicators,
  };
}

export const INITIAL_KPI_RECORDS: EmployeeKpiRecord[] = import.meta.env.DEV ? [
  {
    id: 'kpi-001',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_id: 'emp-ikh-002',
    employee_name: 'Ustadz Zulkifli Harahap, Lc.',
    employee_code: 'TYB-IKH-240002',
    division_name: 'Bidang Kepengasuhan & Asrama',
    unit_name: 'Unit Musyrif Asrama Putra',
    position_name: 'Musyrif Asrama Putra',
    period_name: 'Semester Ganjil 2026/2027',
    period_start: '2026-07-01',
    period_end: '2026-12-31',
    indicators_json: [
      {
        id: 'ind-01',
        title: 'Tingkat Kehadiran Shalat Subuh Berjamaah Bersama Santri',
        category: 'kepengasuhan_adab',
        target_value: 100,
        unit: '%',
        weight: 30,
        actual_value: 96,
        score: 96,
        notes: 'Hanya izin 2 kali karena sakit',
      },
      {
        id: 'ind-02',
        title: 'Mutabaah Tahsin & Adab Santri Binaan',
        category: 'pengajaran_tahfidz',
        target_value: 20,
        unit: 'Santri',
        weight: 25,
        actual_value: 20,
        score: 100,
        notes: 'Seluruh 20 santri binaan tuntas evaluasi adab',
      },
      {
        id: 'ind-03',
        title: 'Kedisiplinan Presensi Mesin Solution P208',
        category: 'kedisiplinan_presensi',
        target_value: 95,
        unit: '%',
        weight: 25,
        actual_value: 92,
        score: 97,
        notes: 'Tepat waktu dan minim dispensasi',
      },
      {
        id: 'ind-04',
        title: 'Laporan Perkembangan Santri ke Wali Santri',
        category: 'administrasi_layanan',
        target_value: 100,
        unit: '%',
        weight: 20,
        actual_value: 90,
        score: 90,
        notes: 'Laporan bulanan terdistribusi baik',
      },
    ],
    total_score: 95.8,
    grade: 'A',
    status: 'evaluated',
    evaluator_name: 'Ustadz Mudir Kampus Ikhwan',
    summary_notes: 'Keteladanan kepengasuhan sangat baik, santri sangat nyaman dan tertib.',
    created_at: '2026-07-05T08:00:00Z',
    updated_at: '2026-10-30T10:00:00Z',
  },
  {
    id: 'kpi-002',
    institution_id: '11111111-1111-1111-1111-111111111111',
    employee_id: 'emp-ikh-003',
    employee_name: 'Ahmad Fauzan Syafiq',
    employee_code: 'TYB-IKH-240003',
    division_name: 'Bidang Sarana Prasarana & Logistik',
    unit_name: 'Unit Pemeliharaan Sarana',
    position_name: 'Staf Teknisi Sarpras',
    period_name: 'Semester Ganjil 2026/2027',
    period_start: '2026-07-01',
    period_end: '2026-12-31',
    indicators_json: [
      {
        id: 'ind-05',
        title: 'Kecepatan Penanganan Gangguan Fasilitas Pesantren (< 24 Jam)',
        category: 'administrasi_layanan',
        target_value: 90,
        unit: '%',
        weight: 35,
        actual_value: 85,
        score: 94,
        notes: 'Respon cepat terhadap laporan asrama',
      },
      {
        id: 'ind-06',
        title: 'Pemeriksaan Berkala Kelistrikan & Air Gedung Asrama',
        category: 'kontribusi_pondok',
        target_value: 24,
        unit: 'Sesi',
        weight: 35,
        actual_value: 20,
        score: 83,
        notes: 'Sempat terlambat di akhir September, namun sudah diperbaiki',
      },
      {
        id: 'ind-07',
        title: 'Kedisiplinan Kehadiran Solution P208',
        category: 'kedisiplinan_presensi',
        target_value: 95,
        unit: '%',
        weight: 30,
        actual_value: 88,
        score: 93,
        notes: 'Kehadiran terpantau baik',
      },
    ],
    total_score: 89.9,
    grade: 'B',
    status: 'evaluated',
    evaluator_name: 'Kepala Divisi Sarpras',
    summary_notes: 'Secara umum kerja pemeliharaan baik, pertahankan jadwal inspeksi preventif.',
    created_at: '2026-07-05T08:00:00Z',
    updated_at: '2026-10-31T11:00:00Z',
  },
  {
    id: 'kpi-003',
    institution_id: '22222222-2222-2222-2222-222222222222',
    employee_id: 'emp-akh-002',
    employee_name: 'Ustadzah Nurul Hidayah, S.Pd.',
    employee_code: 'TYB-AKH-240002',
    division_name: 'Bidang Kurikulum & Akademik',
    unit_name: 'Unit Madrasah Aliyah Akhwat',
    position_name: 'Guru Bahasa Arab & Dirasah',
    period_name: 'Semester Ganjil 2026/2027',
    period_start: '2026-07-01',
    period_end: '2026-12-31',
    indicators_json: [
      {
        id: 'ind-08',
        title: 'Ketuntasan Silabus & RPP Pembelajaran Diniyah',
        category: 'pengajaran_tahfidz',
        target_value: 100,
        unit: '%',
        weight: 40,
        actual_value: 95,
        score: 95,
        notes: 'Penyampaian materi terstruktur',
      },
      {
        id: 'ind-09',
        title: 'Ketepatan Waktu Penyerahan Nilai Ujian Sumatif',
        category: 'administrasi_layanan',
        target_value: 100,
        unit: '%',
        weight: 30,
        actual_value: 85,
        score: 85,
        notes: 'Perlu peningkatan kecepatan upload nilai rapor',
      },
      {
        id: 'ind-10',
        title: 'Presensi Mengajar di Kelas Tepat Waktu',
        category: 'kedisiplinan_presensi',
        target_value: 95,
        unit: '%',
        weight: 30,
        actual_value: 94,
        score: 99,
        notes: 'Sangat disiplin masuk jam pertama',
      },
    ],
    total_score: 93.2,
    grade: 'A',
    status: 'evaluated',
    evaluator_name: 'Kepala Sekolah MA Akhwat',
    summary_notes: 'Kualitas pengajaran dirasah sangat inspiratif dan disukai santriwati.',
    created_at: '2026-07-05T08:00:00Z',
    updated_at: '2026-11-01T09:00:00Z',
  },
] : [];

class KpiService {
  private getStoredRecords(): EmployeeKpiRecord[] {
    const liveMode = useLiveKpiMode();
    try {
      const raw = localStorage.getItem(KPI_STORAGE_KEY);
      if (!raw) {
        if (liveMode || !import.meta.env.DEV) {
          return [];
        }
        localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify(INITIAL_KPI_RECORDS));
        return INITIAL_KPI_RECORDS;
      }
      const parsed = JSON.parse(raw) as EmployeeKpiRecord[];
      if (liveMode && Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (r) => r && r.id && !LEGACY_MOCK_KPI_IDS.has(String(r.id).toLowerCase())
        );
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      }
      return parsed;
    } catch {
      return liveMode || !import.meta.env.DEV ? [] : INITIAL_KPI_RECORDS;
    }
  }

  private saveStoredRecords(
    records: EmployeeKpiRecord[],
    options?: { skipCloudSync?: boolean }
  ): void {
    try {
      const serialized = JSON.stringify(records);
      const prev = localStorage.getItem(KPI_STORAGE_KEY);
      if (prev !== serialized) {
        localStorage.setItem(KPI_STORAGE_KEY, serialized);
        window.dispatchEvent(new CustomEvent('tibyan:kpi-updated', { detail: records }));
      }
      if (!options?.skipCloudSync && !isSupabaseConfigured()) {
        cloudSyncService
          .setCloudConfig('employee_kpi_records', records, 'Sinkronisasi Master KPI Pegawai')
          .catch(() => {});
      }
    } catch {
      // ignore local storage errors
    }
  }

  /**
   * Mengambil daftar seluruh KPI Pegawai (Dengan filter cabang, periode, status, dan search)
   * Digunakan oleh Admin HR, Super Admin, dan Pimpinan
   */
  async getKpiRecords(filters?: KpiFilterOptions): Promise<EmployeeKpiRecord[]> {
    let records = this.getStoredRecords();

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        let query = supabase.from('employee_kpi_records').select('*').order('created_at', { ascending: false });

        if (
          filters?.institutionId &&
          filters.institutionId !== 'all' &&
          isValidUuid(filters.institutionId)
        ) {
          query = query.eq('institution_id', filters.institutionId);
        }
        if (filters?.employeeId) {
          const targetUuid = await resolveLiveEmployeeUuid(filters.employeeId);
          if (targetUuid && isValidUuid(targetUuid)) {
            query = query.eq('employee_id', targetUuid);
          }
        }
        if (filters?.grade && filters.grade !== 'all') {
          query = query.eq('grade', filters.grade);
        }
        if (filters?.status && filters.status !== 'all') {
          query = query.eq('status', filters.status);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const isUnfiltered =
            (!filters?.institutionId || filters.institutionId === 'all') &&
            !filters?.employeeId &&
            (!filters?.grade || filters.grade === 'all') &&
            (!filters?.status || filters.status === 'all');
          if (data.length > 0 || isUnfiltered) {
            records = data as EmployeeKpiRecord[];
            if (isUnfiltered) {
              this.saveStoredRecords(records, { skipCloudSync: true });
            }
          }
        }
      } catch {
        // Fallback to local
      }
    }

    if (!filters) return records;

    return records.filter((r) => {
      if (filters.institutionId && filters.institutionId !== 'all' && r.institution_id !== filters.institutionId) {
        return false;
      }
      if (filters.employeeId && r.employee_id !== filters.employeeId) {
        return false;
      }
      if (filters.grade && filters.grade !== 'all' && r.grade !== filters.grade) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && r.status !== filters.status) {
        return false;
      }
      if (filters.periodName && filters.periodName !== 'all' && r.period_name !== filters.periodName) {
        return false;
      }
      if (filters.search) {
        const query = filters.search.toLowerCase();
        const matchName = r.employee_name.toLowerCase().includes(query);
        const matchCode = r.employee_code.toLowerCase().includes(query);
        const matchPeriod = r.period_name.toLowerCase().includes(query);
        const matchPosition = (r.position_name || '').toLowerCase().includes(query);
        if (!matchName && !matchCode && !matchPeriod && !matchPosition) return false;
      }
      return true;
    });
  }

  /**
   * STRICT PRIVACY GUARD:
   * Mengambil data KPI HANYA untuk pegawai yang sedang login.
   * Pegawai mutlak tidak bisa melihat KPI pegawai lain.
   */
  async getMyKpiRecords(identity: {
    employeeId?: string | null;
    employeeCode?: string | null;
    fullName?: string | null;
    email?: string | null;
  }): Promise<EmployeeKpiRecord[]> {
    const allRecords = await this.getKpiRecords();
    const idLower = (identity.employeeId || '').toLowerCase().trim();
    const codeLower = (identity.employeeCode || '').toLowerCase().trim();
    const nameLower = (identity.fullName || '').toLowerCase().trim();

    return allRecords.filter((r) => {
      if (idLower && r.employee_id.toLowerCase() === idLower) return true;
      if (codeLower && r.employee_code.toLowerCase() === codeLower) return true;
      if (nameLower && r.employee_name.toLowerCase() === nameLower) return true;
      return false;
    });
  }

  /**
   * Membuat catatan target & evaluasi KPI pegawai baru
   */
  async createKpiRecord(payload: CreateKpiPayload): Promise<EmployeeKpiRecord> {
    const calc = calculateKpiScore(payload.indicators_json);

    const newRecord: EmployeeKpiRecord = {
      id: `kpi-${Date.now()}`,
      institution_id: payload.institution_id,
      employee_id: payload.employee_id,
      employee_name: payload.employee_name,
      employee_code: payload.employee_code,
      division_name: payload.division_name,
      unit_name: payload.unit_name,
      position_name: payload.position_name,
      period_name: payload.period_name,
      period_start: payload.period_start,
      period_end: payload.period_end,
      indicators_json: calc.indicatorsWithScores,
      total_score: calc.totalScore,
      grade: calc.grade,
      status: payload.status || 'active',
      evaluator_name: payload.evaluator_name,
      summary_notes: payload.summary_notes,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const current = this.getStoredRecords();
    const updated = [newRecord, ...current];
    this.saveStoredRecords(updated);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('employee_kpi_records').insert([newRecord]);
      } catch {
        // local already preserved
      }
    }

    return newRecord;
  }

  /**
   * Mengupdate catatan target & evaluasi KPI pegawai
   */
  async updateKpiRecord(id: string, payload: Partial<CreateKpiPayload>): Promise<EmployeeKpiRecord> {
    const current = this.getStoredRecords();
    const index = current.findIndex((r) => r.id === id);
    if (index === -1) throw new Error('Data KPI tidak ditemukan');

    const existing = current[index];
    const indicators = payload.indicators_json || existing.indicators_json;
    const calc = calculateKpiScore(indicators);

    const updatedRecord: EmployeeKpiRecord = {
      ...existing,
      ...payload,
      indicators_json: calc.indicatorsWithScores,
      total_score: calc.totalScore,
      grade: calc.grade,
      updated_at: new Date().toISOString(),
    };

    current[index] = updatedRecord;
    this.saveStoredRecords(current);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('employee_kpi_records').update(updatedRecord).eq('id', id);
      } catch {
        // local already preserved
      }
    }

    return updatedRecord;
  }

  /**
   * Menghapus catatan KPI pegawai
   */
  async deleteKpiRecord(id: string): Promise<void> {
    const current = this.getStoredRecords();
    const filtered = current.filter((r) => r.id !== id);
    this.saveStoredRecords(filtered);

    if (
      isSupabaseConfigured() &&
      !isDevProxyCircuitOpen() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      (await hasAuthenticatedSupabaseSession())
    ) {
      try {
        await supabase.from('employee_kpi_records').delete().eq('id', id);
      } catch {
        // local already preserved
      }
    }
  }

  /**
   * Menghitung statistik ringkasan KPI untuk dashboard / widget
   */
  getKpiStats(records: EmployeeKpiRecord[]): KpiStats {
    const totalRecords = records.length;
    if (totalRecords === 0) {
      return {
        totalRecords: 0,
        averageScore: 0,
        gradeA: 0,
        gradeB: 0,
        gradeC: 0,
        gradeD: 0,
        gradeE: 0,
        activeCount: 0,
        finalizedCount: 0,
      };
    }

    let scoreSum = 0;
    let gradeA = 0;
    let gradeB = 0;
    let gradeC = 0;
    let gradeD = 0;
    let gradeE = 0;
    let activeCount = 0;
    let finalizedCount = 0;

    for (const r of records) {
      scoreSum += r.total_score || 0;
      if (r.grade === 'A') gradeA++;
      else if (r.grade === 'B') gradeB++;
      else if (r.grade === 'C') gradeC++;
      else if (r.grade === 'D') gradeD++;
      else gradeE++;

      if (r.status === 'active' || r.status === 'draft') activeCount++;
      else finalizedCount++;
    }

    return {
      totalRecords,
      averageScore: Math.round((scoreSum / totalRecords) * 10) / 10,
      gradeA,
      gradeB,
      gradeC,
      gradeD,
      gradeE,
      activeCount,
      finalizedCount,
    };
  }
}

export const kpiService = new KpiService();
