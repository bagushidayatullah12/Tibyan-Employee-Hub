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
  kepala_divisi: 6,
  kepala_unit: 7,
  recruiter: 8,
  pegawai: 9,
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
 * Extracts unique role codes from assignments, ordered by role hierarchy.
 */
export function getAssignedRoleCodes(assigned: RoleAssignment[]): RoleCode[] {
  if (!assigned || assigned.length === 0) return [];
  const sorted = getEffectiveRoles(assigned);
  const seen = new Set<RoleCode>();
  const codes: RoleCode[] = [];
  for (const r of sorted) {
    if (r.role_code && !seen.has(r.role_code)) {
      seen.add(r.role_code);
      codes.push(r.role_code);
    }
  }
  return codes;
}

/**
 * Determines if an account holds multiple distinct roles and can switch active role lenses.
 */
export function canSwitchRole(assigned: RoleAssignment[]): boolean {
  return getAssignedRoleCodes(assigned).length > 1;
}

/**
 * Resolves the active role code from preferred selection or defaults to highest hierarchy role.
 */
export function resolveActiveRoleCode(
  assigned: RoleAssignment[],
  preferred?: RoleCode | null
): RoleCode {
  const codes = getAssignedRoleCodes(assigned);
  if (codes.length === 0) return 'pegawai';
  if (preferred && codes.includes(preferred)) {
    return preferred;
  }
  return codes[0];
}

/**
 * Builds the active role lens: filters role assignments down to the active role.
 * In strict mode, only assignments for the active role are included.
 */
