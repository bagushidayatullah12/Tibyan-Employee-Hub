import type { RoleAssignment, RoleCode, Profile } from '../../types/auth';

export type AppModule =
  | 'tenant_config'
  | 'organization'
  | 'employees'
  | 'documents'
  | 'contracts'
  | 'leave_request'
  | 'leave_approval'
  | 'payroll_import'
  | 'payroll_publish'
  | 'paycheck_view'
  | 'attendance'
  | 'performance'
  | 'recruitment'
  | 'announcements'
  | 'audit_logs';

/**
 * Checks if user is Super Admin (Global scope across all institutions)
 */
export function isSuperAdmin(roles: RoleAssignment[]): boolean {
  return roles.some((r) => r.role_code === 'super_admin');
}

/**
 * Checks if user is Pembina Yayasan (Global read-only & high-level approval)
 */
export function isPembinaYayasan(roles: RoleAssignment[]): boolean {
  return roles.some((r) => r.role_code === 'pembina_yayasan');
}

/**
 * Checks if user has a specific role, optionally constrained by institution
 */
export function hasRole(
  roles: RoleAssignment[],
  roleCode: RoleCode,
  institutionId?: string | null
): boolean {
  if (isSuperAdmin(roles)) return true;

  return roles.some((r) => {
    if (r.role_code !== roleCode) return false;
    if (r.scope_type === 'global') return true;
    if (!institutionId) return true;
    return r.institution_id === institutionId;
  });
}

/**
 * Checks if user is Admin HR for a given institution
 */
export function isAdminHR(roles: RoleAssignment[], institutionId?: string | null): boolean {
  return hasRole(roles, 'admin_hr', institutionId);
}

/**
 * Checks if user is Admin Payroll for a given institution
 */
export function isAdminPayroll(roles: RoleAssignment[], institutionId?: string | null): boolean {
  return hasRole(roles, 'admin_payroll', institutionId);
}

/**
 * Checks if user can access a target institution (Tenant Isolation)
 */
export function canAccessInstitution(
  roles: RoleAssignment[],
  userHomeInstitutionId: string,
  targetInstitutionId: string
): boolean {
  // Super Admin & Pembina Yayasan have access to all branches
  if (isSuperAdmin(roles) || isPembinaYayasan(roles)) {
    return true;
  }

  // User can access if it's their home institution
  if (userHomeInstitutionId === targetInstitutionId) {
    return true;
  }

  // Or if user has explicit role assigned to that institution
  return roles.some(
    (r) => r.scope_type === 'global' || r.institution_id === targetInstitutionId
  );
}

/**
 * Checks if user can access another employee's record
 * Based on Matriks Hak Akses
 */
export function canAccessEmployeeRecord(
  actorProfile: Profile,
  actorRoles: RoleAssignment[],
  target: {
    profileId: string;
    institutionId: string;
    divisionId?: string;
    unitId?: string;
  }
): boolean {
  // Super Admin & Pembina can read all
  if (isSuperAdmin(actorRoles) || isPembinaYayasan(actorRoles)) {
    return true;
  }

  // Employee can always view own record
  if (actorProfile.id === target.profileId) {
    return true;
  }

  // Must at least have access to target's institution
  if (!canAccessInstitution(actorRoles, actorProfile.institution_id, target.institutionId)) {
    return false;
  }

  // Admin HR can view all employees in their institution
  if (isAdminHR(actorRoles, target.institutionId)) {
    return true;
  }

  // Admin Payroll can view limited employee data in their institution
  if (isAdminPayroll(actorRoles, target.institutionId)) {
    return true;
  }

  // Kepala Divisi can view employees in their division
  const isDivHead = actorRoles.some(
    (r) =>
      r.role_code === 'kepala_divisi' &&
      r.institution_id === target.institutionId &&
      (!r.scope_id || r.scope_id === target.divisionId)
  );
  if (isDivHead) return true;

  // Kepala Unit can view employees in their unit
  const isUnitHead = actorRoles.some(
    (r) =>
      r.role_code === 'kepala_unit' &&
      r.institution_id === target.institutionId &&
      (!r.scope_id || r.scope_id === target.unitId)
  );
  if (isUnitHead) return true;

  return false;
}

/**
 * Checks module level permission according to Matriks Hak Akses
 */
export function canAccessModule(
  actorRoles: RoleAssignment[],
  module: AppModule,
  institutionId?: string | null
): boolean {
  if (isSuperAdmin(actorRoles)) return true;

  switch (module) {
    case 'tenant_config':
      return isSuperAdmin(actorRoles);

    case 'organization':
      return (
        isSuperAdmin(actorRoles) ||
        isPembinaYayasan(actorRoles) ||
        isAdminHR(actorRoles, institutionId)
      );

    case 'employees':
      return (
        isSuperAdmin(actorRoles) ||
        isPembinaYayasan(actorRoles) ||
        isAdminHR(actorRoles, institutionId) ||
        isAdminPayroll(actorRoles, institutionId) ||
        actorRoles.some((r) =>
          ['kepala_cabang', 'kepala_divisi', 'kepala_unit'].includes(r.role_code)
        )
      );

    case 'payroll_import':
    case 'payroll_publish':
      return isSuperAdmin(actorRoles) || isAdminPayroll(actorRoles, institutionId);

    case 'leave_approval':
      return (
        isSuperAdmin(actorRoles) ||
        isAdminHR(actorRoles, institutionId) ||
        actorRoles.some((r) =>
          ['pembina_yayasan', 'kepala_cabang', 'kepala_divisi', 'kepala_unit'].includes(
            r.role_code
          )
        )
      );

    case 'audit_logs':
      return (
        isSuperAdmin(actorRoles) ||
        isPembinaYayasan(actorRoles) ||
        isAdminHR(actorRoles, institutionId)
      );

    case 'recruitment':
      return (
        isSuperAdmin(actorRoles) ||
        isPembinaYayasan(actorRoles) ||
        isAdminHR(actorRoles, institutionId) ||
        actorRoles.some((r) =>
          ['kepala_cabang', 'kepala_divisi'].includes(r.role_code)
        )
      );

    default:
      return true;
  }
}

/**
 * Privilege Escalation Defense:
 * Only Super Admin can assign, modify, or revoke roles!
 */
export function canMutateRoles(actorRoles: RoleAssignment[]): boolean {
  return isSuperAdmin(actorRoles);
}
