import type {
  RoleAssignment,
  RoleCode,
  Profile,
  DashboardKind,
  ShellKind,
  AppModule,
} from '../../types/auth';

export type { AppModule };

/**
 * 1. ROLE HIERARCHY & PRIORITY
 * Lower number = higher administrative hierarchy/priority.
 */
export const ROLE_HIERARCHY: Record<RoleCode, number> = {
  super_admin: 1,
  pembina_yayasan: 2,
  admin_hr: 3,
  admin_payroll: 4,
  pimpinan_pesantren: 5,
  kepala_cabang: 6,
  kepala_divisi: 7,
  kepala_unit: 8,
  recruiter: 9,
  pegawai: 10,
};

/**
 * Sorts and returns user roles ordered by hierarchy priority.
 */
export function getEffectiveRoles(roles: RoleAssignment[]): RoleAssignment[] {
  if (!roles || roles.length === 0) return [];
  return [...roles].sort((a, b) => {
    const pA = ROLE_HIERARCHY[a.role_code] ?? 99;
    const pB = ROLE_HIERARCHY[b.role_code] ?? 99;
    return pA - pB;
  });
}

/**
 * Gets the single most authoritative primary role code from active assignments.
 */
export function getPrimaryRole(roles: RoleAssignment[]): RoleCode {
  const sorted = getEffectiveRoles(roles);
  return sorted[0]?.role_code || 'pegawai';
}

/**
 * 2. PRIMARY DASHBOARD RESOLUTION
 * Resolves the role-specific dashboard variant based on effective role priority.
 */
export function getPrimaryDashboard(
  roles: RoleAssignment[],
  _profile?: Profile | null,
  _scope?: { institutionId?: string; divisionId?: string; unitId?: string }
): DashboardKind {
  if (!roles || roles.length === 0) return 'employee';

  const primary = getPrimaryRole(roles);

  switch (primary) {
    case 'super_admin':
      return 'super_admin';
    case 'pembina_yayasan':
      return 'pembina';
    case 'admin_hr':
      return 'hr';
    case 'admin_payroll':
      return 'payroll';
    case 'pimpinan_pesantren':
    case 'kepala_cabang':
    case 'kepala_divisi':
      return 'leader';
    case 'kepala_unit':
      return 'unit';
    case 'recruiter':
      return 'recruiter';
    case 'pegawai':
    default:
      return 'employee';
  }
}

/**
 * 3. SHELL KIND RESOLUTION
 * Determines whether user belongs in AdminShell (desktop-first admin/leader)
 * or EmployeeShell (mobile-first employee portal).
 */
export function getShellForRoles(roles: RoleAssignment[]): ShellKind {
  if (!roles || roles.length === 0) return 'employee';
  const hasAdminRole = roles.some((r) => r.role_code !== 'pegawai');
  return hasAdminRole ? 'admin' : 'employee';
}

/**
 * 4. DEFAULT & FALLBACK ROUTE RESOLUTION
 */
export function getDefaultRouteForRoles(roles: RoleAssignment[]): string {
  if (!roles || roles.length === 0) return '/login';
  return '/';
}

export function getFallbackRouteForRole(
  roles: RoleAssignment[],
  _attemptedPath?: string
): string {
  const shell = getShellForRoles(roles);
  return shell === 'employee' ? '/' : '/';
}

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
  if (isSuperAdmin(roles) || isPembinaYayasan(roles)) {
    return true;
  }

  if (userHomeInstitutionId === targetInstitutionId) {
    return true;
  }

  return roles.some(
    (r) => r.scope_type === 'global' || r.institution_id === targetInstitutionId
  );
}

/**
 * Checks if user can access another employee's record based on Matriks Hak Akses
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
  if (isSuperAdmin(actorRoles) || isPembinaYayasan(actorRoles)) {
    return true;
  }

  if (actorProfile.id === target.profileId) {
    return true;
  }

  if (!canAccessInstitution(actorRoles, actorProfile.institution_id, target.institutionId)) {
    return false;
  }

  if (isAdminHR(actorRoles, target.institutionId)) {
    return true;
  }

  if (isAdminPayroll(actorRoles, target.institutionId)) {
    return true;
  }

  const isDivHead = actorRoles.some(
    (r) =>
      r.role_code === 'kepala_divisi' &&
      r.institution_id === target.institutionId &&
      (!r.scope_id || r.scope_id === target.divisionId)
  );
  if (isDivHead) return true;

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
 * 5. MODULE LEVEL PERMISSION REGISTRY
 * DEFAULT DENY: Any module not explicitly permitted for the user's roles returns FALSE!
 */
