import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from './ProtectedRoute';
import { ScopeGuard } from './ScopeGuard';
import { PageLoadingSkeleton } from '../components/feedback/LoadingSkeleton';
import { useUIStore } from '../stores/useUIStore';
import { Fingerprint, BarChart3, ShieldCheck } from 'lucide-react';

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
const ModulePlaceholderPage = lazy(() =>
  import('../pages/common/ModulePlaceholderPage').then((m) => ({ default: m.ModulePlaceholderPage }))
);

function HomeDispatcher() {
  const { activeViewMode } = useUIStore();
  return activeViewMode === 'employee' ? <EmployeeHomePage /> : <AdminDashboardPage />;
}

function DocumentsDispatcher() {
  const { activeViewMode } = useUIStore();
  return activeViewMode === 'employee' ? <EmployeeDocumentsPage /> : <AdminDocumentsPage />;
}

function ContractsDispatcher() {
  return <AdminContractsPage />;
}

function LeaveDispatcher() {
  const { activeViewMode } = useUIStore();
  return activeViewMode === 'employee' ? <EmployeeLeavePage /> : <AdminLeaveApprovalsPage />;
}

function PayrollDispatcher() {
  const { activeViewMode } = useUIStore();
  return activeViewMode === 'employee' ? <EmployeePaycheckPage /> : <AdminPayrollPage />;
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
            <ModulePlaceholderPage
              title="Presensi Solution P208"
              subtitle="Integrasi gateway LAN lokal, normalisasi check-in/out, dan monitoring perangkat cabang Ikhwan & Akhwat."
              phaseInfo="Siap Dibangun pada Fase 2"
              icon={Fingerprint}
            />
          </Suspense>
        ),
      },
      {
        path: 'reports',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ModulePlaceholderPage
              title="Laporan & Eksekutif Analytics"
              subtitle="Laporan pegawai, presensi, cuti, dan kompensasi dalam format PDF, Excel, dan Print A4."
              phaseInfo="Siap Dibangun pada Sub-Fase 1G"
              icon={BarChart3}
            />
          </Suspense>
        ),
      },
      {
        path: 'audit',
        element: (
          <Suspense fallback={<PageLoadingSkeleton />}>
            <ScopeGuard requiredModule="audit_logs">
              <ModulePlaceholderPage
                title="Audit Trail & Keamanan"
                subtitle="Log append-only immutable untuk setiap mutasi data sensitif, perubahan role, dan akses dokumen."
                phaseInfo="Siap Dibangun pada Sub-Fase 1G"
                icon={ShieldCheck}
              />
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
