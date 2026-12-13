import { useState, useEffect, lazy, Suspense, type ComponentType } from 'react';
import {
  SlidersHorizontal,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import {
  getPrimaryDashboard,
  isSuperAdmin,
} from '../../modules/auth/scopeResolver';
import type { DashboardKind } from '../../types/auth';
import { Badge } from '../../components/ui';
import { DashboardSkeleton } from '../../components/dashboard/common/DashboardStateWidgets';

// Lazy Role-Specific Dashboard Views so only the active portal chunk downloads on initial load
const SuperAdminDashboardView = lazy(() =>
  import('../../components/dashboard/SuperAdminDashboardView').then((m) => ({
    default: m.SuperAdminDashboardView,
  }))
);
const PembinaDashboardView = lazy(() =>
  import('../../components/dashboard/PembinaDashboardView').then((m) => ({
    default: m.PembinaDashboardView,
  }))
);
const HRDashboardView = lazy(() =>
  import('../../components/dashboard/HRDashboardView').then((m) => ({
    default: m.HRDashboardView,
  }))
);
const PayrollDashboardView = lazy(() =>
  import('../../components/dashboard/PayrollDashboardView').then((m) => ({
    default: m.PayrollDashboardView,
  }))
);
const LeaderDashboardView = lazy(() =>
  import('../../components/dashboard/LeaderDashboardView').then((m) => ({
    default: m.LeaderDashboardView,
  }))
);
const UnitLeaderDashboardView = lazy(() =>
  import('../../components/dashboard/UnitLeaderDashboardView').then((m) => ({
    default: m.UnitLeaderDashboardView,
  }))
);
const RecruiterDashboardView = lazy(() =>
  import('../../components/dashboard/RecruiterDashboardView').then((m) => ({
    default: m.RecruiterDashboardView,
  }))
);
const EmployeeHomePage = lazy(() =>
  import('../employee/EmployeeHomePage').then((m) => ({
    default: m.EmployeeHomePage,
  }))
);

// Typed Dashboard Registry
const DASHBOARD_REGISTRY: Record<DashboardKind, ComponentType> = {
  super_admin: SuperAdminDashboardView,
  pembina: PembinaDashboardView,
  hr: HRDashboardView,
  payroll: PayrollDashboardView,
  leader: LeaderDashboardView,
  unit: UnitLeaderDashboardView,
  recruiter: RecruiterDashboardView,
  employee: EmployeeHomePage,
};

export function AdminDashboardPage() {
  const roles = useAuthStore((s) => s.roles);
  const primaryDashboard = useAuthStore((s) => s.primaryDashboard);

  // Determine the authoritative resolved dashboard from user's active role lens
  const resolvedDashboard: DashboardKind = primaryDashboard || getPrimaryDashboard(roles);

  // Perspective switcher is STRICTLY RESTRICTED to Super Admin in DEV / TEST environment
  const isSuperAdminDev = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );

  // Active perspective for single-role / dev preview mode
  const [activePerspective, setActivePerspective] = useState<DashboardKind>(() => resolvedDashboard);

  // Keep in sync when auth state or primary dashboard updates
  useEffect(() => {
    setActivePerspective(resolvedDashboard);
  }, [resolvedDashboard]);

  // Current view component from registry
  const ActiveComponent =
    DASHBOARD_REGISTRY[activePerspective] ||
    DASHBOARD_REGISTRY[resolvedDashboard] ||
    HRDashboardView;

  return (
    <div className="space-y-6">
      {/* Dev-Only Perspective Switcher (ONLY rendered for Super Admin in DEV/TEST) */}
      {isSuperAdminDev && (
        <div
          data-testid="dev-perspective-switcher"
          className="flex items-center gap-2 p-1.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto scrollbar-none w-full"
        >
          <Badge
            variant="warning"
            className="gap-1.5 px-2.5 py-1 text-[11px] uppercase font-medium tracking-wider shrink-0 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-ink)]"
          >
            <SlidersHorizontal className="w-3 h-3 text-[var(--nx-ink)]" />
            <span>Dev Preview</span>
          </Badge>
          <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline)] overflow-x-auto no-scrollbar" role="tablist">
            {[
              { id: 'super_admin', label: 'Super Admin' },
              { id: 'pembina', label: 'Yayasan' },
              { id: 'hr', label: 'HR' },
              { id: 'payroll', label: 'Payroll' },
              { id: 'leader', label: 'Leader' },
              { id: 'unit', label: 'Unit' },
              { id: 'recruiter', label: 'Recruiter' },
            ].map((role) => (
              <button
                key={role.id}
                type="button"
                role="tab"
                aria-selected={activePerspective === role.id}
                onClick={() => setActivePerspective(role.id as DashboardKind)}
                className={`h-8 px-3 rounded-full transition-colors text-xs whitespace-nowrap cursor-pointer font-semibold inline-flex items-center ${
                  activePerspective === role.id
                    ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                    : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                }`}
              >
                {role.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Render Active Dashboard Content */}
      <Suspense fallback={<DashboardSkeleton />}>
        {activePerspective === 'leader' ? (
          <LeaderDashboardView roleOverride={roles[0]?.role_code} />
        ) : (
          <ActiveComponent />
        )}
      </Suspense>
    </div>
  );
}
