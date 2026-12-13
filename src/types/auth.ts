import type { BranchType, ThemeMode, Locale } from './common';

export type RoleCode =
  | 'super_admin'
  | 'pembina_yayasan'
  | 'admin_hr'
  | 'admin_payroll'
  | 'pimpinan_pesantren'
  | 'kepala_divisi'
  | 'kepala_unit'
  | 'recruiter'
  | 'pegawai';

export type ScopeType = 'global' | 'institution' | 'division' | 'unit';

export type DashboardKind =
  | 'super_admin'
  | 'pembina'
  | 'hr'
  | 'payroll'
  | 'leader'
  | 'unit'
  | 'recruiter'
  | 'employee';

export type ShellKind = 'admin' | 'employee';

export type AppModule =
  | 'dashboard'
  | 'tenant_config'
  | 'organization'
  | 'employees'
  | 'documents'
  | 'contracts'
  | 'leave_request'
  | 'leave_approval'
  | 'leave_quota_config'
  | 'permission_request'
  | 'permission_approval'
  | 'payroll_import'
  | 'payroll_publish'
  | 'paycheck_view'
  | 'attendance'
  | 'performance'
  | 'recruitment'
  | 'announcements'
  | 'audit_logs'
  | 'migration'
  | 'reports'
  | 'profile'
  | 'user_management'
  | 'portal_jumper'
  | 'disciplinary'
  | 'kpi'
  | 'work_sop'
  | 'settings';

export type ProfileStatus = 'active' | 'inactive' | 'suspended';

export interface Institution {
  id: string;
  name: string;
  slug: string;
  branch_type: BranchType;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  code: RoleCode;
  name: string;
  description?: string | null;
  hierarchy_level: number;
  active: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  auth_user_id: string;
  employee_id?: string | null;
  institution_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  status: ProfileStatus;
  preferred_language: Locale;
  preferred_theme: ThemeMode;
  created_at: string;
  updated_at: string;
}

export interface RoleAssignment {
  id: string;
  profile_id: string;
  role_id: string;
  role_code: RoleCode;
  role_name: string;
  institution_id?: string | null; // null for global roles like super_admin & pembina
  scope_type: ScopeType;
  scope_id?: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json?: Record<string, unknown> | null;
  after_json?: Record<string, unknown> | null;
  reason?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: string;
}

export interface AuthSessionUser {
  profile: Profile;
  roles: RoleAssignment[];
  currentInstitution: Institution;
  availableInstitutions: Institution[];
}

export interface ImpersonatedAccountMeta {
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  branchName: string;
  employeeCode?: string | null;
  avatarUrl?: string | null;
}