export function buildRoleLens(
  assigned: RoleAssignment[],
  activeRoleCode: RoleCode
): RoleAssignment[] {
  if (!assigned || assigned.length === 0) return [];
  const filtered = assigned.filter((r) => r.role_code === activeRoleCode);
  if (filtered.length > 0) return filtered;
  // Fallback to highest hierarchy role if activeRoleCode is not present in assigned
  const fallbackCode = getPrimaryRole(assigned);
  return assigned.filter((r) => r.role_code === fallbackCode);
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

export interface RoleDashboardConfig {
  roleCode: RoleCode;
  dashboardKind: DashboardKind;
  titleId: string;
  titleAr: string;
  shortLabelId: string;
  shortLabelAr: string;
  badgeId: string;
  badgeAr: string;
  iconName: string;
}

export const ROLE_DASHBOARD_MAP: Record<RoleCode, RoleDashboardConfig> = {
  super_admin: {
    roleCode: 'super_admin',
    dashboardKind: 'super_admin',
    titleId: 'Dashboard Administrasi Sistem',
    titleAr: 'لوحة تحكم مدير النظام',
    shortLabelId: 'Super Admin',
    shortLabelAr: 'مدير النظام',
    badgeId: 'Kontrol Penuh Sistem & Multi-Tenant',
    badgeAr: 'إدارة النظام الشاملة',
    iconName: 'ShieldCheck',
  },
  pembina_yayasan: {
    roleCode: 'pembina_yayasan',
    dashboardKind: 'pembina',
    titleId: 'Dashboard Gabungan Yayasan',
    titleAr: 'لوحة القيادة الموحدة للمؤسسة',
    shortLabelId: 'Pembina Yayasan',
    shortLabelAr: 'مجلس الأمناء',
    badgeId: 'Monitoring Eksekutif Lintas Cabang',
    badgeAr: 'متابعة عبر الفروع',
    iconName: 'Building2',
  },
  admin_hr: {
    roleCode: 'admin_hr',
    dashboardKind: 'hr',
    titleId: 'Dashboard Operasional HR',
    titleAr: 'لوحة قيادة الموارد البشرية',
    shortLabelId: 'Admin HR',
    shortLabelAr: 'الموارد البشرية',
    badgeId: 'Operasional Kepegawaian & Kontrak',
    badgeAr: 'عمليات شؤون الموظفين',
    iconName: 'Users',
  },
  admin_payroll: {
    roleCode: 'admin_payroll',
    dashboardKind: 'payroll',
    titleId: 'Dashboard Payroll & Paycheck',
    titleAr: 'لوحة قيادة كشف الرواتب',
    shortLabelId: 'Admin Payroll',
    shortLabelAr: 'كشف الرواتب',
    badgeId: 'Penggajian & Slip Gaji Hijriah',
    badgeAr: 'الرواتب الهجرية',
    iconName: 'Banknote',
  },
  pimpinan_pesantren: {
    roleCode: 'pimpinan_pesantren',
    dashboardKind: 'leader',
    titleId: 'Dashboard Pimpinan Unit & Divisi',
    titleAr: 'لوحة قيادة مدير المعهد',
    shortLabelId: 'Pimpinan Pesantren',
    shortLabelAr: 'مدير المعهد',
    badgeId: 'Mudir / Pimpinan Cabang Pesantren',
    badgeAr: 'إدارة الفرع',
    iconName: 'Award',
  },
  kepala_divisi: {
    roleCode: 'kepala_divisi',
    dashboardKind: 'leader',
    titleId: 'Dashboard Pimpinan Unit & Divisi',
    titleAr: 'لوحة قيادة رئيس القسم / الفرع',
    shortLabelId: 'Kepala Divisi',
    shortLabelAr: 'رئيس القسم',
    badgeId: 'Pimpinan Divisi & Evaluasi Tim',
    badgeAr: 'رئاسة القسم',
    iconName: 'Briefcase',
  },
  kepala_unit: {
    roleCode: 'kepala_unit',
    dashboardKind: 'unit',
    titleId: 'Dashboard Kepala Unit',
    titleAr: 'لوحة قيادة رئيس الوحدة',
    shortLabelId: 'Kepala Unit',
    shortLabelAr: 'رئيس الوحدة',
    badgeId: 'Pengawasan Tim & Presensi Unit',
    badgeAr: 'إشراف الوحدة',
    iconName: 'Compass',
  },
  recruiter: {
    roleCode: 'recruiter',
    dashboardKind: 'recruiter',
    titleId: 'Dashboard Rekrutmen & Pelamar',
    titleAr: 'لوحة قيادة التوظيف',
    shortLabelId: 'Admin Rekrutmen',
    shortLabelAr: 'مسؤول التوظيف',
    badgeId: 'Pipeline Seleksi & Rekrutmen',
    badgeAr: 'استقطاب الكفاءات',
    iconName: 'UserPlus',
  },
  pegawai: {
    roleCode: 'pegawai',
    dashboardKind: 'employee',
    titleId: 'Portal Mandiri Pegawai',
    titleAr: 'لوحة الخدمة الذاتية للموظف',
    shortLabelId: 'Pegawai / Guru',
    shortLabelAr: 'موظف / مدرس',
    badgeId: 'Layanan Mandiri Pegawai (ESS)',
    badgeAr: 'الخدمة الذاتية للموظف',
    iconName: 'LayoutDashboard',
  },
};

/**
 * Resolves all distinct dashboards corresponding to every role held by a user,
 * ordered by ROLE_HIERARCHY.
 * - Single-role accounts receive 1 dashboard.
 * - Multi-role accounts receive N dashboards matching the exact count and types of roles held.
 */
export function getDashboardsForRoles(roles: RoleAssignment[]): RoleDashboardConfig[] {
  if (!roles || roles.length === 0) {
    return [ROLE_DASHBOARD_MAP.pegawai];
  }

  const sorted = getEffectiveRoles(roles);
  const seen = new Set<RoleCode>();
  const configs: RoleDashboardConfig[] = [];

  const hasBothLeaderRoles =
    sorted.some((r) => r.role_code === 'pimpinan_pesantren') &&
    sorted.some((r) => r.role_code === 'kepala_divisi');

  for (const r of sorted) {
    if (!seen.has(r.role_code) && ROLE_DASHBOARD_MAP[r.role_code]) {
      seen.add(r.role_code);
      const baseConfig = ROLE_DASHBOARD_MAP[r.role_code];
      if (hasBothLeaderRoles && r.role_code === 'pimpinan_pesantren') {
        configs.push({
          ...baseConfig,
          titleId: 'Dashboard Pimpinan Pesantren',
        });
      } else {
        configs.push(baseConfig);
      }
    }
  }

  return configs.length > 0 ? configs : [ROLE_DASHBOARD_MAP.pegawai];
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
  if (isSuperAdmin(roles)) return true;
  if (roles.some((r) => r.role_code === 'admin_hr')) return true;
  return hasRole(roles, 'admin_hr', institutionId);
}

/**
 * Checks if user is Admin Payroll for a given institution
 */
export function isAdminPayroll(roles: RoleAssignment[], institutionId?: string | null): boolean {
  return hasRole(roles, 'admin_payroll', institutionId);
}

/**
 * Checks if user is permitted to configure unit & division leave quotas.
 * STRICT RULE: Selain Admin HR dan Super Admin, tidak ada role-role akun lainnya yang bisa mengonfigurasi kuota cuti tiap unit dan divisi.
 */
export function canConfigureLeaveQuota(
  roles: RoleAssignment[],
  institutionId?: string | null
): boolean {
  return canAccessModule(roles, 'leave_quota_config', institutionId);
}

/**
 * Checks if user can access a target institution (Tenant Isolation)
 */
export function canAccessInstitution(
  roles: RoleAssignment[],
  userHomeInstitutionId: string,
  targetInstitutionId: string
): boolean {
  if (
    isSuperAdmin(roles) ||
    isPembinaYayasan(roles) ||
    roles.some((r) => r.role_code === 'admin_hr')
  ) {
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
      if (r.role_code === 'admin_hr' || r.scope_type === 'global') return true;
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
      // Super Admin, Pembina Yayasan, Admin HR, Pimpinan Pesantren
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
      ]);

    case 'employees':
      // Data Master Pegawai secara keseluruhan:
      // STRICT RULE: Tidak ada role/akun/portal selain Admin HR dan Super Admin yang bisa melihat data pegawai secara keseluruhan.
      return actorRoles.some((r) => {
        if (r.role_code === 'super_admin') return true;
        if (r.role_code === 'admin_hr') {
          return true;
        }
        // Scoped access untuk kepala divisi HANYA jika divisionId spesifik disertakan (bukan keseluruhan)
        if (divisionId && r.role_code === 'kepala_divisi') {
          if (r.scope_id && r.scope_id !== divisionId) return false;
          return !institutionId || r.institution_id === institutionId;
        }
        // Scoped access untuk kepala unit HANYA jika unitId spesifik disertakan (bukan keseluruhan)
        if (unitId && r.role_code === 'kepala_unit') {
          if (r.scope_id && r.scope_id !== unitId) return false;
          return !institutionId || r.institution_id === institutionId;
        }
        // Role selain admin_hr dan super_admin mutlak ditolak dari melihat data pegawai secara keseluruhan
        return false;
      });

    case 'documents':
      // Admin documents repository OR employee document self-service
      return (
        hasAnyRole([
          'pembina_yayasan',
          'admin_hr',
          'pimpinan_pesantren',
        ]) || actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'contracts':
      // Employment contracts administrative access
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
      ]);

    case 'leave_request':
    case 'permission_request':
      // All employees (and leaders) can submit leave & permission requests
      return true;

    case 'leave_approval':
      // Reviewers according to PRD workflow
      return hasAnyRole([
        'pembina_yayasan',
        'admin_hr',
        'pimpinan_pesantren',
        'kepala_divisi',
        'kepala_unit',
      ]);

    case 'permission_approval':
      // Otorisasi akses persetujuan/monitoring izin: Kepala Divisi, Admin HR, Pimpinan Pesantren, dan Super Admin
      return hasAnyRole([
        'admin_hr',
        'kepala_divisi',
        'pimpinan_pesantren',
      ]);

    case 'leave_quota_config':
      // STRICT RULE: Selain Admin HR dan Super Admin, tidak ada role-role akun lainnya yang bisa mengonfigurasi kuota cuti tiap unit dan divisi
      return hasAnyRole(['admin_hr']);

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
          'kepala_divisi',
        ]) || actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'recruitment':
      // STRICT RULE: Menu rekrutmen hanya ada pada portal Admin Rekrutmen (recruiter) dan Super Admin, bukan Admin HR!
      return hasAnyRole([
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
        'kepala_divisi',
      ]);

    case 'profile':
      // Personal profile access
      return true;

    case 'user_management':
      // User accounts management (Single & Bulk Account Creation)
      return isSuperAdmin(actorRoles) || hasAnyRole(['admin_hr']);

    case 'portal_jumper':
      // Portal Jumpers impersonation feature - strictly Super Admin
      return isSuperAdmin(actorRoles);

    case 'disciplinary':
      // Data Pelanggaran & Pembinaan Kedisiplinan Pegawai
      return hasAnyRole(['admin_hr', 'pembina_yayasan', 'pimpinan_pesantren']);

    case 'kpi':
      // Key Performance Indicators (KPI): Admin HR & Pimpinan mengelola, Pegawai melihat miliknya sendiri
      return (
        hasAnyRole([
          'pembina_yayasan',
          'admin_hr',
          'pimpinan_pesantren',
          'kepala_divisi',
          'kepala_unit',
        ]) || actorRoles.some((r) => r.role_code === 'pegawai')
      );

    case 'work_sop':
      // SOP Kerja bersifat terbuka dan transparan untuk seluruh pegawai pesantren
      return true;

    case 'settings':
      // Pengaturan pribadi (tampilan, bahasa, waktu sholat, notifikasi, akun) tersedia di seluruh portal terautentikasi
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
 * Strict Security Rule:
 * Khusus akun yang merangkap beberapa role, yang berhak mengatur dan mengonfigurasinya HANYA Super Admin!
 */
