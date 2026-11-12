import type { Employee, EducationRecord } from '../../types/employee';

export type EmployeeFormTab = 'identitas' | 'kepegawaian' | 'kontak' | 'keluarga_bank' | 'pendidikan';

export interface CategoryCompletenessStat {
  title: string;
  tab: EmployeeFormTab;
  filled: number;
  total: number;
  pct: number;
  count: string;
}

export interface EmployeeCompletenessResult {
  filled: number;
  total: number;
  percentage: number;
  categories: CategoryCompletenessStat[];
}

/**
 * Pure helper function to check whether a database field has meaningful content.
 * Values like null, undefined, empty strings, and '-' are treated as unfilled.
 */
export function isFieldFilled(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed !== '' && trimmed !== '-' && trimmed !== 'null' && trimmed !== 'undefined';
  }
  if (typeof val === 'number') {
    return !Number.isNaN(val);
  }
  if (typeof val === 'boolean') {
    return true;
  }
  if (typeof val === 'object') {
    return Object.keys(val).length > 0;
  }
  return false;
}

/**
 * Canonical calculation of category completeness across the 5 employee tabs (39 database fields):
 * 1. Identitas Pokok: 12 fields
 * 2. Kepegawaian & SK: 10 fields
 * 3. Kontak & Domisili: 6 fields
 * 4. Keluarga & Bank: 6 fields
 * 5. Riwayat Pendidikan: 5 fields
 * Total: 39 fields
 */
export function calculateCategoryCompleteness(emp?: Partial<Employee> | null): CategoryCompletenessStat[] {
  if (!emp) {
    return [
      { title: '1. Identitas Pokok', tab: 'identitas', filled: 0, total: 12, pct: 0, count: '0 dari 12 field' },
      { title: '2. Kepegawaian & SK', tab: 'kepegawaian', filled: 0, total: 10, pct: 0, count: '0 dari 10 field' },
      { title: '3. Kontak & Domisili', tab: 'kontak', filled: 0, total: 6, pct: 0, count: '0 dari 6 field' },
      { title: '4. Keluarga & Bank', tab: 'keluarga_bank', filled: 0, total: 6, pct: 0, count: '0 dari 6 field' },
      { title: '5. Riwayat Pendidikan', tab: 'pendidikan', filled: 0, total: 5, pct: 0, count: '0 dari 5 field' },
    ];
  }

  const eduText = emp.education || emp.education_history || '';
  const highestEdu: EducationRecord | undefined =
    emp.education_records?.find((r) => r.is_highest) || emp.education_records?.[0];

  const detectedEduLevel =
    highestEdu?.level ||
    (eduText
      ? eduText.includes('S3')
        ? 'S3'
        : eduText.includes('S2')
        ? 'S2'
        : eduText.includes('D3')
        ? 'D3'
        : eduText.includes('D4')
        ? 'D4'
        : eduText.includes("Ma'had") || eduText.includes('Mahad')
        ? "Ma'had Aly"
        : eduText.includes('Pesantren') || eduText.includes('Pondok')
        ? 'Pondok Pesantren'
        : 'S1'
      : '');

  const identitasFields = [
    emp.title_prefix,
    emp.full_name,
    emp.title_suffix,
    emp.nik,
    emp.nip,
    emp.employee_code,
    emp.gender,
    emp.marital_status,
    emp.blood_type,
    emp.birth_place,
    emp.birth_date,
    emp.religion,
  ];

  const kepegawaianFields = [
    emp.primary_assignment?.division?.name,
    emp.primary_assignment?.unit?.name,
    emp.primary_assignment?.position?.name,
    emp.personnel_status,
    emp.employment_status,
    emp.device_user_id,
    emp.joined_date,
    emp.tenure_text,
    emp.sk_date,
    emp.sk_number,
  ];

  const kontakFields = [
    emp.phone,
    emp.email,
    emp.address,
    emp.emergency_contact?.name,
    emp.emergency_contact?.relationship,
    emp.emergency_contact?.phone,
  ];

  const keluargaBankFields = [
    emp.marital_status,
    emp.marital_status === 'single' ? 'Lajang' : emp.family_members?.spouse,
    emp.family_members?.children_count !== undefined ? String(emp.family_members.children_count) : '0',
    emp.bank_account?.bank_name,
    emp.bank_account?.account_number,
    emp.bank_account?.account_holder,
  ];

  const pendidikanFields = [
    detectedEduLevel,
    highestEdu?.institution_name,
    highestEdu?.major,
    highestEdu?.graduation_year,
    eduText,
  ];

  const buildStat = (title: string, tab: EmployeeFormTab, list: unknown[]): CategoryCompletenessStat => {
    const filled = list.filter(isFieldFilled).length;
    const total = list.length;
    const pct = total > 0 ? Math.round((filled / total) * 100) : 0;
    return {
      title,
      tab,
      filled,
      total,
      pct,
      count: `${filled} dari ${total} field`,
    };
  };

  return [
    buildStat('1. Identitas Pokok', 'identitas', identitasFields),
    buildStat('2. Kepegawaian & SK', 'kepegawaian', kepegawaianFields),
    buildStat('3. Kontak & Domisili', 'kontak', kontakFields),
    buildStat('4. Keluarga & Bank', 'keluarga_bank', keluargaBankFields),
    buildStat('5. Riwayat Pendidikan', 'pendidikan', pendidikanFields),
  ];
}

/**
 * Authoritative Single Source of Truth for Employee Profile Completeness score.
 * Evaluates all 39 database fields and returns exact count and mathematical percentage.
 */
export function calculateCompleteness(emp?: Partial<Employee> | null): EmployeeCompletenessResult {
  const categories = calculateCategoryCompleteness(emp);
  const filled = categories.reduce((acc, c) => acc + c.filled, 0);
  const total = categories.reduce((acc, c) => acc + c.total, 0);
  const percentage = total > 0 ? Math.min(100, Math.round((filled / total) * 100)) : 0;
  return { filled, total, percentage, categories };
}
