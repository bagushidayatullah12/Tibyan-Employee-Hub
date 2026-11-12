import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from './ProtectedRoute';
import { ScopeGuard } from './ScopeGuard';
import { PageLoadingSkeleton } from '../components/feedback/LoadingSkeleton';
import { RouteErrorFallback } from '../components/feedback/RouteErrorFallback';
import { useUIStore } from '../stores/useUIStore';

// Lazy loaded page components
const LoginPage = lazy(() =>
  import('../pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('../pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const EmployeeHomePage = lazy(() =>
  import('../pages/employee/EmployeeHomePage').then((m) => ({ default: m.EmployeeHomePage }))
);
const AdminEmployeesPage = lazy(() =>
  import('../pages/admin/AdminEmployeesPage').then((m) => ({ default: m.AdminEmployeesPage }))
);
const AdminOrganizationPage = lazy(() =>
  import('../pages/admin/AdminOrganizationPage').then((m) => ({ default: m.AdminOrganizationPage }))
);
const EmployeeLeavePage = lazy(() =>
  import('../pages/employee/EmployeeLeavePage').then((m) => ({ default: m.EmployeeLeavePage }))
);
const AdminLeaveApprovalsPage = lazy(() =>
  import('../pages/admin/AdminLeaveApprovalsPage').then((m) => ({ default: m.AdminLeaveApprovalsPage }))
);
const EmployeePermissionPage = lazy(() =>
  import('../pages/employee/EmployeePermissionPage').then((m) => ({ default: m.EmployeePermissionPage }))
);
const AdminPermissionsPage = lazy(() =>
  import('../pages/admin/AdminPermissionsPage').then((m) => ({ default: m.AdminPermissionsPage }))
);
const AdminPayrollPage = lazy(() =>
  import('../pages/admin/AdminPayrollPage').then((m) => ({ default: m.AdminPayrollPage }))
);
const EmployeePaycheckPage = lazy(() =>
  import('../pages/employee/EmployeePaycheckPage').then((m) => ({ default: m.EmployeePaycheckPage }))
);
const EmployeeDocumentsPage = lazy(() =>
  import('../pages/employee/EmployeeDocumentsPage').then((m) => ({ default: m.EmployeeDocumentsPage }))
);
const AdminDocumentsPage = lazy(() =>
  import('../pages/admin/AdminDocumentsPage').then((m) => ({ default: m.AdminDocumentsPage }))
);
const AdminContractsPage = lazy(() =>
  import('../pages/admin/AdminContractsPage').then((m) => ({ default: m.AdminContractsPage }))
);
const EmployeeProfilePage = lazy(() =>
  import('../pages/employee/EmployeeProfilePage').then((m) => ({ default: m.EmployeeProfilePage }))
);
const EmployeeMenuPage = lazy(() =>
  import('../pages/employee/EmployeeMenuPage').then((m) => ({ default: m.EmployeeMenuPage }))
);
const NotFoundPage = lazy(() =>
  import('../pages/common/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);
const ReportsPage = lazy(() =>
  import('../pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const AuditPage = lazy(() =>
  import('../pages/audit/AuditPage').then((m) => ({ default: m.AuditPage }))
);
const AttendancePage = lazy(() =>
  import('../pages/admin/AttendancePage').then((m) => ({ default: m.AttendancePage }))
);
const AdminPerformancePage = lazy(() =>
  import('../pages/admin/AdminPerformancePage').then((m) => ({ default: m.AdminPerformancePage }))
);
const EmployeePerformancePage = lazy(() =>
  import('../pages/employee/EmployeePerformancePage').then((m) => ({ default: m.EmployeePerformancePage }))
);
const PublicCareersPage = lazy(() =>
  import('../pages/public/PublicCareersPage').then((m) => ({ default: m.PublicCareersPage }))
);
const AdminRecruitmentPage = lazy(() =>
  import('../pages/admin/AdminRecruitmentPage').then((m) => ({ default: m.AdminRecruitmentPage }))
);
const AnnouncementsPage = lazy(() =>
  import('../pages/announcements/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage }))
);
const MigrationAndUATPage = lazy(() =>
  import('../pages/admin/MigrationAndUATPage').then((m) => ({ default: m.MigrationAndUATPage }))
);
const AdminUsersPage = lazy(() =>
  import('../pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminPortalJumperPage = lazy(() =>
  import('../pages/admin/AdminPortalJumperPage').then((m) => ({ default: m.AdminPortalJumperPage }))
);
const AdminDisciplinaryPage = lazy(() =>
  import('../pages/admin/AdminDisciplinaryPage').then((m) => ({ default: m.AdminDisciplinaryPage }))
);
const EmployeeDisciplinaryPage = lazy(() =>
  import('../pages/employee/EmployeeDisciplinaryPage').then((m) => ({ default: m.EmployeeDisciplinaryPage }))
);
const AdminKpiPage = lazy(() =>
  import('../pages/admin/AdminKpiPage').then((m) => ({ default: m.AdminKpiPage }))
);
const EmployeeKpiPage = lazy(() =>
  import('../pages/employee/EmployeeKpiPage').then((m) => ({ default: m.EmployeeKpiPage }))
);
const SopKerjaPage = lazy(() =>
  import('../pages/shared/SopKerjaPage').then((m) => ({ default: m.SopKerjaPage }))
);

import { useAuthStore } from '../stores/useAuthStore';
import { getShellForRoles, isSuperAdmin, hasRole } from '../modules/auth/scopeResolver';

function useEffectiveShell() {
  const { roles, shellKind } = useAuthStore();
  const { activeViewMode } = useUIStore();

  const verifiedShell = shellKind || getShellForRoles(roles);
  const isSuperAdminDev = Boolean(
    ((import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles))
  );

  return isSuperAdminDev ? activeViewMode : verifiedShell;
}

function HomeDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? <EmployeeHomePage /> : <AdminDashboardPage />;
}

function EmployeesDispatcher() {
  const effectiveShell = useEffectiveShell();
  const { roles, activeInstitution } = useAuthStore();

  if (effectiveShell === 'employee') {
    return <EmployeeProfilePage />;
  }

  // STRICT SECURITY: Tidak ada role/akun/portal selain admin HR dan Super Admin yang bisa melihat data pegawai secara keseluruhan
  const isAuthorized = isSuperAdmin(roles) || hasRole(roles, 'admin_hr', activeInstitution?.id) || roles.some((r) => r.role_code === 'admin_hr');

  if (!isAuthorized) {
    return (
      <ScopeGuard requiredRole="admin_hr">
        <AdminEmployeesPage />
      </ScopeGuard>
    );
  }

  return (
    <ScopeGuard requiredModule="employees">
      <AdminEmployeesPage />
    </ScopeGuard>
  );
}

function DocumentsDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeeDocumentsPage />
  ) : (
    <ScopeGuard requiredModule="documents">
      <AdminDocumentsPage />
    </ScopeGuard>
  );
}

function ContractsDispatcher() {
  return (
    <ScopeGuard requiredModule="contracts">
      <AdminContractsPage />
    </ScopeGuard>
  );
}

function LeaveDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeeLeavePage />
  ) : (
    <ScopeGuard requiredModule="leave_approval">
      <AdminLeaveApprovalsPage />
    </ScopeGuard>
  );
}

function PermissionDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeePermissionPage />
  ) : (
    <ScopeGuard requiredModule="permission_approval">
      <AdminPermissionsPage />
    </ScopeGuard>
  );
}

function PayrollDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeePaycheckPage />
  ) : (
    <ScopeGuard requiredModule="payroll_import">
      <AdminPayrollPage />
    </ScopeGuard>
  );
}

function PerformanceDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeePerformancePage />
  ) : (
    <ScopeGuard requiredModule="performance">
      <AdminPerformancePage />
    </ScopeGuard>
  );
}

function DisciplinaryDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeeDisciplinaryPage />
  ) : (
    <ScopeGuard requiredModule="disciplinary">
      <AdminDisciplinaryPage />
    </ScopeGuard>
  );
}

function KpiDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? (
    <EmployeeKpiPage />
  ) : (
    <ScopeGuard requiredModule="kpi">
      <AdminKpiPage />
    </ScopeGuard>
  );
}

function SopDispatcher() {
  return (
    <ScopeGuard requiredModule="work_sop">
      <SopKerjaPage />
    </ScopeGuard>
  );
}

export const router = createBrowserRouter([
  {
    path: '/login',
    errorElement: <RouteErrorFallback />,
    element: (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    path: '/careers',
    errorElement: <RouteErrorFallback />,
    element: (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <PublicCareersPage />
      </Suspense>
    ),
  },
  {
    path: '/',
    errorElement: <RouteErrorFallback />,
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <HomeDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'employees',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <EmployeesDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'organization',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="organization">
              <AdminOrganizationPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'documents',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <DocumentsDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'contracts',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ContractsDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'leave',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <LeaveDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'permissions',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <PermissionDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'payroll',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <PayrollDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'paychecks',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <PayrollDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'attendance',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="attendance">
              <AttendancePage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'performance',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <PerformanceDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'disciplinary',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <DisciplinaryDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'kpi',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <KpiDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'sop',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <SopDispatcher />
          </Suspense>
        ),
      },
      {
        path: 'recruitment',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="recruitment">
              <AdminRecruitmentPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'reports',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="reports">
              <ReportsPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'audit',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="audit_logs">
              <AuditPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'announcements',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <AnnouncementsPage />
          </Suspense>
        ),
      },
      {
        path: 'users',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="user_management">
              <AdminUsersPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'portal-jumper',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="portal_jumper">
              <AdminPortalJumperPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'migration',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="migration">
              <MigrationAndUATPage />
            </ScopeGuard>
          </Suspense>
        ),
      },
      {
        path: 'profile',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <EmployeeProfilePage />
          </Suspense>
        ),
      },
      {
        path: 'menu',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <EmployeeMenuPage />
          </Suspense>
        ),
      },
    ],
  },

  {
    path: '*',
    element: (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <NotFoundPage />
      </Suspense>
    ),
  },
]);
