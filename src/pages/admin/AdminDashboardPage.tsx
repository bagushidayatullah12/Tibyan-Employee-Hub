import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, SlidersHorizontal } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { getPrimaryDashboard, isSuperAdmin } from '../../modules/auth/scopeResolver';
import type { DashboardKind } from '../../types/auth';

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
  const { roles, primaryDashboard } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Determine the authoritative resolved dashboard from user's active role assignments
  const resolvedDashboard: DashboardKind = primaryDashboard || getPrimaryDashboard(roles);

  // Perspective switcher is STRICTLY RESTRICTED to Super Admin in DEV / TEST environment
  const isSuperAdminDev = Boolean(
    (import.meta.env.DEV || import.meta.env.MODE === 'test') && isSuperAdmin(roles)
  );

  // Active perspective: initialized directly to resolved role dashboard (NEVER Pembina as initial fallback for all)
  const [activePerspective, setActivePerspective] = useState<DashboardKind>(() => resolvedDashboard);

  // Keep in sync when auth state or primary dashboard updates
  useEffect(() => {
    setActivePerspective(resolvedDashboard);
  }, [resolvedDashboard]);

  // Current view component from registry
  const ActiveComponent = DASHBOARD_REGISTRY[activePerspective] || DASHBOARD_REGISTRY[resolvedDashboard] || HRDashboardView;

  return (
    <div className="space-y-6">
      {/* Top Header & Optional Dev-Only Perspective Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-appText dark:text-appText-dark tracking-tight">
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
          <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
            {isAr
              ? 'مؤسسة معهد التبيان الإسلامي — فرع الإخوان والأخوات'
              : 'Yayasan Pondok Pesantren At Tibyan — Indikator Kinerja & Monitoring Terpadu'}
          </p>
        </div>

        {/* View Switcher & Quick Navigation */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Dev-Only Perspective Switcher (ONLY rendered for Super Admin in DEV/TEST) */}
          {isSuperAdminDev && (
            <div
              data-testid="dev-perspective-switcher"
              className="flex items-center gap-1 p-1 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs font-semibold"
            >
              <div className="flex items-center gap-1 px-1.5 text-amber-600 dark:text-amber-400 text-[10px] uppercase font-bold tracking-wider">
                <SlidersHorizontal className="w-3 h-3" />
                <span>Dev Preview</span>
              </div>
              <button
                onClick={() => setActivePerspective('super_admin')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'super_admin'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Super Admin
              </button>
              <button
                onClick={() => setActivePerspective('pembina')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'pembina'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Yayasan
              </button>
              <button
                onClick={() => setActivePerspective('hr')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'hr'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                HR
              </button>
              <button
                onClick={() => setActivePerspective('payroll')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'payroll'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Payroll
              </button>
              <button
                onClick={() => setActivePerspective('leader')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'leader'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Leader
              </button>
              <button
                onClick={() => setActivePerspective('unit')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'unit'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Unit
              </button>
              <button
                onClick={() => setActivePerspective('recruiter')}
                className={`px-2 py-1 rounded-lg transition-all text-[11px] ${
                  activePerspective === 'recruiter'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-appText-muted hover:text-appText'
                }`}
              >
                Recruiter
              </button>
            </div>
          )}

          <button
            onClick={() => navigate('/reports')}
            className="btn-secondary text-xs px-2.5 py-1.5 flex items-center gap-1.5"
            title="Buka Laporan Lengkap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Pusat Laporan</span>
          </button>
        </div>
      </div>

      {/* Render Active Role-Specific Dashboard */}
      <ActiveComponent />
    </div>
  );
}
