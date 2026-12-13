// [Prinsip: 07. Performance] - Preloader prediktif & paralel untuk memangkas waterfall lazy-chunk
// pada rute awal (/) maupun seluruh perpindahan menu antar-halaman agar transisi instan & seamless.

import type { DashboardKind, ShellKind } from '../types/auth';

type ChunkLoader = () => Promise<unknown>;

const preloadedChunkKeys = new Set<string>();

function isTestEnvironment(): boolean {
  return (
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
  );
}

function shouldSkipSpeculativeIdleWarmup(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g';
}

function triggerOnce(key: string, loader: ChunkLoader): void {
  if (preloadedChunkKeys.has(key)) return;
  preloadedChunkKeys.add(key);
  void loader().catch(() => {
    preloadedChunkKeys.delete(key);
  });
}

function normalizeRoutePath(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0]?.split('#')[0] || '/';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed || '/';
}

const SHARED_ROUTE_LOADERS: Record<string, { key: string; loader: ChunkLoader }> = {
  '/organization': {
    key: 'page:admin-organization',
    loader: () => import('../pages/admin/AdminOrganizationPage'),
  },
  '/contracts': {
    key: 'page:admin-contracts',
    loader: () => import('../pages/admin/AdminContractsPage'),
  },
  '/attendance': {
    key: 'page:attendance',
    loader: () => import('../pages/admin/AttendancePage'),
  },
  '/sop': {
    key: 'page:sop',
    loader: () => import('../pages/shared/SopKerjaPage'),
  },
  '/recruitment': {
    key: 'page:admin-recruitment',
    loader: () => import('../pages/admin/AdminRecruitmentPage'),
  },
  '/reports': {
    key: 'page:reports',
    loader: () => import('../pages/reports/ReportsPage'),
  },
  '/audit': {
    key: 'page:audit',
    loader: () => import('../pages/audit/AuditPage'),
  },
  '/announcements': {
    key: 'page:announcements',
    loader: () => import('../pages/announcements/AnnouncementsPage'),
  },
  '/notifications': {
    key: 'page:notifications',
    loader: () => import('../pages/notifications/NotificationsPage'),
  },
  '/settings': {
    key: 'page:settings',
    loader: () => import('../pages/shared/SettingsPage'),
  },
  '/users': {
    key: 'page:admin-users',
    loader: () => import('../pages/admin/AdminUsersPage'),
  },
  '/portal-jumper': {
    key: 'page:admin-portal-jumper',
    loader: () => import('../pages/admin/AdminPortalJumperPage'),
  },
  '/migration': {
    key: 'page:admin-migration',
    loader: () => import('../pages/admin/MigrationAndUATPage'),
  },
  '/profile': {
    key: 'page:employee-profile',
    loader: () => import('../pages/employee/EmployeeProfilePage'),
  },
  '/menu': {
    key: 'page:employee-menu',
    loader: () => import('../pages/employee/EmployeeMenuPage'),
  },
};

const ADMIN_ROUTE_LOADERS: Record<string, { key: string; loader: ChunkLoader }> = {
  '/': {
    key: 'page:admin-dashboard',
    loader: () => import('../pages/admin/AdminDashboardPage'),
  },
  '/employees': {
    key: 'page:admin-employees',
    loader: () => import('../pages/admin/AdminEmployeesPage'),
  },
  '/documents': {
    key: 'page:admin-documents',
    loader: () => import('../pages/admin/AdminDocumentsPage'),
  },
  '/leave': {
    key: 'page:admin-leave',
    loader: () => import('../pages/admin/AdminLeaveApprovalsPage'),
  },
  '/leave/config': {
    key: 'page:admin-leave',
    loader: () => import('../pages/admin/AdminLeaveApprovalsPage'),
  },
  '/permissions': {
    key: 'page:admin-permissions',
    loader: () => import('../pages/admin/AdminPermissionsPage'),
  },
  '/payroll': {
    key: 'page:admin-payroll',
    loader: () => import('../pages/admin/AdminPayrollPage'),
  },
  '/paychecks': {
    key: 'page:admin-payroll',
    loader: () => import('../pages/admin/AdminPayrollPage'),
  },
  '/performance': {
    key: 'page:admin-performance',
    loader: () => import('../pages/admin/AdminPerformancePage'),
  },
  '/disciplinary': {
    key: 'page:admin-disciplinary',
    loader: () => import('../pages/admin/AdminDisciplinaryPage'),
  },
  '/kpi': {
    key: 'page:admin-kpi',
    loader: () => import('../pages/admin/AdminKpiPage'),
  },
};

const EMPLOYEE_ROUTE_LOADERS: Record<string, { key: string; loader: ChunkLoader }> = {
  '/': {
    key: 'page:employee-home',
    loader: () => import('../pages/employee/EmployeeHomePage'),
  },
  '/employees': {
    key: 'page:employee-profile',
    loader: () => import('../pages/employee/EmployeeProfilePage'),
  },
  '/documents': {
    key: 'page:employee-documents',
    loader: () => import('../pages/employee/EmployeeDocumentsPage'),
  },
  '/leave': {
    key: 'page:employee-leave',
    loader: () => import('../pages/employee/EmployeeLeavePage'),
  },
  '/permissions': {
    key: 'page:employee-permissions',
    loader: () => import('../pages/employee/EmployeePermissionPage'),
  },
  '/payroll': {
    key: 'page:employee-paycheck',
    loader: () => import('../pages/employee/EmployeePaycheckPage'),
  },
  '/paychecks': {
    key: 'page:employee-paycheck',
    loader: () => import('../pages/employee/EmployeePaycheckPage'),
  },
  '/performance': {
    key: 'page:employee-performance',
    loader: () => import('../pages/employee/EmployeePerformancePage'),
  },
  '/disciplinary': {
    key: 'page:employee-disciplinary',
    loader: () => import('../pages/employee/EmployeeDisciplinaryPage'),
  },
  '/kpi': {
    key: 'page:employee-kpi',
    loader: () => import('../pages/employee/EmployeeKpiPage'),
  },
};