export function canAccessModule(
  actorRoles: RoleAssignment[],
  module: AppModule,
  institutionId?: string | null,
  divisionId?: string | null,
  unitId?: string | null
): boolean {
  if (!actorRoles || actorRoles.length === 0) return false;
  if (isSuperAdmin(actorRoles)) return true;

  const hasAnyRole = (allowedRoles: RoleCode[]) =>
    actorRoles.some((r) => {
      if (!allowedRoles.includes(r.role_code)) return false;
      if (r.scope_type === 'global') return true;
      if (!institutionId) return true;
      return r.institution_id === institutionId;
    });

  switch (module) {
    case 'dashboard':
      // All authenticated roles can access their own primary dashboard
      return true;

    case 'tenant_config':
      // Only Super Admin can mutate tenant configuration
      return isSuperAdmin(actorRoles);

    case 'organization':
      // Super Admin, Pembina Yayasan, Admin HR, Pimpinan Pesantren, Kepala Cabang
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
        'kepala_cabang',
      ]);

    case 'employees':
      // Operational employee management or team scoping
      return actorRoles.some((r) => {
        if (
          [
            'pembina_yayasan',
            'admin_hr',
            'admin_payroll',
            'pimpinan_pesantren',
            'kepala_cabang',
          ].includes(r.role_code)
        ) {
          if (r.scope_type === 'global') return true;
          if (!institutionId) return true;
          return r.institution_id === institutionId;
        }
        if (r.role_code === 'kepala_divisi') {
          if (divisionId && r.scope_id && r.scope_id !== divisionId) return false;
          return !institutionId || r.institution_id === institutionId;
        }
        if (r.role_code === 'kepala_unit') {
          if (unitId && r.scope_id && r.scope_id !== unitId) return false;
          return !institutionId || r.institution_id === institutionId;
        }
        return false;
      });

    case 'documents':
      // Admin documents repository OR employee document self-service
      return (
        hasAnyRole([
          'pembina_yayasan',
          'admin_hr',
          'pimpinan_pesantren',
          'kepala_cabang',
        ]) || actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'contracts':
      // Employment contracts administrative access
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
        'kepala_cabang',
      ]);

    case 'leave_request':
      // All employees (and leaders) can submit leave requests
      return true;

    case 'leave_approval':
      // Reviewers according to PRD workflow
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
        'kepala_cabang',
        'kepala_divisi',
        'kepala_unit',
      ]);

    case 'payroll_import':
    case 'payroll_publish':
      // Only Super Admin & Admin Payroll can import and publish paychecks
      return hasAnyRole(['admin_payroll']);

    case 'paycheck_view':
      // Admin payroll, pembina read, and employee self-service
      return (
        hasAnyRole(['admin_payroll', 'pembina_yayasan']) ||
        actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'attendance':
      // Fingerprint Solution P208 & Schedule operational administration
      return hasAnyRole([
        'admin_hr',
        'pimpinan_pesantren',
        'kepala_cabang',
        'kepala_divisi',
        'kepala_unit',
      ]);

    case 'performance':
      // Performance review evaluation or employee scorecard view
      return (
        hasAnyRole([
          'pembina_yayasan',
          'admin_hr',
          'pimpinan_pesantren',
          'kepala_cabang',
          'kepala_divisi',
        ]) || actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'recruitment':
      // Recruitment pipeline and candidates
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'kepala_cabang',
        'kepala_divisi',
        'recruiter',
      ]);

    case 'announcements':
      // Announcements broadcast read access
      return true;

    case 'audit_logs':
      // Audit trail access
      return hasAnyRole(['pembina_yayasan', 'admin_hr']);

    case 'migration':
      // Historical data migration and UAT signoff
      return hasAnyRole(['pembina_yayasan', 'admin_hr']);

    case 'reports':
      // Reporting center
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'admin_payroll',
        'pimpinan_pesantren',
        'kepala_cabang',
        'kepala_divisi',
      ]);

    case 'profile':
      // Personal profile access
      return true;

    default:
      // STRICT DEFAULT DENY
      return false;
  }
}

/**
 * Privilege Escalation Defense:
 * Only Super Admin can assign, modify, or revoke roles!
 */
export function canMutateRoles(actorRoles: RoleAssignment[]): boolean {
  return isSuperAdmin(actorRoles);
}

