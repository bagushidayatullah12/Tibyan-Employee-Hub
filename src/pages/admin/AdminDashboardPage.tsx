import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  SlidersHorizontal,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import {
  getPrimaryDashboard,
  isSuperAdmin,
  canSwitchRole,
  ROLE_DASHBOARD_MAP,
} from '../../modules/auth/scopeResolver';
import type { DashboardKind } from '../../types/auth';
import { Button, Badge } from '../../components/ui';

// Modular Role-Specific Dashboard Views
import { SuperAdminDashboardView } from '../../components/dashboard/SuperAdminDashboardView';
import { PembinaDashboardView } from '../../components/dashboard/PembinaDashboardView';
import { HRDashboardView } from '../../components/dashboard/HRDashboardView';
import { PayrollDashboardView } from '../../components/dashboard/PayrollDashboardView';
import { LeaderDashboardView } from '../../components/dashboard/LeaderDashboardView';
import { UnitLeaderDashboardView } from '../../components/dashboard/UnitLeaderDashboardView';
import { RecruiterDashboardView } from '../../components/dashboard/RecruiterDashboardView';
import { EmployeeHomePage } from '../employee/EmployeeHomePage';

// Typed Dashboard Registry
const DASHBOARD_REGISTRY: Record<DashboardKind, React.ComponentType> = {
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
  const navigate = useNavigate();
  const { roles, assignedRoles, activeRoleCode, primaryDashboard, switchActiveRole } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  const effectiveAssigned = assignedRoles?.length ? assignedRoles : roles;
  const isMultiRole = canSwitchRole(effectiveAssigned);
  const currentRoleCode = activeRoleCode || roles[0]?.role_code || 'pegawai';
  const currentRoleConfig = ROLE_DASHBOARD_MAP[currentRoleCode];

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
      {/* Top Header & Quick Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--nx-text)] tracking-tight">
            {activePerspective === 'super_admin' &&
              (isAr ? 'لوحة تحكم مدير النظام' : 'Dashboard Administrasi Sistem')}
            {activePerspective === 'pembina' &&
              (isAr ? 'لوحة القيادة الموحدة للمؤسسة' : 'Dashboard Gabungan Yayasan')}
            {activePerspective === 'hr' &&
              (isAr ? 'لوحة قيادة الموارد البشرية' : 'Dashboard Operasional HR')}
            {activePerspective === 'payroll' &&
              (isAr ? 'لوحة قيادة كشف الرواتب' : 'Dashboard Payroll & Paycheck')}
            {activePerspective === 'leader' &&
              (isAr ? 'لوحة قيادة رئيس القسم / الفرع' : 'Dashboard Pimpinan Unit & Divisi')}
            {activePerspective === 'unit' &&
              (isAr ? 'لوحة قيادة رئيس الوحدة' : 'Dashboard Kepala Unit')}
            {activePerspective === 'recruiter' &&
              (isAr ? 'لوحة قيادة التوظيف' : 'Dashboard Rekrutmen & Pelamar')}
            {activePerspective === 'employee' &&
              (isAr ? 'لوحة الخدمة الذاتية للموظف' : 'Portal Mandiri Pegawai')}
          </h1>
          <p className="text-xs text-[var(--nx-text-2)] mt-1">
            {isAr
              ? 'مؤسسة معهد التبيان الإسلامي — فرع الإخوان والأخوات'
              : 'Yayasan Pondok Pesantren At Tibyan — Indikator Kinerja & Monitoring Terpadu'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            onClick={() => navigate('/reports')}
            variant="outline"
            size="sm"
            className="text-xs h-9 px-3.5 gap-2 rounded-full cursor-pointer"
            title="Buka Laporan Lengkap"
          >
            <FileText className="w-4 h-4 text-[var(--nx-brand)]" />
            <span>Pusat Laporan</span>
          </Button>
        </div>
      </div>

      {/* Multi-Role Quick Switcher Chip Bar (Minimalist feedback for multi-role accounts) */}
      {isMultiRole && (
        <div
          data-testid="active-role-lens-banner"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-[16px] bg-[var(--nx-field)] border border-[var(--nx-hairline)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-[var(--nx-brand)] shrink-0" />
            <span className="text-xs text-[var(--nx-text-2)]">
              {isAr ? 'أنت تستعرض النظام بدور:' : 'Anda sedang melihat sistem sebagai:'}{' '}
              <strong className="text-[var(--nx-text)] font-bold">
                {isAr ? currentRoleConfig?.shortLabelAr : currentRoleConfig?.shortLabelId}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-[var(--nx-text-3)] me-1">
              {isAr ? 'تبديل سريع:' : 'Beralih ke:'}
            </span>
            {effectiveAssigned
              .filter((r) => r.role_code !== currentRoleCode)
              .map((r) => {
                const cfg = ROLE_DASHBOARD_MAP[r.role_code];
                if (!cfg) return null;
                return (
                  <button
                    key={r.role_code}
                    type="button"
                    data-testid={`quick-role-switch-btn-${r.role_code}`}
                    onClick={() => switchActiveRole(r.role_code)}
                    className="px-3 py-1 rounded-full text-xs font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-hairline-strong)] hover:bg-[var(--nx-surface-pressed)] hover:text-[var(--nx-brand)] transition-colors cursor-pointer"
                  >
                    {isAr ? cfg.shortLabelAr : cfg.shortLabelId}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Dev-Only Perspective Switcher (ONLY rendered for Super Admin in DEV/TEST) */}
      {isSuperAdminDev && (
        <div
          data-testid="dev-perspective-switcher"
          className="flex items-center gap-2 p-1.5 bg-[var(--nx-field)] border border-[var(--nx-hairline)] rounded-full overflow-x-auto scrollbar-none w-full"
        >
          <Badge
            variant="warning"
            className="gap-1.5 px-2.5 py-1 text-[10px] uppercase font-medium tracking-wider shrink-0 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] text-[var(--nx-text)]"
          >
            <SlidersHorizontal className="w-3 h-3 text-[var(--nx-warning)]" />
            <span>Dev Preview</span>
          </Badge>
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5">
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
                onClick={() => setActivePerspective(role.id as DashboardKind)}
                className={`px-3 py-1 rounded-full transition-colors text-xs whitespace-nowrap cursor-pointer ${
                  activePerspective === role.id
                    ? 'bg-[var(--nx-ink)] text-[var(--nx-on-ink)] font-semibold'
                    : 'text-[var(--nx-text-2)] hover:text-[var(--nx-text)] font-medium'
                }`}
              >
                {role.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Render Active Dashboard Content */}
      {activePerspective === 'leader' ? (
        <LeaderDashboardView roleOverride={roles[0]?.role_code} />
      ) : (
        <ActiveComponent />
      )}
    </div>
  );
}
