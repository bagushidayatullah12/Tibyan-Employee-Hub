import type { AppModule, ShellKind, RoleCode } from '../types/auth';

export interface RouteMetadata {
  path: string;
  module: AppModule;
  shell: ShellKind | 'both';
  hasSelfService: boolean;

  adminPermission?: AppModule;
  allowedRoles?: RoleCode[];
  fallbackRoute: string;
  titleId: string;
  titleAr: string;
  iconName?: string;
}

export const ROUTE_METADATA: Record<string, RouteMetadata> = {
  '/': {
    path: '/',
    module: 'dashboard',
    shell: 'both',
    hasSelfService: true,
    fallbackRoute: '/login',
    titleId: 'Dashboard',
    titleAr: 'لوحة التحكم',
    iconName: 'LayoutDashboard',
  },
  '/employees': {
    path: '/employees',
    module: 'employees',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Data Pegawai',
    titleAr: 'بيانات الموظفين',
    iconName: 'Users',
  },
  '/organization': {
    path: '/organization',
    module: 'organization',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Struktur Organisasi',
    titleAr: 'الهيكل التنظيمي',
    iconName: 'Building2',
  },
  '/documents': {
    path: '/documents',
    module: 'documents',
    shell: 'both',
    hasSelfService: true,
    adminPermission: 'documents',
    fallbackRoute: '/',
    titleId: 'Pusat Dokumen',
    titleAr: 'مركز الوثائق',
    iconName: 'FileText',
  },
  '/contracts': {
    path: '/contracts',
    module: 'contracts',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Kontrak Kerja',
    titleAr: 'عقود العمل',
    iconName: 'Briefcase',
  },
  '/leave': {
    path: '/leave',
    module: 'leave_request',
    shell: 'both',
    hasSelfService: true,
    adminPermission: 'leave_approval',
    fallbackRoute: '/',
    titleId: 'Izin & Cuti',
    titleAr: 'الإجازات والاستئذان',
    iconName: 'CalendarDays',
  },
  '/payroll': {
    path: '/payroll',
    module: 'paycheck_view',
    shell: 'both',
    hasSelfService: true,
    adminPermission: 'payroll_import',
    fallbackRoute: '/',
    titleId: 'Payroll Hijriah',
    titleAr: 'الرواتب الهجرية',
    iconName: 'Banknote',
  },
  '/attendance': {
    path: '/attendance',
    module: 'attendance',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Presensi Solution P208',
    titleAr: 'الحضور والبصمة',
    iconName: 'Fingerprint',
  },
  '/performance': {
    path: '/performance',
    module: 'performance',
    shell: 'both',
    hasSelfService: true,
    adminPermission: 'performance',
    fallbackRoute: '/',
    titleId: 'Penilaian Kinerja',
    titleAr: 'تقييم الأداء',
    iconName: 'Award',
  },
  '/recruitment': {
    path: '/recruitment',
    module: 'recruitment',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Rekrutmen',
    titleAr: 'التوظيف',
    iconName: 'UserPlus',
  },
  '/reports': {
    path: '/reports',
    module: 'reports',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Laporan',
    titleAr: 'التقارير',
    iconName: 'BarChart3',
  },
  '/audit': {
    path: '/audit',
    module: 'audit_logs',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Audit Trail',
    titleAr: 'سجل التدقيق',
    iconName: 'ShieldCheck',
  },
  '/announcements': {
    path: '/announcements',
    module: 'announcements',
    shell: 'both',
    hasSelfService: true,
    fallbackRoute: '/',
    titleId: 'Pengumuman',
    titleAr: 'الإعلانات',
    iconName: 'Megaphone',
  },
  '/migration': {
    path: '/migration',
    module: 'migration',
    shell: 'admin',
    hasSelfService: false,
    fallbackRoute: '/',
    titleId: 'Migrasi & UAT',
    titleAr: 'الهجرة و UAT',
    iconName: 'Database',
  },
  '/profile': {
    path: '/profile',
    module: 'profile',
    shell: 'both',
    hasSelfService: true,
    fallbackRoute: '/',
    titleId: 'Profil Saya',
    titleAr: 'الملف الشخصي',
  },
};

/**
 * Returns metadata for a given path
 */
export function getRouteMetadata(pathname: string): RouteMetadata | null {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return ROUTE_METADATA[normalized] || null;
}