export function canConfigureMultiRoles(actorRoles: RoleAssignment[]): boolean {
  return isSuperAdmin(actorRoles);
}

/**
 * 6. DYNAMIC ROLE-BASED NAVIGATION
 * Generates navigation items for AdminSidebar based strictly on user permissions.
 */
export interface NavSubItemConfig {
  id: string;
  labelId: string;
  labelAr: string;
  path: string;
  requiredModule: AppModule;
  iconName: string;
  end?: boolean;
}

export interface NavItemConfig {
  id: string;
  labelId: string;
  labelAr: string;
  path: string;
  requiredModule: AppModule;
  iconName: string;
  children?: NavSubItemConfig[];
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
      { id: 'leave', labelId: 'Cuti', labelAr: 'الإجازات', path: '/leave', requiredModule: 'leave_approval', iconName: 'CalendarDays' },
      { id: 'permissions', labelId: 'Persetujuan Izin', labelAr: 'اعتماد الأذونات', path: '/permissions', requiredModule: 'permission_approval', iconName: 'ClockAlert' },
      { id: 'performance', labelId: 'Penilaian Kinerja', labelAr: 'تقييم الأداء', path: '/performance', requiredModule: 'performance', iconName: 'Award' },
      { id: 'kpi', labelId: 'KPI Pegawai', labelAr: 'مؤشرات الأداء', path: '/kpi', requiredModule: 'kpi', iconName: 'Target' },
      { id: 'work_sop', labelId: 'SOP Kerja', labelAr: 'إجراءات العمل', path: '/sop', requiredModule: 'work_sop', iconName: 'BookOpen' },
      { id: 'disciplinary', labelId: 'Data Pelanggaran', labelAr: 'سجل المخالفات', path: '/disciplinary', requiredModule: 'disciplinary', iconName: 'AlertTriangle' },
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
      { id: 'users', labelId: 'Manajemen Pengguna', labelAr: 'إدارة المستخدمين', path: '/users', requiredModule: 'user_management', iconName: 'UserCog' },
      { id: 'portal-jumper', labelId: 'Portal Jumpers', labelAr: 'مبادل البوابات', path: '/portal-jumper', requiredModule: 'portal_jumper', iconName: 'Compass' },
      { id: 'reports', labelId: 'Laporan', labelAr: 'التقارير', path: '/reports', requiredModule: 'reports', iconName: 'BarChart3' },
      { id: 'audit', labelId: 'Riwayat Aktivitas', labelAr: 'سجل النشاطات', path: '/audit', requiredModule: 'audit_logs', iconName: 'ShieldCheck' },
      { id: 'migration', labelId: 'Impor & Kelayakan Data', labelAr: 'استيراد وفحص البيانات', path: '/migration', requiredModule: 'migration', iconName: 'Database' },
      { id: 'settings', labelId: 'Pengaturan', labelAr: 'الإعدادات', path: '/settings', requiredModule: 'settings', iconName: 'Settings' },
    ],
  },
];

