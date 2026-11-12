// src/types/sop.ts
// Domain Types untuk Modul Standar Operasional Prosedur (SOP) Kerja Yayasan Ponpes At Tibyan

export type SopCategory =
  | 'akademik_tahfidz'
  | 'kepengasuhan_asrama'
  | 'administrasi_tu'
  | 'keuangan_sarpras'
  | 'kedisiplinan_umum'
  | 'lainnya';

export type SopTargetScope = 'all' | 'division' | 'unit' | 'position' | 'employee';
export type SopStatus = 'active' | 'draft' | 'archived';

export interface SopStepItem {
  step_number: number;
  title: string;
  description: string;
  pic_role?: string; // e.g. "Musyrif Jaga", "Guru Pengampu", "Admin TU"
  is_mandatory: boolean;
}

export interface WorkSopRecord {
  id: string;
  institution_id: string;
  sop_code: string; // e.g. "SOP-TAH-001"
  title: string;
  category: SopCategory;
  target_scope: SopTargetScope;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  target_employee_id?: string | null;
  target_employee_name?: string | null;
  version: string; // e.g. "1.0", "2.1"
  effective_date: string; // YYYY-MM-DD
  summary: string;
  steps_json: SopStepItem[];
  document_url?: string;
  document_name?: string;
  status: SopStatus;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateSopPayload {
  institution_id: string;
  sop_code: string;
  title: string;
  category: SopCategory;
  target_scope: SopTargetScope;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  target_employee_id?: string | null;
  target_employee_name?: string | null;
  version: string;
  effective_date: string;
  summary: string;
  steps_json: SopStepItem[];
  document_url?: string;
  document_name?: string;
  status?: SopStatus;
  created_by_name?: string;
}

export interface SopFilterOptions {
  institutionId?: string;
  category?: string;
  targetScope?: string;
  divisionName?: string;
  positionName?: string;
  employeeId?: string;
  status?: string;
  search?: string;
}

export interface SopStats {
  totalSop: number;
  activeCount: number;
  akademikCount: number;
  asramaCount: number;
  tuCount: number;
  sarprasCount: number;
  kedisiplinanCount: number;
}

export const SOP_CATEGORIES: { value: SopCategory; labelId: string; labelAr: string }[] = [
  { value: 'akademik_tahfidz', labelId: 'Akademik & Halaqah Tahfidz', labelAr: 'الأكاديميا وحلقات التحفيظ' },
  { value: 'kepengasuhan_asrama', labelId: 'Kepengasuhan & Asrama', labelAr: 'التربية والسكن الداخلي' },
  { value: 'administrasi_tu', labelId: 'Tata Usaha & Pelayanan', labelAr: 'الشؤون الإدارية والخدمات' },
  { value: 'keuangan_sarpras', labelId: 'Logistik & Sarana Prasarana', labelAr: 'اللوجستيات والمرافق' },
  { value: 'kedisiplinan_umum', labelId: 'Kedisiplinan & Tata Tertib', labelAr: 'الانضباط واللوائح العامة' },
  { value: 'lainnya', labelId: 'Prosedur Lainnya', labelAr: 'إجراءات أخرى' },
];

export const SOP_TARGET_SCOPES: { value: SopTargetScope; labelId: string; labelAr: string }[] = [
  { value: 'all', labelId: 'Semua Pegawai & Santri', labelAr: 'كافة الموظفين' },
  { value: 'division', labelId: 'Divisi Kerja Tertentu', labelAr: 'قسم معين' },
  { value: 'unit', labelId: 'Unit Kerja Tertentu', labelAr: 'وحدة معينة' },
  { value: 'position', labelId: 'Jabatan / Profesi Khusus', labelAr: 'منصب وظيفي معين' },
  { value: 'employee', labelId: 'Pegawai Spesifik', labelAr: 'موظف محدد' },
];
