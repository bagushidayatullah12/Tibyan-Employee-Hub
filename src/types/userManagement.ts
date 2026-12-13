import type { RoleCode, ProfileStatus } from './auth';

export interface UserAccount {
  id: string;
  profile_id: string;
  auth_user_id?: string;
  employee_id?: string | null;
  employee_code?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  institution_id?: string | null;
  branch_name?: string;
  role_code: RoleCode;
  role_name: string;
  role_codes?: RoleCode[]; // Multiple roles for concurrent assignments (perangkapan peran)
  status: ProfileStatus;
  is_placeholder_email: boolean;
  email_aliases?: string[]; // Alternate email aliases (e.g. legacy placeholder or code alias merged into canonical account)
  initial_password?: string;
  synced_with_supabase?: boolean;
  pending_cloud_sync?: boolean;
  created_at: string;
  updated_at: string;
  last_sign_in_at?: string | null;
}

export type UsernamePattern =
  | 'name_dots'
  | 'name_first_last'
  | 'name_first_initial_last'
  | 'name_first_only'
  | 'name_last_only'
  | 'name_clean_compact'
  | 'name_and_code_or_device'
  | 'name_and_device_id'
  | 'name_and_code'
  | 'employee_code'
  | 'nipty'
  | 'nik'
  | 'nip';

export interface EmailDomainConfig {
  domain: string; // e.g. "tibyan.sch.id"
  usernamePattern: UsernamePattern;
  defaultRole: RoleCode;
  defaultPasswordPattern: 'fixed' | 'code_year' | 'random';
  fixedPassword: string;
  bootstrapPassword?: string;
  autoDetectRoleFromPosition: boolean;
}

export interface BulkUserCandidate {
  employee_id: string;
  employee_code: string;
  full_name: string;
  nik?: string;
  phone?: string;
  institution_id: string;
  branch_name: string;
  division_name?: string;
  unit_name?: string;
  position_name?: string;
  suggested_email: string;
  suggested_role: RoleCode;
  suggested_password: string;
  has_existing_account: boolean;
  selected: boolean;
  validation_status: 'valid' | 'warning' | 'conflict';
  validation_message?: string;
}

export interface CreateUserPayload {
  employee_id?: string | null;
  full_name: string;
  email: string;
  phone?: string;
  institution_id?: string | null;
  role_code: RoleCode;
  role_codes?: RoleCode[];
  initial_password?: string;
  status?: ProfileStatus;
}

export interface BulkCreateUsersPayload {
  candidates: BulkUserCandidate[];
  emailConfig: EmailDomainConfig;
}