export const LEAVE_APPROVAL_MENU_ROLES: ReadonlySet<RoleCode> = new Set<RoleCode>([
  'admin_hr',
  'super_admin',
  'kepala_unit',
  'kepala_divisi',
  'pimpinan_pesantren',
]);

export function shouldUseLeaveApprovalMenuLabel(roles: RoleAssignment[]): boolean {
  return (roles || []).some((r) => LEAVE_APPROVAL_MENU_ROLES.has(r.role_code));
}

/**
 * Menentukan apakah akun aktif sedang berada pada peran Admin HR (bukan Super Admin / pimpinan lainnya)
 * sehingga menu Cuti ditampilkan sebagai Accordion ("Cuti" -> "Persetujuan Cuti" & "Konfigurasi Cuti Pegawai")
 * dengan tata letak halaman cuti khusus Admin HR.
 */
export function isAdminHrLeaveAccordionRole(
  roles: RoleAssignment[],
  activeRoleCode?: RoleCode | null
): boolean {
  const effectiveRoles = roles || [];
  if (effectiveRoles.length === 0) {
    return activeRoleCode === 'admin_hr';
  }
  if (activeRoleCode && effectiveRoles.some((r) => r.role_code === activeRoleCode)) {
    return activeRoleCode === 'admin_hr';
  }
  return getPrimaryRole(effectiveRoles) === 'admin_hr';
}

