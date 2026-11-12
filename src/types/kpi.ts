// src/types/kpi.ts
// Domain Types untuk Modul Key Performance Indicators (KPI) Pegawai Yayasan Ponpes At Tibyan

export type KpiCategory =
  | 'pengajaran_tahfidz'
  | 'kepengasuhan_adab'
  | 'kedisiplinan_presensi'
  | 'administrasi_layanan'
  | 'kontribusi_pondok';

export type KpiGrade = 'A' | 'B' | 'C' | 'D' | 'E';
export type KpiRecordStatus = 'draft' | 'active' | 'evaluated' | 'finalized';

export interface KpiIndicatorItem {
  id: string;
  title: string;
  category: KpiCategory;
  target_value: number; // e.g. 100 (%) or 30 (juz) or 95 (kehadiran)
  unit: string; // '%', 'Juz', 'Hari', 'Sesi', 'Berkas', dll.
  weight: number; // Bobot indikator dalam persen (total indikator harus 100%)
  actual_value: number; // Capaian aktual pegawai
  score: number; // Nilai tertimbang (0 - 100)
  notes?: string;
}

export interface EmployeeKpiRecord {
  id: string;
  institution_id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  period_name: string; // e.g. "Semester Ganjil 2026/2027"
  period_start: string; // YYYY-MM-DD
  period_end: string; // YYYY-MM-DD
  indicators_json: KpiIndicatorItem[];
  total_score: number; // 0 - 100
  grade: KpiGrade;
  status: KpiRecordStatus;
  evaluator_name?: string;
  summary_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateKpiPayload {
  institution_id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  period_name: string;
  period_start: string;
  period_end: string;
  indicators_json: KpiIndicatorItem[];
  total_score?: number;
  grade?: KpiGrade;
  status?: KpiRecordStatus;
  evaluator_name?: string;
  summary_notes?: string;
}

export interface KpiFilterOptions {
  institutionId?: string;
  employeeId?: string;
  periodName?: string;
  grade?: string;
  status?: string;
  search?: string;
}

export interface KpiStats {
  totalRecords: number;
  averageScore: number;
  gradeA: number;
  gradeB: number;
  gradeC: number;
  gradeD: number;
  gradeE: number;
  activeCount: number;
  finalizedCount: number;
}

export const KPI_CATEGORIES: { value: KpiCategory; labelId: string; labelAr: string }[] = [
  { value: 'pengajaran_tahfidz', labelId: 'Pengajaran & Tahfidz Al-Qur`an', labelAr: 'التعليم وتحفيظ القرآن' },
  { value: 'kepengasuhan_adab', labelId: 'Kepengasuhan & Adab Santri', labelAr: 'التربية والآداب' },
  { value: 'kedisiplinan_presensi', labelId: 'Kedisiplinan & Presensi Kerja', labelAr: 'الانضباط والحضور' },
  { value: 'administrasi_layanan', labelId: 'Administrasi & Kualitas Layanan', labelAr: 'الإدارة وجودة الخدمات' },
  { value: 'kontribusi_pondok', labelId: 'Kontribusi & Kegiatan Pondok', labelAr: 'المساهمة وأنشطة المعهد' },
];
