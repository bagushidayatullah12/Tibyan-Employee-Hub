export type DisciplinaryCategory =
  | 'kedisiplinan_presensi'
  | 'kode_etik_tata_tertib'
  | 'sop_tugas'
  | 'administrasi'
  | 'pelanggaran_berat'
  | 'lainnya';

export type DisciplinarySeverity =
  | 'teguran_lisan'
  | 'teguran_tertulis'
  | 'sp_1'
  | 'sp_2'
  | 'sp_3'
  | 'skorsing'
  | 'phk';

export type DisciplinaryStatus = 'active' | 'resolved' | 'appealed' | 'cancelled';

export interface DisciplinaryRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  institution_id: string;
  institution_name?: string;
  division_name?: string;
  unit_name?: string;
  violation_date: string;
  category: DisciplinaryCategory;
  severity: DisciplinarySeverity;
  title: string;
  description: string;
  action_taken?: string;
  valid_from: string;
  valid_until?: string | null;
  follow_up?: string | null;
  status: DisciplinaryStatus;
  document_url?: string | null;
  document_name?: string | null;
  recorded_by?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateDisciplinaryPayload {
  employee_id: string;
  employee_name?: string;
  employee_code?: string;
  institution_id: string;
  institution_name?: string;
  division_name?: string;
  unit_name?: string;
  violation_date: string;
  category: DisciplinaryCategory;
  severity: DisciplinarySeverity;
  title: string;
  description: string;
  action_taken?: string;
  valid_from: string;
  valid_until?: string | null;
  follow_up?: string | null;
  status?: DisciplinaryStatus;
  document_url?: string | null;
  document_name?: string | null;
  recorded_by?: string;
}

export interface DisciplinaryFilterOptions {
  employeeId?: string;
  institutionId?: string;
  category?: string;
  severity?: string;
  status?: string;
  search?: string;
}

export const DISCIPLINARY_CATEGORIES: {
  value: DisciplinaryCategory;
  labelId: string;
  labelAr: string;
}[] = [
  { value: 'kedisiplinan_presensi', labelId: 'Kedisiplinan & Presensi', labelAr: 'الانضباط والحضور' },
  { value: 'kode_etik_tata_tertib', labelId: 'Kode Etik & Tata Tertib Pesantren', labelAr: 'ميثاق الشرف ولوائح المعهد' },
  { value: 'sop_tugas', labelId: 'Kelalaian SOP & Tugas Pokok', labelAr: 'إهمال إجراءات العمل والواجبات' },
  { value: 'administrasi', labelId: 'Administrasi & Laporan', labelAr: 'المخالفات الإدارية والتقارير' },
  { value: 'pelanggaran_berat', labelId: 'Pelanggaran Disiplin Berat', labelAr: 'مخالفة انضباطية جسيمة' },
  { value: 'lainnya', labelId: 'Pelanggaran Lainnya', labelAr: 'مخالفات أخرى' },
];

export const DISCIPLINARY_SEVERITIES: {
  value: DisciplinarySeverity;
  labelId: string;
  labelAr: string;
  badgeClass: string;
}[] = [
  {
    value: 'teguran_lisan',
    labelId: 'Teguran Lisan',
    labelAr: 'تنبيه شفهي',
    badgeClass: 'bg-transparent text-text-primary border border-border-subtle',
  },
  {
    value: 'teguran_tertulis',
    labelId: 'Teguran Tertulis',
    labelAr: 'إنذار كتابي',
    badgeClass: 'bg-transparent text-amber-700 dark:text-amber-400 border border-amber-500/30',
  },
  {
    value: 'sp_1',
    labelId: 'Surat Peringatan I (SP 1)',
    labelAr: 'خطاب الإنذار الأول (SP 1)',
    badgeClass: 'bg-transparent text-amber-800 dark:text-amber-300 border border-amber-500/40',
  },
  {
    value: 'sp_2',
    labelId: 'Surat Peringatan II (SP 2)',
    labelAr: 'خطاب الإنذار الثاني (SP 2)',
    badgeClass: 'bg-transparent text-orange-700 dark:text-orange-400 border border-orange-500/40',
  },
  {
    value: 'sp_3',
    labelId: 'Surat Peringatan III (SP 3)',
    labelAr: 'خطاب الإنذar الثالث (SP 3)',
    badgeClass: 'bg-transparent text-rose-700 dark:text-rose-400 border border-rose-500/40 font-semibold',
  },
  {
    value: 'skorsing',
    labelId: 'Skorsing / Penonaktifan Sementara',
    labelAr: 'إيقاف مؤقت عن العمل',
    badgeClass: 'bg-transparent text-rose-800 dark:text-rose-300 border border-rose-500/50 font-bold',
  },
  {
    value: 'phk',
    labelId: 'Pemberhentian / PHK',
    labelAr: 'إنهاء الخدمة / الفصل',
    badgeClass: 'bg-transparent text-rose-900 dark:text-rose-200 border border-rose-600/60 font-black',
  },
];