/**
 * Menentukan apakah akun aktif sedang berada pada peran Pimpinan Pesantren
 * sehingga tab Rekapitulasi Cabang & Delegasi Wewenang diganti dengan
 * Pegawai Sedang Cuti & Riwayat Cuti (Month Picker), tanpa mengubah role lain.
 */
export function isPimpinanPesantrenRole(
  roles: RoleAssignment[],
  activeRoleCode?: RoleCode | null
): boolean {
  const effectiveRoles = roles || [];
  if (effectiveRoles.length === 0) {
    return activeRoleCode === 'pimpinan_pesantren';
  }
  if (activeRoleCode && effectiveRoles.some((r) => r.role_code === activeRoleCode)) {
    return activeRoleCode === 'pimpinan_pesantren';
  }
  return getPrimaryRole(effectiveRoles) === 'pimpinan_pesantren';
}

export const ADMIN_HR_LEAVE_SUB_ITEMS: NavSubItemConfig[] = [
  {
    id: 'leave-approvals',
    labelId: 'Persetujuan Cuti',
    labelAr: 'اعتماد الإجازات',
    path: '/leave',
    requiredModule: 'leave_approval',
    iconName: 'ClipboardCheck',
    end: true,
  },
  {
    id: 'leave-config',
    labelId: 'Konfigurasi Cuti Pegawai',
    labelAr: 'إعدادات إجازات الموظفين',
    path: '/leave/config',
    requiredModule: 'leave_approval',
    iconName: 'SlidersHorizontal',
    end: true,
  },
];

/**
 * Filters the master admin navigation to return ONLY sections and items
 * that the user's roles are permitted to access.
 * Returns empty array if user belongs in EmployeeShell.
 */
