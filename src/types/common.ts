export type ThemeMode = 'light' | 'dark' | 'system';

export type Locale = 'id' | 'ar';

export type AppViewMode = 'admin' | 'employee';

export type BranchType = 'ikhwan' | 'akhwat';

export type UserRole =
  | 'super_admin'
  | 'pembina_yayasan'
  | 'admin_hr'
  | 'admin_payroll'
  | 'pimpinan_pesantren'
  | 'kepala_cabang'
  | 'kepala_divisi'
  | 'kepala_unit'
  | 'pegawai'
  | 'recruiter';

export interface UserProfileSummary {
  id: string;
  fullName: string;
  employeeCode: string;
  avatarUrl?: string;
  branch: BranchType;
  primaryRole: UserRole;
  positionTitle: string;
  unitName: string;
  divisionName: string;
}