/**
 * 6. DYNAMIC ROLE-BASED NAVIGATION
 * Generates navigation items for AdminSidebar based strictly on user permissions.
 */
export interface NavItemConfig {
  id: string;
  labelId: string;
  labelAr: string;
  path: string;
  requiredModule: AppModule;
  iconName: string;
}

export interface NavSectionConfig {
  titleId: string;
  titleAr: string;
  items: NavItemConfig[];
}

export const MASTER_ADMIN_NAV_SECTIONS: NavSectionConfig[] = [
  {
    titleId: 'Utama',
    titleAr: 'الرئيسية',
    items: [
      { id: 'dashboard', labelId: 'Dashboard', labelAr: 'لوحة التحكم', path: '/', requiredModule: 'dashboard', iconName: 'LayoutDashboard' },
      { id: 'employees', labelId: 'Data Pegawai', labelAr: 'بيانات الموظفين', path: '/employees', requiredModule: 'employees', iconName: 'Users' },
      { id: 'organization', labelId: 'Struktur Organisasi', labelAr: 'الهيكل التنظيمي', path: '/organization', requiredModule: 'organization', iconName: 'Building2' },
    ],
  },
  {
    titleId: 'HR & Kepegawaian',
    titleAr: 'الموارد البشرية',
    items: [
      { id: 'documents', labelId: 'Pusat Dokumen', labelAr: 'مركز الوثائق', path: '/documents', requiredModule: 'documents', iconName: 'FileText' },
      { id: 'contracts', labelId: 'Kontrak Kerja', labelAr: 'عقود العمل', path: '/contracts', requiredModule: 'contracts', iconName: 'Briefcase' },
      { id: 'leave', labelId: 'Izin & Cuti', labelAr: 'الإجازات والاستئذان', path: '/leave', requiredModule: 'leave_approval', iconName: 'CalendarDays' },
      { id: 'performance', labelId: 'Penilaian Kinerja', labelAr: 'تقييم الأداء', path: '/performance', requiredModule: 'performance', iconName: 'Award' },
      { id: 'recruitment', labelId: 'Rekrutmen', labelAr: 'التوظيف', path: '/recruitment', requiredModule: 'recruitment', iconName: 'UserPlus' },
      { id: 'announcements', labelId: 'Pengumuman', labelAr: 'الإعلانات', path: '/announcements', requiredModule: 'announcements', iconName: 'Megaphone' },
    ],
  },
  {
    titleId: 'Kompensasi & Device',
    titleAr: 'الرواتب والأجهزة',
    items: [
      { id: 'payroll', labelId: 'Payroll Hijriah', labelAr: 'الرواتب الهجرية', path: '/payroll', requiredModule: 'payroll_import', iconName: 'Banknote' },
      { id: 'attendance', labelId: 'Presensi Solution P208', labelAr: 'الحضور والبصمة', path: '/attendance', requiredModule: 'attendance', iconName: 'Fingerprint' },
    ],
  },
  {
    titleId: 'Sistem & Laporan',
    titleAr: 'النظام والتقارير',
    items: [
      { id: 'reports', labelId: 'Laporan', labelAr: 'التقارير', path: '/reports', requiredModule: 'reports', iconName: 'BarChart3' },
      { id: 'audit', labelId: 'Audit Trail', labelAr: 'سجل التدقيق', path: '/audit', requiredModule: 'audit_logs', iconName: 'ShieldCheck' },
      { id: 'migration', labelId: 'Migrasi & UAT', labelAr: 'الهجرة و UAT', path: '/migration', requiredModule: 'migration', iconName: 'Database' },
    ],
  },
];

/**
 * Filters the master admin navigation to return ONLY sections and items
 * that the user's roles are permitted to access.
 * Returns empty array if user belongs in EmployeeShell.
 */
export function getNavigationForRoles(
  roles: RoleAssignment[],
  scope?: { institutionId?: string }
): NavSectionConfig[] {
  if (getShellForRoles(roles) === 'employee') {
    return [];
  }

  const result: NavSectionConfig[] = [];

  for (const section of MASTER_ADMIN_NAV_SECTIONS) {
    const allowedItems = section.items.filter((item) =>
      canAccessModule(roles, item.requiredModule, scope?.institutionId)
    );

    if (allowedItems.length > 0) {
      result.push({
        titleId: section.titleId,
        titleAr: section.titleAr,
        items: allowedItems,
      });
    }
  }

  return result;
}