export function getNavigationForRoles(
  roles: RoleAssignment[],
  scope?: { institutionId?: string; activeRoleCode?: RoleCode | null }
): NavSectionConfig[] {
  if (getShellForRoles(roles) === 'employee') {
    return [];
  }

  const useAdminHrLeaveAccordion = isAdminHrLeaveAccordionRole(roles, scope?.activeRoleCode);
  const useApprovalLeaveLabel = shouldUseLeaveApprovalMenuLabel(roles);
  const result: NavSectionConfig[] = [];

  for (const section of MASTER_ADMIN_NAV_SECTIONS) {
    const allowedItems = section.items
      .filter((item) =>
        canAccessModule(roles, item.requiredModule, scope?.institutionId)
      )
      .map((item) => {
        if (item.id === 'leave' && useAdminHrLeaveAccordion) {
          return {
            ...item,
            labelId: 'Cuti',
            labelAr: 'الإجازات',
            children: ADMIN_HR_LEAVE_SUB_ITEMS,
          };
        }
        if (item.id === 'leave' && useApprovalLeaveLabel) {
          return { ...item, labelId: 'Persetujuan Cuti', labelAr: 'اعتماد الإجازات' };
        }
        return item;
      });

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

export interface RolePortalInfo {
  roleCode: RoleCode;
  portalNameId: string;
  portalNameAr: string;
  badgeId: string;
  badgeAr: string;
  descriptionId: string;
  descriptionAr: string;
  isExecutive: boolean;
}

export const ROLE_PORTAL_MAP: Record<RoleCode, RolePortalInfo> = {
  super_admin: {
    roleCode: 'super_admin',
    portalNameId: 'Portal Super Admin',
    portalNameAr: 'بوابة مدير النظام العام',
    badgeId: 'Akses Penuh Seluruh Portal & Portal Jumper',
    badgeAr: 'وصول شامل ومبادل البوابات',
    descriptionId: 'Tata kelola menyeluruh seluruh modul sistem, konfigurasi dua cabang, dan portal jumpers ke semua akun pegawai.',
    descriptionAr: 'إدارة كاملة لكافة وحدات النظام وفرعي المعهد والوصول الشامل لجميع حسابات الموظفين.',
    isExecutive: true,
  },
  pembina_yayasan: {
    roleCode: 'pembina_yayasan',
    portalNameId: 'Portal Pembina Yayasan',
    portalNameAr: 'بوابة مجلس الأمناء',
    badgeId: 'Dewan Pembina • Lintas Cabang',
    badgeAr: 'مجلس الإدارة • عبر الفروع',
    descriptionId: 'Monitoring performa gabungan yayasan Ikhwan & Akhwat, laporan eksekutif, rekap SDM, dan audit trail.',
    descriptionAr: 'متابعة أداء المعهد لفرعي الإخوان والأخوات والتقارير التنفيذية وسجل الرقابة.',
    isExecutive: true,
  },
  admin_hr: {
    roleCode: 'admin_hr',
    portalNameId: 'Portal Admin HR & Kepegawaian',
    portalNameAr: 'بوابة الموارد البشرية',
    badgeId: 'Operasional SDM & Presensi',
    badgeAr: 'عمليات شؤون الموظفين',
    descriptionId: 'Pengelolaan direktori pegawai, verifikasi berkas, kontrak kerja, cuti, KPI, Solution P208, dan manajemen akun.',
    descriptionAr: 'إدارة شؤون الموظفين والوثائق والعقود والإجازات وجهاز البصمة وإدارة المستخدمين.',
    isExecutive: false,
  },
  admin_payroll: {
    roleCode: 'admin_payroll',
    portalNameId: 'Portal Admin Payroll',
    portalNameAr: 'بوابة كشف الرواتب والأجور',
    badgeId: 'Kompensasi & Penggajian Hijriah',
    badgeAr: 'الرواتب والتعويضات الهجرية',
    descriptionId: 'Impor payroll bulanan, verifikasi dry-run, penerbitan slip gaji hijriah, dan rekapitulasi kompensasi keuangan.',
    descriptionAr: 'استيراد الرواتب الشهرية والتحقق وإصدار قسائم الرواتب والتقارير المالية.',
    isExecutive: false,
  },
  pimpinan_pesantren: {
    roleCode: 'pimpinan_pesantren',
    portalNameId: 'Portal Pimpinan Pesantren',
    portalNameAr: 'بوابة مدير المعهد',
    badgeId: 'Mudir / Pimpinan Pesantren',
    badgeAr: 'مدير المعهد الإسلامي',
    descriptionId: 'Pengawasan direktori asatidz & staf, persetujuan cuti berjenjang, monitoring kehadiran mesin P208, dan laporan.',
    descriptionAr: 'الإشراف على الأساتذة والموظفين والموافقة على الإجازات ومتابعة الحضور والتقارير.',
    isExecutive: true,
  },
  kepala_divisi: {
    roleCode: 'kepala_divisi',
    portalNameId: 'Portal Kepala Divisi',
    portalNameAr: 'بوابة رئيس القسم',
    badgeId: 'Pimpinan Divisi Kerja',
    badgeAr: 'رئاسة القسم الإداري',
    descriptionId: 'Monitoring tim pegawai divisi, approval izin/cuti bawahan, penilaian KPI tim, dan kehadiran Solution P208.',
    descriptionAr: 'متابعة فريق القسم واعتماد الإجازات وتقييم الأداء وسجل الحضور.',
    isExecutive: false,
  },
  kepala_unit: {
    roleCode: 'kepala_unit',
    portalNameId: 'Portal Kepala Unit',
    portalNameAr: 'بوابة رئيس الوحدة',
    badgeId: 'Pimpinan Unit Kerja',
    badgeAr: 'رئاسة الوحدة التنفيذية',
    descriptionId: 'Pengawasan tim unit kerja, rekomendasi cuti anggota, dan verifikasi kehadiran harian Solution P208.',
    descriptionAr: 'متابعة أعضاء الوحدة واعتماد الإجازات والتحقق من الحضور اليومي.',
    isExecutive: false,
  },
  recruiter: {
    roleCode: 'recruiter',
    portalNameId: 'Portal Rekrutmen & Talenta',
    portalNameAr: 'بوابة التوظيف والاستقطاب',
    badgeId: 'Talent Acquisition & Penerimaan',
    badgeAr: 'استقطاب الكفاءات والتعيين',
    descriptionId: 'Pengelolaan formasi lowongan, seleksi calon pegawai, konversi kandidat lolos, dan publikasi karir.',
    descriptionAr: 'إدارة خطوط التوظيف والمتقدمين وتحويل المرشحين ونشر الشواغر.',
    isExecutive: false,
  },
  pegawai: {
    roleCode: 'pegawai',
    portalNameId: 'Portal Mandiri Pegawai',
    portalNameAr: 'بوابة الخدمة الذاتية للموظف',
    badgeId: 'Employee Self-Service (ESS)',
    badgeAr: 'الخدمة الذاتية للموظف',
    descriptionId: 'Layanan mandiri presensi Solution P208, pengajuan izin/cuti, unduh slip gaji, dokumen pribadi, dan profil diri.',
    descriptionAr: 'خدمات الحضور الذاتية وطلب الإجازات وتنزيل قسائم الراتب والوثائق والملف الشخصي.',
    isExecutive: false,
  },
};

export function getRolePortalInfo(roleCode: RoleCode): RolePortalInfo {
  return ROLE_PORTAL_MAP[roleCode] || ROLE_PORTAL_MAP.pegawai;
}

export interface AdminMobileNavItemConfig {
  id: string;
  labelId: string;
  labelAr: string;
  path: string;
  iconName: string;
  requiredModule?: AppModule;
  end?: boolean;
}

const ADMIN_MOBILE_SAFE_FALLBACKS: AdminMobileNavItemConfig[] = [
  {
    id: 'dashboard',
    labelId: 'Dashboard',
    labelAr: 'الرئيسية',
    path: '/',
    iconName: 'LayoutDashboard',
    requiredModule: 'dashboard',
    end: true,
  },
  {
    id: 'announcements',
    labelId: 'Pengumuman',
    labelAr: 'الإعلانات',
    path: '/announcements',
    iconName: 'Megaphone',
    requiredModule: 'announcements',
  },
  {
    id: 'work_sop',
    labelId: 'SOP Kerja',
    labelAr: 'إجراءات العمل',
    path: '/sop',
    iconName: 'BookOpen',
    requiredModule: 'work_sop',
  },
  {
    id: 'profile',
    labelId: 'Profil',
    labelAr: 'الملف',
    path: '/profile',
    iconName: 'Users',
    requiredModule: 'profile',
  },
];

/**
 * Verifies whether an admin-portal navigation target is genuinely permitted by BOTH
 * the module RBAC matrix (`canAccessModule`) AND route dispatcher rules (`/employees` in AdminShell
 * strictly allows only `super_admin` and `admin_hr`).
 */
export function canAdminRoleOpenPath(
  roles: RoleAssignment[],
  path: string,
  requiredModule?: AppModule,
  institutionId?: string | null
): boolean {
  if (!roles || roles.length === 0) return false;

  if (path === '/employees') {
    return (
      isSuperAdmin(roles) ||
      hasRole(roles, 'admin_hr', institutionId) ||
      roles.some((r) => r.role_code === 'admin_hr')
    );
  }

  if (requiredModule) {
    return canAccessModule(roles, requiredModule, institutionId);
  }

  return true;
}

function getPreferredMobileCandidatesForRole(primary: RoleCode): AdminMobileNavItemConfig[] {
  switch (primary) {
    case 'super_admin':
    case 'admin_hr':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'employees', labelId: 'Pegawai', labelAr: 'الموظفون', path: '/employees', iconName: 'Users', requiredModule: 'employees' },
        { id: 'leave', labelId: 'Cuti', labelAr: 'الإجازات', path: '/leave', iconName: 'CalendarDays', requiredModule: 'leave_approval' },
        { id: 'documents', labelId: 'Dokumen', labelAr: 'الوثائق', path: '/documents', iconName: 'FileText', requiredModule: 'documents' },
      ];

    case 'admin_payroll':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'payroll', labelId: 'Payroll', labelAr: 'الرواتب', path: '/payroll', iconName: 'Banknote', requiredModule: 'payroll_import' },
        { id: 'reports', labelId: 'Laporan', labelAr: 'التقارير', path: '/reports', iconName: 'BarChart3', requiredModule: 'reports' },
        { id: 'announcements', labelId: 'Pengumuman', labelAr: 'الإعلانات', path: '/announcements', iconName: 'Megaphone', requiredModule: 'announcements' },
      ];

    case 'pimpinan_pesantren':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'leave', labelId: 'Cuti', labelAr: 'الإجازات', path: '/leave', iconName: 'CalendarDays', requiredModule: 'leave_approval' },
        { id: 'permissions', labelId: 'Izin', labelAr: 'الأذونات', path: '/permissions', iconName: 'ClockAlert', requiredModule: 'permission_approval' },
        { id: 'reports', labelId: 'Laporan', labelAr: 'التقارير', path: '/reports', iconName: 'BarChart3', requiredModule: 'reports' },
      ];

    case 'kepala_divisi':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'leave', labelId: 'Cuti', labelAr: 'الإجازات', path: '/leave', iconName: 'CalendarDays', requiredModule: 'leave_approval' },
        { id: 'permissions', labelId: 'Izin', labelAr: 'الأذونات', path: '/permissions', iconName: 'ClockAlert', requiredModule: 'permission_approval' },
        { id: 'performance', labelId: 'Kinerja', labelAr: 'الأداء', path: '/performance', iconName: 'Award', requiredModule: 'performance' },
      ];

    case 'kepala_unit':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'leave', labelId: 'Cuti', labelAr: 'الإجازات', path: '/leave', iconName: 'CalendarDays', requiredModule: 'leave_approval' },
        { id: 'attendance', labelId: 'Presensi', labelAr: 'البصمة', path: '/attendance', iconName: 'Fingerprint', requiredModule: 'attendance' },
        { id: 'kpi', labelId: 'KPI', labelAr: 'المؤشرات', path: '/kpi', iconName: 'Target', requiredModule: 'kpi' },
      ];

    case 'pembina_yayasan':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'reports', labelId: 'Laporan', labelAr: 'التقارير', path: '/reports', iconName: 'BarChart3', requiredModule: 'reports' },
        { id: 'organization', labelId: 'Struktur', labelAr: 'الهيكل', path: '/organization', iconName: 'Building2', requiredModule: 'organization' },
        { id: 'audit', labelId: 'Audit', labelAr: 'التدقيق', path: '/audit', iconName: 'ShieldCheck', requiredModule: 'audit_logs' },
      ];

    case 'recruiter':
      return [
        { id: 'dashboard', labelId: 'Dashboard', labelAr: 'الرئيسية', path: '/', iconName: 'LayoutDashboard', requiredModule: 'dashboard', end: true },
        { id: 'recruitment', labelId: 'Rekrutmen', labelAr: 'التوظيف', path: '/recruitment', iconName: 'UserPlus', requiredModule: 'recruitment' },
        { id: 'announcements', labelId: 'Pengumuman', labelAr: 'الإعلانات', path: '/announcements', iconName: 'Megaphone', requiredModule: 'announcements' },
        { id: 'profile', labelId: 'Profil', labelAr: 'الملف', path: '/profile', iconName: 'Users', requiredModule: 'profile' },
      ];

    default:
      return ADMIN_MOBILE_SAFE_FALLBACKS;
  }
}