/**
 * Mengunduh chunk halaman target secara prediktif (onPointerEnter / onPointerDown / onTouchStart / onFocus)
 * sehingga saat pengguna mengetuk menu, modul halaman sudah siap di memori tanpa jeda Suspense skeleton.
 */
export function preloadRouteByPath(rawPath: string, shellKind: ShellKind = 'admin'): void {
  if (typeof window === 'undefined' || isTestEnvironment() || !rawPath) {
    return;
  }

  const normalized = normalizeRoutePath(rawPath);
  const shellSpecific =
    shellKind === 'employee'
      ? EMPLOYEE_ROUTE_LOADERS[normalized]
      : ADMIN_ROUTE_LOADERS[normalized];
  const entry = shellSpecific || SHARED_ROUTE_LOADERS[normalized];
  if (entry) {
    triggerOnce(entry.key, entry.loader);
  }
}

/**
 * Menghangatkan chunk menu-menu utama portal aktif secara bertahap di waktu idle browser
 * agar perpindahan menu pertama di perangkat mobile / Android APK terasa instan & seamless.
 */
export function scheduleIdlePortalRoutesWarmup(
  paths: readonly string[],
  shellKind: ShellKind
): () => void {
  if (
    typeof window === 'undefined' ||
    isTestEnvironment() ||
    shouldSkipSpeculativeIdleWarmup() ||
    paths.length === 0
  ) {
    return () => {};
  }

  const uniquePaths = Array.from(new Set(paths.map(normalizeRoutePath)));
  let cancelled = false;
  let cursor = 0;
  let idleHandle: number | null = null;
  let timeoutHandle: number | null = null;

  const pumpNextBatch = () => {
    if (cancelled || cursor >= uniquePaths.length) return;
    const batchEnd = Math.min(cursor + 2, uniquePaths.length);
    for (let i = cursor; i < batchEnd; i += 1) {
      preloadRouteByPath(uniquePaths[i], shellKind);
    }
    cursor = batchEnd;
    if (cursor < uniquePaths.length) {
      timeoutHandle = window.setTimeout(scheduleBatch, 180);
    }
  };

  const scheduleBatch = () => {
    if (cancelled || cursor >= uniquePaths.length) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(() => pumpNextBatch(), { timeout: 1400 });
    } else {
      timeoutHandle = window.setTimeout(pumpNextBatch, 220);
    }
  };

  // Start warming gently after initial interactive paint settles
  timeoutHandle = window.setTimeout(scheduleBatch, 450);

  return () => {
    cancelled = true;
    if (idleHandle !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleHandle);
    }
    if (timeoutHandle !== null) {
      window.clearTimeout(timeoutHandle);
    }
  };
}

/**
 * Mengunduh secara paralel modul Shell + Halaman Rute + View Dashboard yang relevan
 * segera setelah role/shell pengguna terdeteksi atau selama auth berlangsung.
 */
export function preloadActivePortalBundle(
  shellKind: ShellKind,
  primaryDashboard?: DashboardKind
): void {
  if (typeof window === 'undefined' || isTestEnvironment()) {
    return;
  }

  if (shellKind === 'employee' || primaryDashboard === 'employee') {
    triggerOnce('shell:employee', () => import('../components/layout/EmployeeShell'));
    triggerOnce('page:employee-home', () => import('../pages/employee/EmployeeHomePage'));
    return;
  }

  triggerOnce('shell:admin', () => import('../components/layout/AdminShell'));
  triggerOnce('page:admin-dashboard', () => import('../pages/admin/AdminDashboardPage'));

  switch (primaryDashboard) {
    case 'super_admin':
      triggerOnce('dash:super_admin', () => import('../components/dashboard/SuperAdminDashboardView'));
      break;
    case 'pembina':
      triggerOnce('dash:pembina', () => import('../components/dashboard/PembinaDashboardView'));
      break;
    case 'hr':
      triggerOnce('dash:hr', () => import('../components/dashboard/HRDashboardView'));
      break;
    case 'payroll':
      triggerOnce('dash:payroll', () => import('../components/dashboard/PayrollDashboardView'));
      break;
    case 'leader':
      triggerOnce('dash:leader', () => import('../components/dashboard/LeaderDashboardView'));
      break;
    case 'unit':
      triggerOnce('dash:unit', () => import('../components/dashboard/UnitLeaderDashboardView'));
      break;
    case 'recruiter':
      triggerOnce('dash:recruiter', () => import('../components/dashboard/RecruiterDashboardView'));
      break;
    default:
      break;
  }
}

export function resetRoutePreloaderCacheForTests(): void {
  preloadedChunkKeys.clear();
}
