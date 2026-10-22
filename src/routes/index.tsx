import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from './ProtectedRoute';
import { ScopeGuard } from './ScopeGuard';
import { PageLoadingSkeleton } from '../components/feedback/LoadingSkeleton';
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

import { useAuthStore } from '../stores/useAuthStore';
import { getShellForRoles, isSuperAdmin } from '../modules/auth/scopeResolver';

function useEffectiveShell() {
  const { roles, shellKind } = useAuthStore();
  const { activeViewMode } = useUIStore();

  const verifiedShell = shellKind || getShellForRoles(roles);
  const canPreview = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );

  return canPreview ? activeViewMode : verifiedShell;
}

function HomeDispatcher() {
  const effectiveShell = useEffectiveShell();
  return effectiveShell === 'employee' ? <EmployeeHomePage /> : <AdminDashboardPage />;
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

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    path: '/careers',
    element: (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <PublicCareersPage />
      </Suspense>
    ),
  },
  {
    path: '/',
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
            <ScopeGuard requiredModule="employees">
              <AdminEmployeesPage />
            </ScopeGuard>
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
        path: 'payroll',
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