/**
 * Returns up to 4 strictly authorized primary navigation items tailored per admin role + 'Lainnya' (/menu)
 * for the mobile bottom bar in AdminShell. Every item is enforced against RBAC & dispatcher guards
 * so Desktop Sidebar and Mobile Bottom Nav stay strictly aligned across every role.
 */
export function getAdminMobileNavForRoles(
  roles: RoleAssignment[],
  scope?: { institutionId?: string }
): AdminMobileNavItemConfig[] {
  const primary = getPrimaryRole(roles);
  const preferred = getPreferredMobileCandidatesForRole(primary);

  const resolved: AdminMobileNavItemConfig[] = [];
  const seenPaths = new Set<string>();

  const tryPush = (candidate: AdminMobileNavItemConfig) => {
    if (resolved.length >= 4 || seenPaths.has(candidate.path)) return;
    if (!canAdminRoleOpenPath(roles, candidate.path, candidate.requiredModule, scope?.institutionId)) {
      return;
    }
    seenPaths.add(candidate.path);
    // Pada bottom navbar mobile (FloatingBottomNav), label Persetujuan Cuti & Persetujuan Izin
    // diringkas menjadi 'Cuti' & 'Izin' agar proporsional dan tidak terpotong di layar sempit.
    if (candidate.id === 'leave') {
      resolved.push({
        ...candidate,
        labelId: 'Cuti',
        labelAr: 'الإجازات',
      });
      return;
    }
    if (candidate.id === 'permissions') {
      resolved.push({
        ...candidate,
        labelId: 'Izin',
        labelAr: 'الأذونات',
      });
      return;
    }
    resolved.push(candidate);
  };

  for (const item of preferred) {
    tryPush(item);
  }

  // Backfill remaining slots from permitted desktop sidebar items if role scope narrowed preferred choices
  if (resolved.length < 4) {
    const allowedDesktopItems = getNavigationForRoles(roles, scope).flatMap((section) => section.items);
    for (const navItem of allowedDesktopItems) {
      if (resolved.length >= 4) break;
      tryPush({
        id: navItem.id,
        labelId: navItem.labelId,
        labelAr: navItem.labelAr,
        path: navItem.path,
        iconName: navItem.iconName,
        requiredModule: navItem.requiredModule,
        end: navItem.path === '/',
      });
    }
  }

  if (resolved.length < 4) {
    for (const safeFallback of ADMIN_MOBILE_SAFE_FALLBACKS) {
      if (resolved.length >= 4) break;
      tryPush(safeFallback);
    }
  }

  resolved.push({
    id: 'menu',
    labelId: 'Lainnya',
    labelAr: 'المزيد',
    path: '/menu',
    iconName: 'Menu',
  });

  return resolved;
}
